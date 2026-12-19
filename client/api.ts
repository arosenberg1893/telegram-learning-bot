import type {
  AdminCourseNode,
  AdminNotificationsResponse,
  AdminOverview,
  AnswerSubmitResponse,
  AuthSession,
  AuthStatus,
  BackupEntry,
  BugReportItem,
  BugReportStatus,
  CourseDetail,
  CourseSummary,
  LinkCodeGenerated,
  LinkStatus,
  PendingImageItem,
  QuestionItem,
  ResumeStudyInfo,
  SectionDetail,
  StatsData,
  TopicStudy,
  UserSettingsData,
} from './types';
import { loadStoredToken, saveStoredToken } from './utils/uiHelpers';

let memoryToken: string | null = loadStoredToken();

export function setAuthToken(token: string | null) {
  memoryToken = token;
  saveStoredToken(token);
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  isOffline?: boolean;
  constructor(message: string, status: number, isOffline = false) {
    super(message);
    this.status = status;
    this.isOffline = isOffline;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError('Сервер Spring Boot недоступен', 0, true);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (res.status >= 500 || res.status === 0) {
      throw new ApiError('Сервер Spring Boot не отвечает на порту 8080', res.status, true);
    }
    throw new ApiError(`Ошибка сервера (${res.status})`, res.status, false);
  }

  const data = await res.json();
  if (!res.ok) {
    throw new ApiError(data?.error || `Ошибка ${res.status}`, res.status, res.status >= 502);
  }
  return data as T;
}

async function downloadBlob(path: string, fallbackName: string) {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const res = await fetch(path, { headers });
  if (!res.ok) {
    const errText = await res.text();
    throw new ApiError(errText || 'Не удалось скачать файл', res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const cd = res.headers.get('content-disposition') || '';
  const match = cd.match(/filename\*=UTF-8''([^;]+)/i);
  a.href = url;
  a.download = match ? decodeURIComponent(match[1]) : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  checkHealth: () => request<{ status: string; maintenance: boolean }>('/api/health'),
  getAuthStatus: () => request<AuthStatus>('/api/auth/status'),
  loginTestAdmin: () =>
    request<AuthSession>('/api/auth/test/admin', { method: 'POST' }),
  loginTestStudent: () =>
    request<AuthSession>('/api/auth/test/student', { method: 'POST' }),
  testLogin: (role: 'ADMIN' | 'STUDENT', password?: string) =>
    request<AuthSession>('/api/auth/test', { method: 'POST', body: JSON.stringify({ role, password }) }),
  requestEmailCode: (email: string) =>
    request<{ success: boolean; email: string }>('/api/auth/request-code', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  verifyEmailCode: (email: string, code: string) =>
    request<AuthSession>('/api/auth/verify-code', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    }),
  loginGoogle: (credential?: string, email?: string, name?: string) =>
    request<AuthSession>('/api/auth/login/google', { method: 'POST', body: JSON.stringify({ credential, email, name }) }),
  loginTelegram: (data: { id: number; first_name?: string; username?: string; auth_date?: string; hash?: string }) =>
    request<AuthSession>('/api/auth/login/telegram', { method: 'POST', body: JSON.stringify(data) }),
  loginWithCode: (code: string) =>
    request<AuthSession>('/api/auth/login/code', { method: 'POST', body: JSON.stringify({ code }) }),
  setupAdmin: (password: string) =>
    request<AuthSession>('/api/auth/setup/admin', { method: 'POST', body: JSON.stringify({ password }) }),
  loginAdmin: (password: string) =>
    request<AuthSession>('/api/auth/login/admin', { method: 'POST', body: JSON.stringify({ password }) }),
  loginStudent: (name: string) =>
    request<AuthSession>('/api/auth/login/student', { method: 'POST', body: JSON.stringify({ name }) }),

  listCourses: (filter: 'all' | 'my', query = '', page = 0, size = 20) => {
    const params = new URLSearchParams({ filter, page: String(page), size: String(size) });
    if (query.trim()) params.set('query', query.trim());
    return request<{ items: CourseSummary[]; currentPage: number; totalPages: number; totalElements: number }>(
      `/api/courses?${params}`
    );
  },
  getCourse: (courseId: number) => request<CourseDetail>(`/api/courses/${courseId}`),
  getSection: (sectionId: number) => request<SectionDetail>(`/api/sections/${sectionId}`),
  getTopic: (topicId: number) => request<TopicStudy>(`/api/topics/${topicId}`),
  getTopicTest: (topicId: number) => request<QuestionItem[]>(`/api/topics/${topicId}/test`),
  getSectionTest: (sectionId: number) => request<QuestionItem[]>(`/api/sections/${sectionId}/test`),
  getCourseTest: (courseId: number) => request<QuestionItem[]>(`/api/courses/${courseId}/test`),

  submitAnswer: (questionId: number, optionId: number, learningMode: boolean) =>
    request<AnswerSubmitResponse>('/api/study/answer', {
      method: 'POST',
      body: JSON.stringify({ questionId, optionId, learningMode }),
    }),
  completeEmptyBlock: (blockId: number) =>
    request<{ studied: boolean; blockId: number }>(`/api/study/blocks/${blockId}/complete`, {
      method: 'POST',
    }),
  getTestFollowUps: (
    testType: 'SECTION' | 'COURSE',
    testId: number,
    questionId: number,
    excludeQuestionIds: number[]
  ) =>
    request<QuestionItem[]>('/api/study/test-followups', {
      method: 'POST',
      body: JSON.stringify({ testType, testId, questionId, excludeQuestionIds }),
    }),
  completeTest: (
    testType: 'TOPIC' | 'SECTION' | 'COURSE',
    testId: number,
    correctCount: number,
    wrongCount: number,
    opts?: { passed?: boolean; rollbackType?: 'TOPIC' | 'SECTION'; rollbackId?: number }
  ) =>
    request<{ saved: boolean }>('/api/study/test-complete', {
      method: 'POST',
      body: JSON.stringify({
        testType,
        testId,
        correctCount,
        wrongCount,
        passed: opts?.passed,
        rollbackType: opts?.rollbackType,
        rollbackId: opts?.rollbackId,
      }),
    }),
  getMistakes: () => request<QuestionItem[]>('/api/study/mistakes'),
  getResumeStudy: () => request<ResumeStudyInfo>('/api/study/resume'),

  getStats: () => request<StatsData>('/api/stats'),
  getSettings: () => request<UserSettingsData>('/api/settings'),
  updateSettings: (dto: UserSettingsData) =>
    request<UserSettingsData>('/api/settings', { method: 'PUT', body: JSON.stringify(dto) }),
  resetProgress: () => request<{ reset: boolean }>('/api/settings/reset', { method: 'POST' }),

  getLinkStatus: () => request<LinkStatus>('/api/link/status'),
  generateLinkCode: () => request<LinkCodeGenerated>('/api/link/generate', { method: 'POST' }),
  claimBotCode: (code: string) =>
    request<AuthSession>('/api/link/claim-bot', { method: 'POST', body: JSON.stringify({ code }) }),

  downloadTopicPdf: (id: number, title: string) => downloadBlob(`/api/pdf/topic/${id}`, `${title}.pdf`),
  downloadSectionPdf: (id: number, title: string) => downloadBlob(`/api/pdf/section/${id}`, `${title}.pdf`),
  downloadCoursePdf: (id: number, title: string) => downloadBlob(`/api/pdf/course/${id}`, `${title}.pdf`),
  downloadStatsPdf: () => downloadBlob('/api/pdf/stats', 'Статистика_обучения.pdf'),

  adminOverview: () => request<AdminOverview>('/api/admin/overview'),
  adminCourses: () => request<AdminCourseNode[]>('/api/admin/courses'),
  adminImportJson: (jsonText: string) =>
    request<{ courseId: number; title: string; pendingImagesCount: number }>('/api/admin/courses/import-json', {
      method: 'POST',
      body: jsonText,
    }),
  adminImportZip: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ courseId: number; title: string; pendingImagesCount: number }>('/api/admin/courses/import-zip', {
      method: 'POST',
      body: fd,
    });
  },
  adminUpdateCourse: (
    courseId: number,
    title: string,
    description: string,
    strictMode?: boolean,
    testQuestionsPerBlock?: number
  ) =>
    request<{
      id: number;
      title: string;
      description?: string;
      strictMode?: boolean;
      testQuestionsPerBlock?: number;
    }>(`/api/admin/courses/${courseId}`, {
      method: 'PUT',
      body: JSON.stringify({ title, description, strictMode, testQuestionsPerBlock }),
    }),
  adminDeleteCourse: (courseId: number) =>
    request<{ deleted: boolean }>(`/api/admin/courses/${courseId}`, { method: 'DELETE' }),
  adminCreateSection: (courseId: number, title: string, description: string) =>
    request<{ id: number; title: string }>(`/api/admin/courses/${courseId}/sections`, {
      method: 'POST',
      body: JSON.stringify({ title, description }),
    }),
  adminUpdateSection: (sectionId: number, title: string, description: string) =>
    request<{ id: number; title: string }>(`/api/admin/sections/${sectionId}`, {
      method: 'PUT',
      body: JSON.stringify({ title, description }),
    }),
  adminReplaceSection: (sectionId: number, jsonText: string) =>
    request<{ id: number; title: string }>(`/api/admin/sections/${sectionId}/replace`, {
      method: 'POST',
      body: jsonText,
    }),
  adminCreateTopic: (sectionId: number, jsonText: string) =>
    request<{ id: number; title: string }>(`/api/admin/sections/${sectionId}/topics`, {
      method: 'POST',
      body: jsonText,
    }),
  adminReplaceTopic: (topicId: number, jsonText: string) =>
    request<{ id: number; title: string }>(`/api/admin/topics/${topicId}/replace`, {
      method: 'POST',
      body: jsonText,
    }),
  adminPendingImages: (courseId: number) =>
    request<PendingImageItem[]>(`/api/admin/courses/${courseId}/pending-images`),
  adminUploadImage: (entityType: 'block' | 'question', entityId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ saved: boolean; url: string }>(`/api/admin/images/${entityType}/${entityId}`, {
      method: 'POST',
      body: fd,
    });
  },
  adminListBackups: () => request<BackupEntry[]>('/api/admin/db/backups'),
  adminCreateBackup: () =>
    request<{ fileName: string; uploadResults: Record<string, boolean> }>('/api/admin/db/backup', {
      method: 'POST',
    }),
  adminRestoreBackup: (fileName: string) =>
    request<{ restored: boolean; fileName: string }>(`/api/admin/db/restore/${encodeURIComponent(fileName)}`, {
      method: 'POST',
    }),
  adminRestoreUpload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ restored: boolean; fileName: string }>('/api/admin/db/restore-upload', {
      method: 'POST',
      body: fd,
    });
  },
  adminDownloadBackup: (fileName: string) =>
    downloadBlob(`/api/admin/db/backups/${encodeURIComponent(fileName)}/download`, fileName),
  adminToggleMaintenance: () =>
    request<{ maintenanceMode: boolean }>('/api/admin/maintenance/toggle', { method: 'POST' }),

  adminUploadLogs: () =>
    request<{
      uploaded: boolean;
      fileName: string;
      sizeBytes: number;
      uploadResults: Record<string, boolean>;
    }>('/api/admin/logs/upload', { method: 'POST' }),
  adminDownloadLog: () =>
    downloadBlob('/api/admin/logs/download', 'backend.log'),

  submitBugReport: (questionId: number, description: string) =>
    request<BugReportItem>('/api/bug-reports', {
      method: 'POST',
      body: JSON.stringify({ questionId, description }),
    }),
  adminListBugReports: (status: 'ALL' | BugReportStatus = 'ALL') =>
    request<BugReportItem[]>(`/api/admin/bug-reports?status=${encodeURIComponent(status)}`),
  adminExportBugReportsTxt: (status: 'ALL' | BugReportStatus = 'ALL', query = '') => {
    const params = new URLSearchParams({ status });
    if (query.trim()) params.set('query', query.trim());
    return downloadBlob(`/api/admin/bug-reports/export?${params}`, `bug-reports-${status.toLowerCase()}.txt`);
  },
  adminUpdateBugReport: (reportId: number, status: BugReportStatus, adminComment?: string) =>
    request<BugReportItem>(`/api/admin/bug-reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminComment }),
    }),
  adminDeleteBugReport: (reportId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/admin/bug-reports/${reportId}`, {
      method: 'DELETE',
    }),

  adminGetNotifications: () =>
    request<AdminNotificationsResponse>('/api/admin/notifications'),
  adminMarkNotificationRead: (id: number) =>
    request<{ success: boolean; id: number }>(`/api/admin/notifications/${id}/read`, {
      method: 'POST',
    }),
  adminMarkAllNotificationsRead: () =>
    request<{ success: boolean }>('/api/admin/notifications/read-all', {
      method: 'POST',
    }),
  adminDeleteNotification: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/admin/notifications/${id}`, {
      method: 'DELETE',
    }),
  adminClearNotifications: () =>
    request<{ cleared: boolean }>('/api/admin/notifications/clear', {
      method: 'DELETE',
    }),
};
