package com.lbt.telegram_learning_bot.bot.handler;

import com.lbt.telegram_learning_bot.bot.BotState;
import com.lbt.telegram_learning_bot.bot.UserContext;
import com.lbt.telegram_learning_bot.entity.AnswerOption;
import com.lbt.telegram_learning_bot.entity.LinkCode;
import com.lbt.telegram_learning_bot.entity.Question;
import com.lbt.telegram_learning_bot.entity.UserSettings;
import com.lbt.telegram_learning_bot.platform.BotKeyboard;
import com.lbt.telegram_learning_bot.platform.MessageSender;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("TestHandler, SettingsHandler и LinkHandler")
class TestHandlerAndLinkHandlerTest {

    @Mock private MessageSender messageSender;
    @Mock private UserSessionService sessionService;
    @Mock private NavigationService navigationService;
    @Mock private QuestionRepository questionRepository;
    @Mock private AdminUserRepository adminUserRepository;
    @Mock private AnswerOptionRepository answerOptionRepository;
    @Mock private UserProgressRepository userProgressRepository;
    @Mock private UserMistakeRepository userMistakeRepository;
    @Mock private UserTestResultRepository userTestResultRepository;
    @Mock private CourseNavigationHandler courseNavHandler;
    @Mock private UserSettingsService userSettingsService;
    @Mock private MaintenanceModeService maintenanceModeService;
    @Mock private UserProgressCleanupService cleanupService;
    @Mock private AccountLinkService accountLinkService;
    @Mock private LinkCodeRepository linkCodeRepository;

    @Test
    @DisplayName("TestHandler.handleAnswer при последнем верном ответе в тесте сохраняет UserTestResult и очищает ошибку")
    void handleAnswerCompletesTestAndSavesResult() {
        TestHandler handler = new TestHandler(
                messageSender, sessionService, navigationService, questionRepository,
                adminUserRepository, answerOptionRepository, userProgressRepository,
                userMistakeRepository, userTestResultRepository, courseNavHandler,
                userSettingsService, maintenanceModeService
        );

        UserContext ctx = new UserContext();
        ctx.setTestMode(true);
        ctx.setTestType(TEST_TYPE_TOPIC);
        ctx.setCurrentTopicId(55L);
        ctx.setTestQuestionIds(List.of(100L));
        ctx.setCurrentTestQuestionIndex(0);

        AnswerOption correctOpt = new AnswerOption();
        correctOpt.setId(500L);
        correctOpt.setText("Верно");
        correctOpt.setIsCorrect(true);

        when(sessionService.getCurrentContext(1L)).thenReturn(ctx);
        when(navigationService.getAnswerOptionsForQuestion(100L)).thenReturn(List.of(correctOpt));

        handler.handleAnswer(1L, 10, 100L, 500L);

        verify(navigationService).saveAnswerProgress(1L, 100L, true, false);
        verify(navigationService).clearMistake(1L, 100L);
        verify(navigationService).saveTestResult(1L, TEST_TYPE_TOPIC, 55L, 1, 0);
        verify(messageSender).editMenu(eq(1L), eq(10), argThat(msg -> msg.contains("Тест завершён!")), any(BotKeyboard.class));
    }

    @Test
    @DisplayName("TestHandler.handleAnswer в режиме обучения записывает ошибку и время изучения")
    void handleAnswerInLearningModeRecordsMistakeAndStudyTime() {
        TestHandler handler = new TestHandler(
                messageSender, sessionService, navigationService, questionRepository,
                adminUserRepository, answerOptionRepository, userProgressRepository,
                userMistakeRepository, userTestResultRepository, courseNavHandler,
                userSettingsService, maintenanceModeService
        );

        UserContext ctx = new UserContext();
        ctx.setTestMode(false);
        ctx.setCurrentTopicId(55L);
        ctx.setCurrentTopicBlockIds(List.of(10L));
        ctx.setCurrentBlockIndex(0);
        ctx.setCurrentBlockQuestionIds(List.of(100L));
        ctx.setCurrentBlockQuestionIndex(0);

        AnswerOption wrongOpt = new AnswerOption();
        wrongOpt.setId(501L);
        wrongOpt.setText("Неверно");
        wrongOpt.setIsCorrect(false);

        Question q = new Question();
        q.setId(100L);
        q.setExplanation("Потому что гладиолус");

        UserSettings settings = new UserSettings();
        settings.setShowExplanations(true);

        when(sessionService.getCurrentContext(1L)).thenReturn(ctx);
        when(navigationService.getAnswerOptionsForQuestion(100L)).thenReturn(List.of(wrongOpt));
        when(navigationService.getQuestionsForBlock(10L)).thenReturn(List.of(q));
        when(userSettingsService.getSettings(1L)).thenReturn(settings);
        when(navigationService.getQuestion(100L)).thenReturn(Optional.of(q));

        handler.handleAnswer(1L, 10, 100L, 501L);

        verify(navigationService).saveAnswerProgress(1L, 100L, false, true);
        verify(navigationService).recordMistake(1L, 100L);
        verify(navigationService).recordStudyAction(1L, 55L);
        verify(messageSender).editMenu(eq(1L), eq(10),
                argThat(msg -> msg.contains(MSG_WRONG) && msg.contains("Потому что гладиолус")),
                any(BotKeyboard.class));
    }

    @Test
    @DisplayName("TestHandler.handleAnswer при пустом контексте после слияния показывает сообщение об устаревшей сессии")
    void handleAnswerGuardsAgainstStaleContext() {
        TestHandler handler = new TestHandler(
                messageSender, sessionService, navigationService, questionRepository,
                adminUserRepository, answerOptionRepository, userProgressRepository,
                userMistakeRepository, userTestResultRepository, courseNavHandler,
                userSettingsService, maintenanceModeService
        );

        UserContext stale = new UserContext();
        stale.setTestMode(true);
        stale.setTestQuestionIds(List.of());
        when(sessionService.getCurrentContext(1L)).thenReturn(stale);

        handler.handleAnswer(1L, 10, 100L, 500L);

        verify(navigationService, never()).saveAnswerProgress(anyLong(), anyLong(), anyBoolean(), anyBoolean());
        verify(messageSender).editMenu(eq(1L), eq(10), argThat(s -> s.contains("Сессия устарела")), any());
    }

    @Test
    @DisplayName("SettingsHandler.handlePageSizeInput отклоняет некорректный ввод и сохраняет валидный")
    void settingsHandlerValidatesPageSizeInput() {
        SettingsHandler settingsHandler = new SettingsHandler(
                messageSender, sessionService, navigationService, adminUserRepository,
                userSettingsService, cleanupService, maintenanceModeService
        );
        when(sessionService.getCurrentContext(1L)).thenReturn(new UserContext());
        when(userSettingsService.getSettings(1L)).thenReturn(new UserSettings());

        settingsHandler.handlePageSizeInput(1L, "99", null);
        verify(userSettingsService, never()).updateSettings(anyLong(), any());
        verify(sessionService, never()).updateSessionState(anyLong(), any());

        settingsHandler.handlePageSizeInput(1L, "12", null);
        verify(userSettingsService).updateSettings(eq(1L), any());
        verify(sessionService).updateSessionState(1L, BotState.MAIN_MENU);
    }

    @Test
    @DisplayName("LinkHandler отправляет меню на externalUserId и корректно выбирает настройки TG/VK независимо от направления привязки")
    void linkHandlerUsesExternalIdAndResolvesPlatformSettingsSymmetrically() {
        LinkHandler linkHandler = new LinkHandler(accountLinkService, linkCodeRepository, sessionService);

        when(accountLinkService.getLinkedPlatforms(100L)).thenReturn(List.of(Platform.VK));
        when(accountLinkService.generateLinkCode(100L, Platform.VK)).thenReturn("XYZ789");

        // internalUserId = 100, externalUserId = 999888 (уже привязанный ранее пользователь)
        linkHandler.generateCode(100L, Platform.VK, 999888L, messageSender);
        verify(messageSender).sendMenu(eq(999888L), argThat(msg -> msg.contains("XYZ789")), any());

        LinkCode lc = new LinkCode();
        lc.setCode("CODE1");
        lc.setIssuerInternalUserId(100L); // TG user
        when(linkCodeRepository.findByCodeAndUsedFalse("CODE1")).thenReturn(Optional.of(lc));

        // Получатель — VK (internal=200, external=777), выбирает настройки VK
        linkHandler.finalizeMergeWithVkSettings(200L, "CODE1", Platform.VK, 777L, messageSender);
        verify(accountLinkService).resolveConflictMerge(100L, 200L, 200L, "CODE1", Platform.VK, 777L);
        verify(messageSender).sendMenu(eq(777L), eq(MSG_LINK_SUCCESS), any());
    }

    @Test
    @DisplayName("TestHandler.handleNextQuestion/handlePrevQuestion/handleBackToBlockText при устаревшем контексте не падают с IndexOutOfBounds")
    void navigationInTestHandlerGuardsAgainstEmptyBlockAndQuestionLists() {
        TestHandler handler = new TestHandler(
                messageSender, sessionService, navigationService, questionRepository,
                adminUserRepository, answerOptionRepository, userProgressRepository,
                userMistakeRepository, userTestResultRepository, courseNavHandler,
                userSettingsService, maintenanceModeService
        );

        UserContext staleLearning = new UserContext();
        staleLearning.setTestMode(false);
        staleLearning.setCurrentTopicBlockIds(List.of());
        staleLearning.setCurrentBlockIndex(0);
        when(sessionService.getCurrentContext(1L)).thenReturn(staleLearning);

        assertThatCode(() -> {
            handler.handleNextQuestion(1L, 10);
            handler.handlePrevQuestion(1L, 10);
            handler.handleBackToBlockText(1L, 10);
        }).doesNotThrowAnyException();

        verify(messageSender, times(3)).editMenu(eq(1L), eq(10), argThat(s -> s.contains("Сессия устарела")), any());

        UserContext staleTest = new UserContext();
        staleTest.setTestMode(true);
        staleTest.setTestQuestionIds(List.of());
        when(sessionService.getCurrentContext(2L)).thenReturn(staleTest);

        assertThatCode(() -> {
            handler.handleNextQuestion(2L, 11);
            handler.handlePrevQuestion(2L, 11);
        }).doesNotThrowAnyException();

        verify(messageSender, times(2)).editMenu(eq(2L), eq(11), argThat(s -> s.contains("Сессия устарела")), any());
    }

    @Test
    @DisplayName("SettingsHandler при messageId == null откатывается к sendMenu без NullPointerException")
    void settingsHandlerHandlesNullMessageIdWithoutNpe() {
        SettingsHandler settingsHandler = new SettingsHandler(
                messageSender, sessionService, navigationService, adminUserRepository,
                userSettingsService, cleanupService, maintenanceModeService
        );
        when(messageSender.getPlatform()).thenReturn(Platform.TELEGRAM);
        when(sessionService.getCurrentContext(1L)).thenReturn(new UserContext());

        assertThatCode(() -> {
            settingsHandler.showPageSizeOptions(1L, null);
            settingsHandler.showQuestionsPerBlockOptions(1L, null);
            settingsHandler.confirmResetProgress(1L, null);
        }).doesNotThrowAnyException();

        verify(messageSender, times(3)).sendMenu(eq(1L), anyString(), any(BotKeyboard.class));
        verify(messageSender, never()).editMenu(anyLong(), anyInt(), anyString(), any());
    }
}
