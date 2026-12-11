package com.lbt.telegram_learning_bot.bot;

import com.lbt.telegram_learning_bot.bot.handler.*;
import com.lbt.telegram_learning_bot.entity.UserSettings;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.AdminUserRepository;
import com.lbt.telegram_learning_bot.service.PdfExportService;
import com.lbt.telegram_learning_bot.service.UserSessionService;
import com.lbt.telegram_learning_bot.service.UserSettingsService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("BotDispatcher")
class BotDispatcherTest {

    @Mock private CourseNavigationHandler courseNavHandler;
    @Mock private TestHandler testHandler;
    @Mock private AdminHandler adminHandler;
    @Mock private SettingsHandler settingsHandler;
    @Mock private LinkHandler linkHandler;
    @Mock private UserSessionService sessionService;
    @Mock private AdminUserRepository adminUserRepository;
    @Mock private UserSettingsService userSettingsService;
    @Mock private PdfExportService pdfExportService;
    @Mock private BotDispatcher.PlatformContext platformCtx;

    private BotDispatcher dispatcher;

    @BeforeEach
    void setUp() {
        dispatcher = new BotDispatcher(
                courseNavHandler, testHandler, adminHandler, settingsHandler,
                linkHandler, sessionService, adminUserRepository,
                userSettingsService, pdfExportService
        );
    }

    @Test
    @DisplayName("маршрутизирует пользовательские callback-и с учётом pageSize из настроек")
    void dispatchesNavigationAndTestCallbacks() {
        UserSettings settings = new UserSettings();
        settings.setPageSize(7);
        when(userSettingsService.getSettings(10L)).thenReturn(settings);

        dispatcher.dispatchCallback(10L, 55, CALLBACK_ALL_COURSES, Platform.TELEGRAM, platformCtx);
        verify(courseNavHandler).handleAllCourses(10L, 55, 0, 7);

        dispatcher.dispatchCallback(10L, 55, CALLBACK_SELECT_COURSE + ":42", Platform.TELEGRAM, platformCtx);
        verify(courseNavHandler).handleSelectCourse(10L, 55, 42L, 7);

        dispatcher.dispatchCallback(10L, 55, CALLBACK_ANSWER + ":100:200", Platform.VK, platformCtx);
        verify(testHandler).handleAnswer(10L, 55, 100L, 200L);
    }

    @Test
    @DisplayName("блокирует админские callback-и для не-администратора и пропускает для администратора")
    void enforcesAdminCheckOnAdminCallbacks() {
        when(userSettingsService.getSettings(anyLong())).thenReturn(new UserSettings());
        when(adminUserRepository.existsByUserId(1L)).thenReturn(false);
        when(adminUserRepository.existsByUserId(99L)).thenReturn(true);

        dispatcher.dispatchCallback(1L, 10, CALLBACK_CREATE_COURSE, Platform.TELEGRAM, platformCtx);
        dispatcher.dispatchCallback(1L, 10, CALLBACK_ADMIN_DB, Platform.TELEGRAM, platformCtx);
        verifyNoInteractions(adminHandler);

        dispatcher.dispatchCallback(99L, 10, CALLBACK_CREATE_COURSE, Platform.TELEGRAM, platformCtx);
        dispatcher.dispatchCallback(99L, 10, CALLBACK_ADMIN_DB, Platform.TELEGRAM, platformCtx);
        verify(adminHandler).handleAdminCallback(99L, 10, CALLBACK_CREATE_COURSE, 5);
        verify(adminHandler).showDatabaseMenu(99L, 10);
    }

    @Test
    @DisplayName("маршрутизирует back_to_courses в админ-редактор при adminEditState и в обычную навигацию иначе")
    void routesBackToCoursesBasedOnAdminEditState() {
        when(userSettingsService.getSettings(10L)).thenReturn(new UserSettings());

        when(sessionService.getCurrentState(10L)).thenReturn(BotState.EDIT_COURSE_SECTION_CHOOSE);
        dispatcher.dispatchCallback(10L, 1, CALLBACK_BACK_TO_COURSES, Platform.TELEGRAM, platformCtx);
        verify(adminHandler).handleBackToCoursesFromEdit(10L, 1, 5);

        when(sessionService.getCurrentState(10L)).thenReturn(BotState.COURSE_SECTIONS);
        dispatcher.dispatchCallback(10L, 2, CALLBACK_BACK_TO_COURSES, Platform.TELEGRAM, platformCtx);
        verify(courseNavHandler).handleBackToCourses(10L, 2, 5);
    }

    @Test
    @DisplayName("маршрутизирует текстовые сообщения в поиске, привязке аккаунта, вводе pageSize и главном меню")
    void dispatchesTextMessagesBySessionState() {
        when(sessionService.getCurrentState(10L)).thenReturn(BotState.AWAITING_SEARCH_QUERY);
        when(userSettingsService.getSettings(10L)).thenReturn(new UserSettings());
        dispatcher.dispatchMessage(10L, "java", platformCtx);
        verify(courseNavHandler).handleSearchQuery(10L, "java", 5);

        when(sessionService.getCurrentState(10L)).thenReturn(BotState.AWAITING_LINK_CODE);
        dispatcher.dispatchMessage(10L, "ABC123", platformCtx);
        verify(platformCtx).handleLinkCode(10L, "ABC123");

        when(sessionService.getCurrentState(10L)).thenReturn(BotState.AWAITING_PAGE_SIZE_INPUT);
        dispatcher.dispatchMessage(10L, "12", platformCtx);
        verify(settingsHandler).handlePageSizeInput(10L, "12", null);

        when(sessionService.getCurrentState(10L)).thenReturn(BotState.AWAITING_BACKUP_FILE);
        dispatcher.dispatchMessage(10L, "text", platformCtx);
        verify(platformCtx).notifyExpectingFile(10L);

        when(sessionService.getCurrentState(10L)).thenReturn(BotState.MAIN_MENU);
        dispatcher.dispatchMessage(10L, "hello", platformCtx);
        verify(platformCtx).sendMainMenu(10L, null);
    }

    @Test
    @DisplayName("маршрутизирует callback-и слияния аккаунтов в PlatformContext")
    void dispatchesLinkResolutionCallbacks() {
        when(userSettingsService.getSettings(10L)).thenReturn(new UserSettings());

        dispatcher.dispatchCallback(10L, 5, CALLBACK_LINK_KEEP_TELEGRAM + ":CODE1", Platform.VK, platformCtx);
        dispatcher.dispatchCallback(10L, 5, CALLBACK_LINK_KEEP_VK + ":CODE1", Platform.TELEGRAM, platformCtx);
        dispatcher.dispatchCallback(10L, 5, CALLBACK_LINK_MERGE + ":CODE1", Platform.VK, platformCtx);
        dispatcher.dispatchCallback(10L, 5, CALLBACK_LINK_MERGE_SETTINGS_TG + ":CODE1", Platform.VK, platformCtx);
        dispatcher.dispatchCallback(10L, 5, CALLBACK_LINK_MERGE_SETTINGS_VK + ":CODE1", Platform.VK, platformCtx);

        verify(platformCtx).handleLinkKeepTelegram(10L, "CODE1");
        verify(platformCtx).handleLinkKeepVk(10L, "CODE1");
        verify(platformCtx).handleLinkMerge(10L, "CODE1");
        verify(platformCtx).handleLinkMergeSettingsTg(10L, "CODE1");
        verify(platformCtx).handleLinkMergeSettingsVk(10L, "CODE1");
    }
}
