package dev.wintergift.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Controller
class GiftPage implements WebMvcConfigurer {
    // The import map uses this alternate URL scope when the external CDN is unavailable.
    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/local-templates/**").addResourceLocations("classpath:/static/templates/");
    }

    @GetMapping("/g/{code}")
    String giftPage() {
        return "forward:/gift.html";
    }
}
