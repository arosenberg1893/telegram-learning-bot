package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

import static com.lbt.telegram_learning_bot.util.Constants.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class NavigationService {

    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final TopicRepository topicRepository;
    private final BlockRepository blockRepository;
    private final QuestionRepository questionRepository;
    private final AnswerOptionRepository answerOptionRepository;
    private final UserProgressRepository userProgressRepository;
    private final UserMistakeRepository userMistakeRepository;
    private final UserTestResultRepository userTestResultRepository;
    private final UserStudyTimeRepository userStudyTimeRepository;

    /** Максимальная пауза между действиями, засчитываемая как активная учёба (сек). */
    private static final int SESSION_TIMEOUT_SECONDS = 300;

    // ================== Время и статистика ==================

    @Transactional
    public void recordStudyAction(Long userId, Long topicId) {
        Instant now = Instant.now();
        UserStudyTime studyTime = userStudyTimeRepository
                .findByUserIdAndTopicId(userId, topicId)
                .orElseGet(() -> {
                    UserStudyTime t = new UserStudyTime();
                    t.setUserId(userId);
                    t.setTopic(topicRepository.getReferenceById(topicId));
                    t.setTotalSeconds(0);
                    t.setLastActionAt(now);
                    return t;
                });

        if (studyTime.getLastActionAt() != null) {
            long elapsed = Duration.between(studyTime.getLastActionAt(), now).getSeconds();
            if (elapsed > 0 && elapsed < SESSION_TIMEOUT_SECONDS) {
                studyTime.setTotalSeconds(studyTime.getTotalSeconds() + (int) elapsed);
            }
        }
        studyTime.setLastActionAt(now);
        userStudyTimeRepository.save(studyTime);
    }

    public long getTotalStudySecondsForUser(Long userId) {
        Long sum = userStudyTimeRepository.sumTotalSecondsByUserId(userId);
        return sum != null ? sum : 0L;
    }

    public long getStudySecondsForCourse(Long userId, Long courseId) {
        List<Long> topicIds = getAllTopicIdsForCourse(courseId);
        if (topicIds.isEmpty()) return 0L;
        return userStudyTimeRepository.findByUserIdAndTopicIdIn(userId, topicIds)
                .stream().mapToLong(UserStudyTime::getTotalSeconds).sum();
    }

    public long getStudySecondsForSection(Long userId, Long sectionId) {
        List<Long> topicIds = topicRepository.findBySectionIdOrderByOrderIndexAsc(sectionId)
                .stream().map(Topic::getId).toList();
        if (topicIds.isEmpty()) return 0L;
        return userStudyTimeRepository.findByUserIdAndTopicIdIn(userId, topicIds)
                .stream().mapToLong(UserStudyTime::getTotalSeconds).sum();
    }

    private List<Long> getAllTopicIdsForCourse(Long courseId) {
        return sectionRepository.findByCourseIdOrderByOrderIndexAsc(courseId).stream()
                .flatMap(s -> topicRepository.findBySectionIdOrderByOrderIndexAsc(s.getId()).stream())
                .map(Topic::getId)
                .toList();
    }

    // ================== Получение сущностей ==================

    public Optional<Course> getCourse(Long courseId) {
        return courseRepository.findById(courseId);
    }

    public String getCourseTitle(Long courseId) {
        return courseRepository.findById(courseId).map(Course::getTitle).orElse("");
    }

    public String getCourseDescription(Long courseId) {
        return courseRepository.findById(courseId).map(Course::getDescription).orElse("");
    }

    public String getSectionTitle(Long sectionId) {
        return sectionRepository.findById(sectionId).map(Section::getTitle).orElse("");
    }

    public String getSectionDescription(Long sectionId) {
        return sectionRepository.findById(sectionId).map(Section::getDescription).orElse("");
    }

    public String getTopicTitle(Long topicId) {
        return topicRepository.findById(topicId).map(Topic::getTitle).orElse("");
    }

    public String getCourseTitleForTestTarget(String testType, Long testId) {
        if (testType == null || testId == null) return null;
        return switch (testType.toUpperCase()) {
            case TEST_TYPE_COURSE -> courseRepository.findById(testId).map(Course::getTitle).orElse(null);
            case TEST_TYPE_SECTION -> sectionRepository.findById(testId)
                    .map(Section::getCourse)
                    .map(Course::getTitle)
                    .orElse(null);
            case TEST_TYPE_TOPIC -> topicRepository.findById(testId)
                    .map(Topic::getSection)
                    .map(Section::getCourse)
                    .map(Course::getTitle)
                    .orElse(null);
            default -> null;
        };
    }

    public Optional<Block> getBlockWithImages(Long blockId) {
        return blockRepository.findByIdWithImages(blockId);
    }

    public Optional<Block> getBlock(Long blockId) {
        return blockRepository.findById(blockId);
    }

    public List<Question> getQuestionsForBlock(Long blockId) {
        return questionRepository.findByBlockIdOrderByOrderIndexAsc(blockId);
    }

    public Optional<Question> getQuestion(Long questionId) {
        return questionRepository.findById(questionId);
    }

    @Transactional(readOnly = true)
    public Optional<Question> getQuestionWithImagesAndOptions(Long questionId) {
        return questionRepository.findById(questionId).map(q -> {
            q.getImages().size();         // инициализируем lazy-коллекции
            q.getAnswerOptions().size();
            return q;
        });
    }

    public List<AnswerOption> getAnswerOptionsForQuestion(Long questionId) {
        return answerOptionRepository.findByQuestionIdOrderByOrderIndexAsc(questionId);
    }

    public List<Block> getTopicBlocksWithQuestions(Long topicId) {
        return blockRepository.findByTopicIdOrderByOrderIndexAsc(topicId);
    }

    public List<Question> getAllQuestionsForTopic(Long topicId) {
        return blockRepository.findByTopicIdOrderByOrderIndexAsc(topicId).stream()
                .flatMap(block -> questionRepository.findByBlockIdOrderByOrderIndexAsc(block.getId()).stream())
                .toList();
    }

    // ================== Прогресс и статусы ==================

    /** Возвращает последний прогресс по каждому вопросу темы (по всем режимам: обучение и тесты). */
    private Map<Long, UserProgress> getLatestProgressForTopic(Long userId, Long topicId) {
        Map<Long, UserProgress> latest = new HashMap<>();
        List<UserProgress> combined = new ArrayList<>(
                userProgressRepository.findByUserIdAndTopicIdAndMode(userId, topicId, MODE_LEARNING));
        combined.addAll(userProgressRepository.findByUserIdAndTopicIdAndMode(userId, topicId, MODE_TEST));
        for (UserProgress p : combined) {
            if (p.getQuestion() == null) continue;
            Long qid = p.getQuestion().getId();
            latest.merge(qid, p, NavigationService::pickNewerProgress);
        }
        return latest;
    }

    private static UserProgress pickNewerProgress(UserProgress existing, UserProgress candidate) {
        Instant exAt = existing.getCompletedAt();
        Instant candAt = candidate.getCompletedAt();
        if (exAt == null) return candidate;
        if (candAt == null) return existing;
        if (candAt.isAfter(exAt)) return candidate;
        if (candAt.equals(exAt) && Boolean.TRUE.equals(candidate.getAnswerResult())) return candidate;
        return existing;
    }

    private String getTopicLearningStatus(Long userId, Long topicId) {
        List<Question> questions = getAllQuestionsForTopic(topicId);
        if (questions.isEmpty()) return EMOJI_NOT_STARTED;

        Map<Long, UserProgress> progressMap = getLatestProgressForTopic(userId, topicId);
        int answered = 0, correct = 0;
        for (Question q : questions) {
            UserProgress p = progressMap.get(q.getId());
            if (p != null) {
                answered++;
                if (Boolean.TRUE.equals(p.getAnswerResult())) correct++;
            }
        }

        String topicTestStatus = getTopicTestStatus(userId, topicId);
        if (answered == 0 && EMOJI_NOT_STARTED.equals(topicTestStatus)) return EMOJI_NOT_STARTED;
        if (correct == questions.size() && EMOJI_COMPLETED.equals(topicTestStatus)) return EMOJI_COMPLETED;
        if (EMOJI_FAILED.equals(topicTestStatus)
                || (answered > 0 && (double) correct / answered < 0.5)) {
            return EMOJI_FAILED;
        }
        return EMOJI_IN_PROGRESS;
    }

    public String getTopicStatusEmoji(Long userId, Long topicId) {
        return getTopicLearningStatus(userId, topicId);
    }

    private static boolean isTestPassedEmoji(String emoji) {
        return EMOJI_COMPLETED.equals(emoji) || EMOJI_IN_PROGRESS.equals(emoji);
    }

    /**
     * Возвращает статус раздела через batch-загрузку данных по всем темам сразу.
     * Раздел 🟢 только если все темы 🟢 (вопросы + тесты тем = 100%) и тест раздела = 100%.
     */
    public String getSectionStatusEmoji(Long userId, Long sectionId) {
        List<Topic> topics = topicRepository.findBySectionIdOrderByOrderIndexAsc(sectionId);
        if (topics.isEmpty()) return EMOJI_NOT_STARTED;

        List<Long> topicIds = topics.stream().map(Topic::getId).toList();
        return computeSectionStatusFromTopics(userId, topicIds, sectionId);
    }

    private String computeSectionStatusFromTopics(Long userId, List<Long> topicIds, Long sectionId) {
        // Batch: количество вопросов по каждой теме
        Map<Long, Long> questionCountByTopic = questionRepository.countByTopicIds(topicIds)
                .stream().collect(Collectors.toMap(arr -> (Long) arr[0], arr -> (Long) arr[1]));

        // Batch: весь прогресс пользователя по этим темам (обучение + тесты)
        List<UserProgress> allProgress = new ArrayList<>(
                userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, topicIds, MODE_LEARNING));
        allProgress.addAll(userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, topicIds, MODE_TEST));

        // Группируем прогресс по теме → вопросу, оставляя только последний
        Map<Long, Map<Long, UserProgress>> latestByTopicAndQuestion = new HashMap<>();
        for (UserProgress p : allProgress) {
            Long topicId = p.getQuestion().getBlock().getTopic().getId();
            Long qid = p.getQuestion().getId();
            latestByTopicAndQuestion
                    .computeIfAbsent(topicId, k -> new HashMap<>())
                    .merge(qid, p, NavigationService::pickNewerProgress);
        }

        Map<Long, String> topicTestStatuses = getTestStatusesByIds(userId, TEST_TYPE_TOPIC, topicIds);

        boolean anyLearning = false;
        boolean allTopicsGreen = true;
        long totalSectionAnswered = 0;
        long totalSectionCorrect = 0;

        for (Long topicId : topicIds) {
            long total = questionCountByTopic.getOrDefault(topicId, 0L);
            if (total == 0) continue;

            Map<Long, UserProgress> progressMap = latestByTopicAndQuestion.getOrDefault(topicId, Map.of());
            long correct = progressMap.values().stream().filter(p -> Boolean.TRUE.equals(p.getAnswerResult())).count();
            totalSectionAnswered += progressMap.size();
            totalSectionCorrect += correct;
            String topicTestStatus = topicTestStatuses.getOrDefault(topicId, EMOJI_NOT_STARTED);

            if (!progressMap.isEmpty() || !EMOJI_NOT_STARTED.equals(topicTestStatus)) anyLearning = true;
            if (correct < total || !EMOJI_COMPLETED.equals(topicTestStatus)) allTopicsGreen = false;
        }

        String testStatus = getSectionTestStatus(userId, sectionId);
        if (!anyLearning && EMOJI_NOT_STARTED.equals(testStatus)) return EMOJI_NOT_STARTED;
        if (allTopicsGreen && EMOJI_COMPLETED.equals(testStatus)) return EMOJI_COMPLETED;
        if (EMOJI_FAILED.equals(testStatus)
                || (totalSectionAnswered > 0 && (double) totalSectionCorrect / totalSectionAnswered < 0.5)) {
            return EMOJI_FAILED;
        }
        return EMOJI_IN_PROGRESS;
    }

    public record CourseEval(
            String status,
            boolean withDistinction,
            long correctCount,
            Map<Long, Long> sectionCorrectCounts
    ) {}

    public String getCourseStatusEmoji(Long userId, Long courseId) {
        CourseEval eval = evaluateCoursesForUser(userId, List.of(courseId)).get(courseId);
        return eval != null ? eval.status() : EMOJI_NOT_STARTED;
    }

    private Map<Long, String> getTestStatusesByIds(Long userId, String testType, List<Long> testIds) {
        if (testIds == null || testIds.isEmpty()) return Collections.emptyMap();
        Map<Long, String> map = new HashMap<>();
        for (Object[] row : userTestResultRepository.findTestResultsByUserAndTestIds(userId, testType, testIds)) {
            Long id = (Long) row[0];
            int correct = ((Number) row[1]).intValue();
            int wrong = ((Number) row[2]).intValue();
            Boolean passed = row.length > 3 ? (Boolean) row[3] : null;
            if (Boolean.FALSE.equals(passed)) {
                map.put(id, EMOJI_FAILED);
                continue;
            }
            int total = correct + wrong;
            if (total == 0) continue;
            double percent = (double) correct / total;
            if (percent >= 1.0) map.put(id, EMOJI_COMPLETED);
            else if (percent >= 0.5) map.put(id, EMOJI_IN_PROGRESS);
            else map.put(id, EMOJI_FAILED);
        }
        return map;
    }

    private String computeTestStatusEmoji(Optional<UserTestResult> resultOpt) {
        return resultOpt.map(r -> {
            if (Boolean.FALSE.equals(r.getPassed())) return EMOJI_FAILED;
            int total = r.getCorrectCount() + r.getWrongCount();
            if (total == 0) return EMOJI_NOT_STARTED;
            double percent = (double) r.getCorrectCount() / total;
            if (percent >= 1.0) return EMOJI_COMPLETED;
            if (percent >= 0.5) return EMOJI_IN_PROGRESS;
            return EMOJI_FAILED;
        }).orElse(EMOJI_NOT_STARTED);
    }

    public String getTopicTestStatus(Long userId, Long topicId) {
        return computeTestStatusEmoji(
                userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_TOPIC, topicId));
    }

    public String getSectionTestStatus(Long userId, Long sectionId) {
        return computeTestStatusEmoji(
                userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_SECTION, sectionId));
    }

    public String getCourseTestStatus(Long userId, Long courseId) {
        return computeTestStatusEmoji(
                userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_COURSE, courseId));
    }

    public Map<Long, Long> getAnsweredQuestionCountsForCourses(Long userId, List<Long> courseIds) {
        if (courseIds == null || courseIds.isEmpty()) return Map.of();
        Map<Long, Long> map = new HashMap<>();
        for (Object[] row : userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds)) {
            map.put((Long) row[0], (Long) row[1]);
        }
        return map;
    }

    public Map<Long, Long> getQuestionCountsForSections(List<Long> sectionIds) {
        if (sectionIds == null || sectionIds.isEmpty()) return Map.of();
        Map<Long, Long> map = new HashMap<>();
        for (Object[] row : questionRepository.countBySectionIds(sectionIds)) {
            map.put((Long) row[0], (Long) row[1]);
        }
        return map;
    }

    public Map<Long, Long> getAnsweredQuestionCountsForSections(Long userId, List<Long> sectionIds) {
        if (sectionIds == null || sectionIds.isEmpty()) return Map.of();
        Map<Long, Long> map = new HashMap<>();
        for (Object[] row : userProgressRepository.countDistinctAnsweredQuestionsByUserAndSections(userId, sectionIds)) {
            map.put((Long) row[0], (Long) row[1]);
        }
        return map;
    }

    public Map<Long, Long> getQuestionCountsForTopics(List<Long> topicIds) {
        if (topicIds == null || topicIds.isEmpty()) return Map.of();
        Map<Long, Long> map = new HashMap<>();
        for (Object[] row : questionRepository.countByTopicIds(topicIds)) {
            map.put((Long) row[0], (Long) row[1]);
        }
        return map;
    }

    public Map<Long, Long> getAnsweredQuestionCountsForTopics(Long userId, List<Long> topicIds) {
        if (topicIds == null || topicIds.isEmpty()) return Map.of();
        Map<Long, Long> map = new HashMap<>();
        for (Object[] row : userProgressRepository.countDistinctAnsweredQuestionsByUserAndTopics(userId, topicIds)) {
            map.put((Long) row[0], (Long) row[1]);
        }
        return map;
    }

    public List<Long> getAnsweredQuestionIdsForTopic(Long userId, Long topicId) {
        return userProgressRepository.findDistinctAnsweredQuestionIdsByUserAndTopic(userId, topicId);
    }

    public List<Long> getCorrectQuestionIdsForTopic(Long userId, Long topicId) {
        return getLatestProgressForTopic(userId, topicId).entrySet().stream()
                .filter(e -> Boolean.TRUE.equals(e.getValue().getAnswerResult()))
                .map(Map.Entry::getKey)
                .toList();
    }

    public List<Long> getStudiedBlockIdsForTopic(Long userId, Long topicId) {
        return userProgressRepository.findStudiedBlockIdsByUserAndTopic(userId, topicId);
    }

    @Transactional
    public void markBlockStudied(Long userId, Long blockId) {
        Block block = blockRepository.findById(blockId)
                .orElseThrow(() -> new NoSuchElementException("Блок не найден"));
        Optional<UserProgress> existing = userProgressRepository.findFirstByUserIdAndBlockIdAndQuestionIsNull(userId, blockId);
        UserProgress progress = existing.orElseGet(UserProgress::new);
        progress.setUserId(userId);
        progress.setBlock(block);
        progress.setTopic(block.getTopic());
        progress.setSection(block.getTopic().getSection());
        progress.setCourse(block.getTopic().getSection().getCourse());
        progress.setIsPassed(true);
        progress.setMode(MODE_LEARNING);
        progress.setCompletedAt(Instant.now());
        progress.setLastAccessedAt(Instant.now());
        userProgressRepository.save(progress);
        recordStudyAction(userId, block.getTopic().getId());
    }

    public Optional<UserStudyTime> getLastStudiedTopic(Long userId) {
        List<UserStudyTime> recent = userStudyTimeRepository.findRecentWithTopicByUserId(userId, PageRequest.of(0, 1));
        return recent.isEmpty() ? Optional.empty() : Optional.of(recent.get(0));
    }

    // ================== Статистика пользователя ==================

    public long getTotalStartedCourses(Long userId) {
        return userProgressRepository.countDistinctCoursesByUserId(userId);
    }

    public long getCompletedCoursesCount(Long userId) {
        List<Long> started = userProgressRepository.findDistinctCourseIdsWithProgressByUserId(userId);
        if (started.isEmpty()) return 0L;
        Map<Long, String> statuses = getCourseStatusesForUser(userId, started);
        return statuses.values().stream().filter(EMOJI_COMPLETED::equals).count();
    }

    public String getHardestCourse(Long userId) {
        List<Object[]> stats = userProgressRepository.getQuestionStatsByUserWithTitle(userId);
        if (stats.isEmpty()) return MSG_NO_DATA;

        Object[] hardest = null;
        double maxErrorRate = -1.0;
        for (Object[] row : stats) {
            long totalAnswers = (Long) row[2];
            long wrongAnswers = (Long) row[3];
            double errorRate = (double) wrongAnswers / totalAnswers;
            if (errorRate > maxErrorRate) {
                maxErrorRate = errorRate;
                hardest = row;
            }
        }

        if (hardest == null) return MSG_NO_DATA;
        return String.format("%s (%d%% ошибок)", hardest[1], (int) Math.round(maxErrorRate * 100));
    }

    public List<String> getCoursesProgress(Long userId) {
        List<Course> courses = courseRepository.findAll();
        if (courses.isEmpty()) return Collections.emptyList();

        List<Long> courseIds = courses.stream().map(Course::getId).toList();
        Map<Long, Long> totalMap = courseRepository.countQuestionsByCourseIds(courseIds);
        Map<Long, Long> answeredMap = userProgressRepository
                .countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds)
                .stream().collect(Collectors.toMap(arr -> (Long) arr[0], arr -> (Long) arr[1]));

        List<String> result = new ArrayList<>();
        for (Course course : courses) {
            long total = totalMap.getOrDefault(course.getId(), 0L);
            if (total == 0) continue;
            long answered = answeredMap.getOrDefault(course.getId(), 0L);
            int percent = (int) Math.round(answered * 100.0 / total);
            String emoji = answered == 0 ? EMOJI_NOT_STARTED
                    : (answered < total ? EMOJI_IN_PROGRESS : EMOJI_COMPLETED);
            result.add(String.format(FORMAT_COURSE_PROGRESS, emoji, course.getTitle(), percent, answered, total));
        }
        return result;
    }

    // ================== Пагинация ==================

    public PaginationResult<Course> getMyCoursesPage(Long userId, int page, int pageSize) {
        Pageable pageable = PageRequest.of(page, pageSize);
        Page<Course> p = userProgressRepository.findCoursesWithProgressOrderByLastAccessed(userId, pageable);
        return PaginationResult.of(p);
    }

    public PaginationResult<Course> getAllCoursesPage(int page, int pageSize) {
        Pageable pageable = PageRequest.of(page, pageSize, Sort.by("title").ascending());
        Page<Course> p = courseRepository.findAll(pageable);
        return PaginationResult.of(p);
    }

    public PaginationResult<Course> getFoundCoursesPage(String query, int page, int pageSize) {
        String fullTextQuery = prepareFullTextQuery(query);
        if (fullTextQuery.isEmpty()) {
            return PaginationResult.empty(page);
        }
        Pageable pageable = PageRequest.of(page, pageSize);
        Page<Course> p = courseRepository.searchByFullText(fullTextQuery, pageable);
        return PaginationResult.of(p);
    }

    public PaginationResult<Section> getSectionsPage(Long courseId, int page, int pageSize) {
        Pageable pageable = PageRequest.of(page, pageSize, Sort.by("orderIndex").ascending());
        Page<Section> p = sectionRepository.findByCourseId(courseId, pageable);
        return PaginationResult.of(p);
    }

    public PaginationResult<Topic> getTopicsPage(Long sectionId, int page, int pageSize) {
        Pageable pageable = PageRequest.of(page, pageSize, Sort.by("orderIndex").ascending());
        Page<Topic> p = topicRepository.findBySectionId(sectionId, pageable);
        return PaginationResult.of(p);
    }

    // ================== Последние посещения ==================

    public Instant getCourseLastAccessed(Long userId, Long courseId) {
        return userProgressRepository
                .findByUserIdAndCourseIdAndBlockIsNullAndQuestionIsNullOrderByLastAccessedAtDesc(userId, courseId)
                .stream().findFirst()
                .map(UserProgress::getLastAccessedAt)
                .orElse(null);
    }

    /** Обновляет время последнего посещения курса (создаёт запись при необходимости). */
    @Transactional
    public void updateCourseLastAccessed(Long userId, Long courseId) {
        if (courseId == null || !courseRepository.existsById(courseId)) return;
        upsertCourseLastAccessed(userId, courseId);
    }

    /** Псевдоним для {@link #updateCourseLastAccessed} — оставлен для совместимости с уже зафиксированными вызовами. */
    @Transactional
    public void updateCourseLastAccessedOnExit(Long userId, Long courseId) {
        if (courseId == null) return;
        if (!courseRepository.existsById(courseId)) {
            log.warn("Course {} does not exist, skipping last accessed update", courseId);
            return;
        }
        upsertCourseLastAccessed(userId, courseId);
    }

    private void upsertCourseLastAccessed(Long userId, Long courseId) {
        List<UserProgress> list = userProgressRepository
                .findByUserIdAndCourseIdAndBlockIsNullAndQuestionIsNullOrderByLastAccessedAtDesc(userId, courseId);
        UserProgress progress = list.isEmpty() ? buildCourseProgress(userId, courseId) : list.get(0);
        progress.setLastAccessedAt(Instant.now());
        userProgressRepository.save(progress);
    }

    private UserProgress buildCourseProgress(Long userId, Long courseId) {
        UserProgress p = new UserProgress();
        p.setUserId(userId);
        p.setCourse(courseRepository.getReferenceById(courseId));
        p.setIsPassed(false);
        p.setMode(MODE_LEARNING);
        return p;
    }

    @Transactional
    public void updateSectionLastAccessed(Long userId, Long sectionId) {
        Section section = sectionRepository.findById(sectionId)
                .orElseThrow(() -> new RuntimeException("Section not found: " + sectionId));
        UserProgress progress = userProgressRepository
                .findByUserIdAndSection(userId, section)
                .orElseGet(() -> {
                    UserProgress p = new UserProgress();
                    p.setUserId(userId);
                    p.setSection(section);
                    p.setCourse(section.getCourse());
                    p.setIsPassed(false);
                    p.setMode(MODE_LEARNING);
                    return p;
                });
        progress.setLastAccessedAt(Instant.now());
        userProgressRepository.save(progress);
    }

    public Instant getSectionLastAccessed(Long userId, Long sectionId) {
        return userProgressRepository
                .findByUserIdAndSectionIdAndBlockIsNullAndQuestionIsNullOrderByLastAccessedAtDesc(userId, sectionId)
                .stream().findFirst()
                .map(UserProgress::getLastAccessedAt)
                .orElse(null);
    }

    @Transactional
    public void updateSectionLastAccessedOnExit(Long userId, Long sectionId) {
        if (sectionId == null) return;
        Section section = sectionRepository.getReferenceById(sectionId);
        UserProgress progress = userProgressRepository
                .findByUserIdAndSection(userId, section)
                .orElseGet(() -> {
                    UserProgress p = new UserProgress();
                    p.setUserId(userId);
                    p.setSection(section);
                    p.setCourse(section.getCourse());
                    p.setIsPassed(false);
                    p.setMode(MODE_LEARNING);
                    return p;
                });
        progress.setLastAccessedAt(Instant.now());
        userProgressRepository.save(progress);
    }

    // ================== Прогресс ответов и ошибки ==================

    @Transactional
    public void saveAnswerProgress(Long userId, Long questionId, boolean correct, boolean isLearning) {
        Question question = questionRepository.findById(questionId)
                .orElseThrow(() -> new RuntimeException("Question not found: " + questionId));
        UserProgress progress = new UserProgress();
        progress.setUserId(userId);
        progress.setCourse(question.getBlock().getTopic().getSection().getCourse());
        progress.setQuestion(question);
        progress.setIsPassed(true);
        progress.setAnswerResult(correct);
        progress.setCompletedAt(Instant.now());
        progress.setMode(isLearning ? MODE_LEARNING : MODE_TEST);
        userProgressRepository.save(progress);
        upsertCourseLastAccessed(userId, progress.getCourse().getId());
    }

    @Transactional
    public void recordMistake(Long userId, Long questionId) {
        UserMistake mistake = userMistakeRepository.findByUserIdAndQuestionId(userId, questionId)
                .orElse(new UserMistake());
        mistake.setUserId(userId);
        mistake.setQuestion(questionRepository.getReferenceById(questionId));
        mistake.setLastMistakeAt(Instant.now());
        userMistakeRepository.save(mistake);
    }

    @Transactional
    public void clearMistake(Long userId, Long questionId) {
        userMistakeRepository.deleteByUserIdAndQuestionId(userId, questionId);
    }

    public List<Question> getMistakeQuestions(Long userId) {
        return userMistakeRepository.findMistakeQuestionsByUserId(userId);
    }

    // ================== Тесты и случайные вопросы ==================

    /**
     * Возвращает случайную выборку вопросов для теста по разделу.
     * Batch-версия: загружает все блоки раздела одним запросом, затем все вопросы — вторым.
     * Вместо O(topics × blocks × 2) запросов делает 3 запроса на весь раздел.
     *
     * @param sectionId       ID раздела
     * @param questionsPerBlock максимум вопросов с каждого блока
     */
    public List<Question> getRandomQuestionsForSection(Long sectionId, int questionsPerBlock) {
        List<Topic> topics = topicRepository.findBySectionIdOrderByOrderIndexAsc(sectionId);
        if (topics.isEmpty()) return List.of();

        List<Long> topicIds = topics.stream().map(Topic::getId).toList();

        // Один запрос вместо topics.size() × blocks.size() запросов
        List<Block> allBlocks = blockRepository.findByTopicIds(topicIds);
        List<Long> blockIds = allBlocks.stream().map(Block::getId).toList();

        if (blockIds.isEmpty()) return List.of();

        // Один запрос вместо blockIds.size() запросов
        Map<Long, List<Question>> questionsByBlock = questionRepository
                .findAllByBlockIdWithOptions(blockIds)
                .stream()
                .collect(Collectors.groupingBy(q -> q.getBlock().getId()));

        List<Question> result = new ArrayList<>();
        for (Block block : allBlocks) {
            List<Question> qs = new ArrayList<>(questionsByBlock.getOrDefault(block.getId(), List.of()));
            if (!qs.isEmpty()) {
                Collections.shuffle(qs);
                result.addAll(qs.stream().limit(questionsPerBlock).toList());
            }
        }
        return result;
    }

    /**
     * Возвращает случайную выборку вопросов для теста по курсу.
     * Batch-версия: загружает все темы, блоки, вопросы курса тремя запросами.
     *
     * @param courseId         ID курса
     * @param questionsPerTopic максимум вопросов с каждой темы
     */
    public List<Question> getRandomQuestionsForCourse(Long courseId, int questionsPerTopic) {
        List<Section> sections = sectionRepository.findByCourseIdOrderByOrderIndexAsc(courseId);
        if (sections.isEmpty()) return List.of();

        List<Long> sectionIds = sections.stream().map(Section::getId).toList();

        // Один запрос за все темы курса
        List<Topic> allTopics = topicRepository.findBySectionIds(sectionIds);
        if (allTopics.isEmpty()) return List.of();

        List<Long> topicIds = allTopics.stream().map(Topic::getId).toList();

        // Один запрос за все вопросы курса с группировкой по теме
        Map<Long, List<Question>> questionsByTopic = questionRepository
                .findAllByTopicIds(topicIds)
                .stream()
                .collect(Collectors.groupingBy(q -> q.getBlock().getTopic().getId()));

        List<Question> result = new ArrayList<>();
        for (Topic topic : allTopics) {
            List<Question> qs = new ArrayList<>(questionsByTopic.getOrDefault(topic.getId(), List.of()));
            if (!qs.isEmpty()) {
                Collections.shuffle(qs);
                result.addAll(qs.stream().limit(questionsPerTopic).toList());
            }
        }
        return result;
    }

    @Transactional
    public void saveTestResult(Long userId, String testType, Long testId, int correct, int wrong) {
        int total = correct + wrong;
        Boolean passed = total > 0 ? ((double) correct / total >= 0.5) : null;
        saveTestResult(userId, testType, testId, correct, wrong, passed, null, null);
    }

    @Transactional
    public void saveTestResult(
            Long userId,
            String testType,
            Long testId,
            int correct,
            int wrong,
            Boolean passed,
            String rollbackType,
            Long rollbackId
    ) {
        UserTestResult result = userTestResultRepository
                .findByUserIdAndTestTypeAndTestId(userId, testType, testId)
                .orElse(new UserTestResult());
        result.setUserId(userId);
        result.setTestType(testType);
        result.setTestId(testId);
        result.setCorrectCount(correct);
        result.setWrongCount(wrong);
        if (passed != null) {
            result.setPassed(passed);
        } else {
            int total = correct + wrong;
            result.setPassed(total > 0 && (double) correct / total >= 0.5);
        }
        userTestResultRepository.save(result);

        if (rollbackType != null && rollbackId != null
                && List.of(TEST_TYPE_TOPIC, TEST_TYPE_SECTION).contains(rollbackType.toUpperCase())) {
            String rbType = rollbackType.toUpperCase();
            UserTestResult rb = userTestResultRepository
                    .findByUserIdAndTestTypeAndTestId(userId, rbType, rollbackId)
                    .orElseGet(() -> {
                        UserTestResult created = new UserTestResult();
                        created.setUserId(userId);
                        created.setTestType(rbType);
                        created.setTestId(rollbackId);
                        created.setCorrectCount(0);
                        created.setWrongCount(3);
                        return created;
                    });
            rb.setPassed(false);
            userTestResultRepository.save(rb);
        }
    }

    public List<Question> getFollowUpQuestionsForSection(Long sectionId, Long wrongQuestionId, Collection<Long> excludeIds) {
        Question wrongQ = questionRepository.findById(wrongQuestionId).orElse(null);
        Long wrongTopicId = wrongQ != null && wrongQ.getBlock() != null && wrongQ.getBlock().getTopic() != null
                ? wrongQ.getBlock().getTopic().getId()
                : null;
        List<Topic> topics = topicRepository.findBySectionIdOrderByOrderIndexAsc(sectionId);
        if (topics.isEmpty()) return List.of();
        List<Long> topicIds = topics.stream().map(Topic::getId).toList();
        List<Question> pool = questionRepository.findAllByTopicIds(topicIds);

        Set<Long> used = new HashSet<>(excludeIds != null ? excludeIds : List.of());
        if (wrongQuestionId != null) used.add(wrongQuestionId);

        List<Question> picked = new ArrayList<>();
        if (wrongTopicId != null) {
            List<Question> sameTopic = pool.stream()
                    .filter(q -> q.getBlock().getTopic().getId().equals(wrongTopicId) && !used.contains(q.getId()))
                    .collect(Collectors.toList());
            Collections.shuffle(sameTopic);
            for (Question q : sameTopic) {
                if (picked.size() >= 3) break;
                picked.add(q);
                used.add(q.getId());
            }
        }
        if (picked.size() < 3) {
            List<Question> sameSection = pool.stream()
                    .filter(q -> !used.contains(q.getId()))
                    .collect(Collectors.toList());
            Collections.shuffle(sameSection);
            for (Question q : sameSection) {
                if (picked.size() >= 3) break;
                picked.add(q);
                used.add(q.getId());
            }
        }
        return picked;
    }

    public List<Question> getFollowUpQuestionsForCourse(Long courseId, Long wrongQuestionId, Collection<Long> excludeIds) {
        Question wrongQ = questionRepository.findById(wrongQuestionId).orElse(null);
        Long wrongTopicId = wrongQ != null && wrongQ.getBlock() != null && wrongQ.getBlock().getTopic() != null
                ? wrongQ.getBlock().getTopic().getId()
                : null;
        Long wrongSectionId = wrongQ != null && wrongQ.getBlock() != null && wrongQ.getBlock().getTopic() != null
                && wrongQ.getBlock().getTopic().getSection() != null
                ? wrongQ.getBlock().getTopic().getSection().getId()
                : null;

        List<Section> sections = sectionRepository.findByCourseIdOrderByOrderIndexAsc(courseId);
        if (sections.isEmpty()) return List.of();
        List<Long> sectionIds = sections.stream().map(Section::getId).toList();
        List<Topic> allTopics = topicRepository.findBySectionIds(sectionIds);
        if (allTopics.isEmpty()) return List.of();
        List<Long> topicIds = allTopics.stream().map(Topic::getId).toList();
        List<Question> pool = questionRepository.findAllByTopicIds(topicIds);

        Set<Long> used = new HashSet<>(excludeIds != null ? excludeIds : List.of());
        if (wrongQuestionId != null) used.add(wrongQuestionId);

        List<Question> picked = new ArrayList<>();
        // 1. One from same topic (fallback same section, fallback course)
        pickOneFrom(pool.stream().filter(q -> wrongTopicId != null && q.getBlock().getTopic().getId().equals(wrongTopicId)).toList(), used, picked);
        if (picked.isEmpty()) {
            pickOneFrom(pool.stream().filter(q -> wrongSectionId != null && q.getBlock().getTopic().getSection().getId().equals(wrongSectionId)).toList(), used, picked);
        }
        if (picked.isEmpty()) {
            pickOneFrom(pool, used, picked);
        }

        // 2. One from same section (different topic), fallback same topic, fallback course
        int beforeSecond = picked.size();
        pickOneFrom(pool.stream().filter(q -> wrongSectionId != null
                && q.getBlock().getTopic().getSection().getId().equals(wrongSectionId)
                && (wrongTopicId == null || !q.getBlock().getTopic().getId().equals(wrongTopicId))).toList(), used, picked);
        if (picked.size() == beforeSecond) {
            pickOneFrom(pool.stream().filter(q -> wrongSectionId != null && q.getBlock().getTopic().getSection().getId().equals(wrongSectionId)).toList(), used, picked);
        }
        if (picked.size() == beforeSecond) {
            pickOneFrom(pool, used, picked);
        }
        return picked;
    }

    private void pickOneFrom(List<Question> candidates, Set<Long> used, List<Question> picked) {
        List<Question> avail = candidates.stream().filter(q -> !used.contains(q.getId())).collect(Collectors.toList());
        if (avail.isEmpty()) return;
        Collections.shuffle(avail);
        Question chosen = avail.get(0);
        picked.add(chosen);
        used.add(chosen.getId());
    }

    // ================== Статусы для списков (batch) ==================

    public Map<Long, String> getCourseStatusesForUser(Long userId, List<Long> courseIds) {
        Map<Long, CourseEval> evals = evaluateCoursesForUser(userId, courseIds);
        Map<Long, String> res = new HashMap<>();
        for (Long id : courseIds) {
            CourseEval ev = evals.get(id);
            res.put(id, ev != null ? ev.status() : EMOJI_NOT_STARTED);
        }
        return res;
    }

    public Map<Long, CourseEval> evaluateCoursesForUser(Long userId, List<Long> courseIds) {
        if (courseIds == null || courseIds.isEmpty()) return Collections.emptyMap();

        Map<Long, Long> totalMap = courseRepository.countQuestionsByCourseIds(courseIds);
        Map<Long, Long> answeredMap = userProgressRepository
                .countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds)
                .stream().collect(Collectors.toMap(arr -> (Long) arr[0], arr -> (Long) arr[1]));

        record Attempt(boolean correct, Instant completedAt) {}
        Map<Long, Map<Long, Attempt>> latestByCourseAndQuestion = new HashMap<>();
        List<Object[]> allAnswerRows = new ArrayList<>(
                userProgressRepository.findLearningAnswersByUserAndCourses(userId, courseIds));
        allAnswerRows.addAll(userProgressRepository.findTestAnswersByUserAndCourses(userId, courseIds));
        for (Object[] row : allAnswerRows) {
            Long cId = (Long) row[0];
            Long qId = (Long) row[1];
            boolean isCorrect = Boolean.TRUE.equals(row[2]);
            Instant at = row[3] != null ? (Instant) row[3] : Instant.EPOCH;
            latestByCourseAndQuestion
                    .computeIfAbsent(cId, k -> new HashMap<>())
                    .merge(qId, new Attempt(isCorrect, at),
                            (existing, newer) -> {
                                if (newer.completedAt().isAfter(existing.completedAt())) return newer;
                                if (newer.completedAt().equals(existing.completedAt()) && newer.correct()) return newer;
                                return existing;
                            });
        }

        Map<Long, Long> correctMap = new HashMap<>();
        for (Map.Entry<Long, Map<Long, Attempt>> entry : latestByCourseAndQuestion.entrySet()) {
            long correctCount = entry.getValue().values().stream().filter(Attempt::correct).count();
            correctMap.put(entry.getKey(), correctCount);
        }

        Map<Long, String> testStatusMap = getCourseTestStatusesForUser(userId, courseIds);

        List<Section> allSections = sectionRepository.findByCourseIds(courseIds);
        Map<Long, Boolean> subActivityByCourse = new HashMap<>();
        Map<Long, Boolean> allTopicsGreenByCourse = new HashMap<>();
        Map<Long, Boolean> allSectionsGreenByCourse = new HashMap<>();
        Map<Long, Boolean> allSectionTestsPassedByCourse = new HashMap<>();
        Map<Long, Boolean> allSectionsBank50ByCourse = new HashMap<>();
        Map<Long, Map<Long, Long>> sectionCorrectCountsByCourse = new HashMap<>();

        if (allSections != null && !allSections.isEmpty()) {
            List<Long> sectionIds = allSections.stream().map(Section::getId).toList();
            List<Topic> allTopics = topicRepository.findBySectionIds(sectionIds);
            List<Long> allTopicIds = allTopics != null ? allTopics.stream().map(Topic::getId).toList() : List.of();
            Map<Long, Long> topicQCounts = allTopicIds.isEmpty()
                    ? Map.of()
                    : questionRepository.countByTopicIds(allTopicIds)
                            .stream().collect(Collectors.toMap(arr -> (Long) arr[0], arr -> (Long) arr[1]));
            Map<Long, String> topicTestStatuses = getTestStatusesByIds(userId, TEST_TYPE_TOPIC, allTopicIds);

            Map<Long, Map<Long, UserProgress>> latestByTopic = new HashMap<>();
            if (!allTopicIds.isEmpty()) {
                List<UserProgress> topicProg = new ArrayList<>(
                        userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, allTopicIds, MODE_LEARNING));
                topicProg.addAll(userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, allTopicIds, MODE_TEST));
                for (UserProgress p : topicProg) {
                    Long tId = p.getQuestion().getBlock().getTopic().getId();
                    Long qId = p.getQuestion().getId();
                    latestByTopic
                            .computeIfAbsent(tId, k -> new HashMap<>())
                            .merge(qId, p, NavigationService::pickNewerProgress);
                }
            }

            Set<Long> nonEmptySectionIds = new HashSet<>();
            Map<Long, Long> sectionTotalQ = new HashMap<>();
            Map<Long, Long> sectionCorrectQ = new HashMap<>();
            Map<Long, Long> sectionToCourse = new HashMap<>();
            for (Section s : allSections) {
                if (s.getCourse() != null) sectionToCourse.put(s.getId(), s.getCourse().getId());
            }

            if (allTopics != null) {
                for (Topic t : allTopics) {
                    long tTotal = topicQCounts.getOrDefault(t.getId(), 0L);
                    if (tTotal == 0 || t.getSection() == null) continue;
                    Long sId = t.getSection().getId();
                    nonEmptySectionIds.add(sId);
                    Long cId = t.getSection().getCourse() != null
                            ? t.getSection().getCourse().getId()
                            : sectionToCourse.get(sId);
                    if (cId == null) continue;

                    Map<Long, UserProgress> pm = latestByTopic.getOrDefault(t.getId(), Map.of());
                    long tCorrect = pm.values().stream().filter(p -> Boolean.TRUE.equals(p.getAnswerResult())).count();
                    sectionTotalQ.merge(sId, tTotal, Long::sum);
                    sectionCorrectQ.merge(sId, tCorrect, Long::sum);
                    sectionCorrectCountsByCourse
                            .computeIfAbsent(cId, k -> new HashMap<>())
                            .put(sId, sectionCorrectQ.getOrDefault(sId, 0L));

                    String tTest = topicTestStatuses.getOrDefault(t.getId(), EMOJI_NOT_STARTED);
                    if (!pm.isEmpty() || !EMOJI_NOT_STARTED.equals(tTest)) {
                        subActivityByCourse.put(cId, true);
                    }
                    if (tCorrect < tTotal || !EMOJI_COMPLETED.equals(tTest)) {
                        allTopicsGreenByCourse.put(cId, false);
                    } else {
                        allTopicsGreenByCourse.putIfAbsent(cId, true);
                    }
                }
            }

            Map<Long, String> sectionTestStatuses = getTestStatusesByIds(
                    userId, TEST_TYPE_SECTION, new ArrayList<>(nonEmptySectionIds));
            for (Long sId : nonEmptySectionIds) {
                Long cId = sectionToCourse.get(sId);
                if (cId == null) continue;
                String sTest = sectionTestStatuses.getOrDefault(sId, EMOJI_NOT_STARTED);
                if (!EMOJI_NOT_STARTED.equals(sTest)) subActivityByCourse.put(cId, true);

                if (!isTestPassedEmoji(sTest)) {
                    allSectionTestsPassedByCourse.put(cId, false);
                } else {
                    allSectionTestsPassedByCourse.putIfAbsent(cId, true);
                }

                long sTot = sectionTotalQ.getOrDefault(sId, 0L);
                long sCor = sectionCorrectQ.getOrDefault(sId, 0L);
                if (sTot > 0 && (double) sCor / sTot < 0.5) {
                    allSectionsBank50ByCourse.put(cId, false);
                } else {
                    allSectionsBank50ByCourse.putIfAbsent(cId, true);
                }

                if (!EMOJI_COMPLETED.equals(sTest) || sCor < sTot) {
                    allSectionsGreenByCourse.put(cId, false);
                } else {
                    allSectionsGreenByCourse.putIfAbsent(cId, true);
                }
            }
        }

        Map<Long, CourseEval> result = new HashMap<>();
        for (Long courseId : courseIds) {
            long total = totalMap.getOrDefault(courseId, 0L);
            Map<Long, Long> secCorMap = sectionCorrectCountsByCourse.getOrDefault(courseId, Map.of());
            if (total == 0) {
                result.put(courseId, new CourseEval(EMOJI_NOT_STARTED, false, 0L, secCorMap));
                continue;
            }
            long answered = answeredMap.getOrDefault(courseId, 0L);
            long correct = correctMap.getOrDefault(courseId, 0L);
            String testStatus = testStatusMap.getOrDefault(courseId, EMOJI_NOT_STARTED);
            boolean subActivity = Boolean.TRUE.equals(subActivityByCourse.get(courseId));

            boolean allSectionTestsPassed = Boolean.TRUE.equals(allSectionTestsPassedByCourse.get(courseId));
            boolean allSectionsBank50 = Boolean.TRUE.equals(allSectionsBank50ByCourse.get(courseId));
            boolean completed = isTestPassedEmoji(testStatus) && allSectionTestsPassed && allSectionsBank50;

            boolean allTopicsGreen = Boolean.TRUE.equals(allTopicsGreenByCourse.get(courseId));
            boolean allSectionsGreen = Boolean.TRUE.equals(allSectionsGreenByCourse.get(courseId));
            boolean withDistinction = completed && EMOJI_COMPLETED.equals(testStatus) && allTopicsGreen && allSectionsGreen;

            String status;
            if (answered == 0 && !subActivity && EMOJI_NOT_STARTED.equals(testStatus)) {
                status = EMOJI_NOT_STARTED;
            } else if (completed) {
                status = EMOJI_COMPLETED;
            } else if (EMOJI_FAILED.equals(testStatus) || (answered > 0 && (double) correct / answered < 0.5)) {
                status = EMOJI_FAILED;
            } else {
                status = EMOJI_IN_PROGRESS;
            }
            result.put(courseId, new CourseEval(status, withDistinction, correct, secCorMap));
        }
        return result;
    }

    public Map<Long, String> getCourseTestStatusesForUser(Long userId, List<Long> courseIds) {
        return getTestStatusesByIds(userId, TEST_TYPE_COURSE, courseIds);
    }

    // ================== Дополнительные методы совместимости ==================

    public Optional<Block> getNextBlock(Long currentBlockId, Long topicId) {
        Block current = blockRepository.findById(currentBlockId).orElse(null);
        if (current == null) return Optional.empty();
        List<Block> blocks = blockRepository.findByTopicIdOrderByOrderIndexAsc(topicId);
        int idx = blocks.indexOf(current);
        return (idx >= 0 && idx < blocks.size() - 1) ? Optional.of(blocks.get(idx + 1)) : Optional.empty();
    }

    public Optional<Block> getPrevBlock(Long currentBlockId, Long topicId) {
        Block current = blockRepository.findById(currentBlockId).orElse(null);
        if (current == null) return Optional.empty();
        List<Block> blocks = blockRepository.findByTopicIdOrderByOrderIndexAsc(topicId);
        int idx = blocks.indexOf(current);
        return (idx > 0) ? Optional.of(blocks.get(idx - 1)) : Optional.empty();
    }

    public Optional<Section> getSection(Long sectionId) {
        return sectionRepository.findById(sectionId);
    }

    public Optional<Topic> getTopic(Long topicId) {
        return topicRepository.findById(topicId);
    }

    // ================== Методы для генерации PDF ==================

    @Transactional(readOnly = true)
    public Optional<Course> getCourseWithContent(Long courseId) {
        Optional<Course> courseOpt = courseRepository.findByIdWithSections(courseId);
        if (courseOpt.isEmpty()) return Optional.empty();

        Course course = courseOpt.get();
        List<Long> topicIds = course.getSections().stream()
                .flatMap(s -> s.getTopics().stream())
                .map(Topic::getId)
                .toList();

        if (!topicIds.isEmpty()) {
            Map<Long, Topic> topicMap = topicRepository.findByIdsWithBlocks(topicIds).stream()
                    .collect(Collectors.toMap(Topic::getId, t -> t));

            for (Section section : course.getSections()) {
                List<Topic> hydrated = section.getTopics().stream()
                        .map(t -> topicMap.getOrDefault(t.getId(), t))
                        .toList();
                section.getTopics().clear();
                section.getTopics().addAll(hydrated);
            }

            List<Long> blockIds = topicMap.values().stream()
                    .flatMap(t -> t.getBlocks().stream())
                    .map(Block::getId)
                    .toList();
            hydrateBlockQuestions(topicMap.values(), blockIds);
        }
        return Optional.of(course);
    }

    @Transactional(readOnly = true)
    public Optional<Section> getSectionWithContent(Long sectionId) {
        Optional<Section> sectionOpt = sectionRepository.findByIdWithTopics(sectionId);
        if (sectionOpt.isEmpty()) return Optional.empty();

        Section section = sectionOpt.get();
        List<Long> topicIds = section.getTopics().stream().map(Topic::getId).toList();
        if (topicIds.isEmpty()) return Optional.of(section);

        Map<Long, Topic> topicMap = topicRepository.findByIdsWithBlocks(topicIds).stream()
                .collect(Collectors.toMap(Topic::getId, t -> t));
        List<Topic> hydrated = section.getTopics().stream()
                .map(t -> topicMap.getOrDefault(t.getId(), t)).toList();
        section.getTopics().clear();
        section.getTopics().addAll(hydrated);

        List<Long> blockIds = topicMap.values().stream()
                .flatMap(t -> t.getBlocks().stream()).map(Block::getId).toList();
        hydrateBlockQuestions(topicMap.values(), blockIds);
        return Optional.of(section);
    }

    @Transactional(readOnly = true)
    public Optional<Topic> getTopicWithBlocks(Long topicId) {
        Optional<Topic> topicOpt = topicRepository.findByIdWithBlocks(topicId);
        if (topicOpt.isEmpty()) return Optional.empty();

        Topic topic = topicOpt.get();
        List<Long> blockIds = topic.getBlocks().stream().map(Block::getId).toList();
        hydrateBlockQuestions(List.of(topic), blockIds);
        return Optional.of(topic);
    }

    /** Загружает вопросы с вариантами для указанных блоков и присваивает их. */
    private void hydrateBlockQuestions(Iterable<Topic> topics, List<Long> blockIds) {
        if (blockIds.isEmpty()) return;
        Map<Long, List<Question>> questionsByBlock = questionRepository.findAllByBlockIdWithOptions(blockIds)
                .stream().collect(Collectors.groupingBy(q -> q.getBlock().getId()));

        for (Topic topic : topics) {
            for (Block block : topic.getBlocks()) {
                List<Question> qs = questionsByBlock.getOrDefault(block.getId(), List.of());
                block.getQuestions().clear();
                block.getQuestions().addAll(qs);
            }
        }
    }

    // ================== Вспомогательные методы ==================

    private String prepareFullTextQuery(String userInput) {
        if (userInput == null || userInput.isBlank()) return "";
        String cleaned = userInput.replaceAll("[^\\p{L}\\p{N}\\s]+", "").trim();
        if (cleaned.isEmpty()) return "";
        return String.join(" & ", cleaned.split("\\s+"));
    }

    private String formatRelativeTime(Instant instant) {
        if (instant == null) return "";
        long seconds = Duration.between(instant, Instant.now()).getSeconds();
        if (seconds < 0) return "";
        if (seconds < 60) return TIME_JUST_NOW;
        long minutes = seconds / 60;
        if (minutes < 60) return minutes + TIME_MINUTES_AGO;
        long hours = minutes / 60;
        if (hours < 24) return hours + TIME_HOURS_AGO;
        long days = hours / 24;
        if (days < 7) return days + TIME_DAYS_AGO;
        return DateTimeFormatter.ofPattern("dd.MM.yyyy").withZone(ZoneId.systemDefault()).format(instant);
    }

    // Unused — kept for future use
    public String getLastAccessedTime(Long userId, Long courseId) {
        return getCourseLastAccessed(userId, courseId) != null
                ? formatRelativeTime(getCourseLastAccessed(userId, courseId)) : "";
    }
}
