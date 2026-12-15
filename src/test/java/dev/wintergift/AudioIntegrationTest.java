package dev.wintergift;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AudioIntegrationTest {
    @TempDir static Path sandbox;

    @DynamicPropertySource
    static void directories(DynamicPropertyRegistry properties) {
        properties.add("app.upload-dir", () -> sandbox.resolve("photos").toString());
        properties.add("app.audio-dir", () -> sandbox.resolve("tracks").toString());
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    private JsonNode tracks() throws Exception {
        var response = mvc.perform(get("/api/audio/tracks")).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse();
        return json.readTree(response.getContentAsByteArray());
    }

    private ResultActions create(String track) throws Exception {
        var body = Map.of("templateId", "newyear-fireworks", "recipientName", "小雪",
                "config", Map.of("bgmEnabled", false, "musicTrack", track));
        return mvc.perform(post("/api/gifts").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(body)));
    }

    private String code(String track) throws Exception {
        var bytes = create(track).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        return json.readTree(bytes).get("shortCode").asText();
    }

    @Test
    void listsBuiltinTracksInOrderAndPersistsASelectionIndependentlyOfBgm() throws Exception {
        var tracks = tracks();
        var ids = List.of("silent-night", "we-wish", "carol-bells", "auld-lang-syne", "starlight-waltz");
        var names = List.of("平安夜", "We Wish You a Merry Christmas", "钟声颂歌", "友谊地久天长", "星空圆舞曲");
        for (int i = 0; i < ids.size(); i++) {
            assertThat(tracks.get(i).get("id").asText()).isEqualTo("builtin:" + ids.get(i));
            assertThat(tracks.get(i).get("name").asText()).isEqualTo(names.get(i));
            assertThat(tracks.get(i).get("url").isNull()).isTrue();
        }
        var id = "builtin:auld-lang-syne";
        var code = code(id);
        var stored = jdbc.queryForObject("SELECT config_json FROM gifts WHERE short_code = ?", String.class, code);
        assertThat(json.readTree(stored).get("musicTrack").asText()).isEqualTo(id);
        mvc.perform(get("/api/gifts/" + code)).andExpect(status().isOk())
                .andExpect(jsonPath("$.config.musicTrack").value(id))
                .andExpect(jsonPath("$.config.bgmEnabled").value(false))
                .andExpect(jsonPath("$.config.accentTheme").value("fireworks"));
    }

    @Test
    void oldRecordsWithoutTrackStillLoad() throws Exception {
        String code = code("");
        jdbc.update("UPDATE gifts SET config_json = ? WHERE short_code = ?", "{\"bgmEnabled\":false}", code);
        mvc.perform(get("/api/gifts/" + code)).andExpect(status().isOk())
                .andExpect(jsonPath("$.config.musicTrack").doesNotExist())
                .andExpect(jsonPath("$.config.bgmEnabled").value(false));
        jdbc.update("UPDATE gifts SET config_json = NULL, photos_json = NULL WHERE short_code = ?", code);
        mvc.perform(get("/api/gifts/" + code)).andExpect(status().isOk())
                .andExpect(jsonPath("$.config.musicTrack").doesNotExist())
                .andExpect(jsonPath("$.config.bgmEnabled").value(true))
                .andExpect(jsonPath("$.photos").isEmpty());
    }

    @Test
    void rescansFilesSupportsRangesAndRevalidatesReplacedTracks() throws Exception {
        var directory = Files.createDirectories(sandbox.resolve("tracks"));
        String name = "平安夜 #1+.MP3";
        var song = Files.writeString(directory.resolve(name), "0123456789");
        Files.writeString(directory.resolve("B.ogg"), "ogg");
        Files.writeString(directory.resolve("a.M4a"), "m4a");
        var tracks = tracks();
        assertThat(tracks.size()).isEqualTo(8);
        assertThat(tracks.get(5).get("id").asText()).isEqualTo("file:a.M4a");
        assertThat(tracks.get(6).get("id").asText()).isEqualTo("file:B.ogg");
        var item = tracks.get(7);
        assertThat(item.get("id").asText()).isEqualTo("file:" + name);
        assertThat(item.get("name").asText()).isEqualTo("平安夜 #1+");
        URI url = URI.create(item.get("url").asText());
        assertThat(url.getPath()).isEqualTo("/audio/" + name);
        assertThat(url.toString()).contains("%20", "%23", "%2B").doesNotContain("平安夜");
        mvc.perform(get("/audio/a.M4a")).andExpect(content().contentType("audio/mp4"));
        mvc.perform(get("/audio/B.ogg")).andExpect(content().contentType("audio/ogg"));
        String etag = mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-cache, public"))
                .andExpect(header().string("Accept-Ranges", "bytes"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().exists("ETag"))
                .andExpect(content().contentType("audio/mpeg"))
                .andExpect(content().string("0123456789"))
                .andReturn().getResponse().getHeader("ETag");
        mvc.perform(get(url).header("If-None-Match", etag)).andExpect(status().isNotModified());
        mvc.perform(get(url).header("Range", "bytes=2-5")).andExpect(status().isPartialContent())
                .andExpect(header().string("Content-Range", "bytes 2-5/10"))
                .andExpect(header().string("Content-Length", "4"))
                .andExpect(content().string("2345"));
        mvc.perform(get(url).header("Range", "bytes=-2")).andExpect(status().isPartialContent())
                .andExpect(content().string("89"));
        mvc.perform(get(url).header("Range", "bytes=50-59")).andExpect(status().isRequestedRangeNotSatisfiable());

        var previous = Files.getLastModifiedTime(song);
        Files.writeString(song, "9876543210");
        Files.setLastModifiedTime(song, FileTime.fromMillis(previous.toMillis() + 2000));
        mvc.perform(get(url).header("If-None-Match", etag)).andExpect(status().isOk())
                .andExpect(content().string("9876543210"));
        String code = code("file:" + name);
        Files.delete(song);
        assertThat(tracks().size()).isEqualTo(7);
        mvc.perform(get(url)).andExpect(status().isNotFound());
        mvc.perform(get("/api/gifts/" + code)).andExpect(status().isOk())
                .andExpect(jsonPath("$.config.musicTrack").value("file:" + name));
    }

    @Test
    void onlyAllowsDirectRegularAudioFilesAndKnownIds() throws Exception {
        var directory = Files.createDirectories(sandbox.resolve("tracks"));
        Path outside = Files.writeString(sandbox.resolve("outside.mp3"), "private");
        Files.writeString(directory.resolve(".hidden.mp3"), "hidden");
        Files.writeString(directory.resolve("movie.mp4"), "movie");
        Files.writeString(Files.createDirectories(directory.resolve("folder")).resolve("inner.mp3"), "nested");
        try {
            Files.createSymbolicLink(directory.resolve("shortcut.mp3"), outside);
        } catch (UnsupportedOperationException | IOException ignored) {
            // Windows may disable symlink creation for non-administrators.
        }
        assertThat(tracks().toString()).doesNotContain("hidden", "movie", "inner", "shortcut", "outside");
        for (String path : List.of(".hidden.mp3", "movie.mp4", "folder/inner.mp3", "shortcut.mp3",
                "%2e%2e%2foutside.mp3", "..%5Coutside.mp3", "%252e%252e%252foutside.mp3")) {
            mvc.perform(get(URI.create("/audio/" + path))).andExpect(status().is4xxClientError());
        }
        for (String id : List.of("file:../outside.mp3", "file:..\\outside.mp3", "file:folder/inner.mp3",
                "file:shortcut.mp3", "file:missing.mp3", "builtin:unknown", "https://example.org/song.mp3")) {
            create(id).andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/audio/tracks")).andExpect(status().isMethodNotAllowed());
        mvc.perform(post("/audio/song.mp3")).andExpect(status().isMethodNotAllowed());
    }
}
