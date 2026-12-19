package com.lbt.telegram_learning_bot.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("PortalUrlResolver")
class PortalUrlResolverTest {

    @Test
    @DisplayName("prefers explicit APP_PORTAL_URL over Render variables and strips trailing slash")
    void prefersExplicitPortalUrl() {
        String resolved = PortalUrlResolver.resolve(
                " https://custom.example.com/// ",
                "https://telegram-learning-bot-4a75.onrender.com",
                "telegram-learning-bot-4a75.onrender.com"
        );
        assertThat(resolved).isEqualTo("https://custom.example.com");
    }

    @Test
    @DisplayName("falls back to RENDER_EXTERNAL_URL when APP_PORTAL_URL is null or blank")
    void fallsBackToRenderExternalUrl() {
        assertThat(PortalUrlResolver.resolve(
                "",
                "https://telegram-learning-bot-4a75.onrender.com/",
                "other.onrender.com"
        )).isEqualTo("https://telegram-learning-bot-4a75.onrender.com");

        assertThat(PortalUrlResolver.resolve(
                "   ",
                "https://new-service-name.onrender.com",
                null
        )).isEqualTo("https://new-service-name.onrender.com");
    }

    @Test
    @DisplayName("falls back to RENDER_EXTERNAL_HOSTNAME with https prefix when URL is absent")
    void fallsBackToRenderHostname() {
        assertThat(PortalUrlResolver.resolve(
                null,
                "",
                "telegram-learning-bot-4a75.onrender.com/"
        )).isEqualTo("https://telegram-learning-bot-4a75.onrender.com");

        assertThat(PortalUrlResolver.resolve(
                null,
                null,
                "https://already-prefixed.onrender.com/"
        )).isEqualTo("https://already-prefixed.onrender.com");
    }

    @Test
    @DisplayName("returns empty string when all sources are blank")
    void returnsEmptyWhenAllBlank() {
        assertThat(PortalUrlResolver.resolve(null, "", "   ")).isEmpty();
    }
}
