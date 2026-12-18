package com.lbt.telegram_learning_bot.scheduler;

import com.lbt.telegram_learning_bot.service.AdminNotificationService;
import com.lbt.telegram_learning_bot.service.BackupService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.Map;

@Slf4j
@Component
public class BackupScheduler {

    private final BackupService backupService;
    private AdminNotificationService adminNotificationService;

    public BackupScheduler(BackupService backupService) {
        this.backupService = backupService;
    }

    @Autowired(required = false)
    public void setAdminNotificationService(AdminNotificationService adminNotificationService) {
        this.adminNotificationService = adminNotificationService;
    }

    @Scheduled(cron = "0 0 0 * * ?", zone = "Europe/Moscow")
    public void scheduledBackup() {
        log.info("Starting scheduled database backup");
        try {
            BackupService.BackupResult result = backupService.createAndUploadBackup();
            log.info("Scheduled backup completed successfully: {}", result.fileName());
            for (Map.Entry<String, Boolean> entry : result.uploadResults().entrySet()) {
                log.info("  {} upload: {}", entry.getKey(), entry.getValue() ? "SUCCESS" : "FAILED");
            }
            if (adminNotificationService != null) {
                adminNotificationService.notifyBackupResult(true, result.fileName(), result.uploadResults(), null);
            }
        } catch (Exception e) {
            log.error("Scheduled backup failed", e);
            if (adminNotificationService != null) {
                adminNotificationService.notifyBackupResult(true, null, Map.of(), e);
            }
        }
    }
}