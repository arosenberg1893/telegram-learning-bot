package com.lbt.telegram_learning_bot.web;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.platform.Platform;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

import static com.lbt.telegram_learning_bot.util.Constants.*;

@RestController
@RequestMapping("/api")
public class StudyWebController {

    private final NavigationService navigationService;
    private final UserSettingsService userSettingsService;
    private final UserProgressCleanupService cleanupService;
    private final AccountLinkService accountLinkService;
    private final CourseRepository courseRepository;
    private final UserProgressRepository userProgressRepository;
    private final AnswerOptionRepository answerOptionRepository;
    private final QuestionImageRepository questionImageRepository;
    private final LinkCodeRepository linkCodeRepository;
    private final WebAuthService webAuthService;
    private AdminNotificationService adminNotificationService;

    public StudyWebController(
            NavigationService navigationService,
            UserSettingsService userSettingsService,
            UserProgressCleanupService cleanupService,
            AccountLinkService accountLinkService,
            CourseRepository courseRepository,
            UserProgressRepository userProgressRepository,
            AnswerOptionRepository answerOptionRepository,
            QuestionImageRepository questionImageRepository,
            LinkCodeRepository linkCodeRepository,
            WebAuthService webAuthService
    ) {
        this.navigationService = navigationService;
        this.userSettingsService = userSettingsService;
        this.cleanupService = cleanupService;
        this.accountLinkService = accountLinkService;
        this.courseRepository = courseRepository;
        this.userProgressRepository = userProgressRepository;
        this.answerOptionRepository = answerOptionRepository;
        this.questionImageRepository = questionImageRepository;
        this.linkCodeRepository = linkCodeRepository;
        this.webAuthService = webAuthService;
    }

    @Autowired(required = false)
    public void setAdminNotificationService(AdminNotificationService adminNotificationService) {
        this.adminNotificationService = adminNotificationService;
    }

    @PostMapping("/study/answer")
    @Transactional
    public AnswerSubmitResponse submitAnswer(HttpServletRequest request, @RequestBody AnswerSubmitRequest req) {
        Long userId = principal(request).userId();
        if (req == null || req.questionId() == null || req.optionId() == null) {
            throw new IllegalArgumentException("Не указан вопрос или вариант ответа");
        }

        Question question = navigationService.getQuestion(req.questionId())
                .orElseThrow(() -> new NoSuchElementException("Вопрос не найден"));
        AnswerOption chosen = answerOptionRepository.findById(req.optionId())
                .orElseThrow(() -> new NoSuchElementException("Вариант ответа не найден"));
        if (!chosen.getQuestion().getId().equals(question.getId())) {
            throw new IllegalArgumentException("Вариант ответа не относится к данному вопросу");
        }

        List<AnswerOption> allOptions = navigationService.getAnswerOptionsForQuestion(question.getId());
        Long correctOptionId = allOptions.stream()
                .filter(o -> Boolean.TRUE.equals(o.getIsCorrect()))
                .map(AnswerOption::getId)
                .findFirst()
                .orElse(null);

        boolean correct = Boolean.TRUE.equals(chosen.getIsCorrect());

        Question canonicalQuestion = question.getPrototypeQuestion() != null
                ? question.getPrototypeQuestion()
                : question;

        navigationService.recordStudyAction(userId, canonicalQuestion.getBlock().getTopic().getId());
        navigationService.saveAnswerProgress(userId, canonicalQuestion.getId(), correct, req.learningMode());

        if (correct) {
            navigationService.clearMistake(userId, canonicalQuestion.getId());
        } else {
            navigationService.recordMistake(userId, canonicalQuestion.getId());
        }

        if (adminNotificationService != null) {
            Block b = canonicalQuestion.getBlock();
            Topic t = b != null ? b.getTopic() : null;
            Section s = t != null ? t.getSection() : null;
            Course c = s != null ? s.getCourse() : null;
            adminNotificationService.recordQuestionAnswered(c != null ? c.getTitle() : null);
        }

        UserSettings settings = userSettingsService.getSettings(userId);
        boolean autoNextOnCorrect = !Boolean.FALSE.equals(settings.getAutoNextOnCorrect());
        String explanation = (!correct || !autoNextOnCorrect) ? question.getExplanation() : null;
        return new AnswerSubmitResponse(correct, correctOptionId, explanation);
    }

    @PostMapping("/study/blocks/{blockId}/complete")
    @Transactional
    public Map<String, Object> completeEmptyBlock(HttpServletRequest request, @PathVariable Long blockId) {
        Long userId = principal(request).userId();
        navigationService.markBlockStudied(userId, blockId);
        return Map.of("studied", true, "blockId", blockId);
    }

    @PostMapping("/study/test-followups")
    @Transactional(readOnly = true)
    public List<QuestionDto> getTestFollowUps(HttpServletRequest request, @RequestBody TestFollowUpRequest req) {
        principal(request);
        if (req == null || req.testType() == null || req.testId() == null || req.questionId() == null) {
            return List.of();
        }
        String type = req.testType().toUpperCase();
        List<Long> exclude = req.excludeQuestionIds() != null ? req.excludeQuestionIds() : List.of();
        List<Question> picked;
        if (TEST_TYPE_SECTION.equals(type)) {
            picked = navigationService.getFollowUpQuestionsForSection(req.testId(), req.questionId(), exclude);
        } else if (TEST_TYPE_COURSE.equals(type)) {
            picked = navigationService.getFollowUpQuestionsForCourse(req.testId(), req.questionId(), exclude);
        } else {
            return List.of();
        }
        boolean shuffle = true;
        return picked.stream().map(q -> toQuestionDto(q, shuffle)).toList();
    }

    @PostMapping("/study/test-complete")
    @Transactional
    public Map<String, Object> completeTest(HttpServletRequest request, @RequestBody TestCompleteRequest req) {
        Long userId = principal(request).userId();
        if (req == null || req.testType() == null || req.testId() == null) {
            throw new IllegalArgumentException("Некорректные данные завершения теста");
        }
        String type = req.testType().toUpperCase();
        if (!List.of(TEST_TYPE_TOPIC, TEST_TYPE_SECTION, TEST_TYPE_COURSE).contains(type)) {
            throw new IllegalArgumentException("Недопустимый тип теста");
        }
        int correct = Math.max(0, req.correctCount());
        int wrong = Math.max(0, req.wrongCount());
        navigationService.saveTestResult(
                userId, type, req.testId(), correct, wrong, req.passed(), req.rollbackType(), req.rollbackId()
        );
        if (adminNotificationService != null) {
            String courseTitle = navigationService.getCourseTitleForTestTarget(type, req.testId());
            adminNotificationService.recordTestCompleted(courseTitle);
        }
        return Map.of("saved", true, "correctCount", correct, "wrongCount", wrong);
    }

    @GetMapping("/study/mistakes")
    @Transactional(readOnly = true)
    public List<QuestionDto> getMistakes(HttpServletRequest request) {
        Long userId = principal(request).userId();
        boolean shuffle = true;
        return navigationService.getMistakeQuestions(userId).stream()
                .map(q -> toQuestionDto(q, shuffle))
                .toList();
    }

    private QuestionDto toQuestionDto(Question q, boolean shuffle) {
        List<AnswerOption> opts = new ArrayList<>(navigationService.getAnswerOptionsForQuestion(q.getId()));
        if (shuffle) Collections.shuffle(opts);
        List<ImageDto> imgs = questionImageRepository.findByQuestionIdOrderByOrderIndexAsc(q.getId()).stream()
                .map(img -> {
                    boolean hasFile = img.getFilePath() != null && !img.getFilePath().isBlank();
                    return new ImageDto(img.getId(), "question", img.getDescription(), hasFile,
                            hasFile ? "/api/images/question/" + img.getId() : null);
                })
                .toList();
        Topic t = q.getBlock().getTopic();
        Section sec = t != null ? t.getSection() : null;
        String courseTitle = (sec != null && sec.getCourse() != null)
                ? sec.getCourse().getTitle()
                : "";
        return new QuestionDto(
                q.getId(),
                q.getBlock().getId(),
                "Блок " + (q.getBlock().getOrderIndex() + 1),
                t != null ? t.getTitle() : "",
                t != null ? t.getId() : null,
                sec != null ? sec.getId() : null,
                sec != null ? sec.getTitle() : "",
                q.getBlock().getOrderIndex(),
                courseTitle,
                q.getText(),
                imgs,
                opts.stream().map(o -> new AnswerOptionDto(o.getId(), o.getText(), o.getOrderIndex())).toList()
        );
    }

    @GetMapping("/stats")
    @Transactional(readOnly = true)
    public StatsDto getStats(HttpServletRequest request) {
        Long userId = principal(request).userId();
        List<Course> courses = courseRepository.findAll();
        List<Long> courseIds = courses.stream().map(Course::getId).toList();
        Map<Long, Long> totalMap = courseRepository.countQuestionsByCourseIds(courseIds);
        Map<Long, Long> answeredMap = new HashMap<>();
        if (!courseIds.isEmpty()) {
            for (Object[] row : userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds)) {
                answeredMap.put((Long) row[0], (Long) row[1]);
            }
        }
        Map<Long, NavigationService.CourseEval> evalMap = navigationService.evaluateCoursesForUser(userId, courseIds);
        Map<Long, String> testStatuses = navigationService.getCourseTestStatusesForUser(userId, courseIds);

        List<CourseProgressRowDto> rows = new ArrayList<>();
        for (Course c : courses) {
            long total = totalMap.getOrDefault(c.getId(), 0L);
            if (total == 0) continue;
            long answered = answeredMap.getOrDefault(c.getId(), 0L);
            int percent = (int) Math.round(answered * 100.0 / total);
            NavigationService.CourseEval ev = evalMap.get(c.getId());
            rows.add(new CourseProgressRowDto(
                    c.getId(),
                    c.getTitle(),
                    percent,
                    answered,
                    total,
                    ev != null ? ev.status() : EMOJI_NOT_STARTED,
                    testStatuses.getOrDefault(c.getId(), EMOJI_NOT_STARTED),
                    ev != null && ev.withDistinction()
            ));
        }

        return new StatsDto(
                navigationService.getTotalStartedCourses(userId),
                navigationService.getCompletedCoursesCount(userId),
                navigationService.getHardestCourse(userId),
                navigationService.getTotalStudySecondsForUser(userId),
                navigationService.getMistakeQuestions(userId).size(),
                rows
        );
    }

    @GetMapping("/settings")
    public UserSettingsDto getSettings(HttpServletRequest request) {
        Long userId = principal(request).userId();
        return toSettingsDto(userSettingsService.getSettings(userId));
    }

    @PutMapping("/settings")
    public UserSettingsDto updateSettings(HttpServletRequest request, @RequestBody UserSettingsDto dto) {
        Long userId = principal(request).userId();
        userSettingsService.updateSettings(userId, s -> {
            s.setShuffleOptions(true);
            s.setPageSize(5);
            s.setTestQuestionsPerBlock(2);
            s.setAutoNextOnCorrect(dto.autoNextOnCorrect());
            s.setAutoNextBlock(dto.autoNextBlock());
            s.setScrollToTopOnBlock(dto.scrollToTopOnBlock());
            s.setShowExplanations(!dto.autoNextOnCorrect());
            s.setIncludeQuestionsInPdf(dto.includeQuestionsInPdf());
        });
        return toSettingsDto(userSettingsService.getSettings(userId));
    }

    @PostMapping("/settings/reset")
    public Map<String, Object> resetProgress(HttpServletRequest request) {
        Long userId = principal(request).userId();
        cleanupService.deleteAllUserData(userId);
        return Map.of("reset", true);
    }

    @GetMapping("/link/status")
    public LinkStatusDto linkStatus(HttpServletRequest request) {
        Long userId = principal(request).userId();
        List<String> platforms = accountLinkService.getLinkedPlatforms(userId).stream()
                .map(Platform::name).toList();
        return new LinkStatusDto(platforms, accountLinkService.isLinkedToBothPlatforms(userId));
    }

    @PostMapping("/link/generate")
    public LinkCodeGeneratedDto generateLink(HttpServletRequest request) {
        Long userId = principal(request).userId();
        List<Platform> linked = accountLinkService.getLinkedPlatforms(userId);
        Platform issuer = linked.contains(Platform.TELEGRAM) ? Platform.TELEGRAM : Platform.VK;
        String code = accountLinkService.generateLinkCode(userId, issuer);
        return new LinkCodeGeneratedDto(code, LinkCode.EXPIRY_MINUTES);
    }

    @PostMapping("/link/claim-bot")
    @Transactional
    public WebAuthService.AuthSessionResult linkWebAccountToBotCode(
            HttpServletRequest request,
            @RequestBody CodeLoginRequest req
    ) {
        WebAuthService.WebPrincipal current = principal(request);
        String code = req != null ? req.code() : null;
        if (code == null || code.isBlank()) {
            throw new IllegalArgumentException("Введите 6-значный код из бота");
        }
        String normalized = code.trim().toUpperCase();
        LinkCode linkCode = linkCodeRepository.findByCodeAndUsedFalse(normalized)
                .orElseThrow(() -> new IllegalArgumentException("Код не найден или уже использован"));
        if (linkCode.isExpired()) {
            linkCodeRepository.delete(linkCode);
            throw new IllegalArgumentException("Срок действия кода истёк");
        }
        Long botInternalId = linkCode.getIssuerInternalUserId();
        if (!botInternalId.equals(current.userId()) && current.userId() < 0) {
            accountLinkService.resolveConflictMerge(
                    botInternalId,
                    current.userId(),
                    botInternalId,
                    normalized,
                    linkCode.getIssuerPlatform(),
                    botInternalId
            );
        } else {
            linkCode.setUsed(true);
            linkCodeRepository.save(linkCode);
        }
        List<String> platforms = accountLinkService.getLinkedPlatforms(botInternalId).stream()
                .map(Platform::name).toList();
        String newToken = webAuthService.issueToken(botInternalId, current.name(), current.admin());
        return new WebAuthService.AuthSessionResult(newToken, botInternalId, current.name(), current.admin(), platforms);
    }

    private UserSettingsDto toSettingsDto(UserSettings s) {
        boolean autoNextOnCorrect = !Boolean.FALSE.equals(s.getAutoNextOnCorrect());
        boolean autoNextBlock = !Boolean.FALSE.equals(s.getAutoNextBlock());
        boolean scrollToTopOnBlock = Boolean.TRUE.equals(s.getScrollToTopOnBlock());
        return new UserSettingsDto(
                true,
                5,
                2,
                !autoNextOnCorrect,
                Boolean.TRUE.equals(s.getIncludeQuestionsInPdf()),
                autoNextOnCorrect,
                autoNextBlock,
                scrollToTopOnBlock
        );
    }

    private WebAuthService.WebPrincipal principal(HttpServletRequest request) {
        return (WebAuthService.WebPrincipal) request.getAttribute(WebAuthInterceptor.ATTR_PRINCIPAL);
    }
}
