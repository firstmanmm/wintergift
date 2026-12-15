package dev.wintergift.photo;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class PhotoStore {
    private static final long SIZE_LIMIT = 5L * 1024 * 1024;
    private static final String PREFIX = "/uploads/";
    private static final Pattern URL = Pattern.compile(
            PREFIX + "[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\\.jpg");
    private final Path directory;

    PhotoStore(@Value("${app.upload-dir}") Path directory) throws IOException {
        Files.createDirectories(directory);
        this.directory = directory.toRealPath();
    }

    String store(MultipartFile file) throws IOException {
        String format = checkFile(file);
        BufferedImage photo;
        try (var stream = file.getInputStream()) {
            photo = PhotoDecoder.decode(stream, format);
        } catch (IOException | RuntimeException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请上传有效的 JPG、PNG 或 WebP 照片");
        }
        String name = UUID.randomUUID() + ".jpg";
        try (var output = Files.newOutputStream(directory.resolve(name), StandardOpenOption.CREATE_NEW)) {
            ImageIO.write(photo, "jpg", output);
        }
        return PREFIX + name;
    }

    private static String checkFile(MultipartFile file) {
        if (file.getSize() > SIZE_LIMIT) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "单张照片大小不能超过 5MB");
        }
        String name = file.getOriginalFilename();
        if (file.isEmpty() || name == null || name.contains("..") || name.contains("/") || name.contains("\\")
                || name.lastIndexOf('.') <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "照片或文件名无效");
        }
        var format = switch (name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "jpeg", "jpg" -> "jpeg";
            case "png" -> "png";
            case "webp" -> "webp";
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "仅支持 JPG、PNG 或 WebP");
        };
        if (!("image/" + format).equalsIgnoreCase(file.getContentType())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "文件类型与扩展名不符");
        }
        return format;
    }

    public void validateReference(String url) {
        if (resolve(url) == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "照片地址无效，请重新上传");
        }
    }

    Path resolve(String url) {
        if (!URL.matcher(url).matches()) {
            return null;
        }
        Path file = directory.resolve(url.substring(PREFIX.length()));
        return Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS) ? file : null;
    }
}
