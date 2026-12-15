package dev.wintergift.gift;

import static dev.wintergift.gift.GiftApi.*;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.wintergift.audio.AudioCatalog;
import dev.wintergift.mapper.GiftMapper;
import dev.wintergift.mapper.ReplyMapper;
import dev.wintergift.photo.PhotoStore;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class GiftService {
    private static final String ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final GiftMapper gifts;
    private final ReplyMapper replies;
    private final PhotoStore photos;
    private final AudioCatalog audio;
    private final ObjectMapper json;
    private final ZoneId timeZone;

    GiftService(GiftMapper gifts, ReplyMapper replies, PhotoStore photos, AudioCatalog audio, ObjectMapper json,
                @Value("${app.time-zone}") ZoneId timeZone) {
        this.gifts = gifts;
        this.replies = replies;
        this.photos = photos;
        this.audio = audio;
        this.json = json;
        this.timeZone = timeZone;
    }

    Created create(Create input) {
        var urls = input.photos() == null ? List.<String>of() : input.photos();
        urls.forEach(photos::validateReference);
        var config = Config.defaults(input.config(), input.templateId());
        audio.validateSelection(config.musicTrack());

        var gift = new Gift();
        gift.templateId = input.templateId();
        gift.recipientName = input.recipientName().strip();
        gift.senderName = optional(input.senderName());
        gift.message = optional(input.message());
        gift.createdAt = LocalDateTime.now(timeZone).withNano(0);
        if (optional(input.passcode()) != null) {
            gift.passcodeHash = Passcodes.hash(input.passcode());
            gift.passcodeHint = optional(input.passcodeHint());
        }
        try {
            gift.configJson = json.writeValueAsString(config);
            gift.photosJson = json.writeValueAsString(urls);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Unable to serialize gift", e);
        }

        // A unique index arbitrates concurrent creators. Checking before inserting would race.
        for (int attempt = 0; attempt < 6; attempt++) {
            gift.shortCode = shortCode();
            try {
                gifts.insert(gift);
                return new Created(gift.shortCode, "/g/" + gift.shortCode, gift.templateId);
            } catch (DuplicateKeyException ignored) {
                // Try a new random code.
            }
        }
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "短码生成失败，请稍后重试");
    }

    private static String optional(String value) {
        return value == null || value.isBlank() ? null : value.strip();
    }

    private static String shortCode() {
        var code = new StringBuilder(6);
        for (int i = 0; i < 6; i++) {
            code.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
        }
        return code.toString();
    }

    @Transactional
    public View visit(String code) {
        gifts.incrementViews(code);
        var gift = find(code);
        if (gift.passcodeHash != null) {
            return new Locked(true, code, gift.templateId, gift.recipientName, gift.passcodeHint, gift.viewCount);
        }
        return open(gift);
    }

    private Gift find(String code) {
        var gift = gifts.find(code);
        // MySQL's utf8mb4_unicode_ci collation treats different letter cases as equal.
        if (gift == null || !code.equals(gift.shortCode)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "没有找到这份礼物");
        }
        return gift;
    }

    Open unlock(String code, String passcode) {
        var gift = find(code);
        if (gift.passcodeHash != null && !Passcodes.matches(passcode, gift.passcodeHash)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "暗号不对，再试一次吧");
        }
        return open(gift);
    }

    private Open open(Gift gift) {
        try {
            return new Open(false, gift.shortCode, gift.templateId, gift.recipientName, gift.senderName, gift.message,
                    Config.defaults(gift.configJson == null ? null : json.readValue(gift.configJson, Config.class),
                            gift.templateId),
                    gift.photosJson == null ? List.of() : List.of(json.readValue(gift.photosJson, String[].class)),
                    gift.viewCount, repliesFor(gift.shortCode));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Unable to deserialize gift", e);
        }
    }

    List<Reply> replies(String code, boolean unlocked) {
        checkReplyAccess(code, unlocked);
        return repliesFor(code);
    }

    private List<Reply> repliesFor(String code) {
        return replies.findAll(code).stream().map(Reply::from).toList();
    }

    private void checkReplyAccess(String code, boolean unlocked) {
        if (find(code).passcodeHash != null && !unlocked) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "请先解锁这份礼物");
        }
    }

    Reply reply(String code, boolean unlocked, ReplyInput input) {
        checkReplyAccess(code, unlocked);
        var row = new GiftReply();
        row.giftCode = code;
        row.authorName = input.authorName().strip();
        row.content = input.content().strip();
        row.createdAt = LocalDateTime.now(timeZone).withNano(0);
        replies.insert(row);
        return Reply.from(row);
    }
}
