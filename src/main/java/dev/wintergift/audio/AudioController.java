package dev.wintergift.audio;

import java.io.IOException;
import java.util.List;
import java.util.Locale;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AudioController {
    private final AudioCatalog catalog;

    AudioController(AudioCatalog catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/api/audio/tracks")
    ResponseEntity<List<AudioCatalog.Track>> tracks() throws IOException {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(catalog.tracks());
    }

    @GetMapping("/audio/{filename}")
    ResponseEntity<AudioCatalog.AudioFile> serve(@PathVariable String filename) {
        var audio = catalog.file(filename);
        String mime = switch (filename.substring(filename.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "mp3" -> "audio/mpeg";
            case "ogg" -> "audio/ogg";
            case "m4a" -> "audio/mp4";
            default -> throw new IllegalStateException("Unsupported audio format");
        };
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noCache().cachePublic())
                .eTag(audio.etag())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(MediaType.parseMediaType(mime))
                .body(audio);
    }
}
