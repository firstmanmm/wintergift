package dev.wintergift.gift;

import static dev.wintergift.gift.GiftApi.*;

import dev.wintergift.web.RateLimiter;
import dev.wintergift.web.RateLimiter.Action;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/gifts")
class GiftController {
    private static final String UNLOCKED = "unlocked.";
    private final GiftService gifts;
    private final RateLimiter limiter;

    GiftController(GiftService gifts, RateLimiter limiter) {
        this.gifts = gifts;
        this.limiter = limiter;
    }

    @ModelAttribute
    void preventCaching(HttpServletResponse response) {
        response.setHeader("Cache-Control", "no-store");
    }

    @PostMapping
    Created create(@Valid @RequestBody Create input, HttpServletRequest request) {
        limiter.check(Action.CREATE, request.getRemoteAddr());
        return gifts.create(input);
    }

    @GetMapping("/{code}")
    View visit(@PathVariable String code) {
        return gifts.visit(code);
    }

    @PostMapping("/{code}/unlock")
    Open unlock(@PathVariable String code, @Valid @RequestBody Unlock input, HttpServletRequest request) {
        limiter.check(Action.UNLOCK, request.getRemoteAddr());
        Open result = gifts.unlock(code, input.passcode());
        request.getSession().setAttribute(UNLOCKED + code, true);
        return result;
    }

    private static boolean unlocked(HttpServletRequest request, String code) {
        var session = request.getSession(false);
        return session != null && Boolean.TRUE.equals(session.getAttribute(UNLOCKED + code));
    }

    @GetMapping("/{code}/replies")
    List<Reply> replies(@PathVariable String code, HttpServletRequest request) {
        return gifts.replies(code, unlocked(request, code));
    }

    @PostMapping("/{code}/replies")
    Reply reply(@PathVariable String code, @Valid @RequestBody ReplyInput input, HttpServletRequest request) {
        limiter.check(Action.REPLY, request.getRemoteAddr());
        return gifts.reply(code, unlocked(request, code), input);
    }
}
