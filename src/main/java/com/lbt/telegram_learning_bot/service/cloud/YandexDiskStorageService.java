package com.lbt.telegram_learning_bot.service.cloud;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

@Slf4j
@Service
@Order(1)
public class YandexDiskStorageService implements CloudStorageService {

    private static final String API_BASE_URL = "https://cloud-api.yandex.net/v1/disk";
    private static final long EXPIRY_MINUTES_PDF = 15;
    private static final int MAX_BACKUPS_TO_LIST = 100;

    @Value("${yandex.disk.token:}")
    private String yandexToken;

    @Value("${cloud.storage.folder:}")
    private String rootFolderName;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final ConcurrentMap<String, Instant> expiryMap = new ConcurrentHashMap<>();

    @Override
    public String upload(byte[] data, String fileName) throws Exception {
        if (yandexToken == null || yandexToken.isBlank()) {
            throw new IllegalStateException("Yandex.Disk token is not configured");
        }

        boolean isBackup = fileName.startsWith("backup_");
        boolean isLog = fileName.startsWith("log_");
        String targetFolder = isBackup ? "bd_dumps" : (isLog ? "server_logs" : "temp_pdf");
        String fullFolderPath = getTargetFolderPath(targetFolder);
        ensureFolderPath(targetFolder);

        String remotePath = fullFolderPath + "/" + fileName;
        log.info("Uploading file to Yandex.Disk: {}", remotePath);

        String uploadUrl = getUploadUrl(remotePath);
        if (uploadUrl == null) {
            throw new RuntimeException("Failed to get upload URL from Yandex.Disk");
        }

        uploadFile(uploadUrl, data);

        String publicLink = getPublicLink(remotePath);
        if (publicLink == null) {
            throw new RuntimeException("Failed to get public link from Yandex.Disk");
        }

        if (!isBackup && !isLog) {
            expiryMap.put(UUID.randomUUID().toString(), Instant.now().plusSeconds(EXPIRY_MINUTES_PDF * 60));
            scheduleDeletion(remotePath);
        }

        return publicLink;
    }

    @Override
    public String getName() {
        return "Yandex.Disk";
    }

    @Override
    public List<String> listBackups(String prefix) throws Exception {
        if (yandexToken == null || yandexToken.isBlank()) {
            log.warn("Yandex.Disk token not configured, cannot list backups");
            return Collections.emptyList();
        }

        boolean isLog = prefix != null && prefix.startsWith("log_");
        String folder = isLog ? "server_logs" : "bd_dumps";
        ensureFolderPath(folder);

        String folderPath = getTargetFolderPath(folder);
        String encodedPath = URLEncoder.encode(folderPath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources?path=" + encodedPath + "&limit=" + MAX_BACKUPS_TO_LIST;
        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);

        int responseCode = conn.getResponseCode();
        if (responseCode == 404) {
            log.debug("Backup/log folder not found on Yandex.Disk (no files yet)");
            return Collections.emptyList();
        } else if (responseCode != 200) {
            log.error("Failed to list files, response code: {}", responseCode);
            return Collections.emptyList();
        }

        try (InputStream is = conn.getInputStream()) {
            JsonNode root = objectMapper.readTree(is);
            JsonNode items = root.path("_embedded").path("items");
            List<String> backups = new ArrayList<>();
            for (JsonNode item : items) {
                String name = item.path("name").asText();
                if (name.startsWith(prefix)) {
                    backups.add(name);
                }
            }
            backups.sort((a, b) -> b.compareTo(a));
            return backups;
        }
    }

    @Override
    public void deleteFile(String fileName) throws Exception {
        if (yandexToken == null || yandexToken.isBlank()) {
            log.warn("Yandex.Disk token not configured, cannot delete file: {}", fileName);
            return;
        }

        boolean isBackup = fileName.startsWith("backup_");
        boolean isLog = fileName.startsWith("log_");
        String targetFolder = isBackup ? "bd_dumps" : (isLog ? "server_logs" : "temp_pdf");
        String remotePath = getTargetFolderPath(targetFolder) + "/" + fileName;

        String encodedPath = URLEncoder.encode(remotePath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources?path=" + encodedPath + "&permanently=true";

        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("DELETE");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);

        int responseCode = conn.getResponseCode();
        if (responseCode != 204 && responseCode != 202) {
            log.error("Failed to delete file {}, response code: {}", fileName, responseCode);
            throw new RuntimeException("Delete failed with code: " + responseCode);
        }
        log.info("Deleted file from Yandex.Disk: {}", remotePath);
    }

    @Override
    public byte[] downloadFile(String fileName) throws Exception {
        if (yandexToken == null || yandexToken.isBlank()) {
            throw new IllegalStateException("Yandex.Disk token not configured");
        }

        boolean isBackup = fileName.startsWith("backup_");
        boolean isLog = fileName.startsWith("log_");
        String targetFolder = isBackup ? "bd_dumps" : (isLog ? "server_logs" : "temp_pdf");
        String remotePath = getTargetFolderPath(targetFolder) + "/" + fileName;

        String downloadUrl = getDownloadUrl(remotePath);
        if (downloadUrl == null) {
            throw new RuntimeException("Failed to get download URL for: " + fileName);
        }

        return downloadFromUrl(downloadUrl);
    }

    // ================== Работа с папками ==================

    private String normalizePath(String path) {
        if (path == null) return "";
        String clean = path.trim().replace('\\', '/');
        if (clean.startsWith("Файлы/")) {
            clean = clean.substring("Файлы/".length());
        } else if (clean.equalsIgnoreCase("Файлы")) {
            clean = "";
        }
        return clean.replaceAll("^/+", "").replaceAll("/+$", "");
    }

    private String getTargetFolderPath(String targetSubfolder) {
        String norm = normalizePath(rootFolderName);
        return norm.isEmpty() ? "/" + targetSubfolder : "/" + norm + "/" + targetSubfolder;
    }

    private void ensureFolderPath(String folderName) throws Exception {
        String fullPath = getTargetFolderPath(folderName);
        ensurePathExists(fullPath);
    }

    private void ensurePathExists(String fullPath) throws Exception {
        String clean = fullPath.replaceAll("^/+", "").replaceAll("/+$", "");
        if (clean.isEmpty()) return;
        String[] parts = clean.split("/+");
        StringBuilder current = new StringBuilder();
        for (String part : parts) {
            current.append("/").append(part);
            createFolderExact(current.toString());
        }
    }

    private void createFolderExact(String fullPath) throws Exception {
        String encodedPath = URLEncoder.encode(fullPath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources?path=" + encodedPath;

        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);
        int responseCode = conn.getResponseCode();
        if (responseCode == 200) {
            return; // папка уже есть
        }

        conn = (HttpURLConnection) new URL(API_BASE_URL + "/resources?path=" + encodedPath).openConnection();
        conn.setRequestMethod("PUT");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);
        responseCode = conn.getResponseCode();
        if (responseCode == 201 || responseCode == 409) {
            log.info("Ensured folder {} on Yandex.Disk (code {})", fullPath, responseCode);
        } else {
            log.warn("Failed to create folder {}, response code: {}", fullPath, responseCode);
        }
    }

    // ================== Вспомогательные методы загрузки/скачивания ==================

    private String getUploadUrl(String remotePath) throws Exception {
        String encodedPath = URLEncoder.encode(remotePath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources/upload?path=" + encodedPath + "&overwrite=true";

        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);

        int responseCode = conn.getResponseCode();
        if (responseCode != 200) {
            log.error("Failed to get upload URL, response code: {}", responseCode);
            return null;
        }

        try (InputStream is = conn.getInputStream()) {
            JsonNode root = objectMapper.readTree(is);
            return root.path("href").asText(null);
        }
    }

    private void uploadFile(String uploadUrl, byte[] fileData) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(uploadUrl).openConnection();
        conn.setRequestMethod("PUT");
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "application/octet-stream");

        try (OutputStream os = conn.getOutputStream()) {
            os.write(fileData);
            os.flush();
        }

        int responseCode = conn.getResponseCode();
        if (responseCode != 201) {
            log.error("Failed to upload file, response code: {}", responseCode);
            throw new RuntimeException("File upload failed with code: " + responseCode);
        }
    }

    private String getPublicLink(String remotePath) throws Exception {
        String encodedPath = URLEncoder.encode(remotePath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources/download?path=" + encodedPath;

        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);

        int responseCode = conn.getResponseCode();
        if (responseCode != 200) {
            log.error("Failed to get public link, response code: {}", responseCode);
            return null;
        }

        try (InputStream is = conn.getInputStream()) {
            JsonNode root = objectMapper.readTree(is);
            return root.path("href").asText(null);
        }
    }

    private String getDownloadUrl(String remotePath) throws Exception {
        String encodedPath = URLEncoder.encode(remotePath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources/download?path=" + encodedPath;

        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);

        int responseCode = conn.getResponseCode();
        if (responseCode != 200) {
            log.error("Failed to get download URL, response code: {}", responseCode);
            return null;
        }

        try (InputStream is = conn.getInputStream()) {
            JsonNode root = objectMapper.readTree(is);
            return root.path("href").asText(null);
        }
    }

    private byte[] downloadFromUrl(String urlString) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(30000);
        conn.setReadTimeout(30000);
        try (InputStream in = conn.getInputStream();
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int len;
            while ((len = in.read(buffer)) != -1) {
                out.write(buffer, 0, len);
            }
            return out.toByteArray();
        }
    }

    private void scheduleDeletion(String remotePath) {
        Thread.ofVirtual().start(() -> {
            try {
                Thread.sleep(EXPIRY_MINUTES_PDF * 60 * 1000);
                deleteFileByPath(remotePath);
                log.info("Deleted expired file from Yandex.Disk: {}", remotePath);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (Exception e) {
                log.error("Failed to delete expired file: {}", remotePath, e);
            }
        });
    }

    private void deleteFileByPath(String remotePath) throws Exception {
        String encodedPath = URLEncoder.encode(remotePath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources?path=" + encodedPath + "&permanently=true";

        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("DELETE");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);

        int responseCode = conn.getResponseCode();
        if (responseCode != 204 && responseCode != 202) {
            log.warn("Failed to delete file, response code: {}", responseCode);
        }
    }

    @Override
    public List<BackupFileInfo> listBackupFiles(String prefix) throws Exception {
        if (yandexToken == null || yandexToken.isBlank()) {
            log.warn("Yandex.Disk token not configured, cannot list backup files");
            return Collections.emptyList();
        }

        ensureFolderPath("bd_dumps");
        String folderPath = getTargetFolderPath("bd_dumps");
        String encodedPath = URLEncoder.encode(folderPath, StandardCharsets.UTF_8);
        String urlString = API_BASE_URL + "/resources?path=" + encodedPath + "&limit=" + MAX_BACKUPS_TO_LIST;
        HttpURLConnection conn = (HttpURLConnection) new URL(urlString).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("Authorization", "OAuth " + yandexToken);

        int responseCode = conn.getResponseCode();
        if (responseCode == 404) {
            log.debug("Backup folder not found on Yandex.Disk");
            return Collections.emptyList();
        } else if (responseCode != 200) {
            log.error("Failed to list backup files, response code: {}", responseCode);
            return Collections.emptyList();
        }

        try (InputStream is = conn.getInputStream()) {
            JsonNode root = objectMapper.readTree(is);
            JsonNode items = root.path("_embedded").path("items");
            List<BackupFileInfo> result = new ArrayList<>();
            for (JsonNode item : items) {
                String name = item.path("name").asText();
                if (name.startsWith(prefix)) {
                    long size = item.path("size").asLong();
                    result.add(new BackupFileInfo(name, size));
                }
            }
            // Сортировка по имени (новые сверху, т.к. имя содержит дату)
            result.sort((a, b) -> b.fileName().compareTo(a.fileName()));
            return result;
        }
    }
}