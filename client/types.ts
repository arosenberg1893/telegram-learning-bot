export interface AuthStatus {
  authenticated: boolean;
  userId: number | null;
  name: string | null;
  admin: boolean;
  bootstrapRequired: boolean;
  testingMode: boolean;
  testingPasswordRequired?: boolean;
  maintenanceMode: boolean;
  platforms: string[];
  googleClientId?: string | null;
  telegramBotUsername?: string | null;
}

export interface AuthSession {
  token: string;
  userId: number;
  name: string;
  admin: boolean;
  platforms: string[];
}

export interface CourseSummary {
  id: number;
  title: string;
  description: string;
  sectionCount: number;
  questionCount: number;
  answeredCount?: number;
  correctCount?: number;
  strictMode?: boolean;
  testQuestionsPerBlock?: number;
  withDistinction?: boolean;
  status: string;
  testStatus: string;
  lastAccessed: string;
}

export interface SectionSummary {
  id: number;
  courseId: number;
  title: string;
  description: string;
  orderIndex: number;
  topicCount: number;
  questionCount?: number;
  answeredCount?: number;
  correctCount?: number;
  status: string;
  testStatus: string;
  lastAccessed: string;
}

export interface TopicSummary {
  id: number;
  sectionId: number;
  title: string;
  description: string;
  orderIndex: number;
  blockCount: number;
  questionCount: number;
  answeredCount?: number;
  status: string;
  testStatus: string;
}

export interface CourseDetail {
  id: number;
  title: string;
  description: string;
  questionCount?: number;
  answeredCount?: number;
  correctCount?: number;
  strictMode?: boolean;
  testQuestionsPerBlock?: number;
  withDistinction?: boolean;
  status: string;
  testStatus: string;
  lastAccessed: string;
  sections: SectionSummary[];
}

export interface SectionDetail {
  id: number;
  courseId: number;
  courseTitle: string;
  title: string;
  description: string;
  questionCount?: number;
  answeredCount?: number;
  correctCount?: number;
  strictMode?: boolean;
  status: string;
  testStatus: string;
  lastAccessed: string;
  topics: TopicSummary[];
}

export interface ImageItem {
  id: number;
  entityType: 'block' | 'question';
  description: string;
  hasFile: boolean;
  url: string | null;
}

export interface AnswerOption {
  id: number;
  text: string;
  orderIndex: number;
}

export interface QuestionTwinVariant {
  id: number;
  prototypeQuestionId: number;
  text: string;
  options: AnswerOption[];
  correctOptionId?: number;
  explanation?: string | null;
}

export interface QuestionItem {
  id: number;
  blockId: number;
  blockTitle: string;
  topicTitle: string;
  topicId?: number | null;
  sectionId?: number | null;
  sectionTitle?: string;
  blockIndex?: number | null;
  courseTitle?: string;
  text: string;
  images: ImageItem[];
  options: AnswerOption[];
  prototypeQuestionId?: number | null;
  twin?: QuestionTwinVariant | null;
}

export interface BlockItem {
  id: number;
  textContent: string;
  orderIndex: number;
  images: ImageItem[];
  questions: QuestionItem[];
}

export interface TopicStudy {
  id: number;
  sectionId: number;
  sectionTitle: string;
  courseId: number;
  courseTitle: string;
  title: string;
  description: string;
  strictMode?: boolean;
  questionCount?: number;
  answeredCount?: number;
  answeredQuestionIds?: number[];
  correctQuestionIds?: number[];
  studiedBlockIds?: number[];
  status: string;
  testStatus: string;
  blocks: BlockItem[];
}

export interface ResumeStudyInfo {
  available: boolean;
  courseId: number | null;
  courseTitle: string | null;
  sectionId: number | null;
  sectionTitle: string | null;
  topicId: number | null;
  topicTitle: string | null;
  blockIndex: number;
  questionIndex: number;
  totalBlocks: number;
  answeredCount: number;
  questionCount: number;
  lastAccessed: string;
}

export interface AnswerSubmitResponse {
  correct: boolean;
  correctOptionId: number | null;
  explanation: string | null;
}

export interface CourseProgressRow {
  courseId: number;
  title: string;
  percent: number;
  answered: number;
  total: number;
  status: string;
  testStatus?: string;
  withDistinction?: boolean;
}

export interface StatsData {
  totalStartedCourses: number;
  completedCourses: number;
  hardestCourse: string;
  totalStudySeconds: number;
  mistakeCount: number;
  courses: CourseProgressRow[];
}

export interface UserSettingsData {
  shuffleOptions?: boolean;
  pageSize?: number;
  testQuestionsPerBlock?: number;
  showExplanations: boolean;
  includeQuestionsInPdf: boolean;
  autoNextOnCorrect: boolean;
  autoNextBlock: boolean;
  scrollToTopOnBlock: boolean;
}

export interface LinkStatus {
  platforms: string[];
  linkedBoth: boolean;
}

export interface LinkCodeGenerated {
  code: string;
  expiresMinutes: number;
}

export interface AdminOverview {
  coursesCount: number;
  sectionsCount: number;
  topicsCount: number;
  questionsCount: number;
  pendingImagesCount: number;
  maintenanceMode: boolean;
  backupsCount: number;
  unreadNotificationsCount?: number;
}

export interface AdminTopicNode {
  id: number;
  title: string;
  description: string;
  questionCount: number;
}

export interface AdminSectionNode {
  id: number;
  title: string;
  description: string;
  topics: AdminTopicNode[];
}

export interface AdminCourseNode {
  id: number;
  title: string;
  description: string;
  strictMode?: boolean;
  testQuestionsPerBlock?: number;
  pendingImages: number;
  sections: AdminSectionNode[];
}

export interface PendingImageItem {
  entityType: 'block' | 'question';
  entityId: number;
  description: string;
  courseId: number;
  topicTitle: string;
}

export interface BackupEntry {
  fileName: string;
  timestamp: string;
  sizeBytes: number;
}

export type BugReportStatus = 'OPEN' | 'RESOLVED';

export interface BugReportItem {
  id: number;
  questionId: number;
  questionText: string;
  twinVariant: boolean;
  prototypeQuestionId?: number | null;
  courseId: number;
  courseTitle: string;
  sectionTitle: string;
  topicTitle: string;
  blockIndex: number;
  blockTitle: string;
  reporterUserId: number;
  reporterName: string;
  description: string;
  status: BugReportStatus;
  adminComment?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export type AdminNotificationType =
  | 'STARTUP'
  | 'SHUTDOWN'
  | 'BACKUP'
  | 'LOG_ARCHIVE'
  | 'BUG_REPORT'
  | 'HOURLY_DIGEST'
  | 'MAINTENANCE'
  | 'SYSTEM_ALERT';

export interface AdminNotificationItem {
  id: number;
  type: AdminNotificationType;
  severity: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  lines?: string[];
  read: boolean;
  createdAt: string;
}

export interface AdminNotificationsResponse {
  notifications: AdminNotificationItem[];
  unreadCount: number;
}

