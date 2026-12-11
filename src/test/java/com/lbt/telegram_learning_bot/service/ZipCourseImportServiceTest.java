package com.lbt.telegram_learning_bot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.dto.TopicImportDto;
import com.lbt.telegram_learning_bot.entity.Course;
import com.lbt.telegram_learning_bot.entity.Section;
import com.lbt.telegram_learning_bot.exception.InvalidJsonException;
import com.lbt.telegram_learning_bot.repository.SectionRepository;
import com.lbt.telegram_learning_bot.repository.TopicRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("ZipCourseImportService")
class ZipCourseImportServiceTest {

    @Mock private CourseImportService courseImportService;
    @Mock private SectionRepository sectionRepository;
    @Mock private TopicRepository topicRepository;

    private ZipCourseImportService zipService;

    @BeforeEach
    void setUp() {
        zipService = new ZipCourseImportService(
                new ObjectMapper(), courseImportService, sectionRepository, topicRepository);
    }

    @Test
    @DisplayName("бросает InvalidJsonException если в корне ZIP отсутствует course.json")
    void throwsWhenCourseJsonMissing() throws Exception {
        byte[] zip = buildZip(Map.of("1/1.1.json", "{}"));

        assertThatThrownBy(() -> zipService.importCourseFromZip(new ByteArrayInputStream(zip)))
                .isInstanceOf(InvalidJsonException.class)
                .hasMessageContaining("course.json");
    }

    @Test
    @DisplayName("сортирует темы численно (1.1, 1.2, 1.10), пропускает __MACOSX, нормализует '\\' и передаёт изображения темы")
    void importsTopicsInNumericOrderWithImagesAndSkipsMacOsx() throws Exception {
        String courseJson = """
                {
                  "title": "Java Course",
                  "description": "Desc",
                  "sections": [
                    { "title": "Основы", "description": "Раздел 1", "topics": [] }
                  ]
                }
                """;
        String topic1 = """
                {"title":"Тема 1","description":"D1","blocks":[{"text":"B1","images":["img1"]}]}
                """;
        String topic2 = """
                {"title":"Тема 2","description":"D2","blocks":[{"text":"B2"}]}
                """;
        String topic10 = """
                {"title":"Тема 10","description":"D10","blocks":[{"text":"B10"}]}
                """;

        byte[] imgBytes = new byte[]{1, 2, 3, 4};
        byte[] zip = buildZip(Map.of(
                "course.json", courseJson,
                "__MACOSX/._course.json", "junk",
                "1/1.10.json", topic10,
                "1\\1.2.json", topic2,
                "1/1.1.json", topic1,
                "1/1.1/diagram.png", new String(imgBytes, StandardCharsets.ISO_8859_1)
        ));

        Course savedCourse = new Course();
        savedCourse.setId(55L);
        savedCourse.setTitle("Java Course");
        when(courseImportService.createCourseOnly(any())).thenReturn(savedCourse);
        when(sectionRepository.save(any(Section.class))).thenAnswer(inv -> {
            Section s = inv.getArgument(0);
            s.setId(77L);
            return s;
        });

        Course result = zipService.importCourseFromZip(new ByteArrayInputStream(zip));

        assertThat(result.getId()).isEqualTo(55L);

        InOrder order = inOrder(courseImportService);
        order.verify(courseImportService).createTopicWithImages(
                argThat((TopicImportDto t) -> "Тема 1".equals(t.getTitle())),
                any(Section.class),
                eq(0),
                argThat((Map<String, byte[]> m) -> m.containsKey("diagram.png"))
        );
        order.verify(courseImportService).createTopicWithImages(
                argThat((TopicImportDto t) -> "Тема 2".equals(t.getTitle())),
                any(Section.class),
                eq(1),
                argThat(Map::isEmpty)
        );
        order.verify(courseImportService).createTopicWithImages(
                argThat((TopicImportDto t) -> "Тема 10".equals(t.getTitle())),
                any(Section.class),
                eq(2),
                argThat(Map::isEmpty)
        );
    }

    @Test
    @DisplayName("отклоняет ZIP с попыткой path traversal ('..')")
    void rejectsPathTraversalInZipEntry() throws Exception {
        byte[] zip = buildZip(Map.of("../evil.json", "{}"));

        assertThatThrownBy(() -> zipService.importCourseFromZip(new ByteArrayInputStream(zip)))
                .isInstanceOf(InvalidJsonException.class)
                .hasMessageContaining("Недопустимый путь");
    }

    private byte[] buildZip(Map<String, String> entries) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(baos)) {
            for (Map.Entry<String, String> e : entries.entrySet()) {
                zos.putNextEntry(new ZipEntry(e.getKey()));
                zos.write(e.getValue().getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
            }
        }
        return baos.toByteArray();
    }
}
