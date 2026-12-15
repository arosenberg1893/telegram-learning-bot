package com.lbt.telegram_learning_bot.service;

import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("NavigationService")
class NavigationServiceTest {

    @Mock private CourseRepository courseRepository;
    @Mock private SectionRepository sectionRepository;
    @Mock private TopicRepository topicRepository;
    @Mock private BlockRepository blockRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private AnswerOptionRepository answerOptionRepository;
    @Mock private UserProgressRepository userProgressRepository;
    @Mock private UserMistakeRepository userMistakeRepository;
    @Mock private UserTestResultRepository userTestResultRepository;
    @Mock private UserStudyTimeRepository userStudyTimeRepository;

    private NavigationService service;

    @BeforeEach
    void setUp() {
        service = new NavigationService(
                courseRepository, sectionRepository, topicRepository, blockRepository,
                questionRepository, answerOptionRepository, userProgressRepository,
                userMistakeRepository, userTestResultRepository, userStudyTimeRepository
        );
    }

    @Test
    @DisplayName("recordStudyAction прибавляет время в пределах 300с и игнорирует паузы >= 300с")
    void recordsStudyActionWithinSessionTimeout() {
        Topic topic = new Topic();
        topic.setId(5L);

        UserStudyTime withinTimeout = new UserStudyTime();
        withinTimeout.setUserId(1L);
        withinTimeout.setTopic(topic);
        withinTimeout.setTotalSeconds(100);
        withinTimeout.setLastActionAt(Instant.now().minusSeconds(45));

        when(userStudyTimeRepository.findByUserIdAndTopicId(1L, 5L)).thenReturn(Optional.of(withinTimeout));
        service.recordStudyAction(1L, 5L);
        assertThat(withinTimeout.getTotalSeconds()).isBetween(144, 147);

        UserStudyTime timedOut = new UserStudyTime();
        timedOut.setUserId(1L);
        timedOut.setTopic(topic);
        timedOut.setTotalSeconds(100);
        timedOut.setLastActionAt(Instant.now().minus(10, ChronoUnit.MINUTES));

        when(userStudyTimeRepository.findByUserIdAndTopicId(1L, 5L)).thenReturn(Optional.of(timedOut));
        service.recordStudyAction(1L, 5L);
        assertThat(timedOut.getTotalSeconds()).isEqualTo(100);
    }

    @Test
    @DisplayName("getStudySecondsForCourse и getStudySecondsForSection возвращают 0 если тем нет (без IN ())")
    void studySecondsHandleEmptyTopicListsSafely() {
        when(sectionRepository.findByCourseIdOrderByOrderIndexAsc(10L)).thenReturn(List.of());
        when(topicRepository.findBySectionIdOrderByOrderIndexAsc(20L)).thenReturn(List.of());

        assertThat(service.getStudySecondsForCourse(1L, 10L)).isZero();
        assertThat(service.getStudySecondsForSection(1L, 20L)).isZero();
        verify(userStudyTimeRepository, never()).findByUserIdAndTopicIdIn(anyLong(), anyList());
    }

    @Test
    @DisplayName("getCourseStatusesForUser учитывает только последний ответ на каждый вопрос")
    void courseStatusUsesLatestAttemptPerQuestionNotRawCount() {
        Long userId = 1L;
        List<Long> courseIds = List.of(100L, 200L);
        Instant t1 = Instant.now().minusSeconds(60);
        Instant t2 = Instant.now().minusSeconds(10);

        Course c100 = new Course(); c100.setId(100L);
        Section s100 = new Section(); s100.setId(1000L); s100.setCourse(c100);
        Topic t100 = new Topic(); t100.setId(10000L); t100.setSection(s100);
        Block b100 = new Block(); b100.setId(100000L); b100.setTopic(t100);
        Question q100 = new Question(); q100.setId(1L); q100.setBlock(b100);

        Course c200 = new Course(); c200.setId(200L);
        Section s200 = new Section(); s200.setId(2000L); s200.setCourse(c200);
        Topic t200 = new Topic(); t200.setId(20000L); t200.setSection(s200);
        Block b200 = new Block(); b200.setId(200000L); b200.setTopic(t200);
        Question q200a = new Question(); q200a.setId(2L); q200a.setBlock(b200);
        Question q200b = new Question(); q200b.setId(3L); q200b.setBlock(b200);

        when(courseRepository.countQuestionsByCourseIds(courseIds))
                .thenReturn(Map.of(100L, 3L, 200L, 2L));
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds))
                .thenReturn(List.of(
                        new Object[]{100L, 1L}, // курс 100: два раза правильно ответили на ОДИН вопрос q1 из 3 (33% < 50%)
                        new Object[]{200L, 2L}  // курс 200: q2 сначала неверно, потом верно; q3 верно
                ));
        when(userProgressRepository.findLearningAnswersByUserAndCourses(userId, courseIds))
                .thenReturn(List.of(
                        new Object[]{100L, 1L, true, t1},
                        new Object[]{100L, 1L, true, t2},
                        new Object[]{200L, 2L, false, t1},
                        new Object[]{200L, 2L, true, t2},
                        new Object[]{200L, 3L, true, t2}
                ));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_COURSE, courseIds))
                .thenReturn(List.of(
                        new Object[]{100L, 2, 0, true},
                        new Object[]{200L, 2, 0, true}
                ));
        when(sectionRepository.findByCourseIds(courseIds)).thenReturn(List.of(s100, s200));
        when(topicRepository.findBySectionIds(List.of(1000L, 2000L))).thenReturn(List.of(t100, t200));
        when(questionRepository.countByTopicIds(List.of(10000L, 20000L)))
                .thenReturn(List.of(new Object[]{10000L, 3L}, new Object[]{20000L, 2L}));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_TOPIC, List.of(10000L, 20000L)))
                .thenReturn(List.of(
                        new Object[]{10000L, 2, 0, true},
                        new Object[]{20000L, 2, 0, true}
                ));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_SECTION, List.of(1000L, 2000L)))
                .thenReturn(List.of(
                        new Object[]{1000L, 2, 0, true},
                        new Object[]{2000L, 2, 0, true}
                ));

        UserProgress p100 = new UserProgress(); p100.setQuestion(q100); p100.setAnswerResult(true); p100.setCompletedAt(t2);
        UserProgress p200a = new UserProgress(); p200a.setQuestion(q200a); p200a.setAnswerResult(true); p200a.setCompletedAt(t2);
        UserProgress p200b = new UserProgress(); p200b.setQuestion(q200b); p200b.setAnswerResult(true); p200b.setCompletedAt(t2);
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, List.of(10000L, 20000L), MODE_LEARNING))
                .thenReturn(List.of(p100, p200a, p200b));
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, List.of(10000L, 20000L), MODE_TEST))
                .thenReturn(List.of());

        Map<Long, String> statuses = service.getCourseStatusesForUser(userId, courseIds);

        assertThat(statuses.get(100L)).isEqualTo(EMOJI_IN_PROGRESS);
        assertThat(statuses.get(200L)).isEqualTo(EMOJI_COMPLETED);
    }

    @Test
    @DisplayName("getTopicStatusEmoji и статусы тестов корректно определяют ⚪ / 🟡 / 🟢 / 🔴")
    void computesTopicAndTestStatusEmojis() {
        Block block = new Block(); block.setId(1L);
        Topic topic = new Topic(); topic.setId(5L);
        block.setTopic(topic);
        Question q1 = new Question(); q1.setId(11L); q1.setBlock(block);
        Question q2 = new Question(); q2.setId(12L); q2.setBlock(block);

        when(blockRepository.findByTopicIdOrderByOrderIndexAsc(5L)).thenReturn(List.of(block));
        when(questionRepository.findByBlockIdOrderByOrderIndexAsc(1L)).thenReturn(List.of(q1, q2));

        UserProgress p1 = new UserProgress();
        p1.setQuestion(q1); p1.setAnswerResult(true); p1.setCompletedAt(Instant.now());
        when(userProgressRepository.findByUserIdAndTopicIdAndMode(1L, 5L, MODE_LEARNING))
                .thenReturn(List.of(p1));
        assertThat(service.getTopicStatusEmoji(1L, 5L)).isEqualTo(EMOJI_IN_PROGRESS);

        // Все вопросы верны, но тест темы ещё не сдан на 100% -> 🟡
        UserProgress p2 = new UserProgress();
        p2.setQuestion(q2); p2.setAnswerResult(true); p2.setCompletedAt(Instant.now());
        when(userProgressRepository.findByUserIdAndTopicIdAndMode(1L, 5L, MODE_LEARNING))
                .thenReturn(List.of(p1, p2));
        assertThat(service.getTopicStatusEmoji(1L, 5L)).isEqualTo(EMOJI_IN_PROGRESS);

        // Тест темы сдан на 100% -> тема 🟢
        UserTestResult passed = new UserTestResult(1L, 1L, TEST_TYPE_TOPIC, 5L, 2, 0, true, Instant.now());
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(1L, TEST_TYPE_TOPIC, 5L))
                .thenReturn(Optional.of(passed));
        assertThat(service.getTopicStatusEmoji(1L, 5L)).isEqualTo(EMOJI_COMPLETED);

        UserTestResult failed = new UserTestResult(1L, 1L, TEST_TYPE_TOPIC, 5L, 1, 4, false, Instant.now());
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(1L, TEST_TYPE_TOPIC, 5L))
                .thenReturn(Optional.of(failed));
        assertThat(service.getTopicTestStatus(1L, 5L)).isEqualTo(EMOJI_FAILED);
        assertThat(service.getTopicStatusEmoji(1L, 5L)).isEqualTo(EMOJI_FAILED);
    }

    @Test
    @DisplayName("getTopicStatusEmoji и getCourseStatusesForUser считают ошибку устранённой, если последний ответ в тесте верный")
    void laterCorrectTestAnswerResolvesEarlierLearningMistake() {
        Course course = new Course(); course.setId(100L);
        Section section = new Section(); section.setId(10L); section.setCourse(course);
        Topic topic = new Topic(); topic.setId(5L); topic.setSection(section);
        Block block = new Block(); block.setId(1L); block.setTopic(topic);
        Question q1 = new Question(); q1.setId(11L); q1.setBlock(block);

        Instant tWrong = Instant.now().minusSeconds(120);
        Instant tFixedInTest = Instant.now().minusSeconds(10);

        when(blockRepository.findByTopicIdOrderByOrderIndexAsc(5L)).thenReturn(List.of(block));
        when(questionRepository.findByBlockIdOrderByOrderIndexAsc(1L)).thenReturn(List.of(q1));

        UserProgress wrongLearning = new UserProgress();
        wrongLearning.setQuestion(q1);
        wrongLearning.setAnswerResult(false);
        wrongLearning.setCompletedAt(tWrong);

        UserProgress rightTest = new UserProgress();
        rightTest.setQuestion(q1);
        rightTest.setAnswerResult(true);
        rightTest.setCompletedAt(tFixedInTest);

        when(userProgressRepository.findByUserIdAndTopicIdAndMode(1L, 5L, MODE_LEARNING))
                .thenReturn(List.of(wrongLearning));
        when(userProgressRepository.findByUserIdAndTopicIdAndMode(1L, 5L, MODE_TEST))
                .thenReturn(List.of(rightTest));
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(1L, TEST_TYPE_TOPIC, 5L))
                .thenReturn(Optional.of(new UserTestResult(1L, 1L, TEST_TYPE_TOPIC, 5L, 1, 0, true, Instant.now())));

        assertThat(service.getTopicStatusEmoji(1L, 5L)).isEqualTo(EMOJI_COMPLETED);

        List<Long> courseIds = List.of(100L);
        when(courseRepository.countQuestionsByCourseIds(courseIds)).thenReturn(Map.of(100L, 1L));
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(1L, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1L}));
        when(userProgressRepository.findLearningAnswersByUserAndCourses(1L, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 11L, false, tWrong}));
        when(userProgressRepository.findTestAnswersByUserAndCourses(1L, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 11L, true, tFixedInTest}));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(1L, TEST_TYPE_COURSE, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1, 0, true}));
        when(sectionRepository.findByCourseIds(courseIds)).thenReturn(List.of(section));
        when(topicRepository.findBySectionIds(List.of(10L))).thenReturn(List.of(topic));
        when(questionRepository.countByTopicIds(List.of(5L))).thenReturn(List.<Object[]>of(new Object[]{5L, 1L}));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(1L, TEST_TYPE_TOPIC, List.of(5L)))
                .thenReturn(List.<Object[]>of(new Object[]{5L, 1, 0, true}));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(1L, TEST_TYPE_SECTION, List.of(10L)))
                .thenReturn(List.<Object[]>of(new Object[]{10L, 1, 0, true}));
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(1L, List.of(5L), MODE_LEARNING))
                .thenReturn(List.of(wrongLearning));
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(1L, List.of(5L), MODE_TEST))
                .thenReturn(List.of(rightTest));

        assertThat(service.getCourseStatusesForUser(1L, courseIds).get(100L)).isEqualTo(EMOJI_COMPLETED);
    }

    @Test
    @DisplayName("Единая иерархия Тема -> Раздел -> Курс проверяет итоговые тесты и отличие 100%")
    void unifiedHierarchyRequiresSubTestsForSectionAndCourse() {
        Long userId = 1L;
        Course course = new Course(); course.setId(100L);
        Section section = new Section(); section.setId(10L); section.setCourse(course);
        Topic topic = new Topic(); topic.setId(5L); topic.setSection(section);
        Block block = new Block(); block.setId(1L); block.setTopic(topic);
        Question q1 = new Question(); q1.setId(11L); q1.setBlock(block);

        UserProgress p1 = new UserProgress();
        p1.setQuestion(q1); p1.setAnswerResult(true); p1.setCompletedAt(Instant.now());

        // Раздел: все вопросы верны + тест раздела 100%, но тест темы < 100% -> 🟡
        when(topicRepository.findBySectionIdOrderByOrderIndexAsc(10L)).thenReturn(List.of(topic));
        when(questionRepository.countByTopicIds(List.of(5L))).thenReturn(List.<Object[]>of(new Object[]{5L, 1L}));
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, List.of(5L), MODE_LEARNING))
                .thenReturn(List.of(p1));
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(userId, List.of(5L), MODE_TEST))
                .thenReturn(List.of());
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_TOPIC, List.of(5L)))
                .thenReturn(List.<Object[]>of(new Object[]{5L, 1, 1, true}));
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_SECTION, 10L))
                .thenReturn(Optional.of(new UserTestResult(userId, 100L, TEST_TYPE_SECTION, 10L, 2, 0, true, Instant.now())));

        assertThat(service.getSectionStatusEmoji(userId, 10L)).isEqualTo(EMOJI_IN_PROGRESS);

        // Тест темы 100%, но тест раздела не сдан -> 🟡
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_TOPIC, List.of(5L)))
                .thenReturn(List.<Object[]>of(new Object[]{5L, 1, 0, true}));
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_SECTION, 10L))
                .thenReturn(Optional.empty());

        assertThat(service.getSectionStatusEmoji(userId, 10L)).isEqualTo(EMOJI_IN_PROGRESS);

        // И тест темы, и тест раздела 100% -> 🟢
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_SECTION, 10L))
                .thenReturn(Optional.of(new UserTestResult(userId, 100L, TEST_TYPE_SECTION, 10L, 2, 0, true, Instant.now())));

        assertThat(service.getSectionStatusEmoji(userId, 10L)).isEqualTo(EMOJI_COMPLETED);

        // Курс (batch): итоговый тест курса = 100%, вопросы = 100%, но тест раздела завален -> 🟡
        List<Long> courseIds = List.of(100L);
        when(courseRepository.countQuestionsByCourseIds(courseIds)).thenReturn(Map.of(100L, 1L));
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1L}));
        when(userProgressRepository.findLearningAnswersByUserAndCourses(userId, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 11L, true, Instant.now()}));
        when(userProgressRepository.findTestAnswersByUserAndCourses(userId, courseIds))
                .thenReturn(List.of());
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_COURSE, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1, 0, true}));
        when(sectionRepository.findByCourseIds(courseIds)).thenReturn(List.of(section));
        when(topicRepository.findBySectionIds(List.of(10L))).thenReturn(List.of(topic));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_SECTION, List.of(10L)))
                .thenReturn(List.<Object[]>of(new Object[]{10L, 0, 2, false}));

        assertThat(service.getCourseStatusesForUser(userId, courseIds).get(100L)).isEqualTo(EMOJI_IN_PROGRESS);

        // Когда тест раздела >= 50% (1 из 2), курс пройден (🟢), но без значка «С отличием»
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_SECTION, List.of(10L)))
                .thenReturn(List.<Object[]>of(new Object[]{10L, 1, 1, true}));

        NavigationService.CourseEval passedEval = service.evaluateCoursesForUser(userId, courseIds).get(100L);
        assertThat(passedEval.status()).isEqualTo(EMOJI_COMPLETED);
        assertThat(passedEval.withDistinction()).isFalse();

        // Когда и тест раздела = 100% -> курс 🟢 + с отличием
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_SECTION, List.of(10L)))
                .thenReturn(List.<Object[]>of(new Object[]{10L, 2, 0, true}));

        NavigationService.CourseEval distEval = service.evaluateCoursesForUser(userId, courseIds).get(100L);
        assertThat(distEval.status()).isEqualTo(EMOJI_COMPLETED);
        assertThat(distEval.withDistinction()).isTrue();
    }

    @Test
    @DisplayName("getFoundCoursesPage подготавливает full-text запрос и возвращает PaginationResult.empty на пустом вводе")
    void searchPreparesFullTextQuery() {
        PaginationResult<Course> empty = service.getFoundCoursesPage("!!!  ", 0, 5);
        assertThat(empty.getItems()).isEmpty();
        verify(courseRepository, never()).searchByFullText(anyString(), any());

        Course c = new Course(); c.setId(1L); c.setTitle("Java Core");
        when(courseRepository.searchByFullText("Java & Core", PageRequest.of(0, 5)))
                .thenReturn(new PageImpl<>(List.of(c), PageRequest.of(0, 5), 1));

        PaginationResult<Course> found = service.getFoundCoursesPage("Java, Core!", 0, 5);
        assertThat(found.getItems()).hasSize(1);
        assertThat(found.getPageSize()).isEqualTo(5);
    }

    @Test
    @DisplayName("getHardestCourse и getCompletedCoursesCount считают статистику по курсам")
    void computesHardestCourseAndCompletedCount() {
        when(userProgressRepository.getQuestionStatsByUserWithTitle(1L))
                .thenReturn(List.of(
                        new Object[]{1L, "Лёгкий", 10L, 1L},
                        new Object[]{2L, "Сложный", 10L, 7L}
                ));
        assertThat(service.getHardestCourse(1L)).isEqualTo("Сложный (70% ошибок)");

        Course c1 = new Course(); c1.setId(1L);
        Section s1 = new Section(); s1.setId(10L); s1.setCourse(c1);
        Topic t1 = new Topic(); t1.setId(100L); t1.setSection(s1);
        Block b1 = new Block(); b1.setId(1000L); b1.setTopic(t1);
        Question q1 = new Question(); q1.setId(10000L); q1.setBlock(b1);

        Course c2 = new Course(); c2.setId(2L);
        Section s2 = new Section(); s2.setId(20L); s2.setCourse(c2);
        Topic t2 = new Topic(); t2.setId(200L); t2.setSection(s2);

        Instant now = Instant.now();
        UserProgress p1 = new UserProgress(); p1.setQuestion(q1); p1.setAnswerResult(true); p1.setCompletedAt(now);

        when(userProgressRepository.findDistinctCourseIdsWithProgressByUserId(1L)).thenReturn(List.of(1L, 2L));
        when(courseRepository.countQuestionsByCourseIds(List.of(1L, 2L))).thenReturn(Map.of(1L, 1L, 2L, 5L));
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(1L, List.of(1L, 2L)))
                .thenReturn(List.of(new Object[]{1L, 1L}, new Object[]{2L, 1L}));
        when(userProgressRepository.findLearningAnswersByUserAndCourses(1L, List.of(1L, 2L)))
                .thenReturn(List.<Object[]>of(new Object[]{1L, 10000L, true, now}));
        when(userProgressRepository.findTestAnswersByUserAndCourses(1L, List.of(1L, 2L))).thenReturn(List.of());
        when(userTestResultRepository.findTestResultsByUserAndTestIds(1L, TEST_TYPE_COURSE, List.of(1L, 2L)))
                .thenReturn(List.<Object[]>of(new Object[]{1L, 1, 0, true}));
        when(sectionRepository.findByCourseIds(List.of(1L, 2L))).thenReturn(List.of(s1, s2));
        when(topicRepository.findBySectionIds(List.of(10L, 20L))).thenReturn(List.of(t1, t2));
        when(questionRepository.countByTopicIds(List.of(100L, 200L)))
                .thenReturn(List.of(new Object[]{100L, 1L}, new Object[]{200L, 5L}));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(1L, TEST_TYPE_TOPIC, List.of(100L, 200L)))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1, 0, true}));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(1L, TEST_TYPE_SECTION, List.of(10L, 20L)))
                .thenReturn(List.<Object[]>of(new Object[]{10L, 1, 0, true}));
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(1L, List.of(100L, 200L), MODE_LEARNING))
                .thenReturn(List.of(p1));
        when(userProgressRepository.findByUserIdAndTopicIdsAndMode(1L, List.of(100L, 200L), MODE_TEST))
                .thenReturn(List.of());

        assertThat(service.getCompletedCoursesCount(1L)).isEqualTo(1L);
    }

    @Test
    @DisplayName("getRandomQuestionsForSection и getRandomQuestionsForCourse ограничивают выборку по блокам/темам")
    void samplesRandomQuestionsPerBlockAndTopic() {
        Topic t = new Topic(); t.setId(10L);
        Block b = new Block(); b.setId(20L); b.setTopic(t);
        Question q1 = new Question(); q1.setId(101L); q1.setBlock(b);
        Question q2 = new Question(); q2.setId(102L); q2.setBlock(b);
        Question q3 = new Question(); q3.setId(103L); q3.setBlock(b);

        when(topicRepository.findBySectionIdOrderByOrderIndexAsc(1L)).thenReturn(List.of(t));
        when(blockRepository.findByTopicIds(List.of(10L))).thenReturn(List.of(b));
        when(questionRepository.findAllByBlockIdWithOptions(List.of(20L))).thenReturn(List.of(q1, q2, q3));

        List<Question> sampledSection = service.getRandomQuestionsForSection(1L, 2);
        assertThat(sampledSection).hasSize(2);

        Section sec = new Section(); sec.setId(1L);
        when(sectionRepository.findByCourseIdOrderByOrderIndexAsc(99L)).thenReturn(List.of(sec));
        when(topicRepository.findBySectionIds(List.of(1L))).thenReturn(List.of(t));
        when(questionRepository.findAllByTopicIds(List.of(10L))).thenReturn(List.of(q1, q2, q3));

        List<Question> sampledCourse = service.getRandomQuestionsForCourse(99L, 1);
        assertThat(sampledCourse).hasSize(1);
    }
}
