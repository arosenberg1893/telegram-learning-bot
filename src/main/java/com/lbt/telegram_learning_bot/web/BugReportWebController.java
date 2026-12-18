package com.lbt.telegram_learning_bot.web;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.repository.QuestionBugReportRepository;
import com.lbt.telegram_learning_bot.repository.QuestionRepository;
import com.lbt.telegram_learning_bot.service.AdminNotificationService;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.NoSuchElementException;

@RestController
@RequestMapping("/api")
public class BugReportWebController {

    private static final int MIN_DESCRIPTION_LENGTH = 5;
    private static final int MAX_DESCRIPTION_LENGTH = 2000;
    private static final int MAX_ADMIN_COMMENT_LENGTH = 1000;
    private static final int MAX_REPORTER_NAME_LENGTH = 120;

    private final QuestionBugReportRepository bugReportRepository;
    private final QuestionRepository questionRepository;
    private AdminNotificationService adminNotificationService;

    public BugReportWebController(
            QuestionBugReportRepository bugReportRepository,
            QuestionRepository questionRepository
    ) {
        this.bugReportRepository = bugReportRepository;
        this.questionRepository = questionRepository;
    }

    @Autowired(required = false)
    public void setAdminNotificationService(AdminNotificationService adminNotificationService) {
        this.adminNotificationService = adminNotificationService;
    }

    @PostMapping("/bug-reports")
    @Transactional
    public BugReportDto createBugReport(HttpServletRequest request, @RequestBody CreateBugReportRequest req) {
        WebAuthService.WebPrincipal p = requirePrincipal(request);
        if (req == null || req.questionId() == null) {
            throw new IllegalArgumentException("Не указан идентификатор вопроса");
        }

        String description = req.description() != null ? req.description().trim() : "";
        if (description.length() < MIN_DESCRIPTION_LENGTH) {
            throw new IllegalArgumentException("Опишите проблему подробнее (минимум 5 символов)");
        }
        if (description.length() > MAX_DESCRIPTION_LENGTH) {
            throw new IllegalArgumentException("Описание проблемы не должно превышать 2000 символов");
        }

        Question question = questionRepository.findById(req.questionId())
                .orElseThrow(() -> new NoSuchElementException("Вопрос не найден"));

        String reporterName = (p.name() != null && !p.name().isBlank())
                ? p.name().trim()
                : "Пользователь";
        if (reporterName.length() > MAX_REPORTER_NAME_LENGTH) {
            reporterName = reporterName.substring(0, MAX_REPORTER_NAME_LENGTH);
        }

        QuestionBugReport report = new QuestionBugReport();
        report.setQuestion(question);
        report.setReporterUserId(p.userId());
        report.setReporterName(reporterName);
        report.setDescription(description);
        report.setStatus(QuestionBugReport.STATUS_OPEN);

        QuestionBugReport saved = bugReportRepository.save(report);
        if (adminNotificationService != null) {
            adminNotificationService.notifyNewBugReport(saved);
        }
        return toDto(saved);
    }

    @GetMapping("/admin/bug-reports")
    @Transactional(readOnly = true)
    public List<BugReportDto> listBugReports(
            HttpServletRequest request,
            @RequestParam(required = false, defaultValue = "ALL") String status
    ) {
        requireAdmin(request);
        return fetchFilteredDtos(status, null);
    }

    @GetMapping("/admin/bug-reports/export")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> exportBugReportsTxt(
            HttpServletRequest request,
            @RequestParam(required = false, defaultValue = "ALL") String status,
            @RequestParam(required = false, defaultValue = "") String query
    ) {
        requireAdmin(request);
        String normalized = normalizeFilterStatus(status);
        String trimmedQuery = query != null ? query.trim() : "";
        if (trimmedQuery.length() > 200) {
            throw new IllegalArgumentException("Поисковый запрос не должен превышать 200 символов");
        }
        List<BugReportDto> items = fetchFilteredDtos(normalized, trimmedQuery);
        String txt = formatBugReportsTxt(items, normalized, trimmedQuery);
        String suffix = switch (normalized) {
            case QuestionBugReport.STATUS_OPEN -> "open";
            case QuestionBugReport.STATUS_RESOLVED -> "resolved";
            default -> "all";
        };
        String fileName = "bug-reports-" + suffix + "-" + LocalDate.now() + ".txt";
        String encoded = URLEncoder.encode(fileName, StandardCharsets.UTF_8).replace("+", "%20");
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(new MediaType("text", "plain", StandardCharsets.UTF_8));
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + encoded);
        return ResponseEntity.ok().headers(headers).body(txt.getBytes(StandardCharsets.UTF_8));
    }

    @PatchMapping("/admin/bug-reports/{reportId}")
    @Transactional
    public BugReportDto updateBugReport(
            HttpServletRequest request,
            @PathVariable Long reportId,
            @RequestBody UpdateBugReportStatusRequest req
    ) {
        requireAdmin(request);
        if (req == null || req.status() == null || req.status().isBlank()) {
            throw new IllegalArgumentException("Не указан статус багрепорта");
        }
        String normalizedStatus = req.status().trim().toUpperCase();
        if (!QuestionBugReport.STATUS_OPEN.equals(normalizedStatus)
                && !QuestionBugReport.STATUS_RESOLVED.equals(normalizedStatus)) {
            throw new IllegalArgumentException("Допустимые статусы: OPEN или RESOLVED");
        }

        String comment = req.adminComment() != null ? req.adminComment().trim() : null;
        if (comment != null && comment.isEmpty()) {
            comment = null;
        }
        if (comment != null && comment.length() > MAX_ADMIN_COMMENT_LENGTH) {
            throw new IllegalArgumentException("Комментарий администратора не должен превышать 1000 символов");
        }

        QuestionBugReport report = bugReportRepository.findById(reportId)
                .orElseThrow(() -> new NoSuchElementException("Багрепорт не найден"));
        report.setStatus(normalizedStatus);
        report.setAdminComment(comment);
        report.setResolvedAt(QuestionBugReport.STATUS_RESOLVED.equals(normalizedStatus) ? Instant.now() : null);

        QuestionBugReport saved = bugReportRepository.save(report);
        return toDto(saved);
    }

    @DeleteMapping("/admin/bug-reports/{reportId}")
    @Transactional
    public Map<String, Object> deleteBugReport(HttpServletRequest request, @PathVariable Long reportId) {
        requireAdmin(request);
        QuestionBugReport report = bugReportRepository.findById(reportId)
                .orElseThrow(() -> new NoSuchElementException("Багрепорт не найден"));
        bugReportRepository.delete(report);
        return Map.of("deleted", true, "id", reportId);
    }

    private BugReportDto toDto(QuestionBugReport r) {
        Question q = r.getQuestion();
        Block block = q.getBlock();
        Topic topic = block.getTopic();
        Section section = topic.getSection();
        Course course = section.getCourse();
        int blockIdx = block.getOrderIndex() != null ? block.getOrderIndex() : 0;
        boolean isTwin = q.getPrototypeQuestion() != null;
        Long prototypeId = isTwin ? q.getPrototypeQuestion().getId() : null;

        return new BugReportDto(
                r.getId(),
                q.getId(),
                q.getText(),
                isTwin,
                prototypeId,
                course.getId(),
                course.getTitle(),
                section.getTitle(),
                topic.getTitle(),
                blockIdx,
                "Блок " + (blockIdx + 1),
                r.getReporterUserId(),
                r.getReporterName(),
                r.getDescription(),
                r.getStatus(),
                r.getAdminComment(),
                r.getCreatedAt() != null ? r.getCreatedAt() : Instant.now(),
                r.getResolvedAt()
        );
    }

    private String normalizeFilterStatus(String status) {
        String normalized = status == null ? "ALL" : status.trim().toUpperCase();
        return switch (normalized) {
            case "", "ALL" -> "ALL";
            case QuestionBugReport.STATUS_OPEN, QuestionBugReport.STATUS_RESOLVED -> normalized;
            default -> throw new IllegalArgumentException("Некорректный фильтр статуса");
        };
    }

    private List<BugReportDto> fetchFilteredDtos(String status, String query) {
        String normalized = normalizeFilterStatus(status);
        List<QuestionBugReport> reports = "ALL".equals(normalized)
                ? bugReportRepository.findAllWithContext()
                : bugReportRepository.findByStatusWithContext(normalized);
        String q = query != null ? query.trim().toLowerCase(Locale.ROOT) : "";
        return reports.stream()
                .map(this::toDto)
                .filter(dto -> {
                    if (q.isEmpty()) return true;
                    String haystack = String.join(" ",
                            safeStr(dto.description()),
                            safeStr(dto.questionText()),
                            safeStr(dto.reporterName()),
                            safeStr(dto.courseTitle()),
                            safeStr(dto.sectionTitle()),
                            safeStr(dto.topicTitle()),
                            safeStr(dto.adminComment())
                    ).toLowerCase(Locale.ROOT);
                    return haystack.contains(q);
                })
                .toList();
    }

    private String formatBugReportsTxt(List<BugReportDto> items, String statusFilter, String query) {
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm:ss")
                .withZone(ZoneId.systemDefault());
        long openCount = items.stream().filter(r -> QuestionBugReport.STATUS_OPEN.equals(r.status())).count();
        long resolvedCount = items.size() - openCount;
        String filterLabel = switch (statusFilter) {
            case QuestionBugReport.STATUS_OPEN -> "Открытые";
            case QuestionBugReport.STATUS_RESOLVED -> "Решённые";
            default -> "Все";
        };

        StringBuilder sb = new StringBuilder();
        sb.append("БАГРЕПОРТЫ ПО ВОПРОСАМ УЧЕБНОГО ПОРТАЛА\n");
        sb.append("Дата выгрузки: ").append(fmt.format(Instant.now())).append('\n');
        sb.append("Фильтр: ").append(filterLabel).append('\n');
        if (query != null && !query.isBlank()) {
            sb.append("Поисковый запрос: ").append(query.trim()).append('\n');
        }
        sb.append("Всего в выгрузке: ").append(items.size())
                .append(" (Открытые: ").append(openCount)
                .append(", Решённые: ").append(resolvedCount).append(")\n");
        sb.append("========================================================================\n\n");

        if (items.isEmpty()) {
            sb.append("По заданным фильтрам багрепорты не найдены.\n");
            return sb.toString();
        }

        for (int i = 0; i < items.size(); i++) {
            BugReportDto r = items.get(i);
            String stLabel = QuestionBugReport.STATUS_OPEN.equals(r.status()) ? "Открыт" : "Решён";
            sb.append("[").append(i + 1).append("] Багрепорт #").append(r.id())
                    .append(" | Статус: ").append(stLabel)
                    .append(" | Создан: ").append(r.createdAt() != null ? fmt.format(r.createdAt()) : "-")
                    .append('\n');
            if (r.resolvedAt() != null) {
                sb.append("Решён: ").append(fmt.format(r.resolvedAt())).append('\n');
            }
            sb.append("Курс: ").append(safeStr(r.courseTitle())).append('\n');
            sb.append("Раздел: ").append(safeStr(r.sectionTitle())).append('\n');
            sb.append("Тема: ").append(safeStr(r.topicTitle())).append('\n');
            sb.append("Блок: ").append(safeStr(r.blockTitle())).append('\n');
            sb.append("Вопрос #").append(r.questionId());
            if (r.twinVariant()) {
                sb.append(" [Вариант-двойник, осн. #")
                        .append(r.prototypeQuestionId() != null ? r.prototypeQuestionId() : r.questionId())
                        .append("]");
            }
            sb.append('\n');
            sb.append("Автор: ").append(safeStr(r.reporterName()));
            if (r.reporterUserId() != null) {
                sb.append(" (ID: ").append(r.reporterUserId()).append(")");
            }
            sb.append("\n\n");
            sb.append("Текст вопроса:\n").append(safeStr(r.questionText())).append("\n\n");
            sb.append("Описание проблемы от ученика:\n").append(safeStr(r.description())).append('\n');
            if (r.adminComment() != null && !r.adminComment().isBlank()) {
                sb.append("\nКомментарий администратора:\n").append(r.adminComment()).append('\n');
            }
            sb.append("\n------------------------------------------------------------------------\n\n");
        }
        return sb.toString();
    }

    private String safeStr(String s) {
        return s != null ? s : "";
    }

    private WebAuthService.WebPrincipal requirePrincipal(HttpServletRequest request) {
        WebAuthService.WebPrincipal p = (WebAuthService.WebPrincipal) request.getAttribute(WebAuthInterceptor.ATTR_PRINCIPAL);
        if (p == null) {
            throw new SecurityException("Требуется авторизация");
        }
        return p;
    }

    private WebAuthService.WebPrincipal requireAdmin(HttpServletRequest request) {
        WebAuthService.WebPrincipal p = requirePrincipal(request);
        if (!p.admin()) {
            throw new SecurityException("Доступ разрешён только администратору");
        }
        return p;
    }
}
