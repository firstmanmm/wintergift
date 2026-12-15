package dev.wintergift.gift;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("gift_replies")
public class GiftReply {
    @TableId(type = IdType.AUTO)
    Long id;
    String giftCode;
    String authorName;
    String content;
    LocalDateTime createdAt;
}
