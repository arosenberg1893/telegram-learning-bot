package com.lbt.telegram_learning_bot.web.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class WebDtos {
    private WebDtos() {}

    public record AuthStatusResponse(
            boolean authenticated,
            Long userId,
            String name,
            boolean admin,
            boolean bootstrapRequired,
            boolean testingMode,
            boolean testingPasswordRequired,
            boolean maintenanceMode,
            List<String> platforms,
            String googleClientId,
            String telegramBotUsername
    ) {}

    public record CodeLoginRequest(String code) {}
    public record PasswordRequest(String password) {}
    public record StudentLoginRequest(String name) {}
    public record GoogleLoginRequest(String credential, String email, String name) {}
    public record TelegramLoginRequest(Long id, String first_name, String username, String auth_date, String hash) {}
    public record RequestEmailCodeRequest(String email) {}
    public record VerifyEmailCodeRequest(String email, String code) {}
    public record TestLoginRequest(String role, String password) {}

    public record CourseSummaryDto(
            Long id,
            String title,
            String description,
            int sectionCount,
            long questionCount,
            long answeredCount,
            long correctCount,
            boolean strictMode,
            boolean withDistinction,
            String status,
            String testStatus,
            String lastAccessed,
            int testQuestionsPerBlock
    ) {
        public CourseSummaryDto(
                Long id,
                String title,
                String description,
                int sectionCount,
                long questionCount,
                long answeredCount,
                long correctCount,
                boolean strictMode,
                boolean withDistinction,
                String status,
                String testStatus,
                String lastAccessed
        ) {
            this(id, title, description, sectionCount, questionCount, answeredCount, correctCount, strictMode,
                    withDistinction, status, testStatus, lastAccessed, 2);
        }
    }

    public record SectionSummaryDto(
            Long id,
            Long courseId,
            String title,
            String description,
            int orderIndex,
            int topicCount,
            long questionCount,
            long answeredCount,
            long correctCount,
            String status,
            String testStatus,
            String lastAccessed
    ) {}

    public record TopicSummaryDto(
            Long id,
            Long sectionId,
            String title,
            String description,
            int orderIndex,
            int blockCount,
            int questionCount,
            int answeredCount,
            String status,
            String testStatus
    ) {}

    public record CourseDetailDto(
            Long id,
            String title,
            String description,
            long questionCount,
            long answeredCount,
            long correctCount,
            boolean strictMode,
            boolean withDistinction,
            String status,
            String testStatus,
            String lastAccessed,
            List<SectionSummaryDto> sections,
            int testQuestionsPerBlock
    ) {
        public CourseDetailDto(
                Long id,
                String title,
                String description,
                long questionCount,
                long answeredCount,
                long correctCount,
                boolean strictMode,
                boolean withDistinction,
                String status,
                String testStatus,
                String lastAccessed,
                List<SectionSummaryDto> sections
        ) {
            this(id, title, description, questionCount, answeredCount, correctCount, strictMode,
                    withDistinction, status, testStatus, lastAccessed, sections, 2);
        }
    }

    public record SectionDetailDto(
            Long id,
            Long courseId,
            String courseTitle,
            String title,
            String description,
            long questionCount,
            long answeredCount,
            long correctCount,
            boolean strictMode,
            String status,
            String testStatus,
            String lastAccessed,
            List<TopicSummaryDto> topics
    ) {}

    public record ImageDto(
            Long id,
            String entityType,
            String description,
            boolean hasFile,
            String url
    ) {}

    public record AnswerOptionDto(
            Long id,
            String text,
            int orderIndex
    ) {}

    public record QuestionTwinDto(
            Long id,
            Long prototypeQuestionId,
            String text,
            List<AnswerOptionDto> options,
            Long correctOptionId,
            String explanation
    ) {}

    public record QuestionDto(
            Long id,
            Long blockId,
            String blockTitle,
            String topicTitle,
            Long topicId,
            Long sectionId,
            String sectionTitle,
            Integer blockIndex,
            String courseTitle,
            String text,
            List<ImageDto> images,
            List<AnswerOptionDto> options,
            Long prototypeQuestionId,
            QuestionTwinDto twin
    ) {
        public QuestionDto(
                Long id,
                Long blockId,
                String blockTitle,
                String topicTitle,
                Long topicId,
                Long sectionId,
                String sectionTitle,
                Integer blockIndex,
                String courseTitle,
                String text,
                List<ImageDto> images,
                List<AnswerOptionDto> options
        ) {
            this(id, blockId, blockTitle, topicTitle, topicId, sectionId, sectionTitle, blockIndex, courseTitle, text, images, options, null, null);
        }
    }

    public record BlockDto(
            Long id,
            String textContent,
            int orderIndex,
            List<ImageDto> images,
            List<QuestionDto> questions
    ) {}

    public record TopicStudyDto(
            Long id,
            Long sectionId,
            String sectionTitle,
            Long courseId,
            String courseTitle,
            String title,
            String description,
            boolean strictMode,
            long questionCount,
            long answeredCount,
            List<Long> answeredQuestionIds,
            List<Long> correctQuestionIds,
            List<Long> studiedBlockIds,
            String status,
            String testStatus,
            List<BlockDto> blocks
    ) {}

    public record ResumeStudyDto(
            boolean available,
            Long courseId,
            String courseTitle,
            Long sectionId,
            String sectionTitle,
            Long topicId,
            String topicTitle,
            int blockIndex,
            int questionIndex,
            int totalBlocks,
            long answeredCount,
            long questionCount,
            String lastAccessed
    ) {}

    public record AnswerSubmitRequest(
            Long questionId,
            Long optionId,
            boolean learningMode
    ) {}

    public record AnswerSubmitResponse(
            boolean correct,
            Long correctOptionId,
            String explanation
    ) {}

    public record TestCompleteRequest(
            String testType,
            Long testId,
            int correctCount,
            int wrongCount,
            Boolean passed,
            String rollbackType,
            Long rollbackId
    ) {}

    public record TestFollowUpRequest(
            String testType,
            Long testId,
            Long questionId,
            List<Long> excludeQuestionIds
    ) {}

    public record CourseProgressRowDto(
            Long courseId,
            String title,
            int percent,
            long answered,
            long total,
            String status,
            String testStatus,
            boolean withDistinction
    ) {}

    public record StatsDto(
            long totalStartedCourses,
            long completedCourses,
            String hardestCourse,
            long totalStudySeconds,
            long mistakeCount,
            List<CourseProgressRowDto> courses
    ) {}

    public record UserSettingsDto(
            boolean shuffleOptions,
            int pageSize,
            int testQuestionsPerBlock,
            boolean showExplanations,
            boolean includeQuestionsInPdf,
            boolean autoNextOnCorrect,
            boolean autoNextBlock,
            boolean scrollToTopOnBlock
    ) {}

    public record LinkStatusDto(
            List<String> platforms,
            boolean linkedBoth
    ) {}

    public record LinkCodeGeneratedDto(
            String code,
            int expiresMinutes
    ) {}

    public record LinkApplyResponse(
            String result,
            String message,
            String code,
            Long otherUserId
    ) {}

    public record LinkResolveRequest(
            String code,
            String strategy
    ) {}

    public record AdminOverviewDto(
            long coursesCount,
            long sectionsCount,
            long topicsCount,
            long questionsCount,
            long pendingImagesCount,
            boolean maintenanceMode,
            int backupsCount,
            long unreadNotificationsCount
    ) {
        public AdminOverviewDto(
                long coursesCount,
                long sectionsCount,
                long topicsCount,
                long questionsCount,
                long pendingImagesCount,
                boolean maintenanceMode,
                int backupsCount
        ) {
            this(coursesCount, sectionsCount, topicsCount, questionsCount, pendingImagesCount, maintenanceMode, backupsCount, 0L);
        }
    }

    public record PendingImageDto(
            String entityType,
            Long entityId,
            String description,
            Long courseId,
            String topicTitle
    ) {}

    public record UpdateNameDescRequest(
            String title,
            String description,
            Boolean strictMode,
            Integer testQuestionsPerBlock
    ) {
        public UpdateNameDescRequest(String title, String description, Boolean strictMode) {
            this(title, description, strictMode, null);
        }
    }

    public record BackupEntryDto(
            String fileName,
            Instant timestamp,
            long sizeBytes
    ) {}

    public record BackupActionResponse(
            String fileName,
            Map<String, Boolean> uploadResults
    ) {}

    public record CreateBugReportRequest(
            Long questionId,
            String description
    ) {}

    public record UpdateBugReportStatusRequest(
            String status,
            String adminComment
    ) {}

    public record BugReportDto(
            Long id,
            Long questionId,
            String questionText,
            boolean twinVariant,
            Long prototypeQuestionId,
            Long courseId,
            String courseTitle,
            String sectionTitle,
            String topicTitle,
            int blockIndex,
            String blockTitle,
            Long reporterUserId,
            String reporterName,
            String description,
            String status,
            String adminComment,
            Instant createdAt,
            Instant resolvedAt
    ) {}
}
