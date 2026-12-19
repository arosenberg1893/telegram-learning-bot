package com.lbt.telegram_learning_bot.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.PasswordRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("WebAuthAndController")
class WebAuthAndControllerTest {

    @Mock private LinkCodeRepository linkCodeRepository;
    @Mock private AdminUserRepository adminUserRepository;
    @Mock private WebAdminCredentialRepository credentialRepository;
    @Mock private AccountLinkService accountLinkService;
    @Mock private UserSettingsService userSettingsService;
    @Mock private UserRepository userRepository;
    @Mock private MaintenanceModeService maintenanceModeService;

    @Mock private NavigationService navigationService;
    @Mock private CourseRepository courseRepository;
    @Mock private SectionRepository sectionRepository;
    @Mock private TopicRepository topicRepository;
    @Mock private BlockImageRepository blockImageRepository;
    @Mock private QuestionImageRepository questionImageRepository;
    @Mock private MaterialPdfGenerator materialPdfGenerator;
    @Mock private PdfExportService pdfExportService;

    @Mock private QuestionRepository questionRepository;
    @Mock private CourseImportService courseImportService;
    @Mock private ZipCourseImportService zipCourseImportService;
    @Mock private ImageStorageService imageStorageService;
    @Mock private BackupService backupService;
    @Mock private ServerLogService serverLogService;
    @Mock private UserProgressCleanupService cleanupService;
    @Mock private UserProgressRepository userProgressRepository;
    @Mock private AnswerOptionRepository answerOptionRepository;

    @TempDir Path tempDir;

    private ObjectMapper objectMapper;
    private WebAuthService authService;
    private WebAuthInterceptor interceptor;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        authService = new WebAuthService(
                linkCodeRepository,
                adminUserRepository,
                credentialRepository,
                accountLinkService,
                userSettingsService,
                objectMapper,
                userRepository
        );
        ReflectionTestUtils.setField(authService, "configuredSecret", "");
        ReflectionTestUtils.setField(authService, "configuredAdminPassword", "");
        ReflectionTestUtils.setField(authService, "configuredAdminUserId", 100L);
        authService.initKey();

        interceptor = new WebAuthInterceptor(authService, maintenanceModeService);
    }

    @Test
    @DisplayName("claimBootstrapAdmin hashes password once and rejects second bootstrap")
    void bootstrapAdminOnce() {
        when(credentialRepository.count()).thenReturn(0L);
        when(adminUserRepository.existsByUserId(100L)).thenReturn(true);
        when(userSettingsService.getSettings(100L)).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(100L)).thenReturn(List.of(Platform.TELEGRAM));

        var res = authService.claimBootstrapAdmin("secret123");
        assertThat(res.admin()).isTrue();
        assertThat(res.userId()).isEqualTo(100L);
        assertThat(res.token()).contains(".");

        var verified = authService.verifyToken(res.token());
        assertThat(verified).isPresent();
        assertThat(verified.get().admin()).isTrue();

        when(credentialRepository.count()).thenReturn(1L);
        assertThatThrownBy(() -> authService.claimBootstrapAdmin("another123"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("loginWithCode consumes LinkCode and rejects expired or tampered tokens")
    void loginWithBotCodeAndTokenVerification() {
        LinkCode lc = new LinkCode();
        lc.setCode("ABC123");
        lc.setIssuerInternalUserId(555L);
        lc.setIssuerPlatform(Platform.TELEGRAM);
        lc.setExpiresAt(Instant.now().plus(10, ChronoUnit.MINUTES));
        lc.setUsed(false);

        when(linkCodeRepository.findByCodeAndUsedFalse("ABC123")).thenReturn(Optional.of(lc));
        when(adminUserRepository.existsByUserId(555L)).thenReturn(false);
        when(userSettingsService.getSettings(555L)).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(555L)).thenReturn(List.of(Platform.TELEGRAM));

        var session = authService.loginWithCode("abc123");
        assertThat(lc.isUsed()).isTrue();
        assertThat(session.userId()).isEqualTo(555L);
        assertThat(session.admin()).isFalse();

        String tampered = session.token().substring(0, session.token().length() - 2) + "xx";
        assertThat(authService.verifyToken(tampered)).isEmpty();
    }

    @Test
    @DisplayName("loginWithCode grants admin for ADMIN_VK_ID and records platform login metric")
    void loginWithVkCodeGrantsAdminWhenConfigured() {
        AdminNotificationService notificationService = mock(AdminNotificationService.class);
        authService.setAdminNotificationService(notificationService);
        ReflectionTestUtils.setField(authService, "configuredAdminVkId", 777888L);

        LinkCode lc = new LinkCode();
        lc.setCode("VK7777");
        lc.setIssuerInternalUserId(777888L);
        lc.setIssuerPlatform(Platform.VK);
        lc.setExpiresAt(Instant.now().plus(10, ChronoUnit.MINUTES));
        lc.setUsed(false);

        when(linkCodeRepository.findByCodeAndUsedFalse("VK7777")).thenReturn(Optional.of(lc));
        when(adminUserRepository.existsByUserId(777888L)).thenReturn(false);
        when(userSettingsService.getSettings(777888L)).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(777888L)).thenReturn(List.of(Platform.VK));

        var session = authService.loginWithCode("vk7777");
        assertThat(session.admin()).isTrue();
        assertThat(session.userId()).isEqualTo(777888L);
        verify(adminUserRepository).save(argThat(a -> Long.valueOf(777888L).equals(a.getUserId())));
        verify(notificationService).recordAuthLogin(Platform.VK);
    }

    @Test
    @DisplayName("loginAsWebStudent assigns negative web userId and signs valid student token")
    void loginAsWebStudent() {
        when(userSettingsService.getSettings(any())).thenReturn(new UserSettings());
        var res = authService.loginAsWebStudent("Алиса");
        assertThat(res.userId()).isNegative();
        assertThat(res.admin()).isFalse();
        assertThat(res.name()).isEqualTo("Алиса");
        assertThat(authService.verifyToken(res.token())).isPresent();
    }

    @Test
    @DisplayName("WebAuthInterceptor enforces auth, admin role, and maintenance mode")
    void interceptorChecks() throws Exception {
        MockHttpServletResponse res1 = new MockHttpServletResponse();
        MockHttpServletRequest unauthReq = new MockHttpServletRequest("GET", "/api/courses");
        assertThat(interceptor.preHandle(unauthReq, res1, new Object())).isFalse();
        assertThat(res1.getStatus()).isEqualTo(401);

        String studentToken = authService.issueToken(-42L, "Студент", false);
        MockHttpServletRequest adminRouteReq = new MockHttpServletRequest("GET", "/api/admin/overview");
        adminRouteReq.addHeader("Authorization", "Bearer " + studentToken);
        MockHttpServletResponse res2 = new MockHttpServletResponse();
        assertThat(interceptor.preHandle(adminRouteReq, res2, new Object())).isFalse();
        assertThat(res2.getStatus()).isEqualTo(403);

        when(maintenanceModeService.isMaintenance()).thenReturn(true);
        MockHttpServletRequest maintReq = new MockHttpServletRequest("GET", "/api/courses");
        maintReq.addHeader("Authorization", "Bearer " + studentToken);
        MockHttpServletResponse res3 = new MockHttpServletResponse();
        assertThat(interceptor.preHandle(maintReq, res3, new Object())).isFalse();
        assertThat(res3.getStatus()).isEqualTo(503);
    }

    @Test
    @DisplayName("CourseWebController rejects image path traversal outside basePath")
    void imagePathTraversalRejected() throws Exception {
        CourseWebController controller = new CourseWebController(
                navigationService, userSettingsService, courseRepository, sectionRepository,
                topicRepository, blockImageRepository, questionImageRepository, questionRepository,
                materialPdfGenerator, pdfExportService
        );
        ReflectionTestUtils.setField(controller, "imagesBasePath", tempDir.toString());

        Path outside = Files.createTempFile("outside", ".png");
        Files.write(outside, new byte[]{1, 2, 3});
        BlockImage bi = new BlockImage();
        bi.setId(7L);
        bi.setFilePath(outside.toAbsolutePath().toString());
        when(blockImageRepository.findById(7L)).thenReturn(Optional.of(bi));

        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new WebExceptionHandler())
                .build();

        mvc.perform(get("/api/images/block/7"))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("AdminWebController rejects non-zip uploads and unsafe backup filenames")
    void adminValidationChecks() throws Exception {
        AdminWebController adminController = new AdminWebController(
                courseRepository, sectionRepository, topicRepository, questionRepository,
                blockImageRepository, questionImageRepository, courseImportService,
                zipCourseImportService, imageStorageService, backupService,
                maintenanceModeService, serverLogService, objectMapper
        );
        MockMvc mvc = MockMvcBuilders.standaloneSetup(adminController)
                .setControllerAdvice(new WebExceptionHandler())
                .build();

        MockMultipartFile badZip = new MockMultipartFile("file", "notes.txt", "text/plain", "hello".getBytes());
        mvc.perform(multipart("/api/admin/courses/import-zip").file(badZip))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").exists());

        mvc.perform(post("/api/admin/db/restore/..passwd.dump"))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("AuthController handles loginAdmin and status cleanly")
    void authControllerStatusAndLogin() throws Exception {
        ReflectionTestUtils.setField(authService, "configuredAdminPassword", "topsecret");
        when(adminUserRepository.existsByUserId(100L)).thenReturn(true);
        when(userSettingsService.getSettings(100L)).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(100L)).thenReturn(List.of());

        AuthController controller = new AuthController(authService, accountLinkService, maintenanceModeService);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new WebExceptionHandler())
                .build();

        mvc.perform(post("/api/auth/login/admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PasswordRequest("wrong"))))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/auth/login/admin")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PasswordRequest("topsecret"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(true))
                .andExpect(jsonPath("$.token").isString());
    }

    @Test
    @DisplayName("testing mode allows 1-click admin and student login only when enabled")
    void testingModeEndpoints() throws Exception {
        AuthController controller = new AuthController(authService, accountLinkService, maintenanceModeService);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new WebExceptionHandler())
                .build();

        // Testing mode = false by default
        ReflectionTestUtils.setField(authService, "testingMode", false);
        mvc.perform(post("/api/auth/test/admin"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/test/student"))
                .andExpect(status().isForbidden());

        // Enable testing mode
        ReflectionTestUtils.setField(authService, "testingMode", true);
        when(adminUserRepository.existsByUserId(100L)).thenReturn(true);
        when(userSettingsService.getSettings(any())).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(any())).thenReturn(List.of());

        mvc.perform(post("/api/auth/test/admin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(true))
                .andExpect(jsonPath("$.token").isString());

        mvc.perform(post("/api/auth/test/student"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(false))
                .andExpect(jsonPath("$.token").isString());
    }

    @Test
    @DisplayName("loginWithGoogle automatically grants admin role if email matches ADMIN_GOOGLE_EMAIL")
    void googleLoginGrantsAdminByEmail() throws Exception {
        ReflectionTestUtils.setField(authService, "adminGoogleEmail", "admin@gmail.com");
        when(userSettingsService.getSettings(any())).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(any())).thenReturn(List.of());

        AuthController controller = new AuthController(authService, accountLinkService, maintenanceModeService);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new WebExceptionHandler())
                .build();

        // Regular student google login
        mvc.perform(post("/api/auth/login/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"student@gmail.com\",\"name\":\"Иван\",\"credential\":\"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(false))
                .andExpect(jsonPath("$.name").value("Иван"));

        // Admin google login
        when(adminUserRepository.existsByUserId(any())).thenReturn(true);
        mvc.perform(post("/api/auth/login/google")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"admin@gmail.com\",\"name\":\"Супер Админ\",\"credential\":\"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(true))
                .andExpect(jsonPath("$.name").value("Супер Админ"));
    }

    @Test
    @DisplayName("StudyWebController always returns explanation on wrong answer and respects autoNextOnCorrect on right answer")
    void submitAnswerExplanationPolicy() {
        StudyWebController controller = new StudyWebController(
                navigationService, userSettingsService, cleanupService, accountLinkService,
                courseRepository, userProgressRepository, answerOptionRepository,
                questionImageRepository, linkCodeRepository, authService
        );

        Topic topic = new Topic();
        topic.setId(5L);
        Block block = new Block();
        block.setId(9L);
        block.setTopic(topic);
        Question q = new Question();
        q.setId(42L);
        q.setBlock(block);
        q.setExplanation("Детальный разбор вопроса");

        AnswerOption correctOpt = new AnswerOption();
        correctOpt.setId(101L);
        correctOpt.setQuestion(q);
        correctOpt.setIsCorrect(true);

        AnswerOption wrongOpt = new AnswerOption();
        wrongOpt.setId(102L);
        wrongOpt.setQuestion(q);
        wrongOpt.setIsCorrect(false);

        when(navigationService.getQuestion(42L)).thenReturn(Optional.of(q));
        when(answerOptionRepository.findById(101L)).thenReturn(Optional.of(correctOpt));
        when(answerOptionRepository.findById(102L)).thenReturn(Optional.of(wrongOpt));
        when(navigationService.getAnswerOptionsForQuestion(42L)).thenReturn(List.of(correctOpt, wrongOpt));

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setAttribute(WebAuthInterceptor.ATTR_PRINCIPAL,
                new WebAuthService.WebPrincipal(77L, "Ученик", false, Instant.now().plusSeconds(3600).getEpochSecond()));

        UserSettings settings = new UserSettings();
        settings.setAutoNextOnCorrect(true);
        when(userSettingsService.getSettings(77L)).thenReturn(settings);

        // Correct + autoNextOnCorrect=true -> explanation omitted for instant transition
        var rightHidden = controller.submitAnswer(req, new com.lbt.telegram_learning_bot.web.dto.WebDtos.AnswerSubmitRequest(42L, 101L, true));
        assertThat(rightHidden.correct()).isTrue();
        assertThat(rightHidden.explanation()).isNull();

        // Wrong + autoNextOnCorrect=true -> explanation ALWAYS returned
        var wrongShown = controller.submitAnswer(req, new com.lbt.telegram_learning_bot.web.dto.WebDtos.AnswerSubmitRequest(42L, 102L, true));
        assertThat(wrongShown.correct()).isFalse();
        assertThat(wrongShown.explanation()).isEqualTo("Детальный разбор вопроса");

        // Correct + autoNextOnCorrect=false -> explanation returned
        settings.setAutoNextOnCorrect(false);
        var rightShown = controller.submitAnswer(req, new com.lbt.telegram_learning_bot.web.dto.WebDtos.AnswerSubmitRequest(42L, 101L, true));
        assertThat(rightShown.correct()).isTrue();
        assertThat(rightShown.explanation()).isEqualTo("Детальный разбор вопроса");
    }

    @Test
    @DisplayName("CourseWebController.getResumePoint locates exact block and first unanswered question")
    void resumeStudyLocatesNextUnansweredQuestion() {
        CourseWebController controller = new CourseWebController(
                navigationService, userSettingsService, courseRepository, sectionRepository,
                topicRepository, blockImageRepository, questionImageRepository, questionRepository,
                materialPdfGenerator, pdfExportService
        );

        MockHttpServletRequest req = new MockHttpServletRequest();
        req.setAttribute(WebAuthInterceptor.ATTR_PRINCIPAL,
                new WebAuthService.WebPrincipal(77L, "Ученик", false, Instant.now().plusSeconds(3600).getEpochSecond()));

        when(navigationService.getLastStudiedTopic(77L)).thenReturn(Optional.empty());
        assertThat(controller.getResumePoint(req).available()).isFalse();

        Course course = new Course();
        course.setId(1L);
        course.setTitle("Логика");
        Section section = new Section();
        section.setId(2L);
        section.setTitle("Раздел 1");
        section.setCourse(course);
        Topic topic = new Topic();
        topic.setId(3L);
        topic.setTitle("Тема 1");
        topic.setSection(section);

        Block b1 = new Block();
        b1.setId(10L);
        b1.setOrderIndex(0);
        Block b2 = new Block();
        b2.setId(20L);
        b2.setOrderIndex(1);

        Question q1 = new Question();
        q1.setId(101L);
        Question q2 = new Question();
        q2.setId(102L);
        Question q3 = new Question();
        q3.setId(103L);

        UserStudyTime ust = new UserStudyTime();
        ust.setUserId(77L);
        ust.setTopic(topic);
        ust.setLastActionAt(Instant.now());

        when(navigationService.getLastStudiedTopic(77L)).thenReturn(Optional.of(ust));
        when(navigationService.getTopicBlocksWithQuestions(3L)).thenReturn(List.of(b1, b2));
        when(navigationService.getQuestionsForBlock(10L)).thenReturn(List.of(q1));
        when(navigationService.getQuestionsForBlock(20L)).thenReturn(List.of(q2, q3));
        when(navigationService.getAnsweredQuestionIdsForTopic(77L, 3L)).thenReturn(List.of(101L, 102L));

        var res = controller.getResumePoint(req);
        assertThat(res.available()).isTrue();
        assertThat(res.topicId()).isEqualTo(3L);
        assertThat(res.blockIndex()).isEqualTo(1);
        assertThat(res.questionIndex()).isEqualTo(1);
        assertThat(res.totalBlocks()).isEqualTo(2);
        assertThat(res.answeredCount()).isEqualTo(2);
        assertThat(res.questionCount()).isEqualTo(3);
    }

    @Test
    @DisplayName("requestEmailCode and verifyEmailCode work end-to-end and promote admin.email")
    void emailOtpFlowWithAdminPromotion() {
        ReflectionTestUtils.setField(authService, "adminEmail", "rosenberg1893@gmail.com");
        when(userSettingsService.getSettings(any())).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(any())).thenReturn(List.of());

        // 1. Regular student email
        User student = new User();
        student.setEmail("student@mail.ru");
        student.setRole("STUDENT");
        when(userRepository.findByEmailIgnoreCase("student@mail.ru")).thenReturn(Optional.of(student));

        authService.requestEmailCode("student@mail.ru");
        assertThat(student.getAuthCode()).isNotNull().hasSize(6);

        var studentSession = authService.verifyEmailCode("student@mail.ru", student.getAuthCode());
        assertThat(studentSession.admin()).isFalse();
        assertThat(studentSession.token()).contains(".");
        assertThat(student.getAuthCode()).isNull();

        // 2. Admin email automatically promoted to ADMIN
        User admin = new User();
        admin.setEmail("rosenberg1893@gmail.com");
        admin.setRole("STUDENT");
        when(userRepository.findByEmailIgnoreCase("rosenberg1893@gmail.com")).thenReturn(Optional.of(admin));
        when(adminUserRepository.existsByUserId(any())).thenReturn(true);

        authService.requestEmailCode("rosenberg1893@gmail.com");
        assertThat(admin.getAuthCode()).isNotNull().hasSize(6);

        var adminSession = authService.verifyEmailCode("rosenberg1893@gmail.com", admin.getAuthCode());
        assertThat(adminSession.admin()).isTrue();
        assertThat(admin.getRole()).isEqualTo("ADMIN");
        assertThat(adminSession.token()).contains(".");
    }

    @Test
    @DisplayName("testLogin validates testing password when configured")
    void testLoginPasswordValidation() {
        ReflectionTestUtils.setField(authService, "testingMode", true);
        ReflectionTestUtils.setField(authService, "testingPassword", "secretpass");

        // Wrong password throws SecurityException
        assertThatThrownBy(() -> authService.testLogin("ADMIN", "wrong"))
                .isInstanceOf(SecurityException.class);

        // Correct password succeeds
        when(adminUserRepository.existsByUserId(any())).thenReturn(true);
        when(userSettingsService.getSettings(any())).thenReturn(new UserSettings());
        when(accountLinkService.getLinkedPlatforms(any())).thenReturn(List.of());

        var adminSession = authService.testLogin("ADMIN", "secretpass");
        assertThat(adminSession.admin()).isTrue();
    }
}
