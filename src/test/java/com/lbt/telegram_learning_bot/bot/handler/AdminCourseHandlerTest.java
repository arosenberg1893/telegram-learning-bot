package com.lbt.telegram_learning_bot.bot.handler;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.bot.BotState;
import com.lbt.telegram_learning_bot.bot.PendingImage;
import com.lbt.telegram_learning_bot.bot.UserContext;
import com.lbt.telegram_learning_bot.entity.BlockImage;
import com.lbt.telegram_learning_bot.entity.Course;
import com.lbt.telegram_learning_bot.entity.Section;
import com.lbt.telegram_learning_bot.entity.Topic;
import com.lbt.telegram_learning_bot.platform.BotKeyboard;
import com.lbt.telegram_learning_bot.platform.FileDownloader;
import com.lbt.telegram_learning_bot.platform.MessageSender;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("AdminCourseHandler")
class AdminCourseHandlerTest {

    @Mock private MessageSender messageSender;
    @Mock private FileDownloader fileDownloader;
    @Mock private UserSessionService sessionService;
    @Mock private NavigationService navigationService;
    @Mock private CourseImportService courseImportService;
    @Mock private ZipCourseImportService zipCourseImportService;
    @Mock private CourseRepository courseRepository;
    @Mock private KeyboardBuilder keyboardBuilder;
    @Mock private SectionRepository sectionRepository;
    @Mock private TopicRepository topicRepository;
    @Mock private BlockRepository blockRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private AnswerOptionRepository answerOptionRepository;
    @Mock private BlockImageRepository blockImageRepository;
    @Mock private QuestionImageRepository questionImageRepository;
    @Mock private AdminUserRepository adminUserRepository;
    @Mock private UserSettingsService userSettingsService;
    @Mock private MaintenanceModeService maintenanceModeService;
    @Mock private AdminDatabaseHandler dbHandler;

    @TempDir Path tempDir;

    private AdminCourseHandler handler;

    @BeforeEach
    void setUp() {
        ImageStorageService imageStorageService = new ImageStorageService();
        ReflectionTestUtils.setField(imageStorageService, "basePath", tempDir.toString());

        handler = new AdminCourseHandler(
                messageSender, fileDownloader, sessionService, navigationService,
                courseImportService, zipCourseImportService, courseRepository, keyboardBuilder,
                sectionRepository, topicRepository, blockRepository, questionRepository,
                answerOptionRepository, blockImageRepository, questionImageRepository,
                adminUserRepository, new ObjectMapper(), userSettingsService,
                maintenanceModeService, imageStorageService
        );
    }

    @Test
    @DisplayName("handleDocument и handleImageUpload отклоняют не-админа до скачивания файла")
    void rejectsNonAdminBeforeDownloadingFiles() {
        when(adminUserRepository.existsByUserId(50L)).thenReturn(false);
        when(sessionService.getCurrentContext(50L)).thenReturn(new UserContext());

        handler.handleDocument(50L, new Object(), dbHandler);
        handler.handleImageUpload(50L, new Object());

        verifyNoInteractions(fileDownloader);
        verify(messageSender).sendMenu(eq(50L), eq(MSG_UNEXPECTED_FILE), any(BotKeyboard.class));
    }

    @Test
    @DisplayName("showEditCourseSectionsPage и showEditTopicsPage корректно форматируют заголовки без IllegalFormatException")
    void formatsEditSectionsAndTopicsHeadersWithoutCrash() {
        when(sessionService.getCurrentContext(1L)).thenReturn(new UserContext());
        when(maintenanceModeService.isMaintenance()).thenReturn(false);

        Section sec = new Section(); sec.setId(10L); sec.setTitle("S1");
        Topic top = new Topic(); top.setId(20L); top.setTitle("T1");

        when(navigationService.getSectionsPage(100L, 0, 5))
                .thenReturn(new PaginationResult<>(List.of(sec), 0, 2, 6, false, true, 5));
        when(navigationService.getCourseTitle(100L)).thenReturn("Java Core");
        when(keyboardBuilder.buildSectionsKeyboardForAdminBot(any(), eq(100L), anyString(), anyString()))
                .thenReturn(BotKeyboard.backToMain());

        when(navigationService.getTopicsPage(10L, 0, 5))
                .thenReturn(new PaginationResult<>(List.of(top), 0, 1, 1, false, false, 5));
        when(navigationService.getSectionTitle(10L)).thenReturn("Основы");
        when(keyboardBuilder.buildTopicsKeyboardForAdminBot(any(), eq(10L), anyString(), anyString()))
                .thenReturn(BotKeyboard.backToMain());

        assertThatCode(() -> handler.showEditCourseSectionsPage(1L, 55, 100L, 0, 5)).doesNotThrowAnyException();
        assertThatCode(() -> handler.showEditTopicsPage(1L, 56, 10L, 0, 5)).doesNotThrowAnyException();

        verify(messageSender).editMenu(eq(1L), eq(55), argThat(s -> s.contains("Java Core") && s.contains("1 из 2")), any());
        verify(messageSender).editMenu(eq(1L), eq(56), argThat(s -> s.contains("Основы") && s.contains("1 из 1")), any());
    }

    @Test
    @DisplayName("загрузка последнего изображения переводит состояние из AWAITING_IMAGE обратно в EDIT_SECTION_CHOOSE_TOPIC")
    void finishingLastImageRestoresEditTopicsState() throws Exception {
        UserContext ctx = new UserContext();
        ctx.setEditingSectionId(10L);
        ctx.setPendingImages(List.of(new PendingImage(ENTITY_BLOCK, 500L, "Схема")));
        ctx.setCurrentImageIndex(0);
        ctx.setTargetEntityId(500L);
        ctx.setTargetEntityType(ENTITY_BLOCK);

        when(adminUserRepository.existsByUserId(1L)).thenReturn(true);
        when(sessionService.getCurrentState(1L)).thenReturn(BotState.AWAITING_IMAGE);
        when(sessionService.getCurrentContext(1L)).thenReturn(ctx);
        when(fileDownloader.downloadFile(any())).thenReturn(new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47});

        BlockImage bi = new BlockImage();
        bi.setId(500L);
        when(blockImageRepository.findById(500L)).thenReturn(Optional.of(bi));

        Topic topic = new Topic(); topic.setId(20L); topic.setTitle("Тема");
        when(navigationService.getTopicsPage(10L, 0, ADMIN_DEFAULT_PAGE_SIZE))
                .thenReturn(new PaginationResult<>(List.of(topic), 0, 1, 1, false, false, ADMIN_DEFAULT_PAGE_SIZE));
        when(navigationService.getSectionTitle(10L)).thenReturn("Раздел");
        when(keyboardBuilder.buildTopicsKeyboardForAdminBot(any(), eq(10L), anyString(), anyString()))
                .thenReturn(BotKeyboard.backToMain());

        handler.handleImageUpload(1L, new Object());

        verify(blockImageRepository).save(argThat(saved -> !saved.getFilePath().isBlank()));
        verify(sessionService).updateSessionState(1L, BotState.EDIT_SECTION_CHOOSE_TOPIC);
        verify(messageSender).sendText(1L, MSG_IMAGES_COMPLETE);
    }

    @Test
    @DisplayName("handleDocument отправляет ZIP-архив в ZipCourseImportService по сигнатуре PK")
    void routesZipBytesToZipCourseImportService() throws Exception {
        byte[] zipBytes = new byte[]{0x50, 0x4B, 0x03, 0x04, 0x14, 0x00};
        Course imported = new Course();
        imported.setId(33L);
        imported.setTitle("ZIP курс");

        when(adminUserRepository.existsByUserId(1L)).thenReturn(true);
        when(sessionService.getCurrentState(1L)).thenReturn(BotState.AWAITING_COURSE_JSON);
        when(sessionService.getCurrentContext(1L)).thenReturn(new UserContext());
        when(fileDownloader.downloadFile(any())).thenReturn(zipBytes);
        when(zipCourseImportService.importCourseFromZip(any(InputStream.class))).thenReturn(imported);
        when(courseImportService.collectCourseImages(33L)).thenReturn(List.of());

        handler.handleDocument(1L, new Object(), dbHandler);

        verify(zipCourseImportService).importCourseFromZip(any(InputStream.class));
        verify(courseImportService, never()).importCourse(any(InputStream.class));
        verify(sessionService).updateSessionState(1L, BotState.MAIN_MENU);
    }

    @Test
    @DisplayName("handleDocument отправляет JSON-курс в CourseImportService")
    void routesJsonBytesToCourseImportService() throws Exception {
        byte[] jsonBytes = "{\"title\":\"Test\"}".getBytes(StandardCharsets.UTF_8);
        Course imported = new Course();
        imported.setId(44L);
        imported.setTitle("JSON курс");

        when(adminUserRepository.existsByUserId(1L)).thenReturn(true);
        when(sessionService.getCurrentState(1L)).thenReturn(BotState.AWAITING_COURSE_JSON);
        when(sessionService.getCurrentContext(1L)).thenReturn(new UserContext());
        when(fileDownloader.downloadFile(any())).thenReturn(jsonBytes);
        when(courseImportService.importCourse(any(InputStream.class))).thenReturn(imported);
        when(courseImportService.collectCourseImages(44L)).thenReturn(List.of());

        handler.handleDocument(1L, new Object(), dbHandler);

        verify(courseImportService).importCourse(any(InputStream.class));
        verify(zipCourseImportService, never()).importCourseFromZip(any());
        verify(sessionService).updateSessionState(1L, BotState.MAIN_MENU);
    }

    @Test
    @DisplayName("handleRetry корректно повторяет запрос для EDIT_COURSE_NAME_DESC, EDIT_SECTION_NAME_DESC и AWAITING_SECTION_JSON")
    void handleRetryCoversAllAdminEditStates() {
        when(sessionService.getCurrentContext(1L)).thenReturn(new UserContext());
        when(maintenanceModeService.isMaintenance()).thenReturn(false);

        when(sessionService.getCurrentState(1L)).thenReturn(BotState.EDIT_COURSE_NAME_DESC);
        handler.handleRetry(1L, 10);
        verify(messageSender).editMenu(eq(1L), eq(10), eq(MSG_SEND_JSON_COURSE_NAME_DESC), any());

        when(sessionService.getCurrentState(1L)).thenReturn(BotState.EDIT_SECTION_NAME_DESC);
        handler.handleRetry(1L, 11);
        verify(messageSender).editMenu(eq(1L), eq(11), eq(MSG_SEND_JSON_SECTION_NAME_DESC), any());

        when(sessionService.getCurrentState(1L)).thenReturn(BotState.AWAITING_SECTION_JSON);
        handler.handleRetry(1L, 12);
        verify(messageSender).editMenu(eq(1L), eq(12), eq(MSG_SEND_JSON_SECTION), any());
    }

    @Test
    @DisplayName("AdminDatabaseHandler.performBackupNow не падает при exception с null message и null messageId")
    void adminDatabaseHandlerHandlesNullExceptionMessageAndNullMessageId() throws Exception {
        BackupService backupService = mock(BackupService.class);
        AdminDatabaseHandler realDbHandler = new AdminDatabaseHandler(
                messageSender, fileDownloader, sessionService, navigationService,
                adminUserRepository, userSettingsService, backupService, maintenanceModeService
        );
        when(sessionService.getCurrentContext(1L)).thenReturn(new UserContext());
        when(maintenanceModeService.isMaintenance()).thenReturn(false);
        when(backupService.createAndUploadBackup()).thenThrow(new NullPointerException());

        assertThatCode(() -> realDbHandler.performBackupNow(1L, null)).doesNotThrowAnyException();

        verify(messageSender).sendMenu(eq(1L), argThat(s -> s.contains("NullPointerException")), any());
    }
}
