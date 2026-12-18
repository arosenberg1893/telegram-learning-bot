package com.lbt.telegram_learning_bot.telegram;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.bot.BotState;
import com.lbt.telegram_learning_bot.bot.UserContext;
import com.lbt.telegram_learning_bot.bot.handler.KeyboardBuilder;
import com.lbt.telegram_learning_bot.bot.handler.LinkHandler;
import com.lbt.telegram_learning_bot.entity.UserSettings;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import com.lbt.telegram_learning_bot.service.cloud.CloudStorageFacade;
import com.pengrad.telegrambot.TelegramBot;
import com.pengrad.telegrambot.model.CallbackQuery;
import com.pengrad.telegrambot.model.Message;
import com.pengrad.telegrambot.model.Update;
import com.pengrad.telegrambot.model.User;
import com.pengrad.telegrambot.request.AnswerCallbackQuery;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.Spy;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("TelegramBotHandler")
class TelegramBotHandlerTest {

    @Mock private TelegramBot telegramBot;
    @Mock private TelegramMessageSender telegramMessageSender;
    @Mock private UserSessionService sessionService;
    @Mock private NavigationService navigationService;
    @Mock private AdminUserRepository adminUserRepository;
    @Mock private UserSettingsService userSettingsService;
    @Mock private PdfExportService pdfExportService;
    @Mock private RateLimiterService rateLimiterService;
    @Mock private AccountLinkService accountLinkService;
    @Mock private LinkHandler linkHandler;
    @Mock private KeyboardBuilder keyboardBuilder;
    @Mock private QuestionRepository questionRepository;
    @Mock private AnswerOptionRepository answerOptionRepository;
    @Mock private UserProgressRepository userProgressRepository;
    @Mock private UserMistakeRepository userMistakeRepository;
    @Mock private UserTestResultRepository userTestResultRepository;
    @Mock private CourseImportService courseImportService;
    @Mock private ZipCourseImportService zipCourseImportService;
    @Mock private CourseRepository courseRepository;
    @Mock private SectionRepository sectionRepository;
    @Mock private TopicRepository topicRepository;
    @Mock private BlockRepository blockRepository;
    @Mock private BlockImageRepository blockImageRepository;
    @Mock private QuestionImageRepository questionImageRepository;
    @Mock private UserProgressCleanupService progressCleanupService;
    @Mock private UserStudyTimeRepository userStudyTimeRepository;
    @Spy  private UserLockService userLockService = new UserLockService();
    @Mock private MaterialPdfGenerator materialPdfGenerator;
    @Mock private CloudStorageFacade cloudStorageFacade;
    @Mock private MaintenanceModeService maintenanceModeService;
    @Mock private BackupService backupService;
    @Mock private ImageStorageService imageStorageService;

    private TelegramBotHandler handler;

    @BeforeEach
    void setUp() {
        handler = new TelegramBotHandler(
                telegramBot, telegramMessageSender, sessionService, navigationService,
                adminUserRepository, userSettingsService, pdfExportService, rateLimiterService,
                accountLinkService, linkHandler, keyboardBuilder, questionRepository,
                answerOptionRepository, userProgressRepository, userMistakeRepository,
                userTestResultRepository, courseImportService, zipCourseImportService,
                courseRepository, sectionRepository, topicRepository, blockRepository,
                blockImageRepository, questionImageRepository, new ObjectMapper(),
                progressCleanupService, userStudyTimeRepository, userLockService,
                materialPdfGenerator, cloudStorageFacade, maintenanceModeService,
                backupService, imageStorageService
        );
        ReflectionTestUtils.setField(handler, "maxMessageLength", 2000);
    }

    @Test
    @DisplayName("блокировка userLockService берётся ДО чтения и обновления platformUserId в UserContext")
    void acquiresUserLockBeforeUpdatingPlatformUserId() {
        Update update = mock(Update.class);
        Message msg = mock(Message.class);
        User from = mock(User.class);

        when(update.message()).thenReturn(msg);
        when(msg.from()).thenReturn(from);
        when(from.id()).thenReturn(777L);
        when(from.firstName()).thenReturn("Анна");
        when(msg.text()).thenReturn("/start");

        // Аккаунт связан с VK, внутренний ID = -123
        when(accountLinkService.resolveInternalUserId(Platform.TELEGRAM, 777L)).thenReturn(-123L);
        when(rateLimiterService.isAllowed(-123L)).thenReturn(true);
        when(sessionService.getCurrentContext(-123L)).thenReturn(new UserContext());

        handler.handle(update);

        InOrder order = inOrder(userLockService, sessionService);
        order.verify(userLockService).getLock(-123L);
        order.verify(sessionService).getCurrentContext(-123L);
        order.verify(sessionService).updateSessionContext(eq(-123L), argThat(ctx -> Long.valueOf(777L).equals(ctx.getCurrentPlatformUserId())));
        order.verify(sessionService).updateSessionState(-123L, BotState.MAIN_MENU);
    }

    @Test
    @DisplayName("handleCallback безопасно обрабатывает callbackQuery с null message и проверяет rate limit")
    void handlesCallbackWithNullMessageAndRateLimitSafely() {
        Update update = mock(Update.class);
        CallbackQuery cb = mock(CallbackQuery.class);
        User from = mock(User.class);

        when(update.message()).thenReturn(null);
        when(update.callbackQuery()).thenReturn(cb);
        when(cb.from()).thenReturn(from);
        when(from.id()).thenReturn(555L);
        when(cb.id()).thenReturn("cb-1");
        when(cb.data()).thenReturn(CALLBACK_MAIN_MENU);
        when(cb.message()).thenReturn(null);

        when(accountLinkService.resolveInternalUserId(Platform.TELEGRAM, 555L)).thenReturn(555L);
        when(sessionService.getCurrentContext(555L)).thenReturn(new UserContext());
        when(rateLimiterService.isAllowed(555L)).thenReturn(true);

        assertThatCode(() -> handler.handle(update)).doesNotThrowAnyException();

        // /web генерирует одноразовый код для входа на веб-портал
        when(cb.data()).thenReturn(CALLBACK_WEB_LOGIN_CODE);
        when(accountLinkService.generateLinkCode(555L, Platform.TELEGRAM)).thenReturn("WEB999");
        handler.handle(update);
        verify(telegramMessageSender).sendMenu(eq(555L), argThat(s -> s.contains("WEB999")), any());

        // При превышении лимита отвечает через AnswerCallbackQuery
        when(rateLimiterService.isAllowed(555L)).thenReturn(false);
        handler.handle(update);
        verify(telegramBot).execute(any(AnswerCallbackQuery.class));
    }

    @Test
    @DisplayName("игнорирует сообщение без отправителя (from == null) и отклоняет слишком длинный текст")
    void ignoresMissingFromAndRejectsTooLongText() {
        Update noFromUpdate = mock(Update.class);
        Message noFromMsg = mock(Message.class);
        when(noFromUpdate.message()).thenReturn(noFromMsg);
        when(noFromMsg.from()).thenReturn(null);

        assertThatCode(() -> handler.handle(noFromUpdate)).doesNotThrowAnyException();
        verifyNoInteractions(accountLinkService);

        Update longUpdate = mock(Update.class);
        Message longMsg = mock(Message.class);
        User from = mock(User.class);
        when(longUpdate.message()).thenReturn(longMsg);
        when(longMsg.from()).thenReturn(from);
        when(from.id()).thenReturn(111L);
        when(longMsg.text()).thenReturn("а".repeat(2005));

        when(accountLinkService.resolveInternalUserId(Platform.TELEGRAM, 111L)).thenReturn(111L);
        when(sessionService.getCurrentContext(111L)).thenReturn(new UserContext());
        when(rateLimiterService.isAllowed(111L)).thenReturn(true);

        handler.handle(longUpdate);

        verify(telegramMessageSender).sendText(eq(111L), argThat(s -> s.contains("слишком длинное")));
    }
}
