package dev.wintergift.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import dev.wintergift.gift.Gift;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

public interface GiftMapper extends BaseMapper<Gift> {
    @Select("SELECT * FROM gifts WHERE short_code = #{code}")
    Gift find(@Param("code") String code);

    @Update("UPDATE gifts SET view_count = view_count + 1 WHERE short_code = #{code}")
    int incrementViews(@Param("code") String code);
}
