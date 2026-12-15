package dev.wintergift;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@SpringBootTest
@ActiveProfiles("test")
@AutoConfigureMockMvc
class GiftIntegrationTest {
    private static final String GIFTS = "/api/gifts";
    private static final String SIMPLE = """
        {"templateId":"ice-ide-tree","recipientName":"小雪❄️"}
        """;
    private static final String LOCKED = """
        {"templateId":"galaxy-photo-tree","recipientName":"冬冬","senderName":"星星",
         "passcode":"初雪","passcodeHint":"冬天的第一场","message":"独一无二的你",
         "config":{"showIdeCode":false,"bgmEnabled":false}}
        """;
    private static final String REPLY = """
        {"authorName":"冬冬","content":"我收到了，圣诞快乐！"}
        """;

    @TempDir static Path uploads;
    private static final ZoneId TEST_ZONE = ZoneId.of("Pacific/Tahiti");

    @DynamicPropertySource
    static void uploadDirectory(DynamicPropertyRegistry properties) {
        properties.add("app.upload-dir", uploads::toString);
        // Simulate the application and its host running in different time zones.
        properties.add("app.time-zone", TEST_ZONE::getId);
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    private MockHttpServletRequestBuilder send(String route, String body) {
        return post(route).contentType(MediaType.APPLICATION_JSON).content(body);
    }

    private JsonNode read(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private String create(String body) throws Exception {
        var result = read(mvc.perform(send(GIFTS, body)).andExpect(status().isOk())
                .andExpect(jsonPath("$.shortCode", matchesPattern("[23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]{6}"))));
        String code = result.get("shortCode").asText();
        assertThat(result.get("sharePath").asText()).isEqualTo("/g/" + code);
        assertThat(result.get("templateId")).isEqualTo(json.readTree(body).get("templateId"));
        return GIFTS + "/" + code;
    }

    @Test
    void templateAliasAndGiftPage() throws Exception {
        mvc.perform(get("/g/abcdef")).andExpect(forwardedUrl("/gift.html"));
        byte[] original = mvc.perform(get("/templates/shared/stage.js")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        mvc.perform(get("/local-templates/shared/stage.js")).andExpect(status().isOk())
                .andExpect(content().bytes(original));
    }

    @Test
    void createsAndVisitsWithSensibleDefaults() throws Exception {
        String path = create(SIMPLE);
        mvc.perform(get(path)).andExpect(status().isOk())
                .andExpect(jsonPath("$.recipientName").value("小雪❄️"))
                .andExpect(jsonPath("$.locked").value(false))
                .andExpect(jsonPath("$.photos").isEmpty())
                .andExpect(jsonPath("$.replies").isEmpty())
                .andExpect(jsonPath("$.config.showIdeCode").value(true))
                .andExpect(jsonPath("$.config.bgmEnabled").value(true))
                .andExpect(jsonPath("$.config.accentTheme").value("ice"))
                .andExpect(jsonPath("$.viewCount").value(1));
        mvc.perform(get(path)).andExpect(jsonPath("$.viewCount").value(2));
    }

    @ParameterizedTest
    @CsvSource({
        "ice-ide-tree,ice", "galaxy-photo-tree,gold", "rose-crystal-tree,rose",
        "newyear-fireworks,fireworks", "winter-snowglobe,globe", "aurora-heart,heart"
    })
    void createsVisitsAndUnlocksEveryTemplate(String template, String theme) throws Exception {
        var module = "/" + template + "/scene.js";
        byte[] scene = mvc.perform(get("/templates" + module)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        mvc.perform(get("/local-templates" + module)).andExpect(status().isOk())
                .andExpect(content().bytes(scene));
        String art = "gold".equals(theme) ? "galaxy" : theme;
        mvc.perform(get("/assets/" + art + ".jpg")).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG));
        String body = LOCKED.replace("galaxy-photo-tree", template);
        var created = read(mvc.perform(send(GIFTS, body).with(r -> { r.setRemoteAddr("catalog"); return r; }))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.templateId").value(template)));
        String path = GIFTS + "/" + created.get("shortCode").asText();
        mvc.perform(get(created.get("sharePath").asText())).andExpect(status().isOk())
                .andExpect(forwardedUrl("/gift.html"));
        mvc.perform(get(path)).andExpect(status().isOk())
                .andExpect(jsonPath("$.templateId").value(template))
                .andExpect(jsonPath("$.locked").value(true))
                .andExpect(jsonPath("$.message").doesNotExist());
        mvc.perform(send(path + "/unlock", "{\"passcode\":\"初雪\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locked").value(false))
                .andExpect(jsonPath("$.templateId").value(template))
                .andExpect(jsonPath("$.config.accentTheme").value(theme))
                .andExpect(jsonPath("$.message").value("独一无二的你"))
                .andExpect(jsonPath("$.photos").isEmpty());
    }

    @ParameterizedTest
    @ValueSource(strings = {"unlisted", "../rose-crystal-tree", "aurora-heart.js", "newyear-fireworks "})
    void rejectsUnknownTemplateIds(String template) throws Exception {
        mvc.perform(send(GIFTS, SIMPLE.replace("ice-ide-tree", template)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(400));
    }

    @Test
    void concurrentVisitorsReceiveDistinctAtomicCounts() throws Exception {
        String path = create(SIMPLE);
        try (var executor = Executors.newFixedThreadPool(6)) {
            var counts = new ArrayList<Future<Integer>>();
            for (int i = 0; i < 12; i++) {
                counts.add(executor.submit(() -> read(mvc.perform(get(path)).andExpect(status().isOk()))
                        .get("viewCount").asInt()));
            }
            List<Integer> values = new ArrayList<>();
            for (var count : counts) {
                values.add(count.get());
            }
            assertThat(values).containsExactlyInAnyOrder(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12);
        }
    }

    @Test
    void lockProtectsContentsAndGatesBothReplyRoutesPerSessionAndGift() throws Exception {
        String path = create(LOCKED);
        String other = create(LOCKED);
        String query = "SELECT passcode_hash FROM gifts WHERE short_code = ?";
        String hash = jdbc.queryForObject(query, String.class, path.substring(path.length() - 6));
        assertThat(hash).doesNotContain("初雪")
                .isNotEqualTo(jdbc.queryForObject(query, String.class, other.substring(other.length() - 6)));

        var locked = read(mvc.perform(get(path)).andExpect(status().isOk())
                .andExpect(jsonPath("$.locked").value(true))
                .andExpect(jsonPath("$.passcodeHint").value("冬天的第一场")));
        assertThat(locked.properties()).extracting(java.util.Map.Entry::getKey)
                .containsExactlyInAnyOrder("locked", "shortCode", "templateId", "recipientName", "passcodeHint", "viewCount");

        String replies = path + "/replies";
        mvc.perform(get(replies)).andExpect(status().isForbidden());
        mvc.perform(send(replies, REPLY)).andExpect(status().isForbidden());
        mvc.perform(send(path + "/unlock", "{\"passcode\":\"错误\"}")).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value(403));
        var session = new MockHttpSession();
        mvc.perform(send(path + "/unlock", "{\"passcode\":\"初雪\"}").session(session))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.locked").value(false))
                .andExpect(jsonPath("$.viewCount").value(1))
                .andExpect(jsonPath("$.message").value("独一无二的你"))
                .andExpect(jsonPath("$.senderName").value("星星"))
                .andExpect(jsonPath("$.photos").isArray())
                .andExpect(jsonPath("$.replies").isArray())
                .andExpect(jsonPath("$.config.bgmEnabled").value(false))
                .andExpect(jsonPath("$.config.accentTheme").value("gold"))
                .andExpect(jsonPath("$.passcode").doesNotExist())
                .andExpect(jsonPath("$.passcodeHash").doesNotExist());
        mvc.perform(send(replies, REPLY).session(session)).andExpect(status().isOk());
        mvc.perform(get(replies).session(session)).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get(path).session(session)).andExpect(jsonPath("$.replies").doesNotExist());
        mvc.perform(get(replies)).andExpect(status().isForbidden());
        mvc.perform(get(other + "/replies").session(session)).andExpect(status().isForbidden());
    }

    @Test
    void validatesAndReturnsRepliesWithoutScriptMarkup() throws Exception {
        String path = create(SIMPLE);
        String replies = path + "/replies";
        for (String body : List.of(REPLY.replace("冬冬", " "), REPLY.replace("冬冬", "a".repeat(49)),
                REPLY.replace("冬冬", "<script>"), REPLY.replace("我收到了", "<img onerror=alert(1)>"),
                REPLY.replace("我收到了", "a".repeat(201)))) {
            mvc.perform(send(replies, body)).andExpect(status().isBadRequest());
        }
        mvc.perform(send(replies, REPLY)).andExpect(status().isOk())
                .andExpect(jsonPath("$.authorName").value("冬冬"))
                .andExpect(jsonPath("$.createdAt").isString());
        mvc.perform(get(replies)).andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].content").value("我收到了，圣诞快乐！"));
        mvc.perform(get(path)).andExpect(jsonPath("$.replies[0].authorName").value("冬冬"));
    }

    @Test
    void timestampsUseTheConfiguredZoneRegardlessOfTheContainerClock() throws Exception {
        var before = LocalDateTime.now(TEST_ZONE).withNano(0);
        String path = create(SIMPLE);
        var reply = read(mvc.perform(send(path + "/replies", REPLY)).andExpect(status().isOk()));
        var created = jdbc.queryForObject("SELECT created_at FROM gifts WHERE short_code = ?",
                LocalDateTime.class, path.substring(path.length() - 6));
        var after = LocalDateTime.now(TEST_ZONE);
        assertThat(created).isBetween(before, after);
        assertThat(LocalDateTime.parse(reply.get("createdAt").asText())).isBetween(before, after);
        mvc.perform(get(path + "/replies")).andExpect(jsonPath("$[0].createdAt").value(reply.get("createdAt").asText()));
    }

    @Test
    void rejectsInvalidFieldsPhotoReferencesAndMissingGifts() throws Exception {
        for (String body : List.of("{", SIMPLE.replace("ice-ide-tree", "unknown"), SIMPLE.replace("小雪❄️", " "),
                SIMPLE.replace("}", ",\"message\":\"" + "a".repeat(501) + "\"}"),
                SIMPLE.replace("}", ",\"photos\":[\"/uploads/../app.yml\"]}"),
                SIMPLE.replace("}", ",\"photos\":[\"https://example.org/photo.jpg\"]}"),
                SIMPLE.replace("}", ",\"photos\":[\"1\",\"2\",\"3\",\"4\",\"5\",\"6\",\"7\"]}"))) {
            mvc.perform(send(GIFTS, body)).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value(400)).andExpect(jsonPath("$.message").isNotEmpty());
        }
        String missing = GIFTS + "/OOOOOO";
        mvc.perform(get(missing)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(404)).andExpect(jsonPath("$.message").isNotEmpty());
        mvc.perform(send(missing + "/unlock", "{\"passcode\":\"x\"}")).andExpect(status().isNotFound());
        mvc.perform(get(missing + "/replies")).andExpect(status().isNotFound());
        mvc.perform(send(missing + "/replies", REPLY)).andExpect(status().isNotFound());
    }

    @Test
    void limitsCreationAndRepliesSeparatelyByClientAddress() throws Exception {
        for (int i = 0; i < 15; i++) {
            mvc.perform(send(GIFTS, SIMPLE).with(r -> { r.setRemoteAddr("test-client"); return r; }))
                    .andExpect(status().isOk());
        }
        mvc.perform(send(GIFTS, SIMPLE).with(r -> { r.setRemoteAddr("test-client"); return r; }))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value(429));
        String replies = create(SIMPLE) + "/replies";
        for (int i = 0; i < 10; i++) {
            mvc.perform(send(replies, REPLY).with(r -> { r.setRemoteAddr("test-client"); return r; }))
                    .andExpect(status().isOk());
        }
        mvc.perform(send(replies, REPLY).with(r -> { r.setRemoteAddr("test-client"); return r; }))
                .andExpect(status().isTooManyRequests());
    }

    private ResultActions upload(String name, String type, byte[] bytes) throws Exception {
        return mvc.perform(multipart("/api/uploads/photo").file(new MockMultipartFile("file", name, type, bytes)));
    }

    private static byte[] image(String format) throws Exception {
        var output = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2560, 1440, BufferedImage.TYPE_INT_RGB), format, output);
        return output.toByteArray();
    }

    private BufferedImage downloaded(String url) throws Exception {
        var result = mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG))
                .andExpect(header().string("Cache-Control", "max-age=2592000, public"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff")).andReturn();
        return ImageIO.read(new ByteArrayInputStream(result.getResponse().getContentAsByteArray()));
    }

    @ParameterizedTest
    @ValueSource(strings = {"galaxy-photo-tree", "rose-crystal-tree"})
    void uploadsResizesAndPersistsPhotoReferences(String template) throws Exception {
        String url = read(upload("冬日.PNG", "image/png", image("png")).andExpect(status().isOk())
                .andExpect(jsonPath("$.url", matchesPattern("/uploads/[a-f0-9-]{36}\\.jpg")))).get("url").asText();
        BufferedImage photo = downloaded(url);
        assertThat(photo.getWidth()).isEqualTo(1280);
        assertThat(photo.getHeight()).isEqualTo(720);
        String path = create(SIMPLE.replace("ice-ide-tree", template)
                .replace("}", ",\"photos\":[\"" + url + "\"]}"));
        mvc.perform(get(path)).andExpect(jsonPath("$.photos[0]").value(url));
    }

    @Test
    void readsWebpAndRotatesPhoneJpegsBeforeRemovingExif() throws Exception {
        // Synthetic 32x32 blue WebP frame.
        byte[] webp = Base64.getDecoder().decode(
                "UklGRkoAAABXRUJQVlA4ID4AAAAQAwCdASogACAAPpFCnEolo6KhqAgAsBIJZQDMHBapagAA/vVYv/+5wP/9nA//2cD+Ov9eqWuTjgLLeAAAAA==");
        String url = read(upload("blue.webp", "image/webp", webp).andExpect(status().isOk())).get("url").asText();
        assertThat(downloaded(url).getWidth()).isEqualTo(32);

        byte[] jpg = image("jpg");
        var rotated = new ByteArrayOutputStream();
        rotated.write(jpg, 0, 2);
        rotated.write(HexFormat.of().parseHex(
                "ffe1002245786966000049492a0008000000010012010300010000000600000000000000"));
        rotated.write(jpg, 2, jpg.length - 2);
        url = read(upload("portrait.jpeg", "image/jpeg", rotated.toByteArray()).andExpect(status().isOk()))
                .get("url").asText();
        BufferedImage portrait = downloaded(url);
        assertThat(portrait.getWidth()).isEqualTo(720);
        assertThat(portrait.getHeight()).isEqualTo(1280);
    }

    @Test
    void rejectsWrongMimeExtensionBytesSizeAndPathTraversal() throws Exception {
        byte[] png = image("png");
        upload("tree.png", "image/jpeg", png).andExpect(status().isBadRequest());
        upload("tree.jpg", "image/jpeg", png).andExpect(status().isBadRequest());
        upload("tree.txt", "image/png", png).andExpect(status().isBadRequest());
        upload("tree.jpg", "image/jpeg", new byte[]{1, 2, 3}).andExpect(status().isBadRequest());
        upload("tree.png", "image/png", new byte[5 * 1024 * 1024 + 1]).andExpect(status().isPayloadTooLarge());
        upload("../tree.png", "image/png", png).andExpect(status().isBadRequest());
        upload("..\\tree.png", "image/png", png).andExpect(status().isBadRequest());
        for (String path : List.of("/uploads/../../application.yml", "/uploads/nested/test.jpg",
                "/uploads/%2e%2e%2fapplication.yml", "/uploads/..%5Ctest.jpg", "/uploads/tree.jpg")) {
            mvc.perform(get(path)).andExpect(status().is4xxClientError());
        }
    }
}
