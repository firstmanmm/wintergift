package dev.wintergift.gift;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("gifts")
public class Gift {
    @TableId(type = IdType.AUTO)
    Long id;
    String shortCode;
    String templateId;
    String recipientName;
    String senderName;
    String message;
    String passcodeHash;
    String passcodeHint;
    String configJson;
    String photosJson;
    Long viewCount;
    LocalDateTime createdAt;
}
