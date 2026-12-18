package com.lbt.telegram_learning_bot.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lbt.telegram_learning_bot.bot.PendingImage;
import com.lbt.telegram_learning_bot.dto.*;
import com.lbt.telegram_learning_bot.entity.*;
import com.lbt.telegram_learning_bot.exception.InvalidJsonException;
import com.lbt.telegram_learning_bot.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static com.lbt.telegram_learning_bot.util.Constants.ENTITY_BLOCK;
import static com.lbt.telegram_learning_bot.util.Constants.ENTITY_QUESTION;
import static com.lbt.telegram_learning_bot.util.Constants.TEST_TYPE_COURSE;
import static com.lbt.telegram_learning_bot.util.Constants.TEST_TYPE_SECTION;
import static com.lbt.telegram_learning_bot.util.Constants.TEST_TYPE_TOPIC;

@Slf4j
@Service
@RequiredArgsConstructor
public class CourseImportService {

    private final CourseRepository courseRepository;
    private final SectionRepository sectionRepository;
    private final TopicRepository topicRepository;
    private final BlockRepository blockRepository;
    private final QuestionRepository questionRepository;
    private final AnswerOptionRepository answerOptionRepository;
    private final BlockImageRepository blockImageRepository;
    private final QuestionImageRepository questionImageRepository;
    private final ObjectMapper objectMapper;
    private final UserProgressRepository userProgressRepository;
    private final UserStudyTimeRepository userStudyTimeRepository;
    private final UserMistakeRepository userMistakeRepository;
    private final UserTestResultRepository userTestResultRepository;
    private final ImageStorageService imageStorageService;

    // ================== Импорт полного курса из JSON ==================

    @Transactional
    public Course importCourse(InputStream jsonStream) throws IOException {
        CourseImportDto dto = objectMapper.readValue(jsonStream, CourseImportDto.class);
        return importCourse(dto);
    }

    @Transactional
    public Course importCourse(CourseImportDto dto) {
        validateCourseImportDto(dto);
        Course course = new Course();
        course.setTitle(dto.getTitle());
        course.setDescription(dto.getDescription());
        course.setStrictMode(dto.getStrictMode() != null ? dto.getStrictMode() : Boolean.TRUE);
        if (dto.getTestQuestionsPerBlock() != null) {
            course.setTestQuestionsPerBlock(Math.max(1, Math.min(dto.getTestQuestionsPerBlock(), 20)));
        }
        course = courseRepository.save(course);

        int sectionOrder = 0;
        for (SectionImportDto secDto : dto.getSections()) {
            Section section = new Section();
            section.setCourse(course);
            section.setTitle(secDto.getTitle());
            section.setDescription(secDto.getDescription() != null ? secDto.getDescription() : "");
            section.setOrderIndex(sectionOrder++);
            section = sectionRepository.save(section);

            if (secDto.getTopics() != null) {
                int topicOrder = 0;
                for (TopicImportDto topicDto : secDto.getTopics()) {
                    Topic topic = new Topic();
                    topic.setSection(section);
                    topic.setTitle(topicDto.getTitle());
                    topic.setDescription(topicDto.getDescription() != null ? topicDto.getDescription() : "");
                    topic.setOrderIndex(topicOrder++);
                    topic = topicRepository.save(topic);
                    createBlocksForTopic(topic, topicDto.getBlocks(), null);
                }
            }
        }
        return course;
    }

    // ================== Импорт только структуры курса ==================

    @Transactional
    public Course importCourseStructure(CourseStructureImportDto dto) {
        validateCourseStructureDto(dto, false);
        Course course = new Course();
        course.setTitle(dto.getTitle());
        course.setDescription(dto.getDescription());
        course = courseRepository.save(course);

        if (dto.getSections() != null) {
            int sectionOrder = 0;
            for (SectionStructureImportDto secDto : dto.getSections()) {
                Section section = new Section();
                section.setCourse(course);
                section.setTitle(secDto.getTitle());
                section.setDescription(secDto.getDescription());
                section.setOrderIndex(sectionOrder++);
                section = sectionRepository.save(section);

                int topicOrder = 0;
                for (TopicStructureImportDto topicDto : secDto.getTopics()) {
                    Topic topic = new Topic();
                    topic.setSection(section);
                    topic.setTitle(topicDto.getTitle());
                    topic.setDescription(topicDto.getDescription());
                    topic.setOrderIndex(topicOrder++);
                    topicRepository.save(topic);
                }
            }
        }
        return course;
    }

    // ================== Точечное обновление раздела (полная замена) ==================

    @Transactional
    public Section importSection(SectionImportDto dto, Section existingSection) {
        validateSectionImportDto(dto);

        Long sectionId = existingSection.getId();
        List<Long> topicIds = topicRepository.findBySectionIdOrderByOrderIndexAsc(sectionId)
                .stream().map(Topic::getId).toList();
        if (!topicIds.isEmpty()) {
            userTestResultRepository.deleteByTestTypeAndTestIdIn(TEST_TYPE_TOPIC, topicIds);
        }
        userTestResultRepository.deleteByTestTypeAndTestId(TEST_TYPE_SECTION, sectionId);
        userMistakeRepository.deleteBySectionId(sectionId);
        userStudyTimeRepository.deleteBySectionId(sectionId);
        userProgressRepository.deleteBySectionId(sectionId);

        // Удаляем старый раздел (каскадно удалятся темы, блоки, вопросы, изображения)
        sectionRepository.delete(existingSection);
        sectionRepository.flush();

        // Создаём новый раздел
        Section newSection = new Section();
        newSection.setCourse(existingSection.getCourse());
        newSection.setTitle(dto.getTitle());
        newSection.setDescription(dto.getDescription());
        newSection.setOrderIndex(existingSection.getOrderIndex());
        newSection = sectionRepository.save(newSection);

        if (dto.getTopics() != null) {
            int topicOrder = 0;
            for (TopicImportDto topicDto : dto.getTopics()) {
                Topic topic = new Topic();
                topic.setSection(newSection);
                topic.setTitle(topicDto.getTitle());
                topic.setDescription(topicDto.getDescription() != null ? topicDto.getDescription() : "");
                topic.setOrderIndex(topicOrder++);
                topic = topicRepository.save(topic);
                createBlocksForTopic(topic, topicDto.getBlocks(), null);
            }
        }

        return newSection;
    }

    // ================== Точечное обновление темы (полная замена) ==================

    @Transactional
    public Topic importTopic(TopicImportDto dto, Topic existingTopic) {
        return importTopicWithImages(dto, existingTopic, null);
    }

    @Transactional
    public Topic importTopicWithImages(TopicImportDto dto, Topic existingTopic, Map<String, byte[]> imageFiles) {
        validateTopicImportDto(dto);

        Long topicId = existingTopic.getId();
        userTestResultRepository.deleteByTestTypeAndTestId(TEST_TYPE_TOPIC, topicId);
        userMistakeRepository.deleteByTopicId(topicId);
        userStudyTimeRepository.deleteByTopicId(topicId);
        userProgressRepository.deleteByTopicId(topicId);

        // Удаляем старую тему (каскадно)
        topicRepository.delete(existingTopic);
        topicRepository.flush();

        return createTopicWithImages(dto, existingTopic.getSection(), existingTopic.getOrderIndex(), imageFiles);
    }

    @Transactional
    public Topic createTopicWithImages(TopicImportDto dto, Section section, int orderIndex, Map<String, byte[]> imageFiles) {
        validateTopicImportDto(dto);

        Topic newTopic = new Topic();
        newTopic.setSection(section);
        newTopic.setTitle(dto.getTitle());
        newTopic.setDescription(dto.getDescription());
        newTopic.setOrderIndex(orderIndex);
        newTopic = topicRepository.save(newTopic);

        createBlocksForTopic(newTopic, dto.getBlocks(), imageFiles);
        return newTopic;
    }

    // ================== Создание блоков с вопросами и изображениями ==================

    private void createBlocksForTopic(Topic topic, List<BlockImportDto> blockDtos, Map<String, byte[]> imageFiles) {
        if (blockDtos == null) return;

        List<Map.Entry<String, byte[]>> sortedImages = null;
        if (imageFiles != null && !imageFiles.isEmpty()) {
            sortedImages = new ArrayList<>(imageFiles.entrySet());
            sortedImages.sort((a, b) -> compareNatural(a.getKey(), b.getKey()));
        }

        // ── Шаг 1: создаём и сохраняем все блоки одним batch ──────────────────
        List<Block> blocks = new ArrayList<>();
        int blockOrder = 0;
        for (BlockImportDto blockDto : blockDtos) {
            Block block = new Block();
            block.setTopic(topic);
            block.setTextContent(blockDto.getText());
            block.setOrderIndex(blockOrder++);
            blocks.add(block);
        }
        blocks = blockRepository.saveAll(blocks); // один batch INSERT

        // ── Шаг 2: для каждого сохранённого блока строим связанные сущности ──
        List<BlockImage> allBlockImages = new ArrayList<>();
        List<Question> allQuestions = new ArrayList<>();
        // вопросы сохраняем первым проходом (нужен id для вариантов и изображений)
        int imageIndex = 0;

        for (int i = 0; i < blocks.size(); i++) {
            Block block = blocks.get(i);
            BlockImportDto blockDto = blockDtos.get(i);

            // Изображения блока — накапливаем для batch
            if (blockDto.getImages() != null) {
                int imgOrder = 0;
                for (String imageDesc : blockDto.getImages()) {
                    BlockImage blockImage = new BlockImage();
                    blockImage.setBlock(block);
                    blockImage.setDescription(imageDesc);
                    blockImage.setOrderIndex(imgOrder++);
                    if (sortedImages != null && imageIndex < sortedImages.size()) {
                        Map.Entry<String, byte[]> imgEntry = sortedImages.get(imageIndex);
                        String savedPath = saveImageFile(imgEntry.getValue(),
                                topic.getSection().getCourse().getId(), topic.getId(), imgEntry.getKey());
                        blockImage.setFilePath(savedPath);
                        imageIndex++;
                    } else {
                        blockImage.setFilePath("");
                    }
                    allBlockImages.add(blockImage);
                }
            }

            // Вопросы блока — накапливаем для batch
            if (blockDto.getQuestions() != null) {
                int questionOrder = 0;
                for (QuestionImportDto qDto : blockDto.getQuestions()) {
                    Question question = new Question();
                    question.setBlock(block);
                    question.setText(qDto.getText());
                    question.setExplanation(qDto.getExplanation());
                    question.setOrderIndex(questionOrder++);
                    allQuestions.add(question);
                }
            }
        }

        // Batch сохранение изображений блоков
        if (!allBlockImages.isEmpty()) {
            blockImageRepository.saveAll(allBlockImages);
        }

        // Batch сохранение вопросов (нужны id для вариантов ответов)
        if (allQuestions.isEmpty()) return;
        allQuestions = questionRepository.saveAll(allQuestions);

        // ── Шаг 3: варианты ответов и изображения вопросов ────────────────────
        // Пересчитываем imageIndex для вопросов (imageIndex уже сдвинут блочными картинками)
        List<AnswerOption> allOptions = new ArrayList<>();
        List<QuestionImage> allQuestionImages = new ArrayList<>();
        List<Question> twinQuestions = new ArrayList<>();
        List<QuestionTwinImportDto> twinDtos = new ArrayList<>();

        // Воссоздаём соответствие вопрос → dto (сохранённые вопросы в том же порядке)
        int qGlobalIdx = 0;
        for (int i = 0; i < blocks.size(); i++) {
            Block block = blocks.get(i);
            BlockImportDto blockDto = blockDtos.get(i);
            if (blockDto.getQuestions() == null) continue;

            for (QuestionImportDto qDto : blockDto.getQuestions()) {
                Question question = allQuestions.get(qGlobalIdx++);

                // Если передан вопрос-двойник (twin), готовим его для сохранения
                if (qDto.getTwin() != null) {
                    Question twinQ = new Question();
                    twinQ.setBlock(block);
                    twinQ.setText(qDto.getTwin().getText());
                    twinQ.setExplanation(qDto.getTwin().getExplanation() != null && !qDto.getTwin().getExplanation().isBlank()
                            ? qDto.getTwin().getExplanation()
                            : question.getExplanation());
                    twinQ.setOrderIndex(question.getOrderIndex());
                    twinQ.setPrototypeQuestion(question);
                    twinQuestions.add(twinQ);
                    twinDtos.add(qDto.getTwin());
                }

                // Варианты ответов
                int optOrder = 0;
                for (String optText : qDto.getOptions()) {
                    AnswerOption opt = new AnswerOption();
                    opt.setQuestion(question);
                    opt.setText(optText);
                    opt.setIsCorrect(optOrder == qDto.getCorrectIndex());
                    opt.setOrderIndex(optOrder++);
                    allOptions.add(opt);
                }

                // Изображения вопроса
                if (qDto.getImages() != null) {
                    int imgOrder = 0;
                    for (String imgDesc : qDto.getImages()) {
                        QuestionImage qi = new QuestionImage();
                        qi.setQuestion(question);
                        qi.setDescription(imgDesc);
                        qi.setOrderIndex(imgOrder++);
                        if (sortedImages != null && imageIndex < sortedImages.size()) {
                            Map.Entry<String, byte[]> imgEntry = sortedImages.get(imageIndex);
                            String savedPath = saveImageFile(imgEntry.getValue(),
                                    topic.getSection().getCourse().getId(), topic.getId(), imgEntry.getKey());
                            qi.setFilePath(savedPath);
                            imageIndex++;
                        } else {
                            qi.setFilePath("");
                        }
                        allQuestionImages.add(qi);
                    }
                }
            }
        }

        // Batch сохранение вопросов-двойников и их вариантов ответов
        if (!twinQuestions.isEmpty()) {
            twinQuestions = questionRepository.saveAll(twinQuestions);
            for (int tIdx = 0; tIdx < twinQuestions.size(); tIdx++) {
                Question savedTwin = twinQuestions.get(tIdx);
                QuestionTwinImportDto tDto = twinDtos.get(tIdx);
                int optOrder = 0;
                for (String optText : tDto.getOptions()) {
                    AnswerOption opt = new AnswerOption();
                    opt.setQuestion(savedTwin);
                    opt.setText(optText);
                    opt.setIsCorrect(optOrder == tDto.getCorrectIndex());
                    opt.setOrderIndex(optOrder++);
                    allOptions.add(opt);
                }
            }
        }

        // Batch сохранение вариантов ответов и изображений вопросов
        if (!allOptions.isEmpty()) {
            answerOptionRepository.saveAll(allOptions);
        }
        if (!allQuestionImages.isEmpty()) {
            questionImageRepository.saveAll(allQuestionImages);
        }
    }

    // ================== Сохранение изображения на диск ==================

    private String saveImageFile(byte[] data, Long courseId, Long topicId, String originalFileName) {
        try {
            // Генерируем уникальное имя, чтобы избежать коллизий
            String ext = originalFileName.contains(".")
                    ? originalFileName.substring(originalFileName.lastIndexOf('.'))
                    : "";
            String fileName = UUID.randomUUID() + ext;
            String subPath = courseId + "/" + topicId;
            return imageStorageService.saveImage(subPath, fileName, data).toAbsolutePath().toString();
        } catch (Exception e) {
            log.error("Failed to save image for course {} topic {}", courseId, topicId, e);
            return "";
        }
    }

    // ================== Сбор списка ожидающих изображений ==================

    public List<PendingImage> collectCourseImages(Long courseId) {
        List<PendingImage> result = new ArrayList<>();
        for (Section section : sectionRepository.findByCourseIdOrderByOrderIndexAsc(courseId)) {
            for (Topic topic : topicRepository.findBySectionIdOrderByOrderIndexAsc(section.getId())) {
                for (Block block : blockRepository.findByTopicIdOrderByOrderIndexAsc(topic.getId())) {
                    for (BlockImage img : blockImageRepository.findByBlockIdOrderByOrderIndexAsc(block.getId())) {
                        if (img.getFilePath() == null || img.getFilePath().isEmpty()) {
                            result.add(new PendingImage(ENTITY_BLOCK, img.getId(), img.getDescription()));
                        }
                    }
                    for (Question question : questionRepository.findByBlockIdOrderByOrderIndexAsc(block.getId())) {
                        for (QuestionImage img : questionImageRepository.findByQuestionIdOrderByOrderIndexAsc(question.getId())) {
                            if (img.getFilePath() == null || img.getFilePath().isEmpty()) {
                                result.add(new PendingImage(ENTITY_QUESTION, img.getId(), img.getDescription()));
                            }
                        }
                    }
                }
            }
        }
        return result;
    }

    // ================== Удаление курса ==================

    /**
     * Удаляет курс и весь связанный прогресс пользователей.
     * Метод транзакционный — либо всё удаляется, либо ничего.
     *
     * <p>Вынесен из {@code AdminCourseHandler} в сервисный слой, чтобы
     * {@code @Transactional} работал через Spring AOP, а не через {@code new}.</p>
     */
    @Transactional
    public void deleteCourse(Long courseId) {
        List<Section> sections = sectionRepository.findByCourseIdOrderByOrderIndexAsc(courseId);
        List<Long> sectionIds = sections.stream().map(Section::getId).toList();
        if (!sectionIds.isEmpty()) {
            List<Long> topicIds = topicRepository.findBySectionIds(sectionIds).stream().map(Topic::getId).toList();
            if (!topicIds.isEmpty()) {
                userTestResultRepository.deleteByTestTypeAndTestIdIn(TEST_TYPE_TOPIC, topicIds);
            }
            userTestResultRepository.deleteByTestTypeAndTestIdIn(TEST_TYPE_SECTION, sectionIds);
        }
        userTestResultRepository.deleteByTestTypeAndTestId(TEST_TYPE_COURSE, courseId);
        userMistakeRepository.deleteByCourseId(courseId);
        userStudyTimeRepository.deleteByCourseId(courseId);
        userProgressRepository.deleteByCourseId(courseId);
        courseRepository.deleteById(courseId);
    }

    // ================== Обновление названия/описания курса и раздела ==================

    @Transactional
    public Course updateCourseNameDesc(Long courseId, String title, String description) {
        return updateCourseSettings(courseId, title, description, null);
    }

    @Transactional
    public Course updateCourseSettings(Long courseId, String title, String description, Boolean strictMode) {
        return updateCourseSettings(courseId, title, description, strictMode, null);
    }

    @Transactional
    public Course updateCourseSettings(
            Long courseId,
            String title,
            String description,
            Boolean strictMode,
            Integer testQuestionsPerBlock
    ) {
        Course course = courseRepository.findById(courseId)
                .orElseThrow(() -> new RuntimeException("Course not found"));
        if (title != null && !title.isEmpty()) course.setTitle(title);
        if (description != null) course.setDescription(description);
        if (strictMode != null) course.setStrictMode(strictMode);
        if (testQuestionsPerBlock != null) {
            course.setTestQuestionsPerBlock(Math.max(1, Math.min(testQuestionsPerBlock, 20)));
        }
        return courseRepository.save(course);
    }

    @Transactional
    public Section updateSectionNameDesc(Long sectionId, String title, String description) {
        Section section = sectionRepository.findById(sectionId)
                .orElseThrow(() -> new RuntimeException("Section not found"));
        if (title != null && !title.isEmpty()) section.setTitle(title);
        if (description != null) section.setDescription(description);
        return sectionRepository.save(section);
    }

    // ================== Валидации ==================

    private void validateCourseImportDto(CourseImportDto dto) {
        List<String> errors = new ArrayList<>();
        if (dto == null) {
            throw new InvalidJsonException("Ошибки в JSON:\nПустой объект курса");
        }
        if (dto.getTitle() == null || dto.getTitle().trim().isEmpty())
            errors.add("Название курса не может быть пустым");
        if (dto.getDescription() == null || dto.getDescription().trim().isEmpty())
            errors.add("Описание курса не может быть пустым");
        if (dto.getSections() == null || dto.getSections().isEmpty()) {
            errors.add("Курс должен содержать хотя бы один раздел");
        } else {
            for (int s = 0; s < dto.getSections().size(); s++) {
                validateSectionTree("Раздел " + (s + 1), dto.getSections().get(s), errors);
            }
        }
        if (!errors.isEmpty())
            throw new InvalidJsonException("Ошибки в JSON:\n" + String.join("\n", errors));
    }

    private void validateCourseStructureDto(CourseStructureImportDto dto, boolean allowEmptyTopics) {
        List<String> errors = new ArrayList<>();
        if (dto == null) {
            throw new InvalidJsonException("Ошибки в JSON структуры:\nПустой объект курса");
        }
        if (dto.getTitle() == null || dto.getTitle().trim().isEmpty())
            errors.add("Название курса не может быть пустым");
        if (dto.getSections() != null) {
            for (int i = 0; i < dto.getSections().size(); i++) {
                SectionStructureImportDto sec = dto.getSections().get(i);
                if (sec.getTitle() == null || sec.getTitle().trim().isEmpty())
                    errors.add("Раздел " + (i + 1) + ": название не может быть пустым");
                List<TopicStructureImportDto> topics = sec.getTopics();
                if (topics == null || topics.isEmpty()) {
                    if (!allowEmptyTopics) {
                        errors.add("Раздел " + (i + 1) + ": должен содержать хотя бы одну тему");
                    }
                } else {
                    for (int j = 0; j < topics.size(); j++) {
                        TopicStructureImportDto topic = topics.get(j);
                        if (topic.getTitle() == null || topic.getTitle().trim().isEmpty())
                            errors.add("Раздел " + (i + 1) + ", тема " + (j + 1) + ": название не может быть пустым");
                    }
                }
            }
        } else {
            errors.add("Структура курса должна содержать список разделов");
        }
        if (!errors.isEmpty())
            throw new InvalidJsonException("Ошибки в JSON структуры:\n" + String.join("\n", errors));
    }

    private void validateSectionImportDto(SectionImportDto dto) {
        List<String> errors = new ArrayList<>();
        if (dto == null) {
            throw new InvalidJsonException("Ошибки в JSON раздела:\nПустой объект раздела");
        }
        validateSectionTree("Раздел", dto, errors);
        if (!errors.isEmpty())
            throw new InvalidJsonException("Ошибки в JSON раздела:\n" + String.join("\n", errors));
    }

    private void validateTopicImportDto(TopicImportDto dto) {
        List<String> errors = new ArrayList<>();
        if (dto == null) {
            throw new InvalidJsonException("Ошибки в JSON темы:\nПустой объект темы");
        }
        validateTopicTree("Тема", dto, errors);
        if (!errors.isEmpty())
            throw new InvalidJsonException("Ошибки в JSON темы:\n" + String.join("\n", errors));
    }

    private void validateSectionTree(String prefix, SectionImportDto sec, List<String> errors) {
        if (sec == null) {
            errors.add(prefix + ": пустой раздел");
            return;
        }
        if (sec.getTitle() == null || sec.getTitle().trim().isEmpty())
            errors.add(prefix + ": название раздела не может быть пустым");
        if (sec.getTopics() != null && !sec.getTopics().isEmpty()) {
            for (int t = 0; t < sec.getTopics().size(); t++) {
                validateTopicTree(prefix + ", тема " + (t + 1), sec.getTopics().get(t), errors);
            }
        }
    }

    private void validateTopicTree(String prefix, TopicImportDto topic, List<String> errors) {
        if (topic == null) {
            errors.add(prefix + ": пустая тема");
            return;
        }
        if (topic.getTitle() == null || topic.getTitle().trim().isEmpty())
            errors.add(prefix + ": название темы не может быть пустым");
        if (topic.getBlocks() == null || topic.getBlocks().isEmpty()) {
            errors.add(prefix + ": тема должна содержать хотя бы один блок");
            return;
        }
        for (int b = 0; b < topic.getBlocks().size(); b++) {
            validateBlockTree(prefix + ", блок " + (b + 1), topic.getBlocks().get(b), errors);
        }
    }

    private void validateBlockTree(String prefix, BlockImportDto block, List<String> errors) {
        if (block == null) {
            errors.add(prefix + ": пустой блок");
            return;
        }
        if (block.getText() == null || block.getText().trim().isEmpty())
            errors.add(prefix + ": текст блока не может быть пустым");
        if (block.getQuestions() == null) return;
        for (int q = 0; q < block.getQuestions().size(); q++) {
            QuestionImportDto question = block.getQuestions().get(q);
            String qPrefix = prefix + ", вопрос " + (q + 1);
            if (question == null) {
                errors.add(qPrefix + ": пустой вопрос");
                continue;
            }
            if (question.getText() == null || question.getText().trim().isEmpty())
                errors.add(qPrefix + ": текст вопроса не может быть пустым");
            if (question.getOptions() == null || question.getOptions().size() < 2) {
                errors.add(qPrefix + ": должно быть не менее 2 вариантов ответа");
            } else {
                for (int o = 0; o < question.getOptions().size(); o++) {
                    String opt = question.getOptions().get(o);
                    if (opt == null || opt.trim().isEmpty()) {
                        errors.add(qPrefix + ", вариант " + (o + 1) + ": текст варианта не может быть пустым");
                    }
                }
                if (question.getCorrectIndex() < 0 || question.getCorrectIndex() >= question.getOptions().size()) {
                    errors.add(qPrefix + ": correctIndex (" + question.getCorrectIndex()
                            + ") вне допустимого диапазона [0.." + (question.getOptions().size() - 1) + "]");
                }
            }
            if (question.getTwin() != null) {
                QuestionTwinImportDto twin = question.getTwin();
                String tPrefix = qPrefix + ", вопрос-двойник (twin)";
                if (twin.getText() == null || twin.getText().trim().isEmpty()) {
                    errors.add(tPrefix + ": текст вопроса не может быть пустым");
                }
                if (twin.getOptions() == null || twin.getOptions().size() < 2) {
                    errors.add(tPrefix + ": должно быть не менее 2 вариантов ответа");
                } else {
                    for (int to = 0; to < twin.getOptions().size(); to++) {
                        String toOpt = twin.getOptions().get(to);
                        if (toOpt == null || toOpt.trim().isEmpty()) {
                            errors.add(tPrefix + ", вариант " + (to + 1) + ": текст варианта не может быть пустым");
                        }
                    }
                    if (twin.getCorrectIndex() < 0 || twin.getCorrectIndex() >= twin.getOptions().size()) {
                        errors.add(tPrefix + ": correctIndex (" + twin.getCorrectIndex()
                                + ") вне допустимого диапазона [0.." + (twin.getOptions().size() - 1) + "]");
                    }
                }
            }
        }
    }

    // CourseImportService.java
    @Transactional
    public Course createCourseOnly(CourseStructureImportDto dto) {
        validateCourseStructureDto(dto, true); // валидация структуры (для ZIP темы приходят отдельными файлами)
        Course course = new Course();
        course.setTitle(dto.getTitle());
        course.setDescription(dto.getDescription());
        return courseRepository.save(course);
    }

    static int compareNatural(String a, String b) {
        int i = 0, j = 0;
        int lenA = a.length(), lenB = b.length();
        while (i < lenA && j < lenB) {
            char ca = a.charAt(i);
            char cb = b.charAt(j);
            if (Character.isDigit(ca) && Character.isDigit(cb)) {
                while (i < lenA && a.charAt(i) == '0') i++;
                while (j < lenB && b.charAt(j) == '0') j++;
                int startA = i, startB = j;
                while (i < lenA && Character.isDigit(a.charAt(i))) i++;
                while (j < lenB && Character.isDigit(b.charAt(j))) j++;
                int numLenA = i - startA;
                int numLenB = j - startB;
                if (numLenA != numLenB) return Integer.compare(numLenA, numLenB);
                for (int k = 0; k < numLenA; k++) {
                    if (a.charAt(startA + k) != b.charAt(startB + k)) {
                        return Character.compare(a.charAt(startA + k), b.charAt(startB + k));
                    }
                }
            } else {
                if (ca != cb) return Character.compare(ca, cb);
                i++;
                j++;
            }
        }
        return Integer.compare(lenA - i, lenB - j);
    }
}