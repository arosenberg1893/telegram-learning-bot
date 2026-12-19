package com.lbt.telegram_learning_bot.util;

/**
 * Определяет публичный URL веб-портала:
 * 1) явный APP_PORTAL_URL (например, свой домен),
 * 2) автоматически передаваемый Render RENDER_EXTERNAL_URL,
 * 3) резервный RENDER_EXTERNAL_HOSTNAME с префиксом https://.
 */
public final class PortalUrlResolver {

    private PortalUrlResolver() {
    }

    public static String resolve(String appPortalUrl, String renderExternalUrl, String renderExternalHostname) {
        String explicit = clean(appPortalUrl);
        if (explicit != null) {
            return explicit;
        }
        String externalUrl = clean(renderExternalUrl);
        if (externalUrl != null) {
            return externalUrl;
        }
        String hostname = clean(renderExternalHostname);
        if (hostname != null) {
            if (hostname.startsWith("http://") || hostname.startsWith("https://")) {
                return hostname;
            }
            return "https://" + hostname;
        }
        return "";
    }

    private static String clean(String raw) {
        if (raw == null) {
            return null;
        }
        String value = raw.trim();
        while (value.endsWith("/")) {
            value = value.substring(0, value.length() - 1).trim();
        }
        return value.isEmpty() ? null : value;
    }
}
