package dev.wintergift;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@MapperScan("dev.wintergift.mapper")
public class WinterGiftApplication {
    public static void main(String[] args) {
        SpringApplication.run(WinterGiftApplication.class, args);
    }
}
