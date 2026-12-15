package dev.wintergift.gift;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.List;

final class GiftApi {
    private GiftApi() {}

    record Config(
        Boolean showIdeCode,
        Boolean bgmEnabled,
        @Pattern(regexp = "[a-zA-Z0-9_-]{1,24}", message = "配色名称无效") String accentTheme,
        @Size(max = 260, message = "曲目编号过长") String musicTrack
    ) {
        static Config defaults(Config config, String templateId) {
            var theme = switch (templateId) {
                case "ice-ide-tree" -> "ice";
                case "galaxy-photo-tree" -> "gold";
                case "rose-crystal-tree" -> "rose";
                case "newyear-fireworks" -> "fireworks";
                case "winter-snowglobe" -> "globe";
                case "aurora-heart" -> "heart";
                default -> throw new IllegalArgumentException("未知礼物模板");
            };
            if (config == null) {
                return new Config(true, true, theme, null);
            }
            return new Config(!Boolean.FALSE.equals(config.showIdeCode), !Boolean.FALSE.equals(config.bgmEnabled),
                    config.accentTheme == null ? theme : config.accentTheme,
                    config.musicTrack == null || config.musicTrack.isBlank() ? null : config.musicTrack);
        }
    }

    record Create(
        @NotBlank(message = "请选择礼物模板")
        @Pattern(regexp = "ice-ide-tree|galaxy-photo-tree|rose-crystal-tree|newyear-fireworks|winter-snowglobe|aurora-heart",
                message = "请选择有效模板") String templateId,
        @NotBlank(message = "请填写收礼人昵称")
        @Size(max = 64, message = "收礼人昵称不能超过 64 字") String recipientName,
        @Size(max = 64, message = "落款不能超过 64 字") String senderName,
        @Size(max = 500, message = "祝福语不能超过 500 字") String message,
        @Size(max = 128, message = "暗号不能超过 128 字") String passcode,
        @Size(max = 120, message = "暗号提示不能超过 120 字") String passcodeHint,
        @Valid Config config,
        @Size(max = 6, message = "最多上传 6 张照片")
        List<@NotNull(message = "照片地址无效") String> photos
    ) {}

    record Created(String shortCode, String sharePath, String templateId) {}

    record Unlock(
        @NotBlank(message = "请输入解锁暗号")
        @Size(max = 128, message = "暗号不能超过 128 字") String passcode
    ) {}

    record ReplyInput(
        @NotBlank(message = "请填写回信人昵称")
        @Size(max = 48, message = "回信人昵称不能超过 48 字")
        @Pattern(regexp = "[^<>]*", message = "昵称不能包含尖括号") String authorName,
        @NotBlank(message = "请填写回信内容")
        @Size(max = 200, message = "回信内容不能超过 200 字")
        @Pattern(regexp = "[^<>]*", message = "回信不能包含尖括号") String content
    ) {}

    record Reply(String authorName, String content, LocalDateTime createdAt) {
        static Reply from(GiftReply row) {
            return new Reply(row.authorName, row.content, row.createdAt);
        }
    }

    sealed interface View permits Locked, Open {}

    record Locked(boolean locked, String shortCode, String templateId, String recipientName,
                  String passcodeHint, long viewCount) implements View {}

    record Open(boolean locked, String shortCode, String templateId, String recipientName, String senderName,
                String message, Config config, List<String> photos, long viewCount, List<Reply> replies)
            implements View {}
}
