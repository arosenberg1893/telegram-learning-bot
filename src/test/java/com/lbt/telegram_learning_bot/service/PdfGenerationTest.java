package com.lbt.telegram_learning_bot.service;

import com.itextpdf.kernel.pdf.PdfDocument;
import com.itextpdf.kernel.pdf.PdfReader;
import com.itextpdf.kernel.pdf.canvas.parser.PdfTextExtractor;
import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.cloud.CloudStorageFacade;
import com.lbt.telegram_learning_bot.service.cloud.YandexDiskStorageService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("MaterialPdfGenerator и PdfExportService")
class PdfGenerationTest {

    @Mock private QuestionRepository questionRepository;
    @Mock private BlockImageRepository blockImageRepository;
    @Mock private QuestionImageRepository questionImageRepository;
    @Mock private CourseRepository courseRepository;
    @Mock private UserProgressRepository userProgressRepository;
    @Mock private NavigationService navigationService;
    @Mock private YandexDiskStorageService yandexDiskStorage;
    @Mock private CloudStorageFacade cloudStorageFacade;

    @Test
    @DisplayName("MaterialPdfGenerator генерирует валидный PDF для темы, раздела и курса с кириллицей и вопросами")
    void generatesValidMaterialPdfsForTopicSectionAndCourse() throws Exception {
        MaterialPdfGenerator generator = new MaterialPdfGenerator(
                questionRepository, blockImageRepository, questionImageRepository
        );

        Course course = buildSampleCourse();
        Section section = course.getSections().get(0);
        Topic topic = section.getTopics().get(0);

        byte[] topicPdf = generator.generateTopicPdf(topic, "Иван Иванов", true);
        String topicText = assertValidPdf(topicPdf, 2);
        assertThat(topicText).contains("1. Инкапсуляция");
        assertThat(topicText).contains("2. Рекурсия");
        assertThat(topicText).doesNotContain("Формулировка-двойник для теста");

        byte[] sectionPdf = generator.generateSectionPdf(section, "Иван Иванов", true);
        assertValidPdf(sectionPdf, 3);

        byte[] coursePdf = generator.generateCoursePdf(course, "Иван Иванов", true);
        String courseText = assertValidPdf(coursePdf, 3);
        assertThat(courseText).contains("1. Инкапсуляция");
        assertThat(courseText).contains("2. Рекурсия");
        assertThat(courseText).doesNotContain("Формулировка-двойник для теста");
    }

    @Test
    @DisplayName("PdfExportService генерирует валидный PDF со статистикой обучения")
    void generatesValidStatisticsPdf() throws Exception {
        PdfExportService exportService = new PdfExportService(
                courseRepository, userProgressRepository, navigationService,
                yandexDiskStorage, cloudStorageFacade
        );

        Course c = new Course();
        c.setId(1L);
        c.setTitle("Основы Spring Boot");

        when(navigationService.getTotalStartedCourses(10L)).thenReturn(1L);
        when(navigationService.getCompletedCoursesCount(10L)).thenReturn(0L);
        when(navigationService.getHardestCourse(10L)).thenReturn("Основы Spring Boot (25% ошибок)");
        when(navigationService.getTotalStudySecondsForUser(10L)).thenReturn(3720L);
        when(courseRepository.findAll()).thenReturn(List.of(c));
        when(courseRepository.countQuestionsByCourseId(1L)).thenReturn(10L);
        when(userProgressRepository.countDistinctAnsweredQuestionsByUserAndCourse(10L, 1L)).thenReturn(4L);

        byte[] statsPdf = exportService.generateStatisticsPdf(10L, "Мария");
        assertValidPdf(statsPdf, 1);
    }

    private String assertValidPdf(byte[] bytes, int minPages) throws Exception {
        assertThat(bytes).isNotNull();
        assertThat(bytes.length).isGreaterThan(500);
        assertThat(new String(bytes, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        assertThat(new String(bytes, StandardCharsets.ISO_8859_1)).containsOnlyOnce("%PDF-");

        StringBuilder extracted = new StringBuilder();
        try (PdfReader reader = new PdfReader(new ByteArrayInputStream(bytes));
             PdfDocument doc = new PdfDocument(reader)) {
            assertThat(doc.getNumberOfPages()).isGreaterThanOrEqualTo(minPages);
            assertThat(reader.hasRebuiltXref()).isFalse();
            for (int p = 1; p <= doc.getNumberOfPages(); p++) {
                extracted.append(PdfTextExtractor.getTextFromPage(doc.getPage(p))).append('\n');
            }
        }
        return extracted.toString();
    }

    private Course buildSampleCourse() {
        AnswerOption o1 = new AnswerOption();
        o1.setId(1L); o1.setText("Инкапсуляция"); o1.setIsCorrect(true); o1.setOrderIndex(0);
        AnswerOption o2 = new AnswerOption();
        o2.setId(2L); o2.setText("Рекурсия"); o2.setIsCorrect(false); o2.setOrderIndex(1);

        Question q = new Question();
        q.setId(10L);
        q.setText("Что из перечисленного является принципом ООП?");
        q.setExplanation("Инкапсуляция скрывает детали реализации.");
        q.setOrderIndex(0);
        q.setAnswerOptions(List.of(o1, o2));

        AnswerOption t1 = new AnswerOption();
        t1.setId(3L); t1.setText("Сокрытие состояния"); t1.setIsCorrect(true); t1.setOrderIndex(0);
        Question twin = new Question();
        twin.setId(11L);
        twin.setText("Формулировка-двойник для теста");
        twin.setExplanation("Пояснение двойника.");
        twin.setOrderIndex(1);
        twin.setPrototypeQuestion(q);
        twin.setAnswerOptions(List.of(t1));

        Block block = new Block();
        block.setId(20L);
        block.setTextContent("Объектно-ориентированное программирование (ООП) строится на классах и объектах.");
        block.setOrderIndex(0);
        block.setQuestions(List.of(q, twin));

        Topic topic = new Topic();
        topic.setId(30L);
        topic.setTitle("1. Введение в ООП");
        topic.setDescription("Базовые понятия и терминология");
        topic.setOrderIndex(0);
        topic.setBlocks(List.of(block));

        Section section = new Section();
        section.setId(40L);
        section.setTitle("Основы языка Java");
        section.setDescription("Первый модуль курса");
        section.setOrderIndex(0);
        section.setTopics(List.of(topic));

        Course course = new Course();
        course.setId(50L);
        course.setTitle("Профессиональная разработка на Java");
        course.setDescription("Полный практический курс с тестами");
        course.setSections(List.of(section));
        return course;
    }
}
