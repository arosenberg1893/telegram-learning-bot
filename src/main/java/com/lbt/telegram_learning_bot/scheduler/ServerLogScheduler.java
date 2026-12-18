package com.lbt.telegram_learning_bot.scheduler;

import com.lbt.telegram_learning_bot.service.AdminNotificationService;
import com.lbt.telegram_learning_bot.service.ServerLogService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Map;

@Slf4j
@Component
public class ServerLogScheduler {

    private final ServerLogService serverLogService;
    private AdminNotificationService adminNotificationService;

    public ServerLogScheduler(ServerLogService serverLogService) {
        this.serverLogService = serverLogService;
    }

    @Autowired(required = false)
    public void setAdminNotificationService(AdminNotificationService adminNotificationService) {
        this.adminNotificationService = adminNotificationService;
    }

    /**
     * Каждый час (в 15 минут каждого часа) автоматически выгружает снимок логов сервера в облачные хранилища.
     */
    @Scheduled(cron = "0 15 * * * ?", zone = "Europe/Moscow")
    public void scheduledLogArchive() {
        log.info("Starting hourly scheduled server log archiving");
        try {
            ServerLogService.LogArchiveResult result = serverLogService.uploadCurrentLogsToCloud();
            log.info("Scheduled server log archiving completed: {} ({} bytes)", result.fileName(), result.sizeBytes());
            for (Map.Entry<String, Boolean> entry : result.uploadResults().entrySet()) {
                log.info("  {} upload: {}", entry.getKey(), entry.getValue() ? "SUCCESS" : "FAILED");
            }
        } catch (Exception e) {
            log.error("Scheduled server log archiving failed", e);
            if (adminNotificationService != null) {
                adminNotificationService.notifyLogArchiveResult(true, null, Map.of(), e);
            }
        }
    }
}
