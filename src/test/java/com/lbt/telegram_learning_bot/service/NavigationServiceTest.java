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

        when(courseRepository.countQuestionsByCourseIds(courseIds))
                .thenReturn(Map.of(100L, 2L, 200L, 2L));
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds))
                .thenReturn(List.of(
                        new Object[]{100L, 1L}, // курс 100: два раза правильно ответили на ОДИН и тот же вопрос q1!
                        new Object[]{200L, 2L}  // курс 200: q1 сначала неверно, потом верно; q2 верно
                ));
        when(userProgressRepository.findLearningAnswersByUserAndCourses(userId, courseIds))
                .thenReturn(List.of(
                        // Курс 100: вопрос 1 дважды верно, вопрос 2 не пройден => НЕ зелёный!
                        new Object[]{100L, 1L, true, t1},
                        new Object[]{100L, 1L, true, t2},
                        // Курс 200: вопрос 2 (неверно -> верно), вопрос 3 (верно) => зелёный
                        new Object[]{200L, 2L, false, t1},
                        new Object[]{200L, 2L, true, t2},
                        new Object[]{200L, 3L, true, t2}
                ));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_COURSE, courseIds))
                .thenReturn(List.of(
                        new Object[]{100L, 2, 0}, // тест пройден на 100%
                        new Object[]{200L, 2, 0}  // тест пройден на 100%
                ));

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
        UserTestResult passed = new UserTestResult(1L, 1L, TEST_TYPE_TOPIC, 5L, 2, 0, Instant.now());
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(1L, TEST_TYPE_TOPIC, 5L))
                .thenReturn(Optional.of(passed));
        assertThat(service.getTopicStatusEmoji(1L, 5L)).isEqualTo(EMOJI_COMPLETED);

        UserTestResult failed = new UserTestResult(1L, 1L, TEST_TYPE_TOPIC, 5L, 1, 4, Instant.now());
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(1L, TEST_TYPE_TOPIC, 5L))
                .thenReturn(Optional.of(failed));
        assertThat(service.getTopicTestStatus(1L, 5L)).isEqualTo(EMOJI_FAILED);
        assertThat(service.getTopicStatusEmoji(1L, 5L)).isEqualTo(EMOJI_IN_PROGRESS);
    }

    @Test
    @DisplayName("getTopicStatusEmoji и getCourseStatusesForUser считают ошибку устранённой, если последний ответ в тесте верный")
    void laterCorrectTestAnswerResolvesEarlierLearningMistake() {
        Block block = new Block(); block.setId(1L);
        Topic topic = new Topic(); topic.setId(5L);
        block.setTopic(topic);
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
                .thenReturn(Optional.of(new UserTestResult(1L, 1L, TEST_TYPE_TOPIC, 5L, 1, 0, Instant.now())));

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
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1, 0}));

        assertThat(service.getCourseStatusesForUser(1L, courseIds).get(100L)).isEqualTo(EMOJI_COMPLETED);
    }

    @Test
    @DisplayName("Единая иерархия Тема -> Раздел -> Курс требует 100% по всем вложенным итоговым тестам")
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
                .thenReturn(List.<Object[]>of(new Object[]{5L, 1, 1}));
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_SECTION, 10L))
                .thenReturn(Optional.of(new UserTestResult(userId, 100L, TEST_TYPE_SECTION, 10L, 2, 0, Instant.now())));

        assertThat(service.getSectionStatusEmoji(userId, 10L)).isEqualTo(EMOJI_IN_PROGRESS);

        // Тест темы 100%, но тест раздела не сдан -> 🟡
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_TOPIC, List.of(5L)))
                .thenReturn(List.<Object[]>of(new Object[]{5L, 1, 0}));
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_SECTION, 10L))
                .thenReturn(Optional.empty());

        assertThat(service.getSectionStatusEmoji(userId, 10L)).isEqualTo(EMOJI_IN_PROGRESS);

        // И тест темы, и тест раздела 100% -> 🟢
        when(userTestResultRepository.findByUserIdAndTestTypeAndTestId(userId, TEST_TYPE_SECTION, 10L))
                .thenReturn(Optional.of(new UserTestResult(userId, 100L, TEST_TYPE_SECTION, 10L, 2, 0, Instant.now())));

        assertThat(service.getSectionStatusEmoji(userId, 10L)).isEqualTo(EMOJI_COMPLETED);

        // Курс (batch): итоговый тест курса = 100%, вопросы = 100%, но тест раздела < 100% -> 🟡
        List<Long> courseIds = List.of(100L);
        when(courseRepository.countQuestionsByCourseIds(courseIds)).thenReturn(Map.of(100L, 1L));
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourses(userId, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1L}));
        when(userProgressRepository.findLearningAnswersByUserAndCourses(userId, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 11L, true, Instant.now()}));
        when(userProgressRepository.findTestAnswersByUserAndCourses(userId, courseIds))
                .thenReturn(List.of());
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_COURSE, courseIds))
                .thenReturn(List.<Object[]>of(new Object[]{100L, 1, 0}));
        when(sectionRepository.findByCourseIds(courseIds)).thenReturn(List.of(section));
        when(topicRepository.findBySectionIds(List.of(10L))).thenReturn(List.of(topic));
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_SECTION, List.of(10L)))
                .thenReturn(List.<Object[]>of(new Object[]{10L, 1, 1}));

        assertThat(service.getCourseStatusesForUser(userId, courseIds).get(100L)).isEqualTo(EMOJI_IN_PROGRESS);

        // Когда и тест раздела = 100% -> курс 🟢
        when(userTestResultRepository.findTestResultsByUserAndTestIds(userId, TEST_TYPE_SECTION, List.of(10L)))
                .thenReturn(List.<Object[]>of(new Object[]{10L, 2, 0}));

        assertThat(service.getCourseStatusesForUser(userId, courseIds).get(100L)).isEqualTo(EMOJI_COMPLETED);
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

        when(userProgressRepository.findDistinctCourseIdsWithProgressByUserId(1L)).thenReturn(List.of(1L, 2L));
        when(courseRepository.countQuestionsByCourseId(1L)).thenReturn(5L);
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourse(1L, 1L)).thenReturn(5L);
        when(courseRepository.countQuestionsByCourseId(2L)).thenReturn(5L);
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourse(1L, 2L)).thenReturn(3L);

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
