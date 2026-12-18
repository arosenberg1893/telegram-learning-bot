package com.lbt.telegram_learning_bot.web;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.repository.QuestionBugReportRepository;
import com.lbt.telegram_learning_bot.repository.QuestionRepository;
import com.lbt.telegram_learning_bot.service.AdminNotificationService;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.CreateBugReportRequest;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.UpdateBugReportStatusRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;

import java.time.Instant;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("BugReportWebController")
class BugReportWebControllerTest {

    @Mock
    private QuestionBugReportRepository bugReportRepository;
    @Mock
    private QuestionRepository questionRepository;
    @Mock
    private AdminNotificationService adminNotificationService;

    private BugReportWebController controller;
    private Question sampleQuestion;

    @BeforeEach
    void setUp() {
        controller = new BugReportWebController(bugReportRepository, questionRepository);
        controller.setAdminNotificationService(adminNotificationService);

        Course course = new Course();
        course.setId(1L);
        course.setTitle("Математический анализ");

        Section section = new Section();
        section.setId(10L);
        section.setTitle("1. Пределы");
        section.setCourse(course);

        Topic topic = new Topic();
        topic.setId(100L);
        topic.setTitle("1.1 Предел последовательности");
        topic.setSection(section);

        Block block = new Block();
        block.setId(1000L);
        block.setOrderIndex(0);
        block.setTopic(topic);

        sampleQuestion = new Question();
        sampleQuestion.setId(5001L);
        sampleQuestion.setText("Сколько пределов может иметь сходящаяся последовательность?");
        sampleQuestion.setBlock(block);
    }

    private MockHttpServletRequest authRequest(long userId, String name, boolean admin) {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setAttribute(
                WebAuthInterceptor.ATTR_PRINCIPAL,
                new WebAuthService.WebPrincipal(userId, name, admin, Instant.now().plusSeconds(3600).getEpochSecond())
        );
        return req;
    }

    @Test
    @DisplayName("createBugReport validates input and saves OPEN report with full context")
    void createBugReportSavesValidReport() {
        when(questionRepository.findById(5001L)).thenReturn(Optional.of(sampleQuestion));
        when(bugReportRepository.save(any(QuestionBugReport.class))).thenAnswer(inv -> {
            QuestionBugReport r = inv.getArgument(0);
            r.setId(77L);
            r.setCreatedAt(Instant.now());
            return r;
        });

        var dto = controller.createBugReport(
                authRequest(-42L, "Алиса", false),
                new CreateBugReportRequest(5001L, "   Опечатка в формулировке первого варианта   ")
        );

        assertThat(dto.id()).isEqualTo(77L);
        assertThat(dto.questionId()).isEqualTo(5001L);
        assertThat(dto.reporterUserId()).isEqualTo(-42L);
        assertThat(dto.reporterName()).isEqualTo("Алиса");
        assertThat(dto.description()).isEqualTo("Опечатка в формулировке первого варианта");
        assertThat(dto.status()).isEqualTo("OPEN");
        assertThat(dto.courseTitle()).isEqualTo("Математический анализ");
        assertThat(dto.twinVariant()).isFalse();
        verify(adminNotificationService).notifyNewBugReport(any(QuestionBugReport.class));
    }

    @Test
    @DisplayName("createBugReport rejects short descriptions and missing questions")
    void createBugReportRejectsInvalidInput() {
        MockHttpServletRequest studentReq = authRequest(-42L, "Алиса", false);

        assertThatThrownBy(() -> controller.createBugReport(studentReq, new CreateBugReportRequest(5001L, "ош")))
                .isInstanceOf(IllegalArgumentException.class);

        when(questionRepository.findById(9999L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> controller.createBugReport(studentReq, new CreateBugReportRequest(9999L, "Вопрос сформулирован неверно")))
                .isInstanceOf(NoSuchElementException.class);
    }

    @Test
    @DisplayName("admin endpoints reject non-admin users and allow resolving/deleting reports")
    void adminEndpointsEnforceRoleAndLifecycle() {
        MockHttpServletRequest studentReq = authRequest(-42L, "Алиса", false);
        MockHttpServletRequest adminReq = authRequest(100L, "Админ", true);

        assertThatThrownBy(() -> controller.listBugReports(studentReq, "ALL"))
                .isInstanceOf(SecurityException.class);

        QuestionBugReport existing = new QuestionBugReport();
        existing.setId(88L);
        existing.setQuestion(sampleQuestion);
        existing.setReporterUserId(-42L);
        existing.setReporterName("Алиса");
        existing.setDescription("Два правильных варианта ответа");
        existing.setStatus(QuestionBugReport.STATUS_OPEN);
        existing.setCreatedAt(Instant.now());

        when(bugReportRepository.findByStatusWithContext("OPEN")).thenReturn(List.of(existing));
        assertThat(controller.listBugReports(adminReq, "open")).hasSize(1);

        when(bugReportRepository.findById(88L)).thenReturn(Optional.of(existing));
        when(bugReportRepository.save(any(QuestionBugReport.class))).thenAnswer(inv -> inv.getArgument(0));

        var resolved = controller.updateBugReport(
                adminReq,
                88L,
                new UpdateBugReportStatusRequest("RESOLVED", "Исправлено в банке вопросов")
        );
        assertThat(resolved.status()).isEqualTo("RESOLVED");
        assertThat(resolved.adminComment()).isEqualTo("Исправлено в банке вопросов");
        assertThat(resolved.resolvedAt()).isNotNull();

        var deleted = controller.deleteBugReport(adminReq, 88L);
        assertThat(deleted.get("deleted")).isEqualTo(true);
        verify(bugReportRepository).delete(existing);
    }

    @Test
    @DisplayName("exportBugReportsTxt enforces admin access and returns UTF-8 .txt attachment")
    void exportBugReportsTxtReturnsFormattedText() {
        MockHttpServletRequest studentReq = authRequest(-42L, "Алиса", false);
        MockHttpServletRequest adminReq = authRequest(100L, "Админ", true);

        assertThatThrownBy(() -> controller.exportBugReportsTxt(studentReq, "ALL", ""))
                .isInstanceOf(SecurityException.class);

        QuestionBugReport existing = new QuestionBugReport();
        existing.setId(91L);
        existing.setQuestion(sampleQuestion);
        existing.setReporterUserId(-42L);
        existing.setReporterName("Алиса");
        existing.setDescription("Пропущен знак модуля в варианте Б");
        existing.setAdminComment("Исправлено");
        existing.setStatus(QuestionBugReport.STATUS_OPEN);
        existing.setCreatedAt(Instant.now());

        when(bugReportRepository.findByStatusWithContext("OPEN")).thenReturn(List.of(existing));

        var response = controller.exportBugReportsTxt(adminReq, "OPEN", "модуля");
        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        assertThat(response.getHeaders().getFirst("Content-Disposition")).contains("bug-reports-open-").contains(".txt");
        String body = new String(response.getBody(), java.nio.charset.StandardCharsets.UTF_8);
        assertThat(body).contains("БАГРЕПОРТЫ ПО ВОПРОСАМ УЧЕБНОГО ПОРТАЛА");
        assertThat(body).contains("Фильтр: Открытые");
        assertThat(body).contains("Багрепорт #91");
        assertThat(body).contains("Пропущен знак модуля в варианте Б");
        assertThat(body).contains("Исправлено");
    }
}
