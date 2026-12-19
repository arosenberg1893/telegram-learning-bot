package com.lbt.telegram_learning_bot.telegram;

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
import com.pengrad.telegrambot.TelegramBot;
import com.pengrad.telegrambot.model.CallbackQuery;
import com.pengrad.telegrambot.model.Message;
import com.pengrad.telegrambot.model.Update;
import com.pengrad.telegrambot.request.AnswerCallbackQuery;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import static com.lbt.telegram_learning_bot.util.Constants.*;

/**
 * Обработчик Telegram-бота (режим авторизации, привязки TG ⇄ VK и оперативных уведомлений админам).
 * Обучение, курсы, тесты, статистика и администрирование выполняются на веб-портале.
 */
@Slf4j
@Component
public class TelegramBotHandler extends BaseHandler {

    private final AccountLinkService accountLinkService;
    private final LinkHandler linkHandler;
    private final RateLimiterService rateLimiterService;
    private final TelegramBot telegramBot;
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

    @PostConstruct
    public void init() {
        String effectiveUrl = getEffectivePortalUrl();
        log.info("TelegramBotHandler (auth & linking mode) initialized, portalUrl={}",
                effectiveUrl.isEmpty() ? "<not set>" : effectiveUrl);
    }

    public TelegramBotHandler(TelegramBot telegramBot,
                              TelegramMessageSender telegramMessageSender,
                              UserSessionService sessionService,
                              NavigationService navigationService,
                              AdminUserRepository adminUserRepository,
                              UserSettingsService userSettingsService,
                              PdfExportService pdfExportService,
                              RateLimiterService rateLimiterService,
                              AccountLinkService accountLinkService,
                              LinkHandler linkHandler,
                              KeyboardBuilder keyboardBuilder,
                              QuestionRepository questionRepository,
                              AnswerOptionRepository answerOptionRepository,
                              UserProgressRepository userProgressRepository,
                              UserMistakeRepository userMistakeRepository,
                              UserTestResultRepository userTestResultRepository,
                              CourseImportService courseImportService,
                              ZipCourseImportService zipCourseImportService,
                              CourseRepository courseRepository,
                              SectionRepository sectionRepository,
                              TopicRepository topicRepository,
                              BlockRepository blockRepository,
                              BlockImageRepository blockImageRepository,
                              QuestionImageRepository questionImageRepository,
                              ObjectMapper objectMapper,
                              UserProgressCleanupService progressCleanupService,
                              UserStudyTimeRepository userStudyTimeRepository,
                              UserLockService userLockService,
                              MaterialPdfGenerator materialPdfGenerator,
                              CloudStorageFacade cloudStorageFacade,
                              MaintenanceModeService maintenanceModeService,
                              BackupService backupService,
                              ImageStorageService imageStorageService) {
        super(telegramMessageSender, sessionService, navigationService,
                adminUserRepository, userSettingsService, maintenanceModeService);
        this.telegramBot = telegramBot;
        this.rateLimiterService = rateLimiterService;
        this.accountLinkService = accountLinkService;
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

    public void handle(Update update) {
        if (update.message() != null) {
            handleMessage(update.message());
        } else if (update.callbackQuery() != null) {
            handleCallback(update.callbackQuery());
        }
    }

    private void updatePlatformUserId(Long internalUserId, Long telegramUserId) {
        UserContext ctx = sessionService.getCurrentContext(internalUserId);
        if (!telegramUserId.equals(ctx.getCurrentPlatformUserId())) {
            ctx.setCurrentPlatformUserId(telegramUserId);
            sessionService.updateSessionContext(internalUserId, ctx);
        }
    }

    private void handleMessage(Message message) {
        if (message.from() == null) return;
        Long externalUserId = message.from().id();
        Long userId = accountLinkService.resolveInternalUserId(Platform.TELEGRAM, externalUserId);
        synchronized (userLockService.getLock(userId)) {
            updatePlatformUserId(userId, externalUserId);
            if (!rateLimiterService.isAllowed(userId)) {
                sendMessage(userId, TOO_MANY_REQUEST);
                return;
            }

            String text = message.text();
            String firstName = message.from().firstName();

            if (text != null && text.length() > maxMessageLength) {
                sendMessage(userId, "⚠️ Сообщение слишком длинное. Пожалуйста, сократите до " + maxMessageLength + " символов.");
                return;
            }

            if (message.document() != null || (message.photo() != null && message.photo().length > 0)) {
                sendWebOnlyNotice(userId, null);
                sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                return;
            }
            if (text == null) return;

            String trimmed = text.trim();

            if (trimmed.equals("/start")) {
                UserContext context = sessionService.getCurrentContext(userId);
                context.setUserName(firstName);
                sessionService.updateSessionContext(userId, context);
                sendMainMenu(userId, null);
                sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                return;
            }

            if (trimmed.equals("/web")) {
                sendWebLoginCode(userId, null);
                sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                return;
            }

            if (trimmed.startsWith("/link")) {
                String[] parts = trimmed.split("\\s+", 2);
                if (parts.length == 2 && !parts[1].isBlank()) {
                    linkHandler.applyCode(userId, parts[1], Platform.TELEGRAM, externalUserId, messageSender);
                } else {
                    linkHandler.generateCode(userId, Platform.TELEGRAM, externalUserId, messageSender);
                }
                sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                return;
            }

            if (sessionService.getCurrentState(userId) == BotState.AWAITING_LINK_CODE) {
                linkHandler.applyCode(userId, trimmed, Platform.TELEGRAM, externalUserId, messageSender);
                sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                return;
            }

            sendMainMenu(userId, null);
            sessionService.updateSessionState(userId, BotState.MAIN_MENU);
        }
    }

    private void handleCallback(CallbackQuery callbackQuery) {
        if (callbackQuery.from() == null) return;
        Long externalUserId = callbackQuery.from().id();
        Long userId = accountLinkService.resolveInternalUserId(Platform.TELEGRAM, externalUserId);
        synchronized (userLockService.getLock(userId)) {
            updatePlatformUserId(userId, externalUserId);
            if (!rateLimiterService.isAllowed(userId)) {
                try {
                    telegramBot.execute(new AnswerCallbackQuery(callbackQuery.id())
                            .text(TOO_MANY_REQUEST)
                            .showAlert(true));
                } catch (Exception e) {
                    log.error("Failed to answer callback query", e);
                }
                return;
            }

            String data = callbackQuery.data();
            Integer messageId = callbackQuery.message() != null ? callbackQuery.message().messageId() : null;
            log.debug("Callback from user {}: {}", userId, data);

            CallbackData cb = CallbackData.parse(data);
            switch (cb.action()) {
                case CALLBACK_MAIN_MENU, CALLBACK_BACK -> {
                    sendMainMenu(userId, messageId);
                    sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                }
                case CALLBACK_WEB_LOGIN_CODE -> {
                    sendWebLoginCode(userId, messageId);
                    sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                }
                case CALLBACK_LINK_GENERATE ->
                        linkHandler.generateCode(userId, Platform.TELEGRAM, externalUserId, messageSender);
                case CALLBACK_LINK_KEEP_TELEGRAM, CALLBACK_LINK_RESOLVE_KEEP_THIS ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.resolveConflictKeepTelegram(userId, code, Platform.TELEGRAM, externalUserId, messageSender));
                case CALLBACK_LINK_KEEP_VK, CALLBACK_LINK_RESOLVE_KEEP_OTHER ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.resolveConflictKeepVk(userId, code, Platform.TELEGRAM, externalUserId, messageSender));
                case CALLBACK_LINK_MERGE ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.resolveConflictMerge(userId, code, Platform.TELEGRAM, externalUserId, messageSender));
                case CALLBACK_LINK_MERGE_SETTINGS_TG ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.finalizeMergeWithTelegramSettings(userId, code, Platform.TELEGRAM, externalUserId, messageSender));
                case CALLBACK_LINK_MERGE_SETTINGS_VK ->
                        cb.getString(1).ifPresent(code ->
                                linkHandler.finalizeMergeWithVkSettings(userId, code, Platform.TELEGRAM, externalUserId, messageSender));
                default -> {
                    sendWebOnlyNotice(userId, messageId);
                    sessionService.updateSessionState(userId, BotState.MAIN_MENU);
                }
            }
        }
    }

    private void sendWebLoginCode(Long userId, Integer messageId) {
        if (isMaintenanceBlocked(userId)) {
            sendMaintenanceMessage(getEffectiveUserId(userId));
            return;
        }
        String code = accountLinkService.generateLinkCode(userId, Platform.TELEGRAM);
        StringBuilder msg = new StringBuilder("🌐 Ваш код для входа на веб-портал: `")
                .append(code)
                .append("`\n\nДействителен 15 минут. Введите его на странице входа");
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
            editMessage(userId, messageId, msg.toString(), keyboard);
        } else {
            sendMessage(userId, msg.toString(), keyboard);
        }
    }

    private void sendWebOnlyNotice(Long userId, Integer messageId) {
        if (isMaintenanceBlocked(userId)) {
            sendMaintenanceMessage(getEffectiveUserId(userId));
            return;
        }
        StringBuilder msg = new StringBuilder(
                "🌐 Прохождение курсов, тесты, загрузка материалов и управление БД теперь доступны только на веб-портале.\n\n"
                        + "В Telegram-боте вы можете получить код для входа (`/web`) или связать аккаунты TG ⇄ VK (`/link`).");
        String effectivePortalUrl = getEffectivePortalUrl();
        if (!effectivePortalUrl.isEmpty()) {
            msg.append("\n\nСайт портала: ").append(effectivePortalUrl);
        }
        BotKeyboard keyboard = buildAuthMenuKeyboard();
        if (messageId != null) {
            editMessage(userId, messageId, msg.toString(), keyboard);
        } else {
            sendMessage(userId, msg.toString(), keyboard);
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
                + "• `/web` — получить одноразовый код для входа на сайт\n"
                + "• `/link` — связать аккаунты Telegram и ВКонтакте");
        return sb.toString();
    }

    private BotKeyboard buildAuthMenuKeyboard() {
        return new BotKeyboard()
                .addRow(BotButton.callback("🔑 Получить код для входа", CALLBACK_WEB_LOGIN_CODE))
                .addRow(BotButton.callback("🔗 Привязать TG ⇄ VK", CALLBACK_LINK_GENERATE));
    }
}