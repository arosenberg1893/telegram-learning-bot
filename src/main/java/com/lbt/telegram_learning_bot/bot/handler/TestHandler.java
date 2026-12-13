package com.lbt.telegram_learning_bot.bot.handler;

import com.lbt.telegram_learning_bot.bot.BotState;
import com.lbt.telegram_learning_bot.bot.UserContext;
import com.lbt.telegram_learning_bot.entity.AnswerOption;
import com.lbt.telegram_learning_bot.entity.Question;
import com.lbt.telegram_learning_bot.entity.UserSettings;
import com.lbt.telegram_learning_bot.platform.BotButton;
import com.lbt.telegram_learning_bot.platform.BotKeyboard;
import com.lbt.telegram_learning_bot.platform.MessageSender;
import com.lbt.telegram_learning_bot.repository.*;
import com.lbt.telegram_learning_bot.service.MaintenanceModeService;
import com.lbt.telegram_learning_bot.service.NavigationService;
import com.lbt.telegram_learning_bot.service.UserSessionService;
import com.lbt.telegram_learning_bot.service.UserSettingsService;
import lombok.extern.slf4j.Slf4j;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static com.lbt.telegram_learning_bot.util.Constants.*;

@Slf4j
public class TestHandler extends BaseHandler {

    private final QuestionRepository questionRepository;
    private final AnswerOptionRepository answerOptionRepository;
    private final UserProgressRepository userProgressRepository;
    private final UserMistakeRepository userMistakeRepository;
    private final UserTestResultRepository userTestResultRepository;
    private final CourseNavigationHandler courseNavHandler;

    public TestHandler(MessageSender messageSender,
                       UserSessionService sessionService,
                       NavigationService navigationService,
                       QuestionRepository questionRepository,
                       AdminUserRepository adminUserRepository,
                       AnswerOptionRepository answerOptionRepository,
                       UserProgressRepository userProgressRepository,
                       UserMistakeRepository userMistakeRepository,
                       UserTestResultRepository userTestResultRepository,
                       CourseNavigationHandler courseNavHandler,
                       UserSettingsService userSettingsService,
                       MaintenanceModeService maintenanceModeService) {
        super(messageSender, sessionService, navigationService, adminUserRepository, userSettingsService, maintenanceModeService);
        this.questionRepository = questionRepository;
        this.answerOptionRepository = answerOptionRepository;
        this.userProgressRepository = userProgressRepository;
        this.userMistakeRepository = userMistakeRepository;
        this.userTestResultRepository = userTestResultRepository;
        this.courseNavHandler = courseNavHandler;
    }

    // ================== Публичные методы для диспетчера ==================

    public void handleTestTopic(Long userId, Integer messageId, Long topicId) {
        UserContext context = sessionService.getCurrentContext(userId);
        log.debug("handleTestTopic: userId={}, topicId={}", userId, topicId);

        context.setPreviousTopicPage(context.getCurrentPage());
        // Сброс старых тестовых данных
        context.setTestMode(false);
        context.setTestQuestionIds(new ArrayList<>());
        context.setTestType(null);
        context.setCurrentTestQuestionIndex(0);
        context.setCorrectAnswers(0);
        context.setWrongAnswers(0);
        sessionService.updateSessionContext(userId, context);

        List<Question> questions = navigationService.getAllQuestionsForTopic(topicId);
        if (questions.isEmpty()) {
            String text = MSG_TOPIC_NO_QUESTIONS;
            if (messageId != null) {
                editMessage(userId, messageId, text, createBackToMainKeyboard());
            } else {
                sendMessage(userId, text, createBackToMainKeyboard());
            }
            return;
        }

        questions = new ArrayList<>(questions);
        Collections.shuffle(questions);
        initTestContext(context, TEST_TYPE_TOPIC, questions);
        context.setCurrentTopicId(topicId);
        sessionService.updateSession(userId, BotState.QUESTION, context);

        navigationService.getQuestionWithImagesAndOptions(questions.get(0).getId())
                .ifPresent(question -> showTestQuestion(userId, messageId, question));
    }

    public void handleTestSection(Long userId, Integer messageId, Long sectionId) {
        UserContext context = sessionService.getCurrentContext(userId);
        context.setPreviousSectionPage(context.getCurrentPage());
        sessionService.updateSessionContext(userId, context);

        UserSettings settings = userSettingsService.getSettings(userId);
        int questionsPerBlock = settings.getTestQuestionsPerBlock();
        List<Question> questions = navigationService.getRandomQuestionsForSection(sectionId, questionsPerBlock);

        if (questions.isEmpty()) {
            String text = MSG_SECTION_NO_QUESTIONS;
            if (messageId != null) {
                editMessage(userId, messageId, text, createBackToMainKeyboard());
            } else {
                sendMessage(userId, text, createBackToMainKeyboard());
            }
            return;
        }

        questions = new ArrayList<>(questions);
        Collections.shuffle(questions);
        initTestContext(context, TEST_TYPE_SECTION, questions);
        context.setCurrentSectionId(sectionId);
        sessionService.updateSession(userId, BotState.QUESTION, context);

        navigationService.getQuestionWithImagesAndOptions(questions.get(0).getId())
                .ifPresent(question -> showTestQuestion(userId, messageId, question));
    }

    public void handleTestCourse(Long userId, Integer messageId, Long courseId) {
        UserContext context = sessionService.getCurrentContext(userId);
        context.setPreviousCoursesPage(context.getCurrentPage());
        sessionService.updateSessionContext(userId, context);

        UserSettings settings = userSettingsService.getSettings(userId);
        int questionsPerTopic = settings.getTestQuestionsPerBlock();
        List<Question> questions = navigationService.getRandomQuestionsForCourse(courseId, questionsPerTopic);

        if (questions.isEmpty()) {
            String text = MSG_COURSE_NO_QUESTIONS;
            if (messageId != null) {
                editMessage(userId, messageId, text, createBackToMainKeyboard());
            } else {
                sendMessage(userId, text, createBackToMainKeyboard());
            }
            return;
        }

        questions = new ArrayList<>(questions);
        Collections.shuffle(questions);
        initTestContext(context, TEST_TYPE_COURSE, questions);
        context.setCurrentCourseId(courseId);
        context.setPreviousMenuState(sessionService.getCurrentState(userId).name());
        sessionService.updateSession(userId, BotState.QUESTION, context);

        navigationService.getQuestionWithImagesAndOptions(questions.get(0).getId())
                .ifPresent(question -> showTestQuestion(userId, messageId, question));
    }

    public void handleMyMistakes(Long userId, Integer messageId) {
        List<Question> questions = navigationService.getMistakeQuestions(userId);
        if (questions.isEmpty()) {
            String text = MSG_NO_MISTAKES;
            if (messageId != null) {
                editMessage(userId, messageId, text, createBackToMainKeyboard());
            } else {
                sendMessage(userId, text, createBackToMainKeyboard());
            }
            return;
        }

        Collections.shuffle(questions);
        UserContext context = sessionService.getCurrentContext(userId);
        initTestContext(context, TEST_TYPE_MISTAKE, questions);
        sessionService.updateSession(userId, BotState.QUESTION, context);

        navigationService.getQuestionWithImagesAndOptions(questions.get(0).getId())
                .ifPresent(question -> showTestQuestion(userId, messageId, question));
    }

    private void initTestContext(UserContext context, String testType, List<Question> questions) {
        context.setTestMode(true);
        context.setTestType(testType);
        context.setTestQuestionIds(questions.stream().map(Question::getId).toList());
        context.setCurrentTestQuestionIndex(0);
        context.setCorrectAnswers(0);
        context.setWrongAnswers(0);
        log.debug("initTestContext: testType={}, questions.size={}", testType, questions.size());
    }

    private void updateAfterAnswer(Long userId, Long questionId, boolean correct, UserContext context) {
        boolean isLearning = !context.isTestMode() || TEST_TYPE_MISTAKE.equals(context.getTestType());
        navigationService.saveAnswerProgress(userId, questionId, correct, isLearning);

        if (correct) {
            navigationService.clearMistake(userId, questionId);
            context.setCorrectAnswers(context.getCorrectAnswers() + 1);
        } else {
            navigationService.recordMistake(userId, questionId);
            context.setWrongAnswers(context.getWrongAnswers() + 1);
        }
        sessionService.updateSessionContext(userId, context);
    }

    private boolean isLastInCurrentMode(UserContext context) {
        if (context.isTestMode()) {
            List<Long> questionIds = context.getTestQuestionIds();
            int currentIdx = context.getCurrentTestQuestionIndex();
            return currentIdx == questionIds.size() - 1;
        } else {
            List<Long> blockIds = context.getCurrentTopicBlockIds();
            if (blockIds == null || blockIds.isEmpty()) {
                log.warn("isLastInCurrentMode: currentTopicBlockIds is empty in non-test mode, treating as last");
                return true;
            }
            Long currentBlockId = blockIds.get(context.getCurrentBlockIndex());
            List<Question> blockQuestions = navigationService.getQuestionsForBlock(currentBlockId);
            int currentQIdx = context.getCurrentBlockQuestionIndex();
            return currentQIdx == blockQuestions.size() - 1;
        }
    }

    public void handleAnswer(Long userId, Integer messageId, Long questionId, Long answerOptionId) {
        UserContext context = sessionService.getCurrentContext(userId);
        log.debug("handleAnswer: userId={}, testMode={}, questionId={}, answerOptionId={}, currentIndex={}, total={}",
                userId, context.isTestMode(), questionId, answerOptionId,
                context.getCurrentTestQuestionIndex(), context.getTestQuestionIds().size());

        // Защита от повреждённого контекста (например, после слияния аккаунтов)
        if (context.isTestMode() && context.getTestQuestionIds().isEmpty()) {
            log.warn("handleAnswer: testMode=true but testQuestionIds empty for user {}", userId);
            sendStaleContextMessage(userId, messageId);
            return;
        }
        if (!context.isTestMode() && (context.getCurrentTopicBlockIds() == null || context.getCurrentTopicBlockIds().isEmpty())) {
            log.warn("handleAnswer: testMode=false but currentTopicBlockIds empty for user {}", userId);
            sendStaleContextMessage(userId, messageId);
            return;
        }

        AnswerOption selected = processAnswerSelection(questionId, answerOptionId);
        if (selected == null) {
            sendErrorMessage(userId, messageId);
            return;
        }

        boolean correct = Boolean.TRUE.equals(selected.getIsCorrect());
        updateAfterAnswer(userId, questionId, correct, context);
        boolean isLast = isLastInCurrentMode(context);

        if (context.isTestMode()) {
            if (correct) {
                if (isLast) {
                    showTestSummary(userId, messageId);
                } else {
                    handleNextQuestion(userId, messageId);
                }
            } else {
                String resultText = buildResultText(userId, context, correct, isLast);
                BotKeyboard keyboard = buildResultKeyboardAfterWrongBot(context, isLast);
                sendOrEditResult(userId, messageId, resultText, keyboard);
            }
        } else {
            String resultText = buildResultText(userId, context, correct, isLast);
            BotKeyboard keyboard = buildResultKeyboardBot(context, isLast);
            sendOrEditResult(userId, messageId, resultText, keyboard);
        }

        if (context.getCurrentTopicId() != null && !context.isTestMode()) {
            navigationService.recordStudyAction(userId, context.getCurrentTopicId());
        }
    }

    /**
     * Строит текст результата после ответа пользователя.
     *
     * <p>Логика упрощена: итоговый экран теста (correct + isLast в testMode)
     * обрабатывается до вызова этого метода в {@link #handleAnswer},
     * поэтому здесь такой случай не нужен.</p>
     */
    private String buildResultText(Long userId, UserContext context, boolean correct, boolean isLast) {
        UserSettings settings = userSettingsService.getSettings(userId);
        String base = correct ? MSG_CORRECT : MSG_WRONG;

        // В режиме теста при последнем вопросе и правильном ответе — итоговый экран
        // обрабатывается в showTestSummary(), сюда не попадём.
        // Для остальных случаев: показываем объяснение, если:
        //   - неверный ответ (в любом режиме)
        //   - режим изучения (всегда показываем объяснение)
        boolean showExplanation = !correct || (Boolean.TRUE.equals(settings.getShowExplanations()) && !context.isTestMode());

        if (showExplanation) {
            String explanation = getExplanationForCurrentQuestion(context);
            if (explanation != null && !explanation.isBlank()) {
                return base + "\n\nПояснение: " + explanation;
            }
        }
        return base;
    }

    private void showTestSummary(Long userId, Integer messageId) {
        UserContext context = sessionService.getCurrentContext(userId);
        saveTestResultIfNeeded(userId, context);
        String stats = String.format(FORMAT_TEST_COMPLETED,
                context.getCorrectAnswers(), context.getWrongAnswers(),
                context.getCorrectAnswers() + context.getWrongAnswers());
        String backCallbackData = getBackCallbackData(context);
        BotKeyboard keyboard = new BotKeyboard().addRow(BotButton.callback(BUTTON_COMPLETE, backCallbackData));
        sendOrEditResult(userId, messageId, stats, keyboard);
    }

    private BotKeyboard buildResultKeyboardBot(UserContext context, boolean isLast) {
        if (context.isTestMode()) {
            if (isLast) {
                return new BotKeyboard().addRow(BotButton.callback(BUTTON_COMPLETE, getBackCallbackData(context)));
            } else {
                return new BotKeyboard().addRow(BotButton.callback(BUTTON_NEXT, CALLBACK_NEXT_QUESTION));
            }
        } else {
            if (isLast) {
                return new BotKeyboard()
                        .addRow(BotButton.callback(BUTTON_NEXT, CALLBACK_NEXT_BLOCK))
                        .addRow(BotButton.callback(BUTTON_BACK_TO_TEXT, CALLBACK_BACK_TO_BLOCK_TEXT))
                        .addRow(BotButton.callback(BUTTON_EXIT_TOPIC, CALLBACK_BACK_TO_TOPICS));
            } else {
                return new BotKeyboard()
                        .addRow(BotButton.callback(BUTTON_NEXT, CALLBACK_NEXT_QUESTION))
                        .addRow(BotButton.callback(BUTTON_BACK_TO_TEXT, CALLBACK_PREV_QUESTION))
                        .addRow(BotButton.callback(BUTTON_EXIT_TOPIC, CALLBACK_BACK_TO_TOPICS));
            }
        }
    }

    private String getBackCallbackData(UserContext context) {
        String testType = context.getTestType();
        if (TEST_TYPE_MISTAKE.equals(testType)) {
            return CALLBACK_MAIN_MENU;
        } else if (TEST_TYPE_SECTION.equals(testType)) {
            return CALLBACK_BACK_TO_SECTIONS;
        } else if (TEST_TYPE_COURSE.equals(testType)) {
            return CALLBACK_BACK_TO_COURSES;
        } else {
            return CALLBACK_BACK_TO_TOPICS;
        }
    }

    private void sendOrEditResult(Long userId, Integer messageId, String text, BotKeyboard keyboard) {
        if (messageId != null) {
            editMessage(userId, messageId, text, keyboard);
        } else {
            sendMessage(userId, text, keyboard);
        }
    }

    private void sendErrorMessage(Long userId, Integer messageId) {
        if (messageId != null) {
            editMessage(userId, messageId, MSG_WRONG_OPTION, createBackToMainKeyboard());
        } else {
            sendMessage(userId, MSG_WRONG_OPTION, createBackToMainKeyboard());
        }
    }

    private void sendStaleContextMessage(Long userId, Integer messageId) {
        String text = "⚠️ Сессия устарела (возможно, был сброс после связывания аккаунтов). Пожалуйста, вернитесь к теме и начните тест заново.";
        if (messageId != null) {
            editMessage(userId, messageId, text, createBackToMainKeyboard());
        } else {
            sendMessage(userId, text, createBackToMainKeyboard());
        }
    }

    private String getExplanationForCurrentQuestion(UserContext context) {
        Long questionId = getCurrentQuestionId(context);
        if (questionId == null) return "";
        return navigationService.getQuestion(questionId)
                .map(Question::getExplanation)
                .orElse("");
    }

    private Long getCurrentQuestionId(UserContext context) {
        if (context.isTestMode()) {
            List<Long> ids = context.getTestQuestionIds();
            int idx = context.getCurrentTestQuestionIndex();
            return (ids != null && idx >= 0 && idx < ids.size()) ? ids.get(idx) : null;
        } else {
            List<Long> ids = context.getCurrentBlockQuestionIds();
            int idx = context.getCurrentBlockQuestionIndex();
            return (ids != null && idx >= 0 && idx < ids.size()) ? ids.get(idx) : null;
        }
    }

    private AnswerOption processAnswerSelection(Long questionId, Long answerOptionId) {
        List<AnswerOption> options = navigationService.getAnswerOptionsForQuestion(questionId);
        return options.stream()
                .filter(opt -> opt.getId().equals(answerOptionId))
                .findFirst()
                .orElse(null);
    }

    private BotKeyboard buildResultKeyboardAfterWrongBot(UserContext context, boolean isLast) {
        return new BotKeyboard().addRow(BotButton.callback(BUTTON_NEXT, CALLBACK_NEXT_QUESTION));
    }

    private void saveTestResultIfNeeded(Long userId, UserContext context) {
        Long testId = null;
        String testType = context.getTestType();
        if (TEST_TYPE_TOPIC.equals(testType)) {
            testId = context.getCurrentTopicId();
        } else if (TEST_TYPE_SECTION.equals(testType)) {
            testId = context.getCurrentSectionId();
        } else if (TEST_TYPE_COURSE.equals(testType)) {
            testId = context.getCurrentCourseId();
        }
        if (testId != null && !TEST_TYPE_MISTAKE.equals(testType)) {
            navigationService.saveTestResult(userId, testType, testId,
                    context.getCorrectAnswers(), context.getWrongAnswers());
        }
    }

    public void handleNextQuestion(Long userId, Integer messageId) {
        UserContext context = sessionService.getCurrentContext(userId);
        if (context.isTestMode()) {
            List<Long> questionIds = context.getTestQuestionIds();
            if (questionIds == null || questionIds.isEmpty()) {
                sendStaleContextMessage(userId, messageId);
                return;
            }
            int currentIdx = context.getCurrentTestQuestionIndex();
            if (currentIdx + 1 < questionIds.size()) {
                context.setCurrentTestQuestionIndex(currentIdx + 1);
                sessionService.updateSessionContext(userId, context);
                navigationService.getQuestionWithImagesAndOptions(questionIds.get(currentIdx + 1))
                        .ifPresent(question -> showTestQuestion(userId, messageId, question));
            } else {
                showTestSummary(userId, messageId);
            }
        } else {
            List<Long> blockIds = context.getCurrentTopicBlockIds();
            int blockIdx = context.getCurrentBlockIndex();
            if (blockIds == null || blockIds.isEmpty() || blockIdx < 0 || blockIdx >= blockIds.size()) {
                sendStaleContextMessage(userId, messageId);
                return;
            }
            Long currentBlockId = blockIds.get(blockIdx);
            List<Question> questions = navigationService.getQuestionsForBlock(currentBlockId);
            if (context.getCurrentBlockQuestionIndex() == -1) {
                if (!questions.isEmpty()) {
                    context.setCurrentBlockQuestionIndex(0);
                    sessionService.updateSessionContext(userId, context);
                    navigationService.getQuestionWithImagesAndOptions(questions.get(0).getId())
                            .ifPresent(question -> showTestQuestion(userId, messageId, question));
                } else {
                    courseNavHandler.handleNextBlock(userId, messageId);
                }
            } else {
                int nextIdx = context.getCurrentBlockQuestionIndex() + 1;
                if (nextIdx < questions.size()) {
                    context.setCurrentBlockQuestionIndex(nextIdx);
                    sessionService.updateSessionContext(userId, context);
                    navigationService.getQuestionWithImagesAndOptions(questions.get(nextIdx).getId())
                            .ifPresent(question -> showTestQuestion(userId, messageId, question));
                } else {
                    courseNavHandler.handleNextBlock(userId, messageId);
                }
            }
        }
    }

    public void handlePrevQuestion(Long userId, Integer messageId) {
        UserContext context = sessionService.getCurrentContext(userId);
        if (context.isTestMode()) {
            List<Long> questionIds = context.getTestQuestionIds();
            if (questionIds == null || questionIds.isEmpty()) {
                sendStaleContextMessage(userId, messageId);
                return;
            }
            int currentIdx = context.getCurrentTestQuestionIndex();
            if (currentIdx - 1 >= 0 && currentIdx - 1 < questionIds.size()) {
                context.setCurrentTestQuestionIndex(currentIdx - 1);
                sessionService.updateSessionContext(userId, context);
                navigationService.getQuestionWithImagesAndOptions(questionIds.get(currentIdx - 1))
                        .ifPresent(question -> showTestQuestion(userId, messageId, question));
            } else {
                String testType = context.getTestType();
                int pageSize = userSettingsService.getSettings(userId).getPageSize();
                if (TEST_TYPE_SECTION.equals(testType)) {
                    courseNavHandler.handleBackToSections(userId, messageId, pageSize);
                } else if (TEST_TYPE_COURSE.equals(testType)) {
                    courseNavHandler.handleBackToCourses(userId, messageId, pageSize);
                } else {
                    courseNavHandler.handleBackToTopics(userId, messageId, pageSize);
                }
            }
        } else {
            List<Long> blockIds = context.getCurrentTopicBlockIds();
            int blockIdx = context.getCurrentBlockIndex();
            if (blockIds == null || blockIds.isEmpty() || blockIdx < 0 || blockIdx >= blockIds.size()) {
                sendStaleContextMessage(userId, messageId);
                return;
            }
            Long currentBlockId = blockIds.get(blockIdx);
            List<Question> questions = navigationService.getQuestionsForBlock(currentBlockId);
            if (context.getCurrentBlockQuestionIndex() == -1) {
                courseNavHandler.handlePrevBlock(userId, messageId);
            } else {
                int prevIdx = context.getCurrentBlockQuestionIndex() - 1;
                if (prevIdx >= 0 && prevIdx < questions.size()) {
                    context.setCurrentBlockQuestionIndex(prevIdx);
                    sessionService.updateSessionContext(userId, context);
                    navigationService.getQuestionWithImagesAndOptions(questions.get(prevIdx).getId())
                            .ifPresent(question -> showTestQuestion(userId, messageId, question));
                } else {
                    context.setCurrentBlockQuestionIndex(-1);
                    sessionService.updateSessionContext(userId, context);
                    courseNavHandler.showBlockContent(userId, messageId, currentBlockId);
                }
            }
        }
    }

    public void handleBackToBlockText(Long userId, Integer messageId) {
        UserContext context = sessionService.getCurrentContext(userId);
        List<Long> blockIds = context.getCurrentTopicBlockIds();
        int blockIdx = context.getCurrentBlockIndex();
        if (blockIds == null || blockIds.isEmpty() || blockIdx < 0 || blockIdx >= blockIds.size()) {
            sendStaleContextMessage(userId, messageId);
            return;
        }
        Long currentBlockId = blockIds.get(blockIdx);
        context.setCurrentBlockQuestionIndex(-1);
        sessionService.updateSessionContext(userId, context);
        courseNavHandler.showBlockContent(userId, messageId, currentBlockId);
    }

    // ================== Внутренние методы ==================

    private void showTestQuestion(Long userId, Integer messageId, Question question) {
        UserContext context = sessionService.getCurrentContext(userId);
        String backCallbackData;
        int currentNumber;
        int totalQuestions;

        if (context.isTestMode()) {
            currentNumber = context.getCurrentTestQuestionIndex() + 1;
            totalQuestions = context.getTestQuestionIds().size();
            backCallbackData = (currentNumber == 1) ? getBackCallbackData(context) : CALLBACK_PREV_QUESTION;
        } else {
            currentNumber = context.getCurrentBlockQuestionIndex() + 1;
            totalQuestions = context.getCurrentBlockQuestionIds().size();
            backCallbackData = CALLBACK_PREV_QUESTION;
        }

        sendMediaGroup(userId, question.getImages());

        String text = String.format(FORMAT_QUESTION, currentNumber, totalQuestions, question.getText());
        UserSettings settings = userSettingsService.getSettings(userId);
        List<AnswerOption> options = new ArrayList<>(navigationService.getAnswerOptionsForQuestion(question.getId()));
        if (settings.getShuffleOptions()) {
            Collections.shuffle(options);
        }
        BotKeyboard keyboard = buildAnswerOptionsKeyboardBot(options, question.getId(), backCallbackData);

        if (messageId != null) {
            editMessage(userId, messageId, text, keyboard);
        } else {
            sendMessage(userId, text, keyboard);
        }
    }

    private BotKeyboard buildAnswerOptionsKeyboardBot(List<AnswerOption> options, Long questionId, String backCallbackData) {
        BotKeyboard keyboard = new BotKeyboard();
        for (AnswerOption opt : options) {
            keyboard.addRow(BotButton.callback(opt.getText(), "answer:" + questionId + ":" + opt.getId()));
        }
        keyboard.addRow(BotButton.callback(BUTTON_BACK, backCallbackData));
        return keyboard;
    }
}