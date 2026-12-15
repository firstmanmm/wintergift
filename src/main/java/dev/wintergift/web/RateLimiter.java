package dev.wintergift.web;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class RateLimiter {
    public enum Action {
        CREATE(15), REPLY(10), UPLOAD(30), UNLOCK(15);

        final int limit;

        Action(int limit) {
            this.limit = limit;
        }
    }

    private record Key(Action action, String ip) {}

    private static final long MINUTE = Duration.ofMinutes(1).toNanos();
    private static final int MAX_KEYS = 50_000;
    private final Map<Key, ArrayDeque<Long>> windows = new HashMap<>();
    private long lastSweep = System.nanoTime();

    public synchronized void check(Action action, String ip) {
        long now = System.nanoTime();
        if (now - lastSweep >= MINUTE) {
            windows.values().removeIf(queue -> now - queue.getLast() >= MINUTE);
            lastSweep = now;
        }
        var key = new Key(action, ip);
        if (!windows.containsKey(key) && windows.size() >= MAX_KEYS) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "服务繁忙，请稍后重试");
        }
        var queue = windows.computeIfAbsent(key, ignored -> new ArrayDeque<>());
        while (!queue.isEmpty() && now - queue.getFirst() >= MINUTE) {
            queue.removeFirst();
        }
        if (queue.size() >= action.limit) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "操作太频繁，请稍后再试");
        }
        queue.addLast(now);
    }
}
