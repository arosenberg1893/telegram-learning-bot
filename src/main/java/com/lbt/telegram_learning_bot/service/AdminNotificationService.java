package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.AdminUserRepository;
import com.lbt.telegram_learning_bot.repository.LinkedAccountRepository;
import com.lbt.telegram_learning_bot.telegram.TelegramMessageSender;
import com.lbt.telegram_learning_bot.util.PortalUrlResolver;
import com.lbt.telegram_learning_bot.vk.VkMessageSender;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

@Slf4j
@Service
public class AdminNotificationService {

    private static final ZoneId MOSCOW_ZONE = ZoneId.of("Europe/Moscow");
    private static final DateTimeFormatter STARTUP_TIME_FORMAT = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm:ss");
    private static final String PLACEHOLDER_TG_TOKEN = "1234567890:ABCdefGHIjklMNOpqrsTUVwxyz";

    private final AdminUserRepository adminUserRepository;
    private final LinkedAccountRepository linkedAccountRepository;
    private final TelegramMessageSender telegramMessageSender;
    private final VkMessageSender vkMessageSender;
    private AdminNotificationFeedService feedService;

    @Value("${telegram.bot.token:}")
    private String telegramBotToken;

    @Value("${admin.user-id:}")
    private Long configuredAdminTelegramId;

    @Value("${admin.vk-user-id:}")
    private Long configuredAdminVkId;

    @Value("${admin.startup-notification.enabled:true}")
    private boolean startupNotificationEnabled = true;

    @Value("${testing.mode:false}")
    private boolean testingMode = false;

    @Value("${app.portal-url:}")
    private String appPortalUrl = "";

    @Value("${render.external-url:}")
    private String renderExternalUrl = "";

    @Value("${render.external-hostname:}")
    private String renderExternalHostname = "";

    private String getEffectivePortalUrl() {
        return PortalUrlResolver.resolve(appPortalUrl, renderExternalUrl, renderExternalHostname);
    }

    private final AtomicInteger hourlyTgLogins = new AtomicInteger(0);
    private final AtomicInteger hourlyVkLogins = new AtomicInteger(0);
    private final AtomicInteger hourlyQuestionsAnswered = new AtomicInteger(0);
    private final AtomicInteger hourlyTestsCompleted = new AtomicInteger(0);
    private final Set<String> hourlyActiveCourses = new LinkedHashSet<>();

    public AdminNotificationService(
            AdminUserRepository adminUserRepository,
            LinkedAccountRepository linkedAccountRepository,
            @Autowired(required = false) TelegramMessageSender telegramMessageSender,
            @Autowired(required = false) VkMessageSender vkMessageSender
    ) {
        this(adminUserRepository, linkedAccountRepository, telegramMessageSender, vkMessageSender, null);
    }

    @Autowired
    public AdminNotificationService(
            AdminUserRepository adminUserRepository,
            LinkedAccountRepository linkedAccountRepository,
            @Autowired(required = false) TelegramMessageSender telegramMessageSender,
            @Autowired(required = false) VkMessageSender vkMessageSender,
            @Autowired(required = false) AdminNotificationFeedService feedService
    ) {
        this.adminUserRepository = adminUserRepository;
        this.linkedAccountRepository = linkedAccountRepository;
        this.telegramMessageSender = telegramMessageSender;
        this.vkMessageSender = vkMessageSender;
        this.feedService = feedService;
    }

    @Autowired(required = false)
    public void setFeedService(AdminNotificationFeedService feedService) {
        this.feedService = feedService;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        if (!startupNotificationEnabled) {
            return;
        }
        Thread startupAlertThread = new Thread(() -> {
            try {
                notifyServerStarted();
            } catch (Exception e) {
                log.warn("Failed to send startup admin notification: {}", e.getMessage());
            }
        }, "admin-startup-alert");
        startupAlertThread.setDaemon(true);
        startupAlertThread.start();
    }

    public void notifyServerStarted() {
        if (!startupNotificationEnabled) {
            return;
        }
        boolean tgReady = isTelegramConfigured();
        boolean vkReady = vkMessageSender != null;

        String startedAt = ZonedDateTime.now(MOSCOW_ZONE).format(STARTUP_TIME_FORMAT) + " МСК";
        String header = "🟢 Сервер Learn-By-Tests (LBT) успешно запущен";

        List<String> lines = new ArrayList<>();
        lines.add("• Время запуска: " + startedAt);
        lines.add("• Telegram-бот: " + (tgReady ? "активен" : "не настроен"));
        lines.add("• Бот ВКонтакте: " + (vkReady ? "активен" : "отключён"));
        lines.add("• Режим авторизации: " + (testingMode ? "тестовый (TESTING_MODE=true)" : "боевой (Telegram / VK)"));
        lines.add("• Режим ТО: ВКЛЮЧЁН по умолчанию при запуске (отключите в админ-панели)");
        String effectivePortalUrl = getEffectivePortalUrl();
        if (!effectivePortalUrl.isEmpty()) {
            lines.add("• Портал: " + effectivePortalUrl);
        }

        deliverAlert("STARTUP", "success", header, lines);
    }

    @EventListener(ContextClosedEvent.class)
    public void onContextClosed() {
        if (!startupNotificationEnabled) {
            return;
        }
        try {
            notifyServerStopped("Штатная остановка (сигнал завершения процесса / Ctrl+C)");
        } catch (Exception e) {
            log.warn("Failed to send shutdown admin notification: {}", e.getMessage());
        }
    }

    public void notifyServerStopped(String reason) {
        if (!startupNotificationEnabled) {
            return;
        }
        String stoppedAt = ZonedDateTime.now(MOSCOW_ZONE).format(STARTUP_TIME_FORMAT) + " МСК";
        String header = "🔴 Сервер Learn-By-Tests (LBT) остановлен";

        List<String> lines = new ArrayList<>();
        lines.add("• Время остановки: " + stoppedAt);
        if (reason != null && !reason.isBlank()) {
            lines.add("• Причина: " + reason.trim());
        }
        String effectivePortalUrl = getEffectivePortalUrl();
        if (!effectivePortalUrl.isEmpty()) {
            lines.add("• Портал: " + effectivePortalUrl);
        }

        deliverAlert("SHUTDOWN", "warning", header, lines);
    }

    public void notifyMaintenanceChanged(boolean enabled) {
        String header = enabled
                ? "🔧 Режим обслуживания (ТО) ВКЛЮЧЁН"
                : "✅ Режим обслуживания (ТО) ВЫКЛЮЧЕН";

        String changedAt = ZonedDateTime.now(MOSCOW_ZONE).format(STARTUP_TIME_FORMAT) + " МСК";
        List<String> lines = new ArrayList<>();
        lines.add("• Время изменения: " + changedAt);
        lines.add(enabled
                ? "• Статус: Доступ для обычных пользователей закрыт"
                : "• Статус: Портал и боты работают в штатном режиме");
        String effectivePortalUrl = getEffectivePortalUrl();
        if (!effectivePortalUrl.isEmpty()) {
            lines.add("• Портал: " + effectivePortalUrl);
        }

        deliverAlert("MAINTENANCE", enabled ? "warning" : "info", header, lines);
    }

    public void notifyLogArchiveResult(boolean scheduled, String fileName, Map<String, Boolean> uploadResults, Throwable error) {
        String header = error == null
                ? (scheduled ? "📋 Плановая архивация логов сервера завершена" : "📋 Архивация логов сервера завершена")
                : (scheduled ? "🚨 Ошибка плановой архивации логов сервера" : "🚨 Ошибка архивации логов сервера");

        List<String> lines = new ArrayList<>();
        if (error != null) {
            String errMsg = error.getMessage() != null && !error.getMessage().isBlank()
                    ? truncate(error.getMessage(), 350)
                    : error.getClass().getSimpleName();
            lines.add("Причина: " + errMsg);
        } else {
            if (fileName != null && !fileName.isBlank()) {
                lines.add("Файл: " + fileName);
            }
            if (uploadResults == null || uploadResults.isEmpty()) {
                lines.add("Облачные хранилища: облака не настроены");
            } else {
                for (Map.Entry<String, Boolean> entry : uploadResults.entrySet()) {
                    String status = Boolean.TRUE.equals(entry.getValue()) ? "✅ выгружен" : "❌ ошибка";
                    lines.add("• " + entry.getKey() + ": " + status);
                }
            }
        }

        deliverAlert("LOG_ARCHIVE", error == null ? "info" : "error", header, lines);
    }

    private boolean isTelegramConfigured() {
        return telegramMessageSender != null
                && telegramBotToken != null
                && !telegramBotToken.isBlank()
                && !PLACEHOLDER_TG_TOKEN.equals(telegramBotToken.trim());
    }

    public void notifyBackupResult(boolean scheduled, String fileName, Map<String, Boolean> uploadResults, Throwable error) {
        String header = error == null
                ? (scheduled ? "💾 Плановое резервное копирование БД завершено" : "💾 Резервное копирование БД завершено")
                : (scheduled ? "🚨 Ошибка планового резервного копирования БД" : "🚨 Ошибка резервного копирования БД");

        List<String> lines = new ArrayList<>();
        if (error != null) {
            String errMsg = error.getMessage() != null && !error.getMessage().isBlank()
                    ? truncate(error.getMessage(), 350)
                    : error.getClass().getSimpleName();
            lines.add("Причина: " + errMsg);
        } else {
            if (fileName != null && !fileName.isBlank()) {
                lines.add("Файл: " + fileName);
            }
            if (uploadResults == null || uploadResults.isEmpty()) {
                lines.add("Облачные хранилища: локальный дамп создан, облака не настроены");
            } else {
                for (Map.Entry<String, Boolean> entry : uploadResults.entrySet()) {
                    String status = Boolean.TRUE.equals(entry.getValue()) ? "✅ выгружен" : "❌ ошибка";
                    lines.add("• " + entry.getKey() + ": " + status);
                }
            }
        }

        deliverAlert("BACKUP", error == null ? "success" : "error", header, lines);
    }

    public void notifyNewBugReport(QuestionBugReport report) {
        if (report == null) return;

        Question q = report.getQuestion();
        Block block = q != null ? q.getBlock() : null;
        Topic topic = block != null ? block.getTopic() : null;
        Section section = topic != null ? topic.getSection() : null;
        Course course = section != null ? section.getCourse() : null;

        List<String> pathParts = new ArrayList<>();
        if (course != null && course.getTitle() != null && !course.getTitle().isBlank()) {
            pathParts.add(course.getTitle().trim());
        }
        if (section != null && section.getTitle() != null && !section.getTitle().isBlank()) {
            pathParts.add(section.getTitle().trim());
        }
        if (topic != null && topic.getTitle() != null && !topic.getTitle().isBlank()) {
            pathParts.add(topic.getTitle().trim());
        }
        if (block != null) {
            int idx = block.getOrderIndex() != null ? block.getOrderIndex() : 0;
            pathParts.add("Блок " + (idx + 1));
        }

        String header = report.getId() != null
                ? "🐞 Получен новый багрепорт #" + report.getId()
                : "🐞 Получен новый багрепорт";

        List<String> lines = new ArrayList<>();
        if (!pathParts.isEmpty()) {
            lines.add("Раздел: " + String.join(" › ", pathParts));
        }
        if (q != null && q.getId() != null) {
            StringBuilder qLine = new StringBuilder("Вопрос #" + q.getId());
            if (q.getPrototypeQuestion() != null && q.getPrototypeQuestion().getId() != null) {
                qLine.append(" (вариант-двойник, осн. #").append(q.getPrototypeQuestion().getId()).append(")");
            }
            lines.add(qLine.toString());
        }
        String reporter = report.getReporterName() != null && !report.getReporterName().isBlank()
                ? report.getReporterName().trim()
                : "Пользователь";
        if (report.getReporterUserId() != null) {
            lines.add("Отправитель: " + reporter + " (ID: " + report.getReporterUserId() + ")");
        } else {
            lines.add("Отправитель: " + reporter);
        }
        if (q != null && q.getText() != null && !q.getText().isBlank()) {
            lines.add("Вопрос: " + truncate(q.getText(), 180));
        }
        if (report.getDescription() != null && !report.getDescription().isBlank()) {
            lines.add("Описание: " + truncate(report.getDescription(), 500));
        }

        deliverAlert("BUG_REPORT", "warning", header, lines);
    }

    public void recordAuthLogin(Platform platform) {
        if (platform == Platform.TELEGRAM) {
            hourlyTgLogins.incrementAndGet();
        } else if (platform == Platform.VK) {
            hourlyVkLogins.incrementAndGet();
        }
    }

    public void recordQuestionAnswered(String courseTitle) {
        hourlyQuestionsAnswered.incrementAndGet();
        addCourseTitle(courseTitle);
    }

    public void recordTestCompleted(String courseTitle) {
        hourlyTestsCompleted.incrementAndGet();
        addCourseTitle(courseTitle);
    }

    private void addCourseTitle(String courseTitle) {
        if (courseTitle != null && !courseTitle.isBlank()) {
            synchronized (hourlyActiveCourses) {
                hourlyActiveCourses.add(courseTitle.trim());
            }
        }
    }

    @Scheduled(cron = "0 0 * * * ?", zone = "Europe/Moscow")
    public void sendHourlyDigest() {
        int tgLogins = hourlyTgLogins.getAndSet(0);
        int vkLogins = hourlyVkLogins.getAndSet(0);
        int questions = hourlyQuestionsAnswered.getAndSet(0);
        int tests = hourlyTestsCompleted.getAndSet(0);
        List<String> courses;
        synchronized (hourlyActiveCourses) {
            courses = new ArrayList<>(hourlyActiveCourses);
            hourlyActiveCourses.clear();
        }

        if ((tgLogins + vkLogins == 0) && questions == 0 && tests == 0) {
            return;
        }

        String header = "📊 Сводка активности за последний час";
        List<String> lines = new ArrayList<>();
        lines.add("• Авторизовано через Telegram-бот: " + tgLogins + " пользователей");
        lines.add("• Авторизовано через бот ВКонтакте: " + vkLogins + " пользователей");
        lines.add("• Всего пройдено вопросов пользователями: " + questions);
        if (tests > 0) {
            lines.add("• Завершено итоговых тестов: " + tests);
        }
        lines.add("• В курсах: " + (courses.isEmpty() ? "нет активности по курсам" : String.join(", ", courses)));

        deliverAlert("HOURLY_DIGEST", "info", header, lines);
    }

    private void deliverAlert(String header, List<String> lines) {
        deliverAlert("SYSTEM_ALERT", "info", header, lines);
    }

    private void deliverAlert(String type, String severity, String header, List<String> lines) {
        if (feedService != null) {
            try {
                feedService.recordEvent(type, severity, header, lines);
            } catch (Exception e) {
                log.debug("Failed to record event in admin notification feed: {}", e.getMessage());
            }
        }

        AdminRecipients recipients = resolveRecipients();
        if (recipients.tgTargets().isEmpty() && recipients.vkTargets().isEmpty()) {
            return;
        }

        if (isTelegramConfigured()) {
            String tgText = formatTelegramMessage(header, lines);
            for (Long tgUserId : recipients.tgTargets()) {
                try {
                    telegramMessageSender.sendText(tgUserId, tgText);
                } catch (Exception e) {
                    log.warn("Failed to send TG admin alert to {}: {}", tgUserId, e.getMessage());
                }
            }
        }

        if (vkMessageSender != null) {
            String vkText = formatPlainMessage(header, lines);
            for (Long vkUserId : recipients.vkTargets()) {
                try {
                    vkMessageSender.sendText(vkUserId, vkText);
                } catch (Exception e) {
                    log.warn("Failed to send VK admin alert to {}: {}", vkUserId, e.getMessage());
                }
            }
        }
    }

    AdminRecipients resolveRecipients() {
        Set<Long> tgTargets = new LinkedHashSet<>();
        Set<Long> vkTargets = new LinkedHashSet<>();

        if (configuredAdminTelegramId != null && configuredAdminTelegramId > 0) {
            tgTargets.add(configuredAdminTelegramId);
        }
        if (configuredAdminVkId != null && configuredAdminVkId > 0) {
            vkTargets.add(configuredAdminVkId);
        }

        List<AdminUser> admins = adminUserRepository != null ? adminUserRepository.findAll() : List.of();
        for (AdminUser admin : admins) {
            if (admin == null || admin.getUserId() == null) continue;
            Long internalId = admin.getUserId();
            List<LinkedAccount> accounts = linkedAccountRepository != null
                    ? linkedAccountRepository.findByInternalUserId(internalId)
                    : List.of();
            if (!accounts.isEmpty()) {
                for (LinkedAccount acc : accounts) {
                    if (acc.getExternalUserId() == null || acc.getExternalUserId() <= 0) continue;
                    if (acc.getPlatform() == Platform.TELEGRAM) {
                        tgTargets.add(acc.getExternalUserId());
                    } else if (acc.getPlatform() == Platform.VK) {
                        vkTargets.add(acc.getExternalUserId());
                    }
                }
            } else if (internalId > 0 && !vkTargets.contains(internalId)) {
                tgTargets.add(internalId);
            }
        }
        return new AdminRecipients(tgTargets, vkTargets);
    }

    private static String formatTelegramMessage(String header, List<String> lines) {
        StringBuilder sb = new StringBuilder("*");
        sb.append(escapeMarkdown(header)).append('*');
        if (!lines.isEmpty()) {
            sb.append("\n\n");
            for (int i = 0; i < lines.size(); i++) {
                if (i > 0) sb.append('\n');
                sb.append(escapeMarkdown(lines.get(i)));
            }
        }
        return sb.toString();
    }

    private static String formatPlainMessage(String header, List<String> lines) {
        StringBuilder sb = new StringBuilder(header);
        if (!lines.isEmpty()) {
            sb.append("\n\n");
            for (int i = 0; i < lines.size(); i++) {
                if (i > 0) sb.append('\n');
                sb.append(lines.get(i));
            }
        }
        return sb.toString();
    }

    static String escapeMarkdown(String input) {
        if (input == null) return "";
        return input
                .replace("_", "\\_")
                .replace("*", "\\*")
                .replace("`", "\\`")
                .replace("[", "\\[");
    }

    private static String truncate(String text, int maxLen) {
        if (text == null) return "";
        String cleaned = text.replace("\r", "").trim();
        if (cleaned.length() <= maxLen) return cleaned;
        return cleaned.substring(0, Math.max(0, maxLen - 1)) + "…";
    }

    record AdminRecipients(Set<Long> tgTargets, Set<Long> vkTargets) {}
}
