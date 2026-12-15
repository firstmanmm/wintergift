package dev.wintergift.photo;

import dev.wintergift.web.RateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.time.Duration;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
class PhotoController {
    private final PhotoStore store;
    private final RateLimiter limiter;

    PhotoController(PhotoStore store, RateLimiter limiter) {
        this.store = store;
        this.limiter = limiter;
    }

    record Upload(String url) {}

    @PostMapping(value = "/api/uploads/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    Upload upload(@RequestParam("file") MultipartFile file, HttpServletRequest request) throws IOException {
        limiter.check(RateLimiter.Action.UPLOAD, request.getRemoteAddr());
        return new Upload(store.store(file));
    }

    @GetMapping("/uploads/{*path}")
    ResponseEntity<FileSystemResource> get(HttpServletRequest request) {
        var path = store.resolve(request.getRequestURI().substring(request.getContextPath().length()));
        if (path == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "照片不存在");
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.IMAGE_JPEG)
                .body(new FileSystemResource(path));
    }
}
