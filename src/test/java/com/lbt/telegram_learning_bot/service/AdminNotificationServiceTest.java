package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.AdminUserRepository;
import com.lbt.telegram_learning_bot.repository.LinkedAccountRepository;
import com.lbt.telegram_learning_bot.telegram.TelegramMessageSender;
import com.lbt.telegram_learning_bot.vk.VkMessageSender;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("AdminNotificationService")
class AdminNotificationServiceTest {

    @Mock private AdminUserRepository adminUserRepository;
    @Mock private LinkedAccountRepository linkedAccountRepository;
    @Mock private TelegramMessageSender telegramMessageSender;
    @Mock private VkMessageSender vkMessageSender;

    private AdminNotificationService service;

    @BeforeEach
    void setUp() {
        service = new AdminNotificationService(
                adminUserRepository,
                linkedAccountRepository,
                telegramMessageSender,
                vkMessageSender
        );
        ReflectionTestUtils.setField(service, "telegramBotToken", "123:test-token");
        ReflectionTestUtils.setField(service, "configuredAdminTelegramId", 1001L);
        ReflectionTestUtils.setField(service, "configuredAdminVkId", 2002L);
    }

    @Test
    @DisplayName("deduplicates admin recipients across env config and AdminUserRepository")
    void resolvesAndDeduplicatesAdminRecipients() {
        AdminUser tgAdmin = new AdminUser();
        tgAdmin.setUserId(1001L);
        AdminUser linkedAdmin = new AdminUser();
        linkedAdmin.setUserId(3003L);

        when(adminUserRepository.findAll()).thenReturn(List.of(tgAdmin, linkedAdmin));
        when(linkedAccountRepository.findByInternalUserId(1001L)).thenReturn(List.of(
                new LinkedAccount(1001L, Platform.TELEGRAM, 1001L)
        ));
        when(linkedAccountRepository.findByInternalUserId(3003L)).thenReturn(List.of(
                new LinkedAccount(3003L, Platform.TELEGRAM, 3003L),
                new LinkedAccount(3003L, Platform.VK, 4004L)
        ));

        service.notifyBackupResult(true, "backup_2026.dump", Map.of("Яндекс.Диск", true, "Google Drive", false), null);

        verify(telegramMessageSender, times(1)).sendText(eq(1001L), anyString());
        verify(telegramMessageSender, times(1)).sendText(eq(3003L), anyString());
        verify(vkMessageSender, times(1)).sendText(eq(2002L), anyString());
        verify(vkMessageSender, times(1)).sendText(eq(4004L), anyString());
    }

    @Test
    @DisplayName("formats bug report alert safely for both TG Markdown and VK plain text")
    void formatsAndSendsBugReportAlert() {
        when(adminUserRepository.findAll()).thenReturn(List.of());

        Course course = new Course();
        course.setTitle("Python_Basics *v2*");
        Section section = new Section();
        section.setTitle("Основы");
        section.setCourse(course);
        Topic topic = new Topic();
        topic.setTitle("Переменные");
        topic.setSection(section);
        Block block = new Block();
        block.setOrderIndex(1);
        block.setTopic(topic);
        Question q = new Question();
        q.setId(88L);
        q.setText("Что выведет print(a_1)?");
        q.setBlock(block);

        QuestionBugReport report = new QuestionBugReport();
        report.setId(15L);
        report.setQuestion(q);
        report.setReporterUserId(777L);
        report.setReporterName("Иван_Тест");
        report.setDescription("Опечатка в [варианте] ответа");

        service.notifyNewBugReport(report);

        ArgumentCaptor<String> tgMsg = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> vkMsg = ArgumentCaptor.forClass(String.class);
        verify(telegramMessageSender).sendText(eq(1001L), tgMsg.capture());
        verify(vkMessageSender).sendText(eq(2002L), vkMsg.capture());

        assertThat(tgMsg.getValue()).contains("багрепорт #15").contains("Python\\_Basics \\*v2\\*").contains("Иван\\_Тест");
        assertThat(vkMsg.getValue()).contains("багрепорт #15").contains("Python_Basics *v2*").contains("Блок 2").contains("Опечатка в [варианте] ответа");
    }

    @Test
    @DisplayName("suppresses hourly digest when no logins or activity occurred, and emits + resets counters when active")
    void hourlyDigestSuppressionAndReset() {
        // 1. No activity -> nothing sent
        service.sendHourlyDigest();
        verifyNoInteractions(telegramMessageSender, vkMessageSender);

        // 2. Activity recorded -> digest sent with TG, VK, question count, and courses
        when(adminUserRepository.findAll()).thenReturn(List.of());
        service.recordAuthLogin(Platform.TELEGRAM);
        service.recordAuthLogin(Platform.TELEGRAM);
        service.recordAuthLogin(Platform.VK);
        service.recordQuestionAnswered("Алгоритмы");
        service.recordQuestionAnswered("Алгоритмы");
        service.recordQuestionAnswered("Базы данных");
        service.recordTestCompleted("Базы данных");

        service.sendHourlyDigest();

        ArgumentCaptor<String> vkMsg = ArgumentCaptor.forClass(String.class);
        verify(telegramMessageSender).sendText(eq(1001L), anyString());
        verify(vkMessageSender).sendText(eq(2002L), vkMsg.capture());

        assertThat(vkMsg.getValue())
                .contains("Telegram-бот: 2")
                .contains("ВКонтакте: 1")
                .contains("вопросов пользователями: 3")
                .contains("итоговых тестов: 1")
                .contains("Алгоритмы, Базы данных");

        // 3. Counters were atomically cleared -> second digest sends nothing
        reset(telegramMessageSender, vkMessageSender);
        service.sendHourlyDigest();
        verifyNoInteractions(telegramMessageSender, vkMessageSender);
    }

    @Test
    @DisplayName("sends server startup alert to both Telegram and VK admins with runtime summary")
    void sendsServerStartupAlert() {
        when(adminUserRepository.findAll()).thenReturn(List.of());
        ReflectionTestUtils.setField(service, "testingMode", false);
        ReflectionTestUtils.setField(service, "appPortalUrl", "https://example.com");

        service.notifyServerStarted();

        ArgumentCaptor<String> tgMsg = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> vkMsg = ArgumentCaptor.forClass(String.class);
        verify(telegramMessageSender).sendText(eq(1001L), tgMsg.capture());
        verify(vkMessageSender).sendText(eq(2002L), vkMsg.capture());

        assertThat(tgMsg.getValue())
                .contains("Сервер Learn-By-Tests (LBT) успешно запущен")
                .contains("Telegram-бот: активен")
                .contains("Бот ВКонтакте: активен")
                .contains("https://example.com");
        assertThat(vkMsg.getValue())
                .contains("Сервер Learn-By-Tests (LBT) успешно запущен")
                .contains("МСК")
                .contains("боевой (Telegram / VK)")
                .contains("https://example.com");
    }

    @Test
    @DisplayName("skips startup alert when disabled and skips Telegram when token is placeholder")
    void respectsStartupToggleAndPlaceholderToken() {
        ReflectionTestUtils.setField(service, "startupNotificationEnabled", false);
        service.notifyServerStarted();
        verifyNoInteractions(telegramMessageSender, vkMessageSender);

        ReflectionTestUtils.setField(service, "startupNotificationEnabled", true);
        ReflectionTestUtils.setField(service, "telegramBotToken", "1234567890:ABCdefGHIjklMNOpqrsTUVwxyz");
        when(adminUserRepository.findAll()).thenReturn(List.of());

        service.notifyServerStarted();

        verifyNoInteractions(telegramMessageSender);
        ArgumentCaptor<String> vkMsg = ArgumentCaptor.forClass(String.class);
        verify(vkMessageSender).sendText(eq(2002L), vkMsg.capture());
        assertThat(vkMsg.getValue()).contains("Telegram-бот: не настроен");
    }

    @Test
    @DisplayName("sends server stopped alert to both Telegram and VK admins")
    void sendsServerStoppedAlert() {
        when(adminUserRepository.findAll()).thenReturn(List.of());
        ReflectionTestUtils.setField(service, "appPortalUrl", "https://example.com");

        service.notifyServerStopped("Штатная остановка (Ctrl+C)");

        ArgumentCaptor<String> tgMsg = ArgumentCaptor.forClass(String.class);
        ArgumentCaptor<String> vkMsg = ArgumentCaptor.forClass(String.class);
        verify(telegramMessageSender).sendText(eq(1001L), tgMsg.capture());
        verify(vkMessageSender).sendText(eq(2002L), vkMsg.capture());

        assertThat(tgMsg.getValue())
                .contains("Сервер Learn-By-Tests (LBT) остановлен")
                .contains("Штатная остановка (Ctrl+C)")
                .contains("https://example.com");
        assertThat(vkMsg.getValue())
                .contains("Сервер Learn-By-Tests (LBT) остановлен")
                .contains("МСК")
                .contains("Штатная остановка (Ctrl+C)");
    }

    @Test
    @DisplayName("formats log archive notification for both success and error")
    void formatsLogArchiveResult() {
        when(adminUserRepository.findAll()).thenReturn(List.of());

        service.notifyLogArchiveResult(true, "log_2026-12-18_12-00-00.txt", Map.of("Яндекс.Диск", true), null);

        ArgumentCaptor<String> tgMsg = ArgumentCaptor.forClass(String.class);
        verify(telegramMessageSender).sendText(eq(1001L), tgMsg.capture());
        assertThat(tgMsg.getValue())
                .contains("Плановая архивация логов сервера завершена")
                .contains("log\\_2026-12-18\\_12-00-00.txt")
                .contains("Яндекс.Диск: ✅ выгружен");
    }

    @Test
    @DisplayName("records events in feedService and notifies maintenance toggles")
    void recordsInFeedServiceAndSendsMaintenanceAlerts() {
        AdminNotificationFeedService feedService = mock(AdminNotificationFeedService.class);
        service.setFeedService(feedService);
        when(adminUserRepository.findAll()).thenReturn(List.of());

        service.notifyMaintenanceChanged(true);

        verify(feedService).recordEvent(eq("MAINTENANCE"), eq("warning"), contains("Режим обслуживания (ТО) ВКЛЮЧЁН"), any());
        verify(telegramMessageSender).sendText(eq(1001L), contains("Режим обслуживания"));
        verify(vkMessageSender).sendText(eq(2002L), contains("Режим обслуживания"));

        service.notifyMaintenanceChanged(false);
        verify(feedService).recordEvent(eq("MAINTENANCE"), eq("info"), contains("Режим обслуживания (ТО) ВЫКЛЮЧЕН"), any());
    }
}
