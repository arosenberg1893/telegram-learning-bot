package com.lbt.telegram_learning_bot.repository;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.dto.*;
import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.service.CourseImportService;
import com.lbt.telegram_learning_bot.service.ImageStorageService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@ActiveProfiles("test")
@DisplayName("H2 JPA репозитории и каскадное удаление контента")
class LearningDataJpaTest {

    @Autowired private EntityManager entityManager;
    @Autowired private CourseRepository courseRepository;
    @Autowired private SectionRepository sectionRepository;
    @Autowired private TopicRepository topicRepository;
    @Autowired private BlockRepository blockRepository;
    @Autowired private QuestionRepository questionRepository;
    @Autowired private AnswerOptionRepository answerOptionRepository;
    @Autowired private BlockImageRepository blockImageRepository;
    @Autowired private QuestionImageRepository questionImageRepository;
    @Autowired private UserProgressRepository userProgressRepository;
    @Autowired private UserStudyTimeRepository userStudyTimeRepository;
    @Autowired private UserMistakeRepository userMistakeRepository;
    @Autowired private UserTestResultRepository userTestResultRepository;

    @TempDir Path tempDir;

    private CourseImportService courseImportService;

    @BeforeEach
    void setUp() {
        ImageStorageService imageStorageService = new ImageStorageService();
        ReflectionTestUtils.setField(imageStorageService, "basePath", tempDir.toString());
        courseImportService = new CourseImportService(
                courseRepository, sectionRepository, topicRepository, blockRepository,
                questionRepository, answerOptionRepository, blockImageRepository, questionImageRepository,
                new ObjectMapper(), userProgressRepository, userStudyTimeRepository,
                userMistakeRepository, userTestResultRepository, imageStorageService
        );
    }

    @Test
    @DisplayName("импорт курса и последующее deleteCourse удаляют все связанные прогресс, ошибки, время и результаты тестов без ошибок FK")
    void deleteCourseSucceedsWithUserProgressMistakesStudyTimeAndTestResults() {
        Course course = courseImportService.importCourse(sampleCourse("Курс по БД"));
        Section section = sectionRepository.findByCourseIdOrderByOrderIndexAsc(course.getId()).get(0);
        Topic topic = topicRepository.findBySectionIdOrderByOrderIndexAsc(section.getId()).get(0);
        Block block = blockRepository.findByTopicIdOrderByOrderIndexAsc(topic.getId()).get(0);
        Question question = questionRepository.findByBlockIdOrderByOrderIndexAsc(block.getId()).get(0);

        seedUserActivity(777L, course, section, topic, block, question);
        entityManager.flush();
        entityManager.clear();

        courseImportService.deleteCourse(course.getId());
        entityManager.flush();
        entityManager.clear();

        assertThat(courseRepository.findById(course.getId())).isEmpty();
        assertThat(userProgressRepository.findByUserId(777L)).isEmpty();
        assertThat(userMistakeRepository.findMistakeQuestionsByUserId(777L)).isEmpty();
        assertThat(userStudyTimeRepository.sumTotalSecondsByUserId(777L)).isNull();
        assertThat(userTestResultRepository.findByUserIdAndTestTypeAndTestId(777L, TEST_TYPE_COURSE, course.getId())).isEmpty();
        assertThat(userTestResultRepository.findByUserIdAndTestTypeAndTestId(777L, TEST_TYPE_SECTION, section.getId())).isEmpty();
        assertThat(userTestResultRepository.findByUserIdAndTestTypeAndTestId(777L, TEST_TYPE_TOPIC, topic.getId())).isEmpty();
    }

    @Test
    @DisplayName("importTopic заменяет тему даже если у пользователя есть прогресс, ошибки, время и результаты теста по теме")
    void importTopicReplacesTopicSafelyWithExistingActivity() {
        Course course = courseImportService.importCourse(sampleCourse("Курс для замены темы"));
        Section section = sectionRepository.findByCourseIdOrderByOrderIndexAsc(course.getId()).get(0);
        Topic topic = topicRepository.findBySectionIdOrderByOrderIndexAsc(section.getId()).get(0);
        Block block = blockRepository.findByTopicIdOrderByOrderIndexAsc(topic.getId()).get(0);
        Question question = questionRepository.findByBlockIdOrderByOrderIndexAsc(block.getId()).get(0);

        seedUserActivity(888L, course, section, topic, block, question);
        entityManager.flush();
        entityManager.clear();

        Topic reloadedTopic = topicRepository.findById(topic.getId()).orElseThrow();
        TopicImportDto newTopicDto = sampleTopic("Обновлённая тема");
        Topic replaced = courseImportService.importTopic(newTopicDto, reloadedTopic);
        entityManager.flush();
        entityManager.clear();

        assertThat(replaced.getTitle()).isEqualTo("Обновлённая тема");
        assertThat(userMistakeRepository.findMistakeQuestionsByUserId(888L)).isEmpty();
        assertThat(userTestResultRepository.findByUserIdAndTestTypeAndTestId(888L, TEST_TYPE_TOPIC, topic.getId())).isEmpty();
        assertThat(userTestResultRepository.findByUserIdAndTestTypeAndTestId(888L, TEST_TYPE_COURSE, course.getId())).isPresent();
    }

    @Test
    @DisplayName("importSection заменяет раздел даже при наличии прогресса по разделу и его темам")
    void importSectionReplacesSectionSafelyWithExistingActivity() {
        Course course = courseImportService.importCourse(sampleCourse("Курс для замены раздела"));
        Section section = sectionRepository.findByCourseIdOrderByOrderIndexAsc(course.getId()).get(0);
        Topic topic = topicRepository.findBySectionIdOrderByOrderIndexAsc(section.getId()).get(0);
        Block block = blockRepository.findByTopicIdOrderByOrderIndexAsc(topic.getId()).get(0);
        Question question = questionRepository.findByBlockIdOrderByOrderIndexAsc(block.getId()).get(0);

        seedUserActivity(999L, course, section, topic, block, question);
        entityManager.flush();
        entityManager.clear();

        Section reloadedSection = sectionRepository.findById(section.getId()).orElseThrow();
        SectionImportDto newSectionDto = new SectionImportDto();
        newSectionDto.setTitle("Новый раздел");
        newSectionDto.setDescription("Новое описание");
        newSectionDto.setTopics(List.of(sampleTopic("Новая тема раздела")));

        Section replaced = courseImportService.importSection(newSectionDto, reloadedSection);
        entityManager.flush();
        entityManager.clear();

        assertThat(replaced.getTitle()).isEqualTo("Новый раздел");
        assertThat(userTestResultRepository.findByUserIdAndTestTypeAndTestId(999L, TEST_TYPE_SECTION, section.getId())).isEmpty();
        assertThat(userTestResultRepository.findByUserIdAndTestTypeAndTestId(999L, TEST_TYPE_TOPIC, topic.getId())).isEmpty();
    }

    @Test
    @DisplayName("findLearningAnswersByUserAndCourses и countQuestionsByCourseIds корректно работают на H2")
    void learningAnswersAndCourseCountsWorkOnH2() {
        Course course = courseImportService.importCourse(sampleCourse("H2 Query Test"));
        Section section = sectionRepository.findByCourseIdOrderByOrderIndexAsc(course.getId()).get(0);
        Topic topic = topicRepository.findBySectionIdOrderByOrderIndexAsc(section.getId()).get(0);
        Block block = blockRepository.findByTopicIdOrderByOrderIndexAsc(topic.getId()).get(0);
        Question question = questionRepository.findByBlockIdOrderByOrderIndexAsc(block.getId()).get(0);

        UserProgress wrongAttempt = new UserProgress();
        wrongAttempt.setUserId(501L);
        wrongAttempt.setCourse(course);
        wrongAttempt.setQuestion(question);
        wrongAttempt.setIsPassed(true);
        wrongAttempt.setMode(MODE_LEARNING);
        wrongAttempt.setAnswerResult(false);
        wrongAttempt.setCompletedAt(Instant.now().minusSeconds(20));
        userProgressRepository.save(wrongAttempt);

        UserProgress rightAttempt = new UserProgress();
        rightAttempt.setUserId(501L);
        rightAttempt.setCourse(course);
        rightAttempt.setQuestion(question);
        rightAttempt.setIsPassed(true);
        rightAttempt.setMode(MODE_LEARNING);
        rightAttempt.setAnswerResult(true);
        rightAttempt.setCompletedAt(Instant.now());
        userProgressRepository.save(rightAttempt);

        entityManager.flush();
        entityManager.clear();

        assertThat(courseRepository.countQuestionsByCourseIds(List.of(course.getId())))
                .containsEntry(course.getId(), 1L);
        List<Object[]> rows = userProgressRepository.findLearningAnswersByUserAndCourses(501L, List.of(course.getId()));
        assertThat(rows).hasSize(2);
    }

    @Test
    @DisplayName("findCoursesWithProgressOrderByLastAccessed размещает курсы с lastAccessedAt=null в конце (NULLS LAST)")
    void myCoursesOrderPlacesNullLastAccessedAtLast() {
        Course courseNullAccess = courseImportService.importCourse(sampleCourse("Без даты"));
        Course courseRecentAccess = courseImportService.importCourse(sampleCourse("С датой"));

        UserProgress pNull = new UserProgress();
        pNull.setUserId(601L);
        pNull.setCourse(courseNullAccess);
        pNull.setIsPassed(false);
        pNull.setMode(MODE_LEARNING);
        pNull.setLastAccessedAt(null);
        userProgressRepository.save(pNull);

        UserProgress pRecent = new UserProgress();
        pRecent.setUserId(601L);
        pRecent.setCourse(courseRecentAccess);
        pRecent.setIsPassed(false);
        pRecent.setMode(MODE_LEARNING);
        pRecent.setLastAccessedAt(Instant.now());
        userProgressRepository.save(pRecent);

        entityManager.flush();
        entityManager.clear();

        Page<Course> page = userProgressRepository.findCoursesWithProgressOrderByLastAccessed(601L, PageRequest.of(0, 10));
        assertThat(page.getContent()).extracting(Course::getId)
                .containsExactly(courseRecentAccess.getId(), courseNullAccess.getId());
    }

    private void seedUserActivity(Long userId, Course course, Section section, Topic topic, Block block, Question question) {
        UserProgress sectionVisit = new UserProgress();
        sectionVisit.setUserId(userId);
        sectionVisit.setCourse(course);
        sectionVisit.setSection(section);
        sectionVisit.setIsPassed(false);
        sectionVisit.setMode(MODE_LEARNING);
        sectionVisit.setLastAccessedAt(Instant.now());
        userProgressRepository.save(sectionVisit);

        UserProgress questionAnswer = new UserProgress();
        questionAnswer.setUserId(userId);
        questionAnswer.setCourse(course);
        questionAnswer.setSection(section);
        questionAnswer.setTopic(topic);
        questionAnswer.setBlock(block);
        questionAnswer.setQuestion(question);
        questionAnswer.setIsPassed(true);
        questionAnswer.setMode(MODE_LEARNING);
        questionAnswer.setAnswerResult(false);
        questionAnswer.setCompletedAt(Instant.now());
        userProgressRepository.save(questionAnswer);

        UserMistake mistake = new UserMistake();
        mistake.setUserId(userId);
        mistake.setQuestion(question);
        mistake.setLastMistakeAt(Instant.now());
        userMistakeRepository.save(mistake);

        UserStudyTime studyTime = new UserStudyTime();
        studyTime.setUserId(userId);
        studyTime.setTopic(topic);
        studyTime.setTotalSeconds(120);
        studyTime.setLastActionAt(Instant.now());
        userStudyTimeRepository.save(studyTime);

        userTestResultRepository.save(new UserTestResult(null, userId, TEST_TYPE_TOPIC, topic.getId(), 1, 0, true, Instant.now()));
        userTestResultRepository.save(new UserTestResult(null, userId, TEST_TYPE_SECTION, section.getId(), 1, 0, true, Instant.now()));
        userTestResultRepository.save(new UserTestResult(null, userId, TEST_TYPE_COURSE, course.getId(), 1, 0, true, Instant.now()));
    }

    private CourseImportDto sampleCourse(String title) {
        SectionImportDto sec = new SectionImportDto();
        sec.setTitle("Раздел 1");
        sec.setDescription("Описание раздела");
        sec.setTopics(List.of(sampleTopic("Тема 1")));

        CourseImportDto dto = new CourseImportDto();
        dto.setTitle(title);
        dto.setDescription("Описание курса");
        dto.setSections(List.of(sec));
        return dto;
    }

    private TopicImportDto sampleTopic(String title) {
        QuestionImportDto q = new QuestionImportDto();
        q.setText("2 + 2 = ?");
        q.setExplanation("Четыре");
        q.setOptions(List.of("4", "5"));
        q.setCorrectIndex(0);

        BlockImportDto b = new BlockImportDto();
        b.setText("Теоретический блок");
        b.setQuestions(List.of(q));

        TopicImportDto t = new TopicImportDto();
        t.setTitle(title);
        t.setDescription("Описание темы");
        t.setBlocks(List.of(b));
        return t;
    }
}
