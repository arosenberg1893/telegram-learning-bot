package com.lbt.telegram_learning_bot.bot.handler;

import com.lbt.telegram_learning_bot.bot.BotState;
import com.lbt.telegram_learning_bot.bot.UserContext;
import com.lbt.telegram_learning_bot.entity.Block;
import com.lbt.telegram_learning_bot.entity.Course;
import com.lbt.telegram_learning_bot.entity.UserSettings;
import com.lbt.telegram_learning_bot.platform.BotButton;
import com.lbt.telegram_learning_bot.platform.BotKeyboard;
import com.lbt.telegram_learning_bot.platform.MessageSender;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.AdminUserRepository;
import com.lbt.telegram_learning_bot.service.*;
import com.lbt.telegram_learning_bot.service.cloud.CloudStorageFacade;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("CourseNavigationHandler и KeyboardBuilder")
class CourseNavigationAndKeyboardTest {

    @Mock private NavigationService navigationService;
    @Mock private MessageSender messageSender;
    @Mock private UserSessionService sessionService;
    @Mock private AdminUserRepository adminUserRepository;
    @Mock private UserSettingsService userSettingsService;
    @Mock private MaterialPdfGenerator materialPdfGenerator;
    @Mock private CloudStorageFacade cloudStorageFacade;
    @Mock private MaintenanceModeService maintenanceModeService;

    @Test
    @DisplayName("KeyboardBuilder нумерует курсы на неполной последней странице по pageSize, а не по items.size()")
    void keyboardBuilderUsesPageSizeForNumberingOnPartialLastPage() {
        KeyboardBuilder builder = new KeyboardBuilder(navigationService);

        Course sixthCourse = new Course();
        sixthCourse.setId(6L);
        sixthCourse.setTitle("Шестой курс");

        // Страница 1 (вторая страница, 0-based), pageSize=5, но элемент всего 1 (итого 6 курсов)
        PaginationResult<Course> page1 = new PaginationResult<>(List.of(sixthCourse), 1, 2, 6, true, false, 5);

        when(navigationService.getCourseStatusesForUser(1L, List.of(6L)))
                .thenReturn(Map.of(6L, EMOJI_NOT_STARTED));
        when(navigationService.getCourseTestStatusesForUser(1L, List.of(6L)))
                .thenReturn(Map.of(6L, EMOJI_NOT_STARTED));

        BotKeyboard kb = builder.buildCoursesKeyboardBot(page1, 1L, CALLBACK_ALL_COURSES, CALLBACK_SELECT_COURSE, true);

        BotButton firstRowButton = kb.getRows().get(0).get(0);
        assertThat(firstRowButton.label()).contains("6. Шестой курс");
    }

    @Test
    @DisplayName("KeyboardBuilder кнопка 'Завершить тему' на последнем блоке без вопросов ведёт к списку тем")
    void finishTopicButtonLeadsToTopicsList() {
        KeyboardBuilder builder = new KeyboardBuilder(navigationService);

        UserContext ctx = new UserContext();
        ctx.setCurrentTopicBlockIds(List.of(10L, 20L));
        ctx.setCurrentBlockIndex(1); // последний блок
        ctx.setCurrentBlockQuestionIndex(-1);

        Block block = new Block();
        block.setId(20L);
        when(navigationService.getBlock(20L)).thenReturn(Optional.of(block));
        when(navigationService.getQuestionsForBlock(20L)).thenReturn(List.of());

        BotKeyboard kb = builder.buildBlockNavigationKeyboardBot(ctx);

        assertThat(kb.getRows().get(0).get(0).label()).isEqualTo(BUTTON_FINISH_TOPIC);
        assertThat(kb.getRows().get(0).get(0).callbackData()).isEqualTo(CALLBACK_BACK_TO_TOPICS);
    }

    @Test
    @DisplayName("handleSelectCourse и handleBackToCourses сохраняют источник списка (MY_COURSES / SEARCH) и страницу")
    void selectCourseAndBackToCoursesPreserveSourceAndPage() {
        KeyboardBuilder builder = new KeyboardBuilder(navigationService);
        CourseNavigationHandler handler = new CourseNavigationHandler(
                messageSender, sessionService, navigationService, adminUserRepository,
                builder, userSettingsService, materialPdfGenerator,
                cloudStorageFacade, maintenanceModeService
        );

        UserContext ctx = new UserContext();
        ctx.setCurrentPage(2);

        when(sessionService.getCurrentContext(1L)).thenReturn(ctx);
        when(sessionService.getCurrentState(1L)).thenReturn(BotState.MY_COURSES);
        when(navigationService.getSectionsPage(99L, 0, 5))
                .thenReturn(PaginationResult.empty(0));
        when(navigationService.getCourseTitle(99L)).thenReturn("Курс");
        when(navigationService.getCourseDescription(99L)).thenReturn("Описание");
        when(navigationService.getCourseLastAccessed(1L, 99L)).thenReturn(null);

        handler.handleSelectCourse(1L, 10, 99L, 5);

        assertThat(ctx.getCoursesListSource()).isEqualTo(SOURCE_MY_COURSES);
        assertThat(ctx.getPreviousCoursesPage()).isEqualTo(2);

        Course myCourse = new Course();
        myCourse.setId(99L);
        myCourse.setTitle("Курс");
        when(navigationService.getMyCoursesPage(1L, 2, 5))
                .thenReturn(new PaginationResult<>(List.of(myCourse), 2, 3, 11, true, false, 5));
        when(navigationService.getCourseStatusesForUser(1L, List.of(99L)))
                .thenReturn(Map.of(99L, EMOJI_IN_PROGRESS));
        when(navigationService.getCourseTestStatusesForUser(1L, List.of(99L)))
                .thenReturn(Map.of(99L, EMOJI_NOT_STARTED));
        when(navigationService.getLastAccessedTime(1L, 99L)).thenReturn("только что");

        handler.handleBackToCourses(1L, 10, 5);

        verify(navigationService).getMyCoursesPage(1L, 2, 5);
        verify(navigationService).updateCourseLastAccessedOnExit(1L, 99L);
        verify(navigationService).getLastAccessedTime(1L, 99L);
    }

    @Test
    @DisplayName("handleExportCourse в Telegram отправляет PDF на currentPlatformUserId при связанном аккаунте")
    void exportCourseUsesEffectivePlatformUserIdInTelegram() throws Exception {
        KeyboardBuilder builder = new KeyboardBuilder(navigationService);
        CourseNavigationHandler handler = new CourseNavigationHandler(
                messageSender, sessionService, navigationService, adminUserRepository,
                builder, userSettingsService, materialPdfGenerator,
                cloudStorageFacade, maintenanceModeService
        );

        // Внутренний ID от VK (-123), но текущий чат пользователя в Telegram (999)
        UserContext ctx = new UserContext();
        ctx.setUserName("Иван");
        ctx.setCurrentPlatformUserId(999L);

        Course course = new Course();
        course.setId(50L);
        course.setTitle("Java/Core");

        UserSettings settings = new UserSettings();
        settings.setIncludeQuestionsInPdf(true);

        when(messageSender.getPlatform()).thenReturn(Platform.TELEGRAM);
        when(sessionService.getCurrentContext(-123L)).thenReturn(ctx);
        when(navigationService.getCourseWithContent(50L)).thenReturn(Optional.of(course));
        when(userSettingsService.getSettings(-123L)).thenReturn(settings);
        when(materialPdfGenerator.generateCoursePdf(course, "Иван", true)).thenReturn(new byte[]{1, 2, 3});

        handler.handleExportCourse(-123L, 10, "export_course:50:0:all_courses");

        verify(messageSender).sendDocument(eq(999L), any(byte[].class), eq("Java_Core.pdf"), isNull(), any(BotKeyboard.class));
        verify(messageSender, never()).sendDocument(eq(-123L), any(), anyString(), any(), any());
    }

    @Test
    @DisplayName("handleNextBlock и handlePrevBlock не падают при пустом currentTopicBlockIds")
    void nextAndPrevBlockGuardEmptyBlockList() {
        KeyboardBuilder builder = new KeyboardBuilder(navigationService);
        CourseNavigationHandler handler = new CourseNavigationHandler(
                messageSender, sessionService, navigationService, adminUserRepository,
                builder, userSettingsService, materialPdfGenerator,
                cloudStorageFacade, maintenanceModeService
        );

        UserContext stale = new UserContext();
        stale.setCurrentTopicBlockIds(List.of());
        stale.setCurrentBlockIndex(0);
        stale.setCurrentSectionId(7L);

        when(sessionService.getCurrentContext(1L)).thenReturn(stale);
        when(userSettingsService.getSettings(1L)).thenReturn(new UserSettings());
        when(navigationService.getTopicsPage(7L, 0, 5)).thenReturn(PaginationResult.empty(0));
        when(navigationService.getSectionTitle(7L)).thenReturn("Раздел");
        when(navigationService.getSectionDescription(7L)).thenReturn("Описание");
        when(navigationService.getSection(7L)).thenReturn(Optional.empty());

        assertThatCode(() -> {
            handler.handleNextBlock(1L, 10);
            handler.handlePrevBlock(1L, 10);
        }).doesNotThrowAnyException();
    }
}
