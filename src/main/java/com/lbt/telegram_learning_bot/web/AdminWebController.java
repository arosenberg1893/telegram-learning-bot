package com.lbt.telegram_learning_bot.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.bot.PendingImage;
import com.lbt.telegram_learning_bot.dto.*;
import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Pattern;

import static com.lbt.telegram_learning_bot.util.Constants.ENTITY_BLOCK;
import static com.lbt.telegram_learning_bot.util.Constants.ENTITY_QUESTION;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminWebController {

    private static final Pattern SAFE_BACKUP_NAME = Pattern.compile("^backup(?:_pre_restore)?_\\d{4}-\\d{2}-\\d{2}_\\d{2}-\\d{2}-\\d{2}\\.dump$");

    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final TopicRepository topicRepository;
    private final QuestionRepository questionRepository;
    private final BlockImageRepository blockImageRepository;
    private final QuestionImageRepository questionImageRepository;
    private final CourseImportService courseImportService;
    private final ZipCourseImportService zipCourseImportService;
    private final ImageStorageService imageStorageService;
    private final BackupService backupService;
    private final MaintenanceModeService maintenanceModeService;
    private final ServerLogService serverLogService;
    private final ObjectMapper objectMapper;
    private AdminNotificationService adminNotificationService;
    private AdminNotificationFeedService adminNotificationFeedService;

    @Autowired(required = false)
    public void setAdminNotificationService(AdminNotificationService adminNotificationService) {
        this.adminNotificationService = adminNotificationService;
    }

    @Autowired(required = false)
    public void setAdminNotificationFeedService(AdminNotificationFeedService adminNotificationFeedService) {
        this.adminNotificationFeedService = adminNotificationFeedService;
    }

    @GetMapping("/overview")
    @Transactional(readOnly = true)
    public AdminOverviewDto overview() {
        long pending = courseRepository.findAll().stream()
                .mapToLong(c -> courseImportService.collectCourseImages(c.getId()).size())
                .sum();
        int backups = backupService.getLatestBackups().size();
        long unread = adminNotificationFeedService != null ? adminNotificationFeedService.getUnreadCount() : 0L;
        return new AdminOverviewDto(
                courseRepository.count(),
                sectionRepository.count(),
                topicRepository.count(),
                questionRepository.count(),
                pending,
                maintenanceModeService.isMaintenance(),
                backups,
                unread
        );
    }

    @GetMapping("/courses")
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listCoursesTree() {
        return courseRepository.findAll().stream().map(c -> {
            List<Section> sections = sectionRepository.findByCourseIdOrderByOrderIndexAsc(c.getId());
            List<Map<String, Object>> secList = sections.stream().map(s -> {
                List<Topic> topics = topicRepository.findBySectionIdOrderByOrderIndexAsc(s.getId());
                List<Map<String, Object>> topicList = topics.stream().map(t -> Map.<String, Object>of(
                        "id", t.getId(),
                        "title", t.getTitle(),
                        "description", t.getDescription() != null ? t.getDescription() : "",
                        "questionCount", questionRepository.countByTopicId(t.getId())
                )).toList();
                return Map.<String, Object>of(
                        "id", s.getId(),
                        "title", s.getTitle(),
                        "description", s.getDescription() != null ? s.getDescription() : "",
                        "topics", topicList
                );
            }).toList();

            int pending = courseImportService.collectCourseImages(c.getId()).size();
            return Map.<String, Object>of(
                    "id", c.getId(),
                    "title", c.getTitle(),
                    "description", c.getDescription() != null ? c.getDescription() : "",
                    "strictMode", c.isStrictModeEnabled(),
                    "testQuestionsPerBlock", c.getEffectiveTestQuestionsPerBlock(),
                    "pendingImages", pending,
                    "sections", secList
            );
        }).toList();
    }

    @PostMapping("/courses/import-json")
    public Map<String, Object> importCourseJson(@RequestBody String jsonBody) throws Exception {
        if (jsonBody == null || jsonBody.isBlank()) {
            throw new IllegalArgumentException("JSON не может быть пустым");
        }
        CourseImportDto dto = objectMapper.readValue(jsonBody, CourseImportDto.class);
        Course course = courseImportService.importCourse(dto);
        List<PendingImage> pending = courseImportService.collectCourseImages(course.getId());
        return Map.of(
                "courseId", course.getId(),
                "title", course.getTitle(),
                "pendingImagesCount", pending.size()
        );
    }

    @PostMapping("/courses/import-zip")
    public Map<String, Object> importCourseZip(@RequestParam("file") MultipartFile file) throws Exception {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Выберите непустой ZIP-файл");
        }
        String name = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase() : "";
        if (!name.endsWith(".zip")) {
            throw new IllegalArgumentException("Ожидается файл с расширением .zip");
        }
        Course course = zipCourseImportService.importCourseFromZip(file.getInputStream());
        List<PendingImage> pending = courseImportService.collectCourseImages(course.getId());
        return Map.of(
                "courseId", course.getId(),
                "title", course.getTitle(),
                "pendingImagesCount", pending.size()
        );
    }

    @PutMapping("/courses/{courseId}")
    public Map<String, Object> updateCourse(@PathVariable Long courseId, @RequestBody UpdateNameDescRequest req) {
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new IllegalArgumentException("Название курса не может быть пустым");
        }
        Course updated = courseImportService.updateCourseSettings(
                courseId, req.title().trim(), req.description(), req.strictMode(), req.testQuestionsPerBlock()
        );
        return Map.of(
                "id", updated.getId(),
                "title", updated.getTitle(),
                "description", updated.getDescription() != null ? updated.getDescription() : "",
                "strictMode", updated.isStrictModeEnabled(),
                "testQuestionsPerBlock", updated.getEffectiveTestQuestionsPerBlock()
        );
    }

    @DeleteMapping("/courses/{courseId}")
    public Map<String, Object> deleteCourse(@PathVariable Long courseId) {
        if (!courseRepository.existsById(courseId)) {
            throw new NoSuchElementException("Курс не найден");
        }
        courseImportService.deleteCourse(courseId);
        return Map.of("deleted", true);
    }

    @PostMapping("/courses/{courseId}/sections")
    public Map<String, Object> createSection(@PathVariable Long courseId, @RequestBody UpdateNameDescRequest req) {
        Course course = courseRepository.findById(courseId)
                .orElseThrow(() -> new NoSuchElementException("Курс не найден"));
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new IllegalArgumentException("Название раздела не может быть пустым");
        }
        int nextOrder = sectionRepository.findByCourseIdOrderByOrderIndexAsc(courseId).size();
        Section section = new Section();
        section.setCourse(course);
        section.setTitle(req.title().trim());
        section.setDescription(req.description() != null ? req.description() : "");
        section.setOrderIndex(nextOrder);
        section = sectionRepository.save(section);
        return Map.of("id", section.getId(), "title", section.getTitle());
    }

    @PutMapping("/sections/{sectionId}")
    public Map<String, Object> updateSection(@PathVariable Long sectionId, @RequestBody UpdateNameDescRequest req) {
        if (req == null || req.title() == null || req.title().isBlank()) {
            throw new IllegalArgumentException("Название раздела не может быть пустым");
        }
        Section updated = courseImportService.updateSectionNameDesc(sectionId, req.title().trim(), req.description());
        return Map.of("id", updated.getId(), "title", updated.getTitle(), "description", updated.getDescription());
    }

    @PostMapping("/sections/{sectionId}/replace")
    public Map<String, Object> replaceSection(@PathVariable Long sectionId, @RequestBody String jsonBody) throws Exception {
        Section existing = sectionRepository.findById(sectionId)
                .orElseThrow(() -> new NoSuchElementException("Раздел не найден"));
        SectionImportDto dto = objectMapper.readValue(jsonBody, SectionImportDto.class);
        Section updated = courseImportService.importSection(dto, existing);
        return Map.of("id", updated.getId(), "title", updated.getTitle());
    }

    @PostMapping("/sections/{sectionId}/topics")
    public Map<String, Object> createTopic(@PathVariable Long sectionId, @RequestBody String jsonBody) throws Exception {
        Section section = sectionRepository.findById(sectionId)
                .orElseThrow(() -> new NoSuchElementException("Раздел не найден"));
        TopicImportDto dto = objectMapper.readValue(jsonBody, TopicImportDto.class);
        int nextOrder = topicRepository.findBySectionIdOrderByOrderIndexAsc(sectionId).size();
        Topic created = courseImportService.createTopicWithImages(dto, section, nextOrder, null);
        return Map.of("id", created.getId(), "title", created.getTitle());
    }

    @PostMapping("/topics/{topicId}/replace")
    public Map<String, Object> replaceTopic(@PathVariable Long topicId, @RequestBody String jsonBody) throws Exception {
        Topic existing = topicRepository.findById(topicId)
                .orElseThrow(() -> new NoSuchElementException("Тема не найдена"));
        TopicImportDto dto = objectMapper.readValue(jsonBody, TopicImportDto.class);
        Topic updated = courseImportService.importTopic(dto, existing);
        return Map.of("id", updated.getId(), "title", updated.getTitle());
    }

    @GetMapping("/courses/{courseId}/pending-images")
    @Transactional(readOnly = true)
    public List<PendingImageDto> pendingImages(@PathVariable Long courseId) {
        if (!courseRepository.existsById(courseId)) {
            throw new NoSuchElementException("Курс не найден");
        }
        return courseImportService.collectCourseImages(courseId).stream()
                .map(p -> new PendingImageDto(p.getEntityType(), p.getEntityId(), p.getDescription(), courseId, ""))
                .toList();
    }

    @PostMapping("/images/{entityType}/{entityId}")
    @Transactional
    public Map<String, Object> uploadPendingImage(
            @PathVariable String entityType,
            @PathVariable Long entityId,
            @RequestParam("file") MultipartFile file
    ) throws Exception {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Файл изображения не может быть пустым");
        }
        if (file.getSize() > 15L * 1024 * 1024) {
            throw new IllegalArgumentException("Изображение не должно превышать 15 МБ");
        }
        byte[] bytes = file.getBytes();
        Path saved = imageStorageService.saveImage(entityType, entityId, bytes);
        String absolutePath = saved.toAbsolutePath().toString();

        if (ENTITY_BLOCK.equals(entityType)) {
            BlockImage bi = blockImageRepository.findById(entityId)
                    .orElseThrow(() -> new NoSuchElementException("Слот изображения блока не найден"));
            bi.setFilePath(absolutePath);
            blockImageRepository.save(bi);
        } else if (ENTITY_QUESTION.equals(entityType)) {
            QuestionImage qi = questionImageRepository.findById(entityId)
                    .orElseThrow(() -> new NoSuchElementException("Слот изображения вопроса не найден"));
            qi.setFilePath(absolutePath);
            questionImageRepository.save(qi);
        } else {
            throw new IllegalArgumentException("Неизвестный тип сущности: " + entityType);
        }

        return Map.of("saved", true, "url", "/api/images/" + entityType + "/" + entityId);
    }

    @GetMapping("/db/backups")
    public List<BackupEntryDto> listBackups() {
        return backupService.getLatestBackups().stream()
                .map(b -> new BackupEntryDto(
                        b.getFileName(),
                        b.getTimestamp().atZone(ZoneId.systemDefault()).toInstant(),
                        b.getSizeBytes()))
                .toList();
    }

    @PostMapping("/db/backup")
    public BackupActionResponse createBackup() throws Exception {
        BackupService.BackupResult res = backupService.createAndUploadBackup();
        return new BackupActionResponse(res.fileName(), res.uploadResults());
    }

    @PostMapping("/db/restore/{fileName}")
    public Map<String, Object> restoreBackup(@PathVariable String fileName) throws Exception {
        validateBackupFileName(fileName);
        byte[] dumpData = backupService.downloadBackup(fileName);
        backupService.restoreFromDump(dumpData);
        return Map.of("restored", true, "fileName", fileName);
    }

    @PostMapping("/db/restore-upload")
    public Map<String, Object> restoreFromUpload(@RequestParam("file") MultipartFile file) throws Exception {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Файл резервной копии пуст");
        }
        backupService.restoreFromUserUpload(file.getBytes());
        return Map.of("restored", true, "fileName", file.getOriginalFilename() != null ? file.getOriginalFilename() : "upload.dump");
    }

    @GetMapping("/db/backups/{fileName}/download")
    public ResponseEntity<byte[]> downloadBackup(@PathVariable String fileName) throws Exception {
        validateBackupFileName(fileName);
        byte[] bytes = backupService.downloadBackup(fileName);
        String encoded = URLEncoder.encode(fileName, StandardCharsets.UTF_8);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_OCTET_STREAM);
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + encoded);
        return ResponseEntity.ok().headers(headers).body(bytes);
    }

    @PostMapping("/maintenance/toggle")
    public Map<String, Object> toggleMaintenance() {
        maintenanceModeService.toggleMaintenance();
        return Map.of("maintenanceMode", maintenanceModeService.isMaintenance());
    }

    @PostMapping("/logs/upload")
    public Map<String, Object> uploadLogsToCloud() throws Exception {
        ServerLogService.LogArchiveResult res = serverLogService.uploadCurrentLogsToCloud();
        if (adminNotificationService != null) {
            adminNotificationService.notifyLogArchiveResult(false, res.fileName(), res.uploadResults(), null);
        }
        return Map.of(
                "uploaded", true,
                "fileName", res.fileName(),
                "sizeBytes", res.sizeBytes(),
                "uploadResults", res.uploadResults()
        );
    }

    @GetMapping("/logs/download")
    public ResponseEntity<byte[]> downloadCurrentLog() {
        byte[] bytes = serverLogService.getCurrentLogBytes();
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.TEXT_PLAIN);
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"backend.log\"");
        return ResponseEntity.ok().headers(headers).body(bytes);
    }

    @GetMapping("/notifications")
    public Map<String, Object> listNotifications() {
        List<AdminNotificationDto> list = adminNotificationFeedService != null
                ? adminNotificationFeedService.getNotifications()
                : List.of();
        long unread = adminNotificationFeedService != null
                ? adminNotificationFeedService.getUnreadCount()
                : 0L;
        return Map.of(
                "notifications", list,
                "unreadCount", unread
        );
    }

    @PostMapping("/notifications/{id}/read")
    public Map<String, Object> markNotificationRead(@PathVariable Long id) {
        if (adminNotificationFeedService != null) {
            adminNotificationFeedService.markAsRead(id);
        }
        return Map.of("success", true, "id", id);
    }

    @PostMapping("/notifications/read-all")
    public Map<String, Object> markAllNotificationsRead() {
        if (adminNotificationFeedService != null) {
            adminNotificationFeedService.markAllAsRead();
        }
        return Map.of("success", true);
    }

    @DeleteMapping("/notifications/{id}")
    public Map<String, Object> deleteNotification(@PathVariable Long id) {
        if (adminNotificationFeedService != null) {
            adminNotificationFeedService.deleteNotification(id);
        }
        return Map.of("deleted", true, "id", id);
    }

    @DeleteMapping("/notifications/clear")
    public Map<String, Object> clearAllNotifications() {
        if (adminNotificationFeedService != null) {
            adminNotificationFeedService.clearAll();
        }
        return Map.of("cleared", true);
    }

    private void validateBackupFileName(String fileName) {
        if (fileName == null || !SAFE_BACKUP_NAME.matcher(fileName).matches()) {
            throw new IllegalArgumentException("Недопустимое имя файла резервной копии");
        }
    }
}
