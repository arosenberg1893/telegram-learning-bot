package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.dto.BackupInfo;
import com.lbt.telegram_learning_bot.service.cloud.CloudStorageFacade;
import com.lbt.telegram_learning_bot.service.cloud.CloudStorageService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("BackupService и CloudStorageFacade")
class BackupServiceAndCloudTest {

    @Mock private CloudStorageService primaryCloud;
    @Mock private CloudStorageService secondaryCloud;

    @Test
    @DisplayName("CloudStorageFacade.upload переключается на резервное хранилище при сбое первого")
    void facadeFallsBackToSecondaryCloud() throws Exception {
        when(primaryCloud.getName()).thenReturn("YandexDisk");
        when(secondaryCloud.getName()).thenReturn("GoogleDrive");
        when(primaryCloud.upload(any(), anyString())).thenThrow(new RuntimeException("503"));
        when(secondaryCloud.upload(any(), anyString())).thenReturn("https://drive.google.com/file/1");

        CloudStorageFacade facade = new CloudStorageFacade(List.of(primaryCloud, secondaryCloud));
        String link = facade.uploadWithFallback(new byte[]{1, 2}, "test.pdf");

        assertThat(link).isEqualTo("https://drive.google.com/file/1");
    }

    @Test
    @DisplayName("CloudStorageFacade.upload бросает исключение если отказали все хранилища")
    void facadeThrowsWhenAllFail() throws Exception {
        when(primaryCloud.getName()).thenReturn("YandexDisk");
        when(primaryCloud.upload(any(), anyString())).thenThrow(new RuntimeException("fail"));

        CloudStorageFacade facade = new CloudStorageFacade(List.of(primaryCloud));
        assertThatThrownBy(() -> facade.upload(new byte[]{1}, "a.pdf"))
                .isInstanceOf(RuntimeException.class)
                .hasMessageContaining("All cloud storage services failed");
    }

    @Test
    @DisplayName("CloudStorageFacade.uploadToAll возвращает карту успехов по всем сервисам")
    void facadeUploadToAllReportsPerServiceStatus() throws Exception {
        when(primaryCloud.getName()).thenReturn("YandexDisk");
        when(secondaryCloud.getName()).thenReturn("GoogleDrive");
        when(primaryCloud.upload(any(), anyString())).thenReturn("ok-1");
        when(secondaryCloud.upload(any(), anyString())).thenReturn("ok-2");

        CloudStorageFacade facade = new CloudStorageFacade(List.of(primaryCloud, secondaryCloud));
        Map<String, Boolean> res = facade.uploadToAll(new byte[]{1, 2}, "backup_2026-01-01_12-00-00.dump");

        assertThat(res).containsEntry("YandexDisk", true).containsEntry("GoogleDrive", true);
    }

    @Test
    @DisplayName("CloudStorageFacade.listBackupFiles дедуплицирует и сортирует файлы по убыванию имени")
    void facadeListBackupFilesDeduplicatesAndSortsDescending() throws Exception {
        when(primaryCloud.listBackupFiles("backup_")).thenReturn(List.of(
                new CloudStorageService.BackupFileInfo("backup_2026-01-01_10-00-00.dump", 100),
                new CloudStorageService.BackupFileInfo("backup_2026-01-02_10-00-00.dump", 200)
        ));
        when(secondaryCloud.listBackupFiles("backup_")).thenReturn(List.of(
                new CloudStorageService.BackupFileInfo("backup_2026-01-02_10-00-00.dump", 999),
                new CloudStorageService.BackupFileInfo("backup_2026-01-03_10-00-00.dump", 300)
        ));

        CloudStorageFacade facade = new CloudStorageFacade(List.of(primaryCloud, secondaryCloud));
        List<CloudStorageService.BackupFileInfo> files = facade.listBackupFiles("backup_");

        assertThat(files).extracting(CloudStorageService.BackupFileInfo::fileName)
                .containsExactly(
                        "backup_2026-01-03_10-00-00.dump",
                        "backup_2026-01-02_10-00-00.dump",
                        "backup_2026-01-01_10-00-00.dump"
                );
        assertThat(files.get(1).sizeBytes()).isEqualTo(200);
    }

    @Test
    @DisplayName("BackupService.getLatestBackups сортирует от новых к старым и ограничивает 7 записями")
    void backupServiceReturnsLatest7SortedDescending() throws Exception {
        CloudStorageFacade facade = mock(CloudStorageFacade.class);
        when(facade.listBackupFiles("backup_")).thenReturn(List.of(
                new CloudStorageService.BackupFileInfo("backup_2026-01-01_00-00-00.dump", 10),
                new CloudStorageService.BackupFileInfo("backup_2026-01-02_00-00-00.dump", 20),
                new CloudStorageService.BackupFileInfo("backup_2026-01-03_00-00-00.dump", 30),
                new CloudStorageService.BackupFileInfo("backup_2026-01-04_00-00-00.dump", 40),
                new CloudStorageService.BackupFileInfo("backup_2026-01-05_00-00-00.dump", 50),
                new CloudStorageService.BackupFileInfo("backup_2026-01-06_00-00-00.dump", 60),
                new CloudStorageService.BackupFileInfo("backup_2026-01-07_00-00-00.dump", 70),
                new CloudStorageService.BackupFileInfo("backup_2026-01-08_00-00-00.dump", 80),
                new CloudStorageService.BackupFileInfo("backup_pre_restore_2026-01-09_00-00-00.dump", 90)
        ));

        BackupService backupService = new BackupService(facade);
        List<BackupInfo> backups = backupService.getLatestBackups();

        assertThat(backups).hasSize(7);
        assertThat(backups.get(0).getFileName()).isEqualTo("backup_pre_restore_2026-01-09_00-00-00.dump");
        assertThat(backups.get(0).getTimestamp()).isEqualTo(LocalDateTime.of(2026, 1, 9, 0, 0, 0));
        assertThat(backups.get(6).getFileName()).isEqualTo("backup_2026-01-03_00-00-00.dump");
    }
}
