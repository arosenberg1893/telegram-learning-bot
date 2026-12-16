package com.lbt.telegram_learning_bot.web;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.*;
import com.lbt.telegram_learning_bot.web.dto.WebDtos.*;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.io.File;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;

import static com.lbt.telegram_learning_bot.util.Constants.*;

@RestController
@RequestMapping("/api")
public class CourseWebController {

    private final NavigationService navigationService;
    private final UserSettingsService userSettingsService;
    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final TopicRepository topicRepository;
    private final BlockImageRepository blockImageRepository;
    private final QuestionImageRepository questionImageRepository;
    private final QuestionRepository questionRepository;
    private final MaterialPdfGenerator materialPdfGenerator;
    private final PdfExportService pdfExportService;

    @Autowired
    public CourseWebController(
            NavigationService navigationService,
            UserSettingsService userSettingsService,
            CourseRepository courseRepository,
            SectionRepository sectionRepository,
            TopicRepository topicRepository,
            BlockImageRepository blockImageRepository,
            QuestionImageRepository questionImageRepository,
            QuestionRepository questionRepository,
            MaterialPdfGenerator materialPdfGenerator,
            PdfExportService pdfExportService
    ) {
        this.navigationService = navigationService;
        this.userSettingsService = userSettingsService;
        this.courseRepository = courseRepository;
        this.sectionRepository = sectionRepository;
        this.topicRepository = topicRepository;
        this.blockImageRepository = blockImageRepository;
        this.questionImageRepository = questionImageRepository;
        this.questionRepository = questionRepository;
        this.materialPdfGenerator = materialPdfGenerator;
        this.pdfExportService = pdfExportService;
    }

    public CourseWebController(
            NavigationService navigationService,
            UserSettingsService userSettingsService,
            CourseRepository courseRepository,
            SectionRepository sectionRepository,
            TopicRepository topicRepository,
            BlockImageRepository blockImageRepository,
            QuestionImageRepository questionImageRepository,
            MaterialPdfGenerator materialPdfGenerator,
            PdfExportService pdfExportService
    ) {
        this(navigationService, userSettingsService, courseRepository, sectionRepository, topicRepository,
                blockImageRepository, questionImageRepository, null, materialPdfGenerator, pdfExportService);
    }

    @Value("${course.images.storage.path:./course_images}")
    private String imagesBasePath;

    @GetMapping("/courses")
    @Transactional(readOnly = true)
    public Map<String, Object> listCourses(
            HttpServletRequest request,
            @RequestParam(defaultValue = "all") String filter,
            @RequestParam(required = false) String query,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        WebAuthService.WebPrincipal principal = principal(request);
        Long userId = principal.userId();
        int safeSize = Math.max(1, Math.min(size, 50));
        int safePage = Math.max(0, page);

        PaginationResult<Course> pageResult;
        if (query != null && !query.isBlank()) {
            try {
                pageResult = navigationService.getFoundCoursesPage(query, safePage, safeSize);
            } catch (Exception e) {
                pageResult = PaginationResult.of(
                        courseRepository.findByTitleContainingIgnoreCase(query.trim(),
                                org.springframework.data.domain.PageRequest.of(safePage, safeSize))
                );
            }
        } else if ("my".equalsIgnoreCase(filter)) {
            pageResult = navigationService.getMyCoursesPage(userId, safePage, safeSize);
        } else {
            pageResult = navigationService.getAllCoursesPage(safePage, safeSize);
        }

        List<Long> courseIds = pageResult.getItems().stream().map(Course::getId).toList();
        Map<Long, NavigationService.CourseEval> evalMap = navigationService.evaluateCoursesForUser(userId, courseIds);
        Map<Long, String> testStatusMap = navigationService.getCourseTestStatusesForUser(userId, courseIds);
        Map<Long, Long> questionCounts = courseRepository.countQuestionsByCourseIds(courseIds);
        Map<Long, Long> answeredCounts = navigationService.getAnsweredQuestionCountsForCourses(userId, courseIds);

        List<CourseSummaryDto> items = pageResult.getItems().stream()
                .map(c -> {
                    NavigationService.CourseEval eval = evalMap.get(c.getId());
                    return new CourseSummaryDto(
                            c.getId(),
                            c.getTitle(),
                            c.getDescription(),
                            sectionRepository.findByCourseIdOrderByOrderIndexAsc(c.getId()).size(),
                            questionCounts.getOrDefault(c.getId(), 0L),
                            answeredCounts.getOrDefault(c.getId(), 0L),
                            eval != null ? eval.correctCount() : 0L,
                            c.isStrictModeEnabled(),
                            eval != null && eval.withDistinction(),
                            eval != null ? eval.status() : EMOJI_NOT_STARTED,
                            testStatusMap.getOrDefault(c.getId(), EMOJI_NOT_STARTED),
                            navigationService.getLastAccessedTime(userId, c.getId())
                    );
                })
                .toList();

        return Map.of(
                "items", items,
                "currentPage", pageResult.getCurrentPage(),
                "totalPages", pageResult.getTotalPages(),
                "totalElements", pageResult.getTotalItems()
        );
    }

    @GetMapping("/courses/{courseId}")
    @Transactional
    public CourseDetailDto getCourseDetail(HttpServletRequest request, @PathVariable Long courseId) {
        Long userId = principal(request).userId();
        Course course = navigationService.getCourse(courseId)
                .orElseThrow(() -> new NoSuchElementException("Курс не найден"));
        navigationService.updateCourseLastAccessed(userId, courseId);

        List<Section> sections = sectionRepository.findByCourseIdOrderByOrderIndexAsc(courseId);
        List<Long> sectionIds = sections.stream().map(Section::getId).toList();
        Map<Long, Long> sectionQuestionCounts = navigationService.getQuestionCountsForSections(sectionIds);
        Map<Long, Long> sectionAnsweredCounts = navigationService.getAnsweredQuestionCountsForSections(userId, sectionIds);
        NavigationService.CourseEval courseEval = navigationService.evaluateCoursesForUser(userId, List.of(courseId)).get(courseId);
        Map<Long, Long> secCorrectMap = courseEval != null ? courseEval.sectionCorrectCounts() : Map.of();

        long totalQuestions = 0L;
        long totalAnswered = 0L;
        List<SectionSummaryDto> sectionDtos = new ArrayList<>();
        for (Section s : sections) {
            long qCount = sectionQuestionCounts.getOrDefault(s.getId(), 0L);
            long aCount = Math.min(qCount, sectionAnsweredCounts.getOrDefault(s.getId(), 0L));
            long cCount = Math.min(qCount, secCorrectMap.getOrDefault(s.getId(), 0L));
            totalQuestions += qCount;
            totalAnswered += aCount;
            sectionDtos.add(new SectionSummaryDto(
                    s.getId(),
                    courseId,
                    s.getTitle(),
                    s.getDescription(),
                    s.getOrderIndex(),
                    topicRepository.findBySectionIdOrderByOrderIndexAsc(s.getId()).size(),
                    qCount,
                    aCount,
                    cCount,
                    navigationService.getSectionStatusEmoji(userId, s.getId()),
                    navigationService.getSectionTestStatus(userId, s.getId()),
                    formatInstant(navigationService.getSectionLastAccessed(userId, s.getId()))
            ));
        }

        return new CourseDetailDto(
                course.getId(),
                course.getTitle(),
                course.getDescription(),
                totalQuestions,
                totalAnswered,
                courseEval != null ? courseEval.correctCount() : 0L,
                course.isStrictModeEnabled(),
                courseEval != null && courseEval.withDistinction(),
                courseEval != null ? courseEval.status() : EMOJI_NOT_STARTED,
                navigationService.getCourseTestStatus(userId, courseId),
                navigationService.getLastAccessedTime(userId, courseId),
                sectionDtos
        );
    }

    @GetMapping("/sections/{sectionId}")
    @Transactional
    public SectionDetailDto getSectionDetail(HttpServletRequest request, @PathVariable Long sectionId) {
        Long userId = principal(request).userId();
        Section section = navigationService.getSection(sectionId)
                .orElseThrow(() -> new NoSuchElementException("Раздел не найден"));
        navigationService.updateSectionLastAccessed(userId, sectionId);

        List<Topic> topics = topicRepository.findBySectionIdOrderByOrderIndexAsc(sectionId);
        List<Long> topicIds = topics.stream().map(Topic::getId).toList();
        Map<Long, Long> topicQuestionCounts = navigationService.getQuestionCountsForTopics(topicIds);
        Map<Long, Long> topicAnsweredCounts = navigationService.getAnsweredQuestionCountsForTopics(userId, topicIds);

        long totalQuestions = 0L;
        long totalAnswered = 0L;
        List<TopicSummaryDto> topicDtos = new ArrayList<>();
        for (Topic t : topics) {
            List<Block> blocks = navigationService.getTopicBlocksWithQuestions(t.getId());
            int qCount = (int) (long) topicQuestionCounts.getOrDefault(t.getId(),
                    (long) navigationService.getAllQuestionsForTopic(t.getId()).size());
            int aCount = (int) Math.min(qCount, topicAnsweredCounts.getOrDefault(t.getId(), 0L));
            totalQuestions += qCount;
            totalAnswered += aCount;
            topicDtos.add(new TopicSummaryDto(
                    t.getId(),
                    sectionId,
                    t.getTitle(),
                    t.getDescription(),
                    t.getOrderIndex(),
                    blocks.size(),
                    qCount,
                    aCount,
                    navigationService.getTopicStatusEmoji(userId, t.getId()),
                    navigationService.getTopicTestStatus(userId, t.getId())
            ));
        }

        Long courseId = section.getCourse().getId();
        NavigationService.CourseEval courseEval = navigationService.evaluateCoursesForUser(userId, List.of(courseId)).get(courseId);
        long secCorrect = courseEval != null
                ? Math.min(totalQuestions, courseEval.sectionCorrectCounts().getOrDefault(sectionId, 0L))
                : 0L;

        return new SectionDetailDto(
                section.getId(),
                courseId,
                section.getCourse().getTitle(),
                section.getTitle(),
                section.getDescription(),
                totalQuestions,
                totalAnswered,
                secCorrect,
                section.getCourse().isStrictModeEnabled(),
                navigationService.getSectionStatusEmoji(userId, sectionId),
                navigationService.getSectionTestStatus(userId, sectionId),
                formatInstant(navigationService.getSectionLastAccessed(userId, sectionId)),
                topicDtos
        );
    }

    @GetMapping("/topics/{topicId}")
    @Transactional
    public TopicStudyDto getTopicStudy(HttpServletRequest request, @PathVariable Long topicId) {
        Long userId = principal(request).userId();
        Topic topic = navigationService.getTopic(topicId)
                .orElseThrow(() -> new NoSuchElementException("Тема не найдена"));
        navigationService.recordStudyAction(userId, topicId);

        boolean shuffle = Boolean.TRUE.equals(userSettingsService.getSettings(userId).getShuffleOptions());
        List<Block> blocks = navigationService.getTopicBlocksWithQuestions(topicId);
        List<BlockDto> blockDtos = blocks.stream()
                .map(b -> new BlockDto(
                        b.getId(),
                        b.getTextContent(),
                        b.getOrderIndex(),
                        blockImageRepository.findByBlockIdOrderByOrderIndexAsc(b.getId()).stream()
                                .map(img -> toImageDto("block", img.getId(), img.getDescription(), img.getFilePath()))
                                .toList(),
                        navigationService.getQuestionsForBlock(b.getId()).stream()
                                .map(q -> toQuestionDto(q, b, topic, shuffle))
                                .toList()
                ))
                .toList();

        long totalQuestions = blockDtos.stream().mapToLong(b -> b.questions().size()).sum();
        List<Long> answeredIds = navigationService.getAnsweredQuestionIdsForTopic(userId, topicId);
        List<Long> correctIds = navigationService.getCorrectQuestionIdsForTopic(userId, topicId);
        List<Long> studiedBlockIds = navigationService.getStudiedBlockIdsForTopic(userId, topicId);
        long answeredCount = Math.min(totalQuestions, answeredIds.size());

        return new TopicStudyDto(
                topic.getId(),
                topic.getSection().getId(),
                topic.getSection().getTitle(),
                topic.getSection().getCourse().getId(),
                topic.getSection().getCourse().getTitle(),
                topic.getTitle(),
                topic.getDescription(),
                topic.getSection().getCourse().isStrictModeEnabled(),
                totalQuestions,
                answeredCount,
                answeredIds,
                correctIds,
                studiedBlockIds,
                navigationService.getTopicStatusEmoji(userId, topicId),
                navigationService.getTopicTestStatus(userId, topicId),
                blockDtos
        );
    }

    @GetMapping("/study/resume")
    @Transactional(readOnly = true)
    public ResumeStudyDto getResumePoint(HttpServletRequest request) {
        Long userId = principal(request).userId();
        Optional<UserStudyTime> recentOpt = navigationService.getLastStudiedTopic(userId);
        if (recentOpt.isEmpty()) {
            return new ResumeStudyDto(false, null, null, null, null, null, null, 0, 0, 0, 0, 0, "");
        }
        UserStudyTime recent = recentOpt.get();
        Topic topic = recent.getTopic();
        Section section = topic.getSection();
        Course course = section.getCourse();

        List<Block> blocks = navigationService.getTopicBlocksWithQuestions(topic.getId());
        Set<Long> answeredIds = new HashSet<>(navigationService.getAnsweredQuestionIdsForTopic(userId, topic.getId()));

        int resumeBlockIdx = 0;
        int resumeQuestionIdx = 0;
        boolean foundUnanswered = false;
        long totalQuestions = 0;

        for (int bIdx = 0; bIdx < blocks.size(); bIdx++) {
            Block b = blocks.get(bIdx);
            List<Question> qs = navigationService.getQuestionsForBlock(b.getId());
            totalQuestions += qs.size();
            if (!foundUnanswered) {
                for (int qIdx = 0; qIdx < qs.size(); qIdx++) {
                    if (!answeredIds.contains(qs.get(qIdx).getId())) {
                        resumeBlockIdx = bIdx;
                        resumeQuestionIdx = qIdx;
                        foundUnanswered = true;
                        break;
                    }
                }
            }
        }

        long answeredCount = Math.min(totalQuestions, answeredIds.size());
        return new ResumeStudyDto(
                true,
                course.getId(),
                course.getTitle(),
                section.getId(),
                section.getTitle(),
                topic.getId(),
                topic.getTitle(),
                resumeBlockIdx,
                resumeQuestionIdx,
                blocks.size(),
                answeredCount,
                totalQuestions,
                formatInstant(recent.getLastActionAt())
        );
    }

    @GetMapping("/topics/{topicId}/test")
    @Transactional(readOnly = true)
    public List<QuestionDto> getTopicTest(HttpServletRequest request, @PathVariable Long topicId) {
        Long userId = principal(request).userId();
        Topic topic = navigationService.getTopic(topicId)
                .orElseThrow(() -> new NoSuchElementException("Тема не найдена"));
        boolean shuffle = Boolean.TRUE.equals(userSettingsService.getSettings(userId).getShuffleOptions());
        return navigationService.getAllQuestionsForTopic(topicId).stream()
                .map(q -> toQuestionDto(q, q.getBlock(), topic, shuffle))
                .toList();
    }

    @GetMapping("/sections/{sectionId}/test")
    @Transactional(readOnly = true)
    public List<QuestionDto> getSectionTest(HttpServletRequest request, @PathVariable Long sectionId) {
        Long userId = principal(request).userId();
        navigationService.getSection(sectionId)
                .orElseThrow(() -> new NoSuchElementException("Раздел не найден"));
        UserSettings settings = userSettingsService.getSettings(userId);
        int perBlock = settings.getTestQuestionsPerBlock() != null ? settings.getTestQuestionsPerBlock() : 2;
        boolean shuffle = Boolean.TRUE.equals(settings.getShuffleOptions());
        return navigationService.getRandomQuestionsForSection(sectionId, perBlock).stream()
                .map(q -> toQuestionDto(q, q.getBlock(), q.getBlock().getTopic(), shuffle))
                .toList();
    }

    @GetMapping("/courses/{courseId}/test")
    @Transactional(readOnly = true)
    public List<QuestionDto> getCourseTest(HttpServletRequest request, @PathVariable Long courseId) {
        Long userId = principal(request).userId();
        navigationService.getCourse(courseId)
                .orElseThrow(() -> new NoSuchElementException("Курс не найден"));
        UserSettings settings = userSettingsService.getSettings(userId);
        int perTopic = settings.getTestQuestionsPerBlock() != null ? settings.getTestQuestionsPerBlock() : 2;
        boolean shuffle = Boolean.TRUE.equals(settings.getShuffleOptions());
        return navigationService.getRandomQuestionsForCourse(courseId, perTopic).stream()
                .map(q -> toQuestionDto(q, q.getBlock(), q.getBlock().getTopic(), shuffle))
                .toList();
    }

    @GetMapping("/images/{entityType}/{id}")
    public ResponseEntity<byte[]> getImage(@PathVariable String entityType, @PathVariable Long id) throws Exception {
        String filePath;
        if (ENTITY_BLOCK.equals(entityType)) {
            filePath = blockImageRepository.findById(id)
                    .map(BlockImage::getFilePath)
                    .orElseThrow(() -> new NoSuchElementException("Изображение не найдено"));
        } else if (ENTITY_QUESTION.equals(entityType)) {
            filePath = questionImageRepository.findById(id)
                    .map(QuestionImage::getFilePath)
                    .orElseThrow(() -> new NoSuchElementException("Изображение не найдено"));
        } else {
            throw new IllegalArgumentException("Неизвестный тип изображения");
        }

        if (filePath == null || filePath.isBlank()) {
            return ResponseEntity.notFound().build();
        }

        Path baseDir = Paths.get(imagesBasePath).toAbsolutePath().normalize();
        Path resolved = Paths.get(filePath).toAbsolutePath().normalize();
        if (!resolved.startsWith(baseDir.toString() + File.separator) || !Files.exists(resolved) || !Files.isRegularFile(resolved)) {
            return ResponseEntity.notFound().build();
        }

        byte[] data = Files.readAllBytes(resolved);
        String ext = resolved.getFileName().toString().toLowerCase();
        MediaType mediaType = MediaType.IMAGE_JPEG;
        if (ext.endsWith(".png")) mediaType = MediaType.IMAGE_PNG;
        else if (ext.endsWith(".gif")) mediaType = MediaType.IMAGE_GIF;
        else if (ext.endsWith(".webp")) mediaType = MediaType.parseMediaType("image/webp");

        return ResponseEntity.ok()
                .contentType(mediaType)
                .body(data);
    }

    @GetMapping("/pdf/topic/{topicId}")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> exportTopicPdf(HttpServletRequest request, @PathVariable Long topicId) throws Exception {
        WebAuthService.WebPrincipal p = principal(request);
        Topic topic = navigationService.getTopicWithBlocks(topicId)
                .orElseThrow(() -> new NoSuchElementException("Тема не найдена"));
        boolean includeQuestions = Boolean.TRUE.equals(userSettingsService.getSettings(p.userId()).getIncludeQuestionsInPdf());
        byte[] pdf = materialPdfGenerator.generateTopicPdf(topic, p.name(), includeQuestions);
        return pdfResponse(pdf, topic.getTitle() + ".pdf");
    }

    @GetMapping("/pdf/section/{sectionId}")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> exportSectionPdf(HttpServletRequest request, @PathVariable Long sectionId) throws Exception {
        WebAuthService.WebPrincipal p = principal(request);
        Section section = navigationService.getSectionWithContent(sectionId)
                .orElseThrow(() -> new NoSuchElementException("Раздел не найден"));
        boolean includeQuestions = Boolean.TRUE.equals(userSettingsService.getSettings(p.userId()).getIncludeQuestionsInPdf());
        byte[] pdf = materialPdfGenerator.generateSectionPdf(section, p.name(), includeQuestions);
        return pdfResponse(pdf, section.getTitle() + ".pdf");
    }

    @GetMapping("/pdf/course/{courseId}")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> exportCoursePdf(HttpServletRequest request, @PathVariable Long courseId) throws Exception {
        WebAuthService.WebPrincipal p = principal(request);
        Course course = navigationService.getCourseWithContent(courseId)
                .orElseThrow(() -> new NoSuchElementException("Курс не найден"));
        boolean includeQuestions = Boolean.TRUE.equals(userSettingsService.getSettings(p.userId()).getIncludeQuestionsInPdf());
        byte[] pdf = materialPdfGenerator.generateCoursePdf(course, p.name(), includeQuestions);
        return pdfResponse(pdf, course.getTitle() + ".pdf");
    }

    @GetMapping("/pdf/stats")
    @Transactional(readOnly = true)
    public ResponseEntity<byte[]> exportStatsPdf(HttpServletRequest request) throws Exception {
        WebAuthService.WebPrincipal p = principal(request);
        byte[] pdf = pdfExportService.generateStatisticsPdf(p.userId(), p.name());
        return pdfResponse(pdf, "Статистика_обучения.pdf");
    }

    private ResponseEntity<byte[]> pdfResponse(byte[] bytes, String fileName) {
        String encoded = URLEncoder.encode(fileName.replaceAll("[\\\\/:*?\"<>|]", "_"), StandardCharsets.UTF_8)
                .replace("+", "%20");
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename*=UTF-8''" + encoded);
        return ResponseEntity.ok().headers(headers).body(bytes);
    }

    private QuestionDto toQuestionDto(Question q, Block block, Topic topic, boolean shuffle) {
        List<AnswerOption> options = new ArrayList<>(navigationService.getAnswerOptionsForQuestion(q.getId()));
        if (shuffle) {
            Collections.shuffle(options);
        }
        List<AnswerOptionDto> optionDtos = options.stream()
                .map(o -> new AnswerOptionDto(o.getId(), o.getText(), o.getOrderIndex()))
                .toList();
        List<ImageDto> imgs = questionImageRepository.findByQuestionIdOrderByOrderIndexAsc(q.getId()).stream()
                .map(img -> toImageDto("question", img.getId(), img.getDescription(), img.getFilePath()))
                .toList();
        String courseTitle = (topic != null && topic.getSection() != null && topic.getSection().getCourse() != null)
                ? topic.getSection().getCourse().getTitle()
                : "";
        Long sectionId = (topic != null && topic.getSection() != null) ? topic.getSection().getId() : null;
        String sectionTitle = (topic != null && topic.getSection() != null) ? topic.getSection().getTitle() : "";

        QuestionTwinDto twinDto = null;
        Question twin = q.getTwin();
        if (twin == null && q.getId() != null) {
            twin = questionRepository.findByPrototypeQuestionId(q.getId()).orElse(null);
        }
        if (twin != null) {
            List<AnswerOption> twinOpts = new ArrayList<>(navigationService.getAnswerOptionsForQuestion(twin.getId()));
            if (shuffle) {
                Collections.shuffle(twinOpts);
            }
            Long correctTwinOptId = twinOpts.stream()
                    .filter(o -> Boolean.TRUE.equals(o.getIsCorrect()))
                    .map(AnswerOption::getId)
                    .findFirst()
                    .orElse(null);
            List<AnswerOptionDto> twinOptDtos = twinOpts.stream()
                    .map(o -> new AnswerOptionDto(o.getId(), o.getText(), o.getOrderIndex()))
                    .toList();
            twinDto = new QuestionTwinDto(
                    twin.getId(),
                    q.getId(),
                    twin.getText(),
                    twinOptDtos,
                    correctTwinOptId,
                    twin.getExplanation()
            );
        }

        Long protoId = q.getPrototypeQuestion() != null ? q.getPrototypeQuestion().getId() : null;

        return new QuestionDto(
                q.getId(),
                block.getId(),
                "Блок " + (block.getOrderIndex() + 1),
                topic != null ? topic.getTitle() : "",
                topic != null ? topic.getId() : null,
                sectionId,
                sectionTitle,
                block.getOrderIndex(),
                courseTitle,
                q.getText(),
                imgs,
                optionDtos,
                protoId,
                twinDto
        );
    }

    private ImageDto toImageDto(String type, Long id, String desc, String filePath) {
        boolean hasFile = filePath != null && !filePath.isBlank();
        return new ImageDto(id, type, desc, hasFile, hasFile ? "/api/images/" + type + "/" + id : null);
    }

    private String formatInstant(java.time.Instant instant) {
        if (instant == null) return "";
        return java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm")
                .withZone(java.time.ZoneId.systemDefault())
                .format(instant);
    }

    private WebAuthService.WebPrincipal principal(HttpServletRequest request) {
        return (WebAuthService.WebPrincipal) request.getAttribute(WebAuthInterceptor.ATTR_PRINCIPAL);
    }
}
