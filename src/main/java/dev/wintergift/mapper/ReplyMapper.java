package dev.wintergift.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import dev.wintergift.gift.GiftReply;
import java.util.List;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface ReplyMapper extends BaseMapper<GiftReply> {
    @Select("SELECT * FROM gift_replies WHERE gift_code = #{code} ORDER BY id")
    List<GiftReply> findAll(@Param("code") String code);
}
