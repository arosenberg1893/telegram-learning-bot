package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.service.cloud.CloudStorageFacade;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("ServerLogService")
class ServerLogServiceTest {

    @Mock
    private CloudStorageFacade cloudStorageFacade;

    private ServerLogService service;

    @BeforeEach
    void setUp() {
        service = new ServerLogService(cloudStorageFacade);
    }

    @Test
    @DisplayName("reads existing log file and uploads to all clouds with log_ prefix")
    void uploadsExistingLogFile() throws Exception {
        File tempLog = File.createTempFile("test_backend_", ".log");
        tempLog.deleteOnExit();
        Files.writeString(tempLog.toPath(), "2026-12-18 INFO Server started successfully\n2026-12-18 DEBUG Polling updates");

        ReflectionTestUtils.setField(service, "configuredLogFile", tempLog.getAbsolutePath());
        when(cloudStorageFacade.uploadToAll(any(), anyString()))
                .thenReturn(Map.of("Яндекс.Диск", true, "Google Drive", true));
        when(cloudStorageFacade.listBackups(eq("log_"))).thenReturn(List.of());

        ServerLogService.LogArchiveResult result = service.uploadCurrentLogsToCloud();

        assertThat(result.fileName()).startsWith("log_").endsWith(".txt");
        assertThat(result.sizeBytes()).isGreaterThan(0);
        assertThat(result.uploadResults()).containsEntry("Яндекс.Диск", true);

        ArgumentCaptor<byte[]> dataCaptor = ArgumentCaptor.forClass(byte[].class);
        ArgumentCaptor<String> nameCaptor = ArgumentCaptor.forClass(String.class);
        verify(cloudStorageFacade).uploadToAll(dataCaptor.capture(), nameCaptor.capture());

        String content = new String(dataCaptor.getValue(), StandardCharsets.UTF_8);
        assertThat(content).contains("Server started successfully");
    }

    @Test
    @DisplayName("falls back gracefully when log file is absent or empty")
    void fallbackWhenLogFileAbsent() throws Exception {
        ReflectionTestUtils.setField(service, "configuredLogFile", "./non_existent_path.log");
        when(cloudStorageFacade.uploadToAll(any(), anyString()))
                .thenReturn(Map.of("Яндекс.Диск", true));
        when(cloudStorageFacade.listBackups(eq("log_"))).thenReturn(List.of());

        ServerLogService.LogArchiveResult result = service.uploadCurrentLogsToCloud();

        assertThat(result.fileName()).startsWith("log_").endsWith(".txt");
        byte[] bytes = service.getCurrentLogBytes();
        String fallbackStr = new String(bytes, StandardCharsets.UTF_8);
        assertThat(fallbackStr).contains("Learn-By-Tests (LBT) Server Log Snapshot");
    }

    @Test
    @DisplayName("rotates old log files keeping up to MAX_LOGS_TO_KEEP (48)")
    void rotatesOldLogsExceedingLimit() throws Exception {
        List<String> mockLogs = new ArrayList<>();
        for (int i = 55; i >= 1; i--) {
            mockLogs.add(String.format("log_2026-12-18_%02d-00-00.txt", i));
        }

        when(cloudStorageFacade.uploadToAll(any(), anyString()))
                .thenReturn(Map.of("Яндекс.Диск", true));
        when(cloudStorageFacade.listBackups(eq("log_"))).thenReturn(mockLogs);

        service.uploadCurrentLogsToCloud();

        // 55 - 48 = 7 old files deleted
        verify(cloudStorageFacade, times(7)).deleteFile(anyString());
    }
}
