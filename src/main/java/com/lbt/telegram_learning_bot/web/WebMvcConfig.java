package com.lbt.telegram_learning_bot.web;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

@Configuration
@RequiredArgsConstructor
public class WebMvcConfig implements WebMvcConfigurer {

    private final WebAuthInterceptor webAuthInterceptor;

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(webAuthInterceptor).addPathPatterns("/api/**");
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("file:./dist/", "classpath:/static/")
                .resourceChain(true)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String resourcePath, Resource location) throws IOException {
                        if (resourcePath.startsWith("api/")) {
                            return null;
                        }
                        if (!resourcePath.isEmpty() && !"/".equals(resourcePath)) {
                            Resource requested = location.createRelative(resourcePath);
                            if (requested.exists() && requested.isReadable() && requested.isFile()) {
                                return requested;
                            }
                        }
                        Path distIndex = Path.of("./dist/index.html");
                        if (Files.exists(distIndex)) {
                            return new FileSystemResource(distIndex);
                        }
                        ClassPathResource staticIndex = new ClassPathResource("/static/index.html");
                        return staticIndex.exists() ? staticIndex : null;
                    }
                });
    }
}
