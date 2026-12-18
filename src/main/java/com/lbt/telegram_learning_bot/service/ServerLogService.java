package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.service.cloud.CloudStorageFacade;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class ServerLogService {

    private final CloudStorageFacade cloudStorageFacade;

    @Value("${logging.file.name:./logs/backend.log}")
    private String configuredLogFile;

    private static final int MAX_LOGS_TO_KEEP = 48; // сохраняем последние 48 часовых выгрузок (2 суток)
    private static final String LOG_PREFIX = "log_";
    private static final String LOG_SUFFIX = ".txt";
    private static final DateTimeFormatter DATE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss");

    public record LogArchiveResult(String fileName, long sizeBytes, Map<String, Boolean> uploadResults) {}

    public LogArchiveResult uploadCurrentLogsToCloud() throws Exception {
        byte[] logData = getCurrentLogBytes();
        String timestamp = LocalDateTime.now().format(DATE_FORMAT);
        String fileName = LOG_PREFIX + timestamp + LOG_SUFFIX;

        log.info("Starting upload of server log archive ({}, {} bytes) to cloud storages", fileName, logData.length);
        Map<String, Boolean> uploadResults = cloudStorageFacade.uploadToAll(logData, fileName);
        rotateLogs();
        return new LogArchiveResult(fileName, logData.length, uploadResults);
    }

    public byte[] getCurrentLogBytes() {
        Path logPath = resolveLogFilePath();
        if (logPath != null && Files.isRegularFile(logPath)) {
            try {
                byte[] data = Files.readAllBytes(logPath);
                if (data.length > 0) {
                    return data;
                }
            } catch (IOException e) {
                log.warn("Failed to read log file {}: {}", logPath, e.getMessage());
            }
        }

        // Fallback: если лог-файл ещё пуст или не инициализирован
        String fallback = "=== Learn-By-Tests (LBT) Server Log Snapshot ===\n" +
                "Timestamp: " + LocalDateTime.now() + "\n" +
                "Status: Active\n" +
                "Note: Log file (" + configuredLogFile + ") is currently empty or rotating.\n" +
                "JVM Total Memory: " + (Runtime.getRuntime().totalMemory() / (1024 * 1024)) + " MB\n" +
                "JVM Free Memory: " + (Runtime.getRuntime().freeMemory() / (1024 * 1024)) + " MB\n";
        return fallback.getBytes(StandardCharsets.UTF_8);
    }

    private Path resolveLogFilePath() {
        if (configuredLogFile != null && !configuredLogFile.isBlank()) {
            Path p = Paths.get(configuredLogFile);
            if (Files.exists(p)) return p;
        }
        Path defaultPath = Paths.get("./logs/backend.log");
        if (Files.exists(defaultPath)) return defaultPath;
        Path fallbackPath = Paths.get("./logs/telegram-bot.log");
        if (Files.exists(fallbackPath)) return fallbackPath;
        return configuredLogFile != null && !configuredLogFile.isBlank() ? Paths.get(configuredLogFile) : defaultPath;
    }

    private void rotateLogs() {
        try {
            List<String> allLogs = cloudStorageFacade.listBackups(LOG_PREFIX);
            if (allLogs.size() <= MAX_LOGS_TO_KEEP) {
                log.debug("No need to rotate cloud logs: {} files, limit {}", allLogs.size(), MAX_LOGS_TO_KEEP);
                return;
            }

            List<String> sorted = allLogs.stream()
                    .distinct()
                    .sorted(Comparator.reverseOrder())
                    .toList();

            List<String> toDelete = sorted.subList(MAX_LOGS_TO_KEEP, sorted.size());
            for (String fileName : toDelete) {
                log.info("Deleting old cloud log archive: {}", fileName);
                cloudStorageFacade.deleteFile(fileName);
            }
        } catch (Exception e) {
            log.error("Failed to rotate cloud log archives", e);
        }
    }
}
