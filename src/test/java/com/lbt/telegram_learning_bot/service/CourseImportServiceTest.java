package com.lbt.telegram_learning_bot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.bot.PendingImage;
import com.lbt.telegram_learning_bot.dto.*;
import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.exception.InvalidJsonException;
import com.lbt.telegram_learning_bot.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static com.lbt.telegram_learning_bot.util.Constants.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("CourseImportService")
class CourseImportServiceTest {

    @Mock private CourseRepository courseRepository;
    @Mock private SectionRepository sectionRepository;
    @Mock private TopicRepository topicRepository;
    @Mock private BlockRepository blockRepository;
    @Mock private QuestionRepository questionRepository;
    @Mock private AnswerOptionRepository answerOptionRepository;
    @Mock private BlockImageRepository blockImageRepository;
    @Mock private QuestionImageRepository questionImageRepository;
    @Mock private UserProgressRepository userProgressRepository;
    @Mock private UserStudyTimeRepository userStudyTimeRepository;
    @Mock private UserMistakeRepository userMistakeRepository;
    @Mock private UserTestResultRepository userTestResultRepository;

    @TempDir Path tempDir;

    private ImageStorageService imageStorageService;
    private CourseImportService service;

    @BeforeEach
    void setUp() {
        imageStorageService = new ImageStorageService();
        ReflectionTestUtils.setField(imageStorageService, "basePath", tempDir.toString());
        service = new CourseImportService(
                courseRepository, sectionRepository, topicRepository, blockRepository,
                questionRepository, answerOptionRepository, blockImageRepository, questionImageRepository,
                new ObjectMapper(), userProgressRepository, userStudyTimeRepository,
                userMistakeRepository, userTestResultRepository, imageStorageService
        );
    }

    @Test
    @DisplayName("importCourse отклоняет курс с пустым названием, описанием или без разделов")
    void rejectsInvalidCourseRootFields() {
        CourseImportDto empty = new CourseImportDto();
        assertThatThrownBy(() -> service.importCourse(empty))
                .isInstanceOf(InvalidJsonException.class)
                .hasMessageContaining("Название курса")
                .hasMessageContaining("Описание курса")
                .hasMessageContaining("хотя бы один раздел");
    }

    @Test
    @DisplayName("importCourse валидирует вложенные темы, блоки, вопросы, варианты и correctIndex")
    void validatesNestedSectionsTopicsBlocksAndQuestions() {
        QuestionImportDto badQ = new QuestionImportDto();
        badQ.setText("Вопрос?");
        badQ.setOptions(List.of("Только один вариант"));
        badQ.setCorrectIndex(5);

        BlockImportDto block = new BlockImportDto();
        block.setText("Теория");
        block.setQuestions(List.of(badQ));

        TopicImportDto topic = new TopicImportDto();
        topic.setTitle("Тема 1");
        topic.setBlocks(List.of(block));

        SectionImportDto sec = new SectionImportDto();
        sec.setTitle("Раздел 1");
        sec.setTopics(List.of(topic));

        CourseImportDto dto = new CourseImportDto();
        dto.setTitle("Курс");
        dto.setDescription("Описание");
        dto.setSections(List.of(sec));

        assertThatThrownBy(() -> service.importCourse(dto))
                .isInstanceOf(InvalidJsonException.class)
                .hasMessageContaining("не менее 2 вариантов");

        badQ.setOptions(List.of("A", "B"));
        badQ.setCorrectIndex(2); // out of [0..1]
        assertThatThrownBy(() -> service.importCourse(dto))
                .isInstanceOf(InvalidJsonException.class)
                .hasMessageContaining("correctIndex");
    }

    @Test
    @DisplayName("createCourseOnly разрешает разделы с пустыми topics (для ZIP-импорта)")
    void createCourseOnlyAllowsEmptyTopicsInZipStructure() {
        SectionStructureImportDto sec = new SectionStructureImportDto();
        sec.setTitle("Раздел 1");
        sec.setTopics(List.of());

        CourseStructureImportDto dto = new CourseStructureImportDto();
        dto.setTitle("ZIP-курс");
        dto.setDescription("Описание");
        dto.setSections(List.of(sec));

        when(courseRepository.save(any(Course.class))).thenAnswer(inv -> {
            Course c = inv.getArgument(0);
            c.setId(10L);
            return c;
        });

        Course saved = service.createCourseOnly(dto);
        assertThat(saved.getId()).isEqualTo(10L);
        assertThat(saved.getTitle()).isEqualTo("ZIP-курс");
    }

    @Test
    @DisplayName("importCourseStructure запрещает разделы без тем")
    void importCourseStructureRejectsEmptyTopics() {
        SectionStructureImportDto sec = new SectionStructureImportDto();
        sec.setTitle("Раздел 1");
        sec.setTopics(List.of());

        CourseStructureImportDto dto = new CourseStructureImportDto();
        dto.setTitle("Структура");
        dto.setSections(List.of(sec));

        assertThatThrownBy(() -> service.importCourseStructure(dto))
                .isInstanceOf(InvalidJsonException.class)
                .hasMessageContaining("должен содержать хотя бы одну тему");
    }

    @Test
    @DisplayName("createTopicWithImages сохраняет изображения из карты в порядке имён файлов и оставляет незаполненные пустыми")
    void createTopicWithImagesMapsImagesInOrder() {
        Course course = new Course();
        course.setId(1L);
        Section section = new Section();
        section.setId(2L);
        section.setCourse(course);

        QuestionImportDto q = new QuestionImportDto();
        q.setText("Вопрос 1");
        q.setExplanation("Пояснение");
        q.setOptions(List.of("Да", "Нет"));
        q.setCorrectIndex(0);
        q.setImages(List.of("Схема к вопросу"));

        BlockImportDto block = new BlockImportDto();
        block.setText("Блок 1");
        block.setImages(List.of("Картинка 1", "Картинка 2"));
        block.setQuestions(List.of(q));

        TopicImportDto dto = new TopicImportDto();
        dto.setTitle("Тема с фото");
        dto.setBlocks(List.of(block));

        when(topicRepository.save(any(Topic.class))).thenAnswer(inv -> {
            Topic t = inv.getArgument(0);
            t.setId(3L);
            return t;
        });
        when(blockRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));
        when(questionRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));

        byte[] png = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47};
        Map<String, byte[]> files = Map.of("01_block.png", png, "02_block.png", png);

        service.createTopicWithImages(dto, section, 0, files);

        verify(blockImageRepository).saveAll(argThat((Iterable<BlockImage> imgs) -> {
            List<BlockImage> list = (List<BlockImage>) imgs;
            return list.size() == 2
                    && !list.get(0).getFilePath().isEmpty()
                    && !list.get(1).getFilePath().isEmpty();
        }));
        verify(questionImageRepository).saveAll(argThat((Iterable<QuestionImage> imgs) -> {
            List<QuestionImage> list = (List<QuestionImage>) imgs;
            return list.size() == 1 && "".equals(list.get(0).getFilePath());
        }));
    }

    @Test
    @DisplayName("deleteCourse очищает результаты тестов, ошибки, время и прогресс перед удалением курса")
    void deleteCourseCleansAllDependentTables() {
        Section s1 = new Section();
        s1.setId(11L);
        Topic t1 = new Topic();
        t1.setId(101L);

        when(sectionRepository.findByCourseIdOrderByOrderIndexAsc(1L)).thenReturn(List.of(s1));
        when(topicRepository.findBySectionIds(List.of(11L))).thenReturn(List.of(t1));

        service.deleteCourse(1L);

        verify(userTestResultRepository).deleteByTestTypeAndTestIdIn(TEST_TYPE_TOPIC, List.of(101L));
        verify(userTestResultRepository).deleteByTestTypeAndTestIdIn(TEST_TYPE_SECTION, List.of(11L));
        verify(userTestResultRepository).deleteByTestTypeAndTestId(TEST_TYPE_COURSE, 1L);
        verify(userMistakeRepository).deleteByCourseId(1L);
        verify(userStudyTimeRepository).deleteByCourseId(1L);
        verify(userProgressRepository).deleteByCourseId(1L);
        verify(courseRepository).deleteById(1L);
    }

    @Test
    @DisplayName("collectCourseImages собирает только незагруженные изображения блоков и вопросов")
    void collectCourseImagesReturnsPendingOnly() {
        Section s = new Section(); s.setId(10L);
        Topic t = new Topic(); t.setId(20L);
        Block b = new Block(); b.setId(30L);
        Question q = new Question(); q.setId(40L);

        BlockImage pendingBlockImg = new BlockImage();
        pendingBlockImg.setId(1L); pendingBlockImg.setFilePath(""); pendingBlockImg.setDescription("Диаграмма");
        BlockImage readyBlockImg = new BlockImage();
        readyBlockImg.setId(2L); readyBlockImg.setFilePath("/tmp/ok.png");

        QuestionImage pendingQImg = new QuestionImage();
        pendingQImg.setId(3L); pendingQImg.setFilePath(null); pendingQImg.setDescription("Фото вопроса");

        when(sectionRepository.findByCourseIdOrderByOrderIndexAsc(1L)).thenReturn(List.of(s));
        when(topicRepository.findBySectionIdOrderByOrderIndexAsc(10L)).thenReturn(List.of(t));
        when(blockRepository.findByTopicIdOrderByOrderIndexAsc(20L)).thenReturn(List.of(b));
        when(blockImageRepository.findByBlockIdOrderByOrderIndexAsc(30L))
                .thenReturn(List.of(pendingBlockImg, readyBlockImg));
        when(questionRepository.findByBlockIdOrderByOrderIndexAsc(30L)).thenReturn(List.of(q));
        when(questionImageRepository.findByQuestionIdOrderByOrderIndexAsc(40L))
                .thenReturn(List.of(pendingQImg));

        List<PendingImage> result = service.collectCourseImages(1L);

        assertThat(result).hasSize(2);
        assertThat(result.get(0).getEntityType()).isEqualTo(ENTITY_BLOCK);
        assertThat(result.get(1).getEntityType()).isEqualTo(ENTITY_QUESTION);
    }

    @Test
    @DisplayName("compareNatural сортирует 2.png раньше 10.png при привязке изображений")
    void naturalSortPlacesTwoBeforeTen() {
        assertThat(CourseImportService.compareNatural("2.png", "10.png")).isLessThan(0);
        assertThat(CourseImportService.compareNatural("img2.png", "img10.png")).isLessThan(0);
        assertThat(CourseImportService.compareNatural("01_a.png", "2_b.png")).isLessThan(0);
    }

    @Test
    @DisplayName("createTopicWithImages сохраняет вопрос-двойник (twin) и связывает его с прототипом")
    void savesTwinQuestionLinkedToPrototype() {
        Course course = new Course();
        course.setId(1L);
        Section section = new Section();
        section.setId(2L);
        section.setCourse(course);

        QuestionTwinImportDto twinDto = new QuestionTwinImportDto();
        twinDto.setText("Парафраз вопроса 1");
        twinDto.setExplanation("Пояснение двойника");
        twinDto.setOptions(List.of("Вариант А", "Вариант Б"));
        twinDto.setCorrectIndex(1);

        QuestionImportDto q = new QuestionImportDto();
        q.setText("Вопрос 1");
        q.setExplanation("Пояснение 1");
        q.setOptions(List.of("1", "2"));
        q.setCorrectIndex(0);
        q.setTwin(twinDto);

        BlockImportDto block = new BlockImportDto();
        block.setText("Блок 1");
        block.setQuestions(List.of(q));

        TopicImportDto topic = new TopicImportDto();
        topic.setTitle("Тема с twin");
        topic.setBlocks(List.of(block));

        when(topicRepository.save(any(Topic.class))).thenAnswer(inv -> {
            Topic t = inv.getArgument(0);
            t.setId(3L);
            return t;
        });
        when(blockRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));
        when(questionRepository.saveAll(anyList())).thenAnswer(inv -> {
            List<Question> list = inv.getArgument(0);
            for (long i = 0; i < list.size(); i++) {
                if (list.get((int) i).getId() == null) list.get((int) i).setId(100L + i);
            }
            return list;
        });

        service.createTopicWithImages(topic, section, 0, null);

        verify(questionRepository, times(2)).saveAll(anyList());
        verify(answerOptionRepository).saveAll(argThat((Iterable<AnswerOption> opts) -> {
            List<AnswerOption> list = (List<AnswerOption>) opts;
            return list.size() == 4;
        }));
    }

    @Test
    @DisplayName("importCourse успешно импортирует рыбу курса с разделами без тем")
    void importCourseAllowsSkeletonWithoutTopics() {
        SectionImportDto sec1 = new SectionImportDto();
        sec1.setTitle("Раздел 1");
        sec1.setDescription("Описание 1");
        sec1.setTopics(List.of());

        SectionImportDto sec2 = new SectionImportDto();
        sec2.setTitle("Раздел 2");
        sec2.setDescription("Описание 2");
        sec2.setTopics(null);

        CourseImportDto dto = new CourseImportDto();
        dto.setTitle("Рыба курса");
        dto.setDescription("Каркас для постепенного наполнения");
        dto.setSections(List.of(sec1, sec2));

        when(courseRepository.save(any(Course.class))).thenAnswer(inv -> {
            Course c = inv.getArgument(0);
            c.setId(100L);
            return c;
        });
        when(sectionRepository.save(any(Section.class))).thenAnswer(inv -> {
            Section s = inv.getArgument(0);
            s.setId(200L);
            return s;
        });

        Course result = service.importCourse(dto);
        assertThat(result.getId()).isEqualTo(100L);
        assertThat(result.getTitle()).isEqualTo("Рыба курса");
        verify(sectionRepository, times(2)).save(any(Section.class));
        verify(topicRepository, never()).save(any(Topic.class));
    }
}
