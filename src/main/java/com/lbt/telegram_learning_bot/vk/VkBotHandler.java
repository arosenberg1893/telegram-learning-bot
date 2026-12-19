package com.lbt.telegram_learning_bot.vk;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.bot.BotState;
import com.lbt.telegram_learning_bot.bot.UserContext;
import com.lbt.telegram_learning_bot.bot.handler.BaseHandler;
import com.lbt.telegram_learning_bot.bot.handler.KeyboardBuilder;
import com.lbt.telegram_learning_bot.bot.handler.LinkHandler;
import com.lbt.telegram_learning_bot.platform.BotButton;
import com.lbt.telegram_learning_bot.platform.BotKeyboard;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import com.lbt.telegram_learning_bot.service.cloud.CloudStorageFacade;
import com.lbt.telegram_learning_bot.util.CallbackData;
import com.lbt.telegram_learning_bot.util.PortalUrlResolver;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.Map;

import static com.lbt.telegram_learning_bot.util.Constants.*;

/**
 * Обработчик событий ВКонтакте (режим авторизации, привязки TG ⇄ VK и оперативных уведомлений админам).
 * Обучение, курсы, тесты, статистика и администрирование выполняются на веб-портале.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "vk.bot.enabled", havingValue = "true")
public class VkBotHandler extends BaseHandler {

    private final VkMessageSender sender;
    private final RateLimiterService rateLimiterService;
    private final LinkHandler linkHandler;
    private final UserLockService userLockService;

    @Value("${message.max-length:2000}")
    private int maxMessageLength;

    @Value("${app.portal-url:}")
    private String portalUrl = "";

    @Value("${render.external-url:}")
    private String renderExternalUrl = "";

    @Value("${render.external-hostname:}")
    private String renderExternalHostname = "";

    private String getEffectivePortalUrl() {
        return PortalUrlResolver.resolve(portalUrl, renderExternalUrl, renderExternalHostname);
    }

    public VkBotHandler(VkMessageSender sender,
                        UserSessionService sessionService,
                        NavigationService navigationService,
                        RateLimiterService rateLimiterService,
                        LinkHandler linkHandler,
                        PdfExportService pdfExportService,
                        KeyboardBuilder keyboardBuilder,
                        AdminUserRepository adminUserRepository,
                        UserSettingsService userSettingsService,
                        QuestionRepository questionRepository,
                        AnswerOptionRepository answerOptionRepository,
                        UserProgressRepository userProgressRepository,
                        UserMistakeRepository userMistakeRepository,
                        UserTestResultRepository userTestResultRepository,
                        CourseRepository courseRepository,
                        SectionRepository sectionRepository,
                        TopicRepository topicRepository,
                        BlockRepository blockRepository,
                        BlockImageRepository blockImageRepository,
                        QuestionImageRepository questionImageRepository,
                        ObjectMapper objectMapper,
                        CourseImportService courseImportService,
                        ZipCourseImportService zipCourseImportService,
                        UserProgressCleanupService progressCleanupService,
                        UserStudyTimeRepository userStudyTimeRepository,
                        VkHttpClient vkHttpClient,
                        UserLockService userLockService,
                        MaterialPdfGenerator materialPdfGenerator,
                        CloudStorageFacade cloudStorageFacade,
                        MaintenanceModeService maintenanceModeService,
                        BackupService backupService,
                        ImageStorageService imageStorageService) {
        super(sender, sessionService, navigationService, adminUserRepository,
                userSettingsService, maintenanceModeService);
        this.sender = sender;
        this.rateLimiterService = rateLimiterService;
        this.linkHandler = linkHandler;
        this.userLockService = userLockService;
    }

    @Override
    protected void sendMainMenu(Long userId, Integer messageId) {
        if (isMaintenanceBlocked(userId)) {
            sendMaintenanceMessage(getEffectiveUserId(userId));
            return;
        }
        String text = buildAuthWelcomeText();
        BotKeyboard keyboard = buildAuthMenuKeyboard();
        if (messageId != null) {
            editMessage(userId, messageId, text, keyboard);
        } else {
            sendMessage(userId, text, keyboard);
        }
    }

    public void handleMessage(long internalUserId, long vkUserId, String text, Integer messageId) {
        synchronized (userLockService.getLock(internalUserId)) {
            updatePlatformUserId(internalUserId, vkUserId);
            if (!rateLimiterService.isAllowed(internalUserId)) {
                sender.sendText(vkUserId, TOO_MANY_REQUEST);
                return;
            }
            if (text == null) return;
            if (text.length() > maxMessageLength) {
                sender.sendText(vkUserId, "⚠️ Сообщение слишком длинное. Пожалуйста, сократите до "
                        + maxMessageLength + " символов.");
                return;
            }
            String trimmed = text.trim();

            if (trimmed.startsWith("/start") || trimmed.equalsIgnoreCase("начать")) {
                UserContext context = sessionService.getCurrentContext(internalUserId);
                if (context.getUserName() == null) context.setUserName("Пользователь");
                sessionService.updateSessionContext(internalUserId, context);
                sendMainMenu(internalUserId, null);
                sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
                return;
            }

            if (trimmed.equals("/web")) {
                sendWebLoginCode(internalUserId, vkUserId, null);
                sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
                return;
            }

            if (trimmed.startsWith("/link")) {
                String[] parts = trimmed.split("\\s+", 2);
                if (parts.length == 2 && !parts[1].isBlank()) {
                    linkHandler.applyCode(internalUserId, parts[1], Platform.VK, vkUserId, sender);
                } else {
                    linkHandler.generateCode(internalUserId, Platform.VK, vkUserId, sender);
                }
                sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
                return;
            }

            if (sessionService.getCurrentState(internalUserId) == BotState.AWAITING_LINK_CODE) {
                linkHandler.applyCode(internalUserId, trimmed, Platform.VK, vkUserId, sender);
                sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
                return;
            }

            sendMainMenu(internalUserId, null);
            sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
        }
    }

    public void handleDocument(long internalUserId, long vkUserId, Map<String, Object> fileRef,
                               Integer messageId) {
        synchronized (userLockService.getLock(internalUserId)) {
            updatePlatformUserId(internalUserId, vkUserId);
            if (!rateLimiterService.isAllowed(internalUserId)) {
                sender.sendText(vkUserId, TOO_MANY_REQUEST);
                return;
            }
            sendWebOnlyNotice(internalUserId, null);
            if (messageId != null) {
                sender.deleteMessage(vkUserId, messageId);
            }
        }
    }

    public void handleCallback(long internalUserId, long vkUserId, String payload,
                               Integer messageId, String eventId) {
        log.info("VK callback received: internalUserId={}, payload={}", internalUserId, payload);
        synchronized (userLockService.getLock(internalUserId)) {
            updatePlatformUserId(internalUserId, vkUserId);
            if (!rateLimiterService.isAllowed(internalUserId)) {
                sender.sendText(vkUserId, TOO_MANY_REQUEST);
                return;
            }

            CallbackData cb = CallbackData.parse(payload);
            switch (cb.action()) {
                case CALLBACK_MAIN_MENU, CALLBACK_BACK -> {
                    sendMainMenu(internalUserId, messageId);
                    sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
                }
                case CALLBACK_WEB_LOGIN_CODE -> {
                    sendWebLoginCode(internalUserId, vkUserId, messageId);
                    sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
                }
                case CALLBACK_LINK_GENERATE ->
                        linkHandler.generateCode(internalUserId, Platform.VK, vkUserId, sender);
                case CALLBACK_LINK_KEEP_TELEGRAM, CALLBACK_LINK_RESOLVE_KEEP_THIS ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.resolveConflictKeepTelegram(internalUserId, code, Platform.VK, vkUserId, sender));
                case CALLBACK_LINK_KEEP_VK, CALLBACK_LINK_RESOLVE_KEEP_OTHER ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.resolveConflictKeepVk(internalUserId, code, Platform.VK, vkUserId, sender));
                case CALLBACK_LINK_MERGE ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.resolveConflictMerge(internalUserId, code, Platform.VK, vkUserId, sender));
                case CALLBACK_LINK_MERGE_SETTINGS_TG ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.finalizeMergeWithTelegramSettings(internalUserId, code, Platform.VK, vkUserId, sender));
                case CALLBACK_LINK_MERGE_SETTINGS_VK ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.finalizeMergeWithVkSettings(internalUserId, code, Platform.VK, vkUserId, sender));
                default -> {
                    sendWebOnlyNotice(internalUserId, messageId);
                    sessionService.updateSessionState(internalUserId, BotState.MAIN_MENU);
                }
            }
        }
    }

    private void sendWebLoginCode(long internalUserId, long vkUserId, Integer messageId) {
        if (isMaintenanceBlocked(internalUserId)) {
            sendMaintenanceMessage(getEffectiveUserId(internalUserId));
            return;
        }
        String code = linkHandler.generateWebLoginCode(internalUserId, Platform.VK);
        StringBuilder msg = new StringBuilder("🌐 Ваш код для входа на веб-портал: ")
                .append(code)
                .append("\n\nДействителен 15 минут. Введите его на странице входа");
        String effectivePortalUrl = getEffectivePortalUrl();
        if (!effectivePortalUrl.isEmpty()) {
            msg.append(": ").append(effectivePortalUrl);
        } else {
            msg.append(".");
        }
        BotKeyboard keyboard = new BotKeyboard()
                .addRow(BotButton.callback("🔄 Новый код", CALLBACK_WEB_LOGIN_CODE))
                .addRow(BotButton.callback("🏠 Меню", CALLBACK_MAIN_MENU));
        if (messageId != null) {
            editMessage(internalUserId, messageId, msg.toString(), keyboard);
        } else {
            sendMessage(internalUserId, msg.toString(), keyboard);
        }
    }

    private void sendWebOnlyNotice(long internalUserId, Integer messageId) {
        if (isMaintenanceBlocked(internalUserId)) {
            sendMaintenanceMessage(getEffectiveUserId(internalUserId));
            return;
        }
        StringBuilder msg = new StringBuilder(
                "🌐 Прохождение курсов, тесты, загрузка материалов и управление БД теперь доступны только на веб-портале.\n\n"
                        + "В боте ВКонтакте доступны получение кода для входа (/web) и привязка аккаунтов TG ⇄ VK (/link).");
        String effectivePortalUrl = getEffectivePortalUrl();
        if (!effectivePortalUrl.isEmpty()) {
            msg.append("\n\nСайт портала: ").append(effectivePortalUrl);
        }
        BotKeyboard keyboard = buildAuthMenuKeyboard();
        if (messageId != null) {
            editMessage(internalUserId, messageId, msg.toString(), keyboard);
        } else {
            sendMessage(internalUserId, msg.toString(), keyboard);
        }
    }

    private String buildAuthWelcomeText() {
        StringBuilder sb = new StringBuilder(
                "👋 Добро пожаловать!\n\n"
                        + "Обучение, курсы, тесты, статистика и экспорт PDF проходят на веб-портале.");
        String effectivePortalUrl = getEffectivePortalUrl();
        if (!effectivePortalUrl.isEmpty()) {
            sb.append("\n\n🌐 Сайт портала: ").append(effectivePortalUrl);
        }
        sb.append("\n\nДоступные команды бота:\n"
                + "• /web — получить одноразовый код для входа на сайт\n"
                + "• /link — связать аккаунты Telegram и ВКонтакте");
        return sb.toString();
    }

    private BotKeyboard buildAuthMenuKeyboard() {
        return new BotKeyboard()
                .addRow(BotButton.callback("🔑 Получить код для входа", CALLBACK_WEB_LOGIN_CODE))
                .addRow(BotButton.callback("🔗 Привязать TG ⇄ VK", CALLBACK_LINK_GENERATE));
    }

    private void updatePlatformUserId(long internalUserId, long vkUserId) {
        UserContext ctx = sessionService.getCurrentContext(internalUserId);
        ctx.setCurrentPlatformUserId(vkUserId);
        sessionService.updateSessionContext(internalUserId, ctx);
    }
}
