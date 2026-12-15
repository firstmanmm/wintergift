package dev.wintergift.audio;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriUtils;

@Service
public class AudioCatalog {
    record Track(String id, String name, String url) {}

    private static final List<Track> BUILT_INS = List.of(
            new Track("builtin:silent-night", "平安夜", null),
            new Track("builtin:we-wish", "We Wish You a Merry Christmas", null),
            new Track("builtin:carol-bells", "钟声颂歌", null),
            new Track("builtin:auld-lang-syne", "友谊地久天长", null),
            new Track("builtin:starlight-waltz", "星空圆舞曲", null));
    private static final Pattern FILENAME = Pattern.compile(
            "(?i)(?!\\.)(?!.*\\.\\.)[^/\\\\:\\p{Cntrl}]{1,251}\\.(mp3|ogg|m4a)");
    private final Path directory;

    AudioCatalog(@Value("${app.audio-dir}") Path directory) {
        this.directory = directory.toAbsolutePath().normalize();
    }

    List<Track> tracks() throws IOException {
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS) || !Files.isReadable(directory)) {
            return BUILT_INS;
        }
        List<Track> result = new ArrayList<>(BUILT_INS);
        try (var entries = Files.list(directory)) {
            entries.filter(this::playable)
                    .map(path -> path.getFileName().toString())
                    .sorted(String.CASE_INSENSITIVE_ORDER.thenComparing(String::compareTo))
                    .forEach(name -> result.add(new Track("file:" + name, name.substring(0, name.lastIndexOf('.')),
                            "/audio/" + UriUtils.encode(name, StandardCharsets.UTF_8))));
        }
        return result;
    }

    private boolean playable(Path path) {
        return FILENAME.matcher(path.getFileName().toString()).matches()
                && Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) && Files.isReadable(path);
    }

    private Path resolve(String name) {
        if (!FILENAME.matcher(name).matches() || !Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) {
            return null;
        }
        try {
            var path = directory.resolve(name);
            return directory.equals(path.getParent()) && playable(path) ? path : null;
        } catch (InvalidPathException e) {
            return null;
        }
    }

    // Validate on creation only. If a file disappears, old gifts can still be read.
    public void validateSelection(String id) {
        if (id == null || BUILT_INS.stream().anyMatch(track -> track.id().equals(id))) return;
        if (id.startsWith("file:") && resolve(id.substring(5)) != null) return;
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "曲目不可用，请重新选择");
    }

    AudioFile file(String name) {
        var path = resolve(name);
        if (path != null) {
            try {
                var attrs = Files.readAttributes(path, BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS);
                if (attrs.isRegularFile()) return new AudioFile(path, attrs);
            } catch (IOException ignored) {
                // The operator may have removed a track since the last scan.
            }
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "曲目不存在");
    }

    // Spring MVC streams this resource, including byte ranges. Avoid following a
    // symlink if a track is replaced between the metadata check and opening it.
    static final class AudioFile extends FileSystemResource {
        private final BasicFileAttributes attributes;

        AudioFile(Path path, BasicFileAttributes attributes) {
            super(path);
            this.attributes = attributes;
        }

        @Override
        public InputStream getInputStream() throws IOException {
            return Files.newInputStream(getFile().toPath(), LinkOption.NOFOLLOW_LINKS);
        }

        @Override
        public long contentLength() {
            return attributes.size();
        }

        String etag() {
            return "W/\"" + attributes.lastModifiedTime() + "-" + attributes.size() + "-"
                    + Integer.toHexString(Objects.hashCode(attributes.fileKey())) + "\"";
        }
    }
}
