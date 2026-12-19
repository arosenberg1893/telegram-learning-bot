import type { NeonColor, NeonIconName } from '../components/NeonIcon';
import type {
  AdminNotificationItem,
  AdminNotificationType,
  BugReportItem,
  BugReportStatus,
  CourseDetail,
  CourseSummary,
  QuestionItem,
  QuestionTwinVariant,
  SectionDetail,
  SectionSummary,
  TopicStudy,
  TopicSummary,
} from '../types';

export type ToastTone = 'success' | 'error' | 'warn' | 'info';
export type CourseStatusFilter = 'all' | 'in_progress' | 'completed' | 'not_started';

export const TOKEN_STORAGE_KEY = 'lbt_auth_token';
export const FOCUS_MODE_STORAGE_KEY = 'lbt_focus_mode';

export function loadStoredToken(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveStoredToken(token: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (token && token.trim() && token !== 'preview') {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadStoredFocusMode(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(FOCUS_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveStoredFocusMode(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(FOCUS_MODE_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function sanitizeToastMessage(message: string): string {
  return message
    .replace(/[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D✓✔✕✖⚠⚡⭐]+/gu, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

export function detectToastTone(message: string): ToastTone {
  const m = message.toLowerCase();
  const isZeroMistakesSuccess =
    m.includes('без единой ошибки') ||
    m.includes('без ошибок') ||
    m.includes('ошибок нет') ||
    m.includes('все ошибки отработаны');

  if (
    m.includes('❌') ||
    m.includes('✕') ||
    (!isZeroMistakesSuccess && m.includes('ошибк')) ||
    m.includes('не удал') ||
    m.includes('неверн') ||
    m.includes('отключ') ||
    m.includes('не найден') ||
    m.includes('истёк') ||
    m.includes('не засчитан')
  ) {
    return 'error';
  }
  if (
    m.includes('⚠') ||
    m.includes('обслужив') ||
    m.includes('предпросмотр') ||
    m.includes('доступен при') ||
    m.includes('доступна при') ||
    m.includes('доступно при') ||
    m.includes('введите') ||
    m.includes('сначала') ||
    m.includes('заблокир') ||
    m.includes('ещё не заполнен') ||
    m.includes('менее 50%')
  ) {
    return 'warn';
  }
  if (
    isZeroMistakesSuccess ||
    m.includes('✓') ||
    m.includes('✅') ||
    m.includes('🔥') ||
    m.includes('🚀') ||
    m.includes('⚡') ||
    m.includes('👑') ||
    m.includes('верно') ||
    m.includes('в ряд') ||
    m.includes('подряд') ||
    m.includes('превосходно') ||
    m.includes('мастерство') ||
    m.includes('сохран') ||
    m.includes('успеш') ||
    m.includes('выполнен') ||
    m.includes('подтвержден') ||
    m.includes('объедин') ||
    m.includes('сброшен') ||
    m.includes('создан') ||
    m.includes('пройден') ||
    m.includes('изучен') ||
    m.includes('скопирован') ||
    m.includes('отправлен') ||
    m.includes('обновл') ||
    m.includes('добавлен') ||
    m.includes('удалён') ||
    m.includes('импортирован') ||
    m.includes('восстановлен') ||
    m.includes('решён') ||
    m.includes('переоткрыт') ||
    m.includes('выгружен') ||
    m.includes('экспортир')
  ) {
    return 'success';
  }
  return 'info';
}

export interface ToastPresentation {
  message: string;
  tone: ToastTone;
  icon: NeonIconName;
  iconColor: NeonColor;
}

export function resolveToastPresentation(
  rawMessage: string,
  explicitTone?: ToastTone
): ToastPresentation {
  const tone = explicitTone ?? detectToastTone(rawMessage);
  const message = sanitizeToastMessage(rawMessage);
  const m = rawMessage.toLowerCase();

  let icon: NeonIconName;
  let iconColor: NeonColor;

  if (m.includes('без единой ошибки') || m.includes('превосходно') || m.includes('👑')) {
    icon = 'crown';
    iconColor = 'amber';
  } else if (m.includes('состоянии потока') || m.includes('4 подряд') || m.includes('🚀')) {
    icon = 'rocket';
    iconColor = 'cyan';
  } else if (
    m.includes('в ряд') ||
    m.includes('концентрац') ||
    m.includes('мастерство') ||
    m.includes('цель дня') ||
    m.includes('🔥')
  ) {
    icon = 'flame';
    iconColor = 'amber';
  } else if (m.includes('верно подряд') || m.includes('⚡')) {
    icon = 'zap';
    iconColor = 'amber';
  } else if (m.includes('багрепорт')) {
    icon = 'bug';
    iconColor = tone === 'error' ? 'red' : tone === 'warn' ? 'amber' : 'green';
  } else if (tone === 'error') {
    icon = m.includes('не засчитан') ? 'alert' : 'x-circle';
    iconColor = 'red';
  } else if (m.includes('свободный доступ')) {
    icon = 'unlock';
    iconColor = 'cyan';
  } else if (
    m.includes('строгий режим') ||
    m.includes('сначала ') ||
    m.includes('заблокир') ||
    m.includes('ещё не заполнен')
  ) {
    icon = 'lock';
    iconColor = 'amber';
  } else if (m.includes('в конспект')) {
    icon = 'star';
    iconColor = 'amber';
  } else if (m.includes('из конспекта')) {
    icon = 'star';
    iconColor = 'muted';
  } else if (m.includes('активного вспоминания')) {
    icon = 'zap';
    iconColor = m.includes('выключен') ? 'muted' : 'cyan';
  } else if (m.includes('повторяем ошибочные')) {
    icon = 'refresh';
    iconColor = 'amber';
  } else if (m.includes('пройден') || m.includes('пройдены') || m.includes('материал изучен')) {
    icon = 'award';
    iconColor = 'green';
  } else if (m.includes('pdf')) {
    icon = 'download';
    iconColor = tone === 'warn' ? 'amber' : 'cyan';
  } else if (m.includes('бэкап') || m.includes('резервную копию')) {
    icon = 'database';
    iconColor = tone === 'success' ? 'green' : 'cyan';
  } else if (m.includes('восстановлен')) {
    icon = 'refresh';
    iconColor = 'green';
  } else if (m.includes('изображен')) {
    icon = 'image';
    iconColor = tone === 'warn' ? 'amber' : 'green';
  } else if (m.includes('импортирован') || (m.includes('курс') && m.includes('добавлен'))) {
    icon = 'upload';
    iconColor = 'green';
  } else if (m.includes('удалён') || m.includes('сброшен')) {
    icon = 'trash';
    iconColor = tone === 'warn' ? 'amber' : 'green';
  } else if (m.includes('аккаунты объединены') || m.includes('привязка')) {
    icon = 'link';
    iconColor = tone === 'success' ? 'green' : 'amber';
  } else if (m.includes('код')) {
    icon = 'key';
    iconColor = 'cyan';
  } else if (m.includes('администратор')) {
    icon = 'crown';
    iconColor = 'amber';
  } else if (m.includes('вход') || m.includes('сессия')) {
    icon = 'user';
    iconColor = 'green';
  } else if (m.includes('обслужив') || m.includes('режима то')) {
    icon = 'wrench';
    iconColor = 'amber';
  } else if (m.includes('настройк')) {
    icon = 'settings';
    iconColor = tone === 'warn' ? 'amber' : 'green';
  } else if (tone === 'success') {
    icon = 'check-circle';
    iconColor = 'green';
  } else if (tone === 'warn') {
    icon = 'alert';
    iconColor = 'amber';
  } else {
    icon = 'zap';
    iconColor = 'cyan';
  }

  return { message, tone, icon, iconColor };
}

export type DotColor = 'green' | 'amber' | 'red' | 'gray';

export function computeBlockDotColor({
  totalQuestions,
  answeredCount,
  correctCount,
  isStudied = false,
}: {
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  isStudied?: boolean;
}): DotColor {
  if (totalQuestions <= 0) return isStudied ? 'green' : 'gray';
  if (answeredCount <= 0) return 'gray';
  if (correctCount >= totalQuestions) return 'green';
  if (correctCount / answeredCount < 0.5) return 'red';
  return 'amber';
}

export function isTestPassedStatus(testStatus?: string | null): boolean {
  return testStatus === '🟡' || testStatus === '🟢';
}

export function isBlockPassed({
  totalQuestions,
  answeredCount,
  correctCount,
  isStudied = false,
}: {
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  isStudied?: boolean;
}): boolean {
  if (totalQuestions <= 0) return isStudied;
  if (answeredCount < totalQuestions) return false;
  return correctCount / totalQuestions >= 0.5;
}

export function computeBlockUnlockedList<T extends { id: number; questions: { id: number }[] }>(
  blocks: readonly T[],
  strictMode: boolean,
  opts: {
    answeredIds: Set<number>;
    correctIds: Set<number>;
    studiedBlockIds?: Set<number>;
  }
): boolean[] {
  if (blocks.length === 0) return [];
  if (!strictMode) return blocks.map(() => true);
  const studied = opts.studiedBlockIds ?? new Set<number>();
  const unlocked: boolean[] = [];
  let prevPassed = true;
  for (let i = 0; i < blocks.length; i++) {
    const canOpen = i === 0 || prevPassed;
    unlocked.push(canOpen);
    const b = blocks[i];
    const total = b.questions.length;
    const ans = b.questions.filter((q) => opts.answeredIds.has(q.id)).length;
    const cor = b.questions.filter((q) => opts.correctIds.has(q.id)).length;
    prevPassed =
      canOpen &&
      isBlockPassed({
        totalQuestions: total,
        answeredCount: ans,
        correctCount: cor,
        isStudied: studied.has(b.id),
      });
  }
  return unlocked;
}

function isTopicSatisfiedForNext(topic: {
  questionCount: number;
  testStatus: string;
  blockCount?: number;
}): boolean {
  if (typeof topic.blockCount === 'number' && topic.blockCount === 0) return false;
  return topic.questionCount === 0 || isTestPassedStatus(topic.testStatus);
}

function isSectionSatisfiedForNext(section: {
  questionCount?: number;
  topicCount?: number;
  testStatus: string;
}): boolean {
  if (typeof section.topicCount === 'number' && section.topicCount === 0) return false;
  return (section.questionCount ?? 0) === 0 || isTestPassedStatus(section.testStatus);
}

export function computeTopicUnlockedList<
  T extends { questionCount: number; testStatus: string; blockCount?: number }
>(topics: readonly T[], strictMode: boolean): boolean[] {
  if (topics.length === 0) return [];
  if (!strictMode) return topics.map(() => true);
  const unlocked: boolean[] = [];
  let canUnlockNext = true;
  for (let i = 0; i < topics.length; i++) {
    const canOpen = i === 0 ? true : canUnlockNext;
    unlocked.push(canOpen);
    canUnlockNext = canOpen && isTopicSatisfiedForNext(topics[i]);
  }
  return unlocked;
}

export function computeSectionTestUnlocked<
  T extends { questionCount: number; testStatus: string; blockCount?: number }
>(topics: readonly T[], strictMode: boolean): boolean {
  if (!strictMode) return true;
  const hasQuestions = topics.some((t) => t.questionCount > 0);
  if (!hasQuestions) return false;
  return topics.every((t) => isTopicSatisfiedForNext(t));
}

export function computeSectionUnlockedList<
  T extends { questionCount?: number; topicCount?: number; testStatus: string }
>(sections: readonly T[], strictMode: boolean): boolean[] {
  if (sections.length === 0) return [];
  if (!strictMode) return sections.map(() => true);
  const unlocked: boolean[] = [];
  let canUnlockNext = true;
  for (let i = 0; i < sections.length; i++) {
    const canOpen = i === 0 ? true : canUnlockNext;
    unlocked.push(canOpen);
    canUnlockNext = canOpen && isSectionSatisfiedForNext(sections[i]);
  }
  return unlocked;
}

export function computeCourseTestUnlocked<
  T extends { questionCount?: number; topicCount?: number; testStatus: string }
>(sections: readonly T[], strictMode: boolean): boolean {
  if (!strictMode) return true;
  const hasQuestions = sections.some((s) => (s.questionCount ?? 0) > 0);
  if (!hasQuestions) return false;
  return sections.every((s) => isSectionSatisfiedForNext(s));
}

export function computeLearningStatusEmoji({
  totalQuestions,
  answeredCount,
  correctCount,
  testStatus = '⚪',
  allSubCompleted = true,
  anySubActivity = false,
}: {
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  testStatus?: string;
  allSubCompleted?: boolean;
  anySubActivity?: boolean;
}): '⚪' | '🟢' | '🟡' | '🔴' {
  if (totalQuestions <= 0) return '⚪';
  if (answeredCount === 0 && !anySubActivity && testStatus === '⚪') return '⚪';
  if (answeredCount >= totalQuestions && correctCount >= totalQuestions && allSubCompleted && testStatus === '🟢') {
    return '🟢';
  }
  if (testStatus === '🔴' || (answeredCount > 0 && correctCount / answeredCount < 0.5)) {
    return '🔴';
  }
  return '🟡';
}

export interface SectionCompletionInput {
  questionCount: number;
  answeredCount: number;
  correctCount: number;
  testStatus: string;
}

export function computeCourseCompletionStatus({
  sections,
  courseTestStatus = '⚪',
  allTopicsGreen = false,
}: {
  sections: readonly SectionCompletionInput[];
  courseTestStatus?: string;
  allTopicsGreen?: boolean;
}): { status: '⚪' | '🟢' | '🟡' | '🔴'; completed: boolean; withDistinction: boolean } {
  const nonEmpty = sections.filter((s) => s.questionCount > 0);
  if (nonEmpty.length === 0) {
    return { status: '⚪', completed: false, withDistinction: false };
  }
  const totalAnswered = nonEmpty.reduce((sum, s) => sum + s.answeredCount, 0);
  const totalCorrect = nonEmpty.reduce((sum, s) => sum + s.correctCount, 0);
  const anySubActivity = nonEmpty.some((s) => s.answeredCount > 0 || s.testStatus !== '⚪');
  if (totalAnswered === 0 && !anySubActivity && courseTestStatus === '⚪') {
    return { status: '⚪', completed: false, withDistinction: false };
  }

  const allSectionTestsPassed = nonEmpty.every((s) => isTestPassedStatus(s.testStatus));
  const allSectionsBank50 = nonEmpty.every((s) => s.correctCount / s.questionCount >= 0.5);
  const courseTestPassed = isTestPassedStatus(courseTestStatus);
  const completed = courseTestPassed && allSectionTestsPassed && allSectionsBank50;

  const allSectionsGreen = nonEmpty.every(
    (s) => s.testStatus === '🟢' && s.correctCount >= s.questionCount
  );
  const withDistinction = completed && courseTestStatus === '🟢' && allSectionsGreen && allTopicsGreen;

  if (completed) {
    return { status: '🟢', completed: true, withDistinction };
  }
  if (courseTestStatus === '🔴' || (totalAnswered > 0 && totalCorrect / totalAnswered < 0.5)) {
    return { status: '🔴', completed: false, withDistinction: false };
  }
  return { status: '🟡', completed: false, withDistinction: false };
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function selectFollowUpQuestions({
  testType,
  pool,
  wrongQuestion,
  excludeIds,
}: {
  testType: 'SECTION' | 'COURSE';
  pool: readonly QuestionItem[];
  wrongQuestion: QuestionItem;
  excludeIds: ReadonlySet<number>;
}): QuestionItem[] {
  const picked: QuestionItem[] = [];
  const used = new Set<number>(excludeIds);
  used.add(wrongQuestion.id);

  const pickFrom = (candidates: readonly QuestionItem[], count: number) => {
    const available = shuffleArray(candidates.filter((q) => !used.has(q.id)));
    for (const q of available) {
      if (picked.length >= count) break;
      picked.push(q);
      used.add(q.id);
    }
  };

  if (testType === 'SECTION') {
    const sameTopic = pool.filter((q) => q.topicId != null && q.topicId === wrongQuestion.topicId);
    pickFrom(sameTopic, 3);
    if (picked.length < 3) {
      const sameSection = pool.filter((q) => q.sectionId != null && q.sectionId === wrongQuestion.sectionId);
      pickFrom(sameSection, 3);
    }
    return picked;
  }

  // COURSE test: 1 from same topic + 1 from same section (different topic), with safe fallbacks
  const sameTopic = pool.filter((q) => q.topicId != null && q.topicId === wrongQuestion.topicId);
  const sameSectionOtherTopic = pool.filter(
    (q) =>
      q.sectionId != null &&
      q.sectionId === wrongQuestion.sectionId &&
      q.topicId !== wrongQuestion.topicId
  );
  const sameSection = pool.filter((q) => q.sectionId != null && q.sectionId === wrongQuestion.sectionId);

  pickFrom(sameTopic, 1);
  if (picked.length < 1) pickFrom(sameSection, 1);
  if (picked.length < 1) pickFrom(pool, 1);

  const targetAfterSecond = picked.length + 1;
  pickFrom(sameSectionOtherTopic, targetAfterSecond);
  if (picked.length < targetAfterSecond) pickFrom(sameSection, targetAfterSecond);
  if (picked.length < targetAfterSecond) pickFrom(pool, targetAfterSecond);

  return picked;
}

export function filterCoursesByCriteria(
  courses: CourseSummary[],
  tabFilter: 'all' | 'my',
  statusFilter: CourseStatusFilter,
  query: string
): CourseSummary[] {
  const q = query.trim().toLowerCase();
  return courses.filter((c) => {
    if (tabFilter === 'my' && c.status === '⚪') return false;
    if (statusFilter === 'completed' && c.status !== '🟢') return false;
    if (statusFilter === 'not_started' && c.status !== '⚪') return false;
    if (statusFilter === 'in_progress' && (c.status === '🟢' || c.status === '⚪')) return false;
    if (q) {
      const inTitle = c.title.toLowerCase().includes(q);
      const inDesc = (c.description || '').toLowerCase().includes(q);
      if (!inTitle && !inDesc) return false;
    }
    return true;
  });
}

export interface ParsedMarkdownTable {
  headers: string[];
  alignments: ('left' | 'center' | 'right')[];
  rows: string[][];
  nextIndex: number;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  return inner.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function parseMarkdownTable(lines: string[], startIndex: number): ParsedMarkdownTable | null {
  if (startIndex + 1 >= lines.length) return null;
  const headerLine = lines[startIndex].trim();
  const sepLine = lines[startIndex + 1].trim();
  if (!headerLine.includes('|') || !isTableSeparatorLine(sepLine)) return null;

  const headers = splitTableRow(headerLine);
  const sepCells = splitTableRow(sepLine);
  if (headers.length === 0 || headers.length !== sepCells.length) return null;

  const alignments: ('left' | 'center' | 'right')[] = sepCells.map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });

  const rows: string[][] = [];
  let idx = startIndex + 2;
  while (idx < lines.length) {
    const rowTrimmed = lines[idx].trim();
    if (!rowTrimmed || !rowTrimmed.includes('|')) break;
    const rowCells = splitTableRow(rowTrimmed);
    while (rowCells.length < headers.length) rowCells.push('');
    rows.push(rowCells.slice(0, headers.length));
    idx++;
  }

  return { headers, alignments, rows, nextIndex: idx };
}

export function extractFencedCodeBlock(part: string): { lang: string | null; code: string } {
  const raw = part.slice(3, -3);
  const firstNewline = raw.indexOf('\n');
  if (firstNewline === -1) {
    return { lang: null, code: raw.trim() };
  }
  const firstLine = raw.slice(0, firstNewline).trim();
  const hasLang = /^[a-zA-Z0-9_+-]+$/.test(firstLine);
  const body = (hasLang ? raw.slice(firstNewline + 1) : raw).replace(/^\n+|\n+$/g, '');
  return { lang: hasLang ? firstLine : null, code: body };
}

export interface UserStreakData {
  lastDate: string; // YYYY-MM-DD
  currentStreak: number;
  todayAnswers: number;
  dailyGoal: number;
}

export function getTodayDateString(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateString(now = new Date()): string {
  const prev = new Date(now.getTime() - 86400000);
  return getTodayDateString(prev);
}

export function calculateUpdatedStreak(
  current: UserStreakData | null,
  now = new Date(),
  defaultGoal = 10
): UserStreakData {
  const todayStr = getTodayDateString(now);
  const yestStr = getYesterdayDateString(now);

  if (!current || !current.lastDate) {
    return {
      lastDate: todayStr,
      currentStreak: 1,
      todayAnswers: 1,
      dailyGoal: defaultGoal,
    };
  }

  if (current.lastDate === todayStr) {
    return {
      ...current,
      todayAnswers: current.todayAnswers + 1,
    };
  }

  if (current.lastDate === yestStr) {
    return {
      ...current,
      lastDate: todayStr,
      currentStreak: (current.currentStreak || 0) + 1,
      todayAnswers: 1,
    };
  }

  return {
    ...current,
    lastDate: todayStr,
    currentStreak: 1,
    todayAnswers: 1,
  };
}

export function loadUserStreak(userId: number | string | undefined, defaultGoal = 10): UserStreakData {
  if (typeof window === 'undefined' || !window.localStorage || userId == null) {
    return { lastDate: '', currentStreak: 1, todayAnswers: 0, dailyGoal: defaultGoal };
  }
  try {
    const raw = window.localStorage.getItem(`lbt_streak_${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as UserStreakData;
      const todayStr = getTodayDateString();
      const yestStr = getYesterdayDateString();
      if (parsed.lastDate !== todayStr && parsed.lastDate !== yestStr) {
        return { ...parsed, todayAnswers: 0, currentStreak: 0 };
      }
      if (parsed.lastDate !== todayStr) {
        return { ...parsed, todayAnswers: 0 };
      }
      return parsed;
    }
  } catch {
    // fallback
  }
  return { lastDate: '', currentStreak: 1, todayAnswers: 0, dailyGoal: defaultGoal };
}

export function recordAnswerStreakActivity(userId: number | string | undefined, defaultGoal = 10): UserStreakData {
  let base: UserStreakData = { lastDate: '', currentStreak: 0, todayAnswers: 0, dailyGoal: defaultGoal };
  if (typeof window !== 'undefined' && window.localStorage && userId != null) {
    try {
      const raw = window.localStorage.getItem(`lbt_streak_${userId}`);
      if (raw) base = JSON.parse(raw);
    } catch {
      // ignore
    }
  }

  const updated = calculateUpdatedStreak(base.lastDate ? base : null, new Date(), base.dailyGoal || defaultGoal);
  if (typeof window !== 'undefined' && window.localStorage && userId != null) {
    try {
      window.localStorage.setItem(`lbt_streak_${userId}`, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
  return updated;
}

export interface BookmarkItem {
  id: string; // e.g. "block-10" or "question-101"
  kind: 'block' | 'question';
  courseId?: number;
  courseTitle?: string;
  sectionId?: number;
  sectionTitle?: string;
  topicId: number;
  topicTitle: string;
  blockIdx?: number;
  title: string;
  text: string;
  savedAt: string;
}

export function loadUserBookmarks(userId: number | string | undefined): BookmarkItem[] {
  if (typeof window === 'undefined' || !window.localStorage || userId == null) return [];
  try {
    const raw = window.localStorage.getItem(`lbt_bookmarks_${userId}`);
    if (raw) return JSON.parse(raw) as BookmarkItem[];
  } catch {
    return [];
  }
  return [];
}

export function saveUserBookmarks(userId: number | string | undefined, items: BookmarkItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage || userId == null) return;
  try {
    window.localStorage.setItem(`lbt_bookmarks_${userId}`, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function toggleUserBookmark(userId: number | string | undefined, item: BookmarkItem): boolean {
  const list = loadUserBookmarks(userId);
  const exists = list.some((b) => b.id === item.id);
  let nextList: BookmarkItem[];
  if (exists) {
    nextList = list.filter((b) => b.id !== item.id);
  } else {
    nextList = [item, ...list];
  }
  saveUserBookmarks(userId, nextList);
  return !exists;
}

export function isUserBookmarked(userId: number | string | undefined, id: string): boolean {
  const list = loadUserBookmarks(userId);
  return list.some((b) => b.id === id);
}

export interface TopicRemediationItem {
  topicId?: number;
  topicTitle: string;
  sectionTitle?: string;
  mistakeCount: number;
  questionIds: number[];
}

export function groupMistakesByTopic(
  wrongQuestions: Array<{
    id: number;
    topicId?: number | null;
    topicTitle?: string;
    sectionTitle?: string;
  }>
): TopicRemediationItem[] {
  const map = new Map<string, TopicRemediationItem>();
  for (const q of wrongQuestions) {
    const key = q.topicTitle ? q.topicTitle.trim() : `Тема ${q.topicId ?? 'не указана'}`;
    const existing = map.get(key);
    if (existing) {
      existing.mistakeCount++;
      existing.questionIds.push(q.id);
      if (!existing.topicId && q.topicId) existing.topicId = q.topicId;
    } else {
      map.set(key, {
        topicId: q.topicId ?? undefined,
        topicTitle: key,
        sectionTitle: q.sectionTitle,
        mistakeCount: 1,
        questionIds: [q.id],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.mistakeCount - a.mistakeCount);
}

export function getComboCheerMessage(combo: number): string | null {
  if (combo === 2) return '2 верно подряд!';
  if (combo === 3) return '3 в ряд! Отличная концентрация';
  if (combo === 4) return '4 подряд! В состоянии потока';
  if (combo === 5) return '5 без единой ошибки! Превосходно';
  if (combo > 5 && combo % 5 === 0) return `${combo} правильных ответов подряд! Мастерство`;
  return null;
}

export function setUserDailyGoal(userId: number | string | undefined, dailyGoal: number): UserStreakData {
  const clamped = Math.max(3, Math.min(100, Math.round(dailyGoal)));
  const current = loadUserStreak(userId, clamped);
  const updated: UserStreakData = { ...current, dailyGoal: clamped };
  if (typeof window !== 'undefined' && window.localStorage && userId != null) {
    try {
      window.localStorage.setItem(`lbt_streak_${userId}`, JSON.stringify(updated));
    } catch {
      // ignore
    }
  }
  return updated;
}

export function loadActiveRecallMode(userId: number | string | undefined): boolean {
  if (typeof window === 'undefined' || !window.localStorage || userId == null) return false;
  try {
    return window.localStorage.getItem(`lbt_active_recall_${userId}`) === '1';
  } catch {
    return false;
  }
}

export function saveActiveRecallMode(userId: number | string | undefined, enabled: boolean): void {
  if (typeof window === 'undefined' || !window.localStorage || userId == null) return;
  try {
    window.localStorage.setItem(`lbt_active_recall_${userId}`, enabled ? '1' : '0');
  } catch {
    // ignore
  }
}

export const SRS_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;

export interface SrsCard {
  questionId: number;
  question: QuestionItem;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: number;
  lastReviewedAt: number;
}

export function computeNextSrsState(
  prev: SrsCard | null,
  question: QuestionItem,
  correct: boolean,
  nowMs = Date.now()
): SrsCard {
  if (!correct) {
    return {
      questionId: question.id,
      question,
      intervalDays: 0,
      repetitions: 0,
      lapses: (prev?.lapses ?? 0) + 1,
      nextReviewAt: nowMs,
      lastReviewedAt: nowMs,
    };
  }
  const repetitions = (prev?.repetitions ?? 0) + 1;
  const idx = Math.min(repetitions - 1, SRS_INTERVALS_DAYS.length - 1);
  const intervalDays = SRS_INTERVALS_DAYS[idx];
  return {
    questionId: question.id,
    question,
    intervalDays,
    repetitions,
    lapses: prev?.lapses ?? 0,
    nextReviewAt: nowMs + intervalDays * 86400000,
    lastReviewedAt: nowMs,
  };
}

export function loadUserSrsMap(userId: number | string | undefined): Record<number, SrsCard> {
  if (typeof window === 'undefined' || !window.localStorage || userId == null) return {};
  try {
    const raw = window.localStorage.getItem(`lbt_srs_${userId}`);
    if (raw) return JSON.parse(raw) as Record<number, SrsCard>;
  } catch {
    return {};
  }
  return {};
}

export function saveUserSrsMap(userId: number | string | undefined, map: Record<number, SrsCard>): void {
  if (typeof window === 'undefined' || !window.localStorage || userId == null) return;
  try {
    window.localStorage.setItem(`lbt_srs_${userId}`, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function recordSrsAttempt(
  userId: number | string | undefined,
  question: QuestionItem,
  correct: boolean,
  nowMs = Date.now()
): SrsCard | null {
  if (userId == null) return null;
  const map = loadUserSrsMap(userId);
  const existing = map[question.id] ?? null;
  if (correct && !existing) {
    return null;
  }
  const updated = computeNextSrsState(existing, question, correct, nowMs);
  map[question.id] = updated;
  saveUserSrsMap(userId, map);
  return updated;
}

export function seedSrsFromMistakes(
  userId: number | string | undefined,
  mistakes: readonly QuestionItem[],
  nowMs = Date.now()
): Record<number, SrsCard> {
  const map = loadUserSrsMap(userId);
  if (userId == null) return map;
  let changed = false;
  for (const q of mistakes) {
    if (!map[q.id]) {
      map[q.id] = {
        questionId: q.id,
        question: q,
        intervalDays: 0,
        repetitions: 0,
        lapses: 1,
        nextReviewAt: nowMs,
        lastReviewedAt: nowMs,
      };
      changed = true;
    }
  }
  if (changed) saveUserSrsMap(userId, map);
  return map;
}

export function getDueSrsCards(userId: number | string | undefined, nowMs = Date.now()): SrsCard[] {
  const map = loadUserSrsMap(userId);
  return Object.values(map)
    .filter((card) => card.nextReviewAt <= nowMs)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt || b.lapses - a.lapses);
}

export function formatSrsIntervalLabel(
  card: SrsCard | undefined,
  nowMs = Date.now()
): { label: string; due: boolean } {
  if (!card || card.nextReviewAt <= nowMs) {
    return { label: 'Повторить сейчас', due: true };
  }
  const days = Math.max(1, Math.ceil((card.nextReviewAt - nowMs) / 86400000));
  return { label: `Повтор через ${days} дн.`, due: false };
}

export type SkillNodeState = 'mastered' | 'in_progress' | 'failed' | 'available' | 'locked';

export interface SkillTreeTopicNode {
  topic: TopicSummary;
  unlocked: boolean;
  state: SkillNodeState;
  prerequisiteLabel: string | null;
}

export interface SkillTreeSectionNode {
  section: SectionSummary;
  unlocked: boolean;
  state: SkillNodeState;
  sectionTestUnlocked: boolean;
  prerequisiteLabel: string | null;
  topics: SkillTreeTopicNode[];
}

export interface CourseSkillTree {
  sections: SkillTreeSectionNode[];
  courseTestUnlocked: boolean;
  completedTopics: number;
  totalTopics: number;
}

function resolveSkillState(status: string, testStatus: string, unlocked: boolean): SkillNodeState {
  if (!unlocked) return 'locked';
  if (testStatus === '🔴' || status === '🔴') return 'failed';
  if (status === '🟢') return 'mastered';
  if (status === '🟡' || isTestPassedStatus(testStatus)) return 'in_progress';
  return 'available';
}

export function buildCourseSkillTree(
  course: CourseDetail,
  sectionsById: Record<number, SectionDetail | undefined>,
  strictMode: boolean
): CourseSkillTree {
  const sectionUnlockedList = computeSectionUnlockedList(course.sections, strictMode);
  const courseTestUnlocked = computeCourseTestUnlocked(course.sections, strictMode);
  let completedTopics = 0;
  let totalTopics = 0;
  let firstBlockingSection: SectionSummary | null = null;

  const sections: SkillTreeSectionNode[] = course.sections.map((section, sIdx) => {
    const unlocked = sectionUnlockedList[sIdx] ?? true;
    const blockingSec = !unlocked ? firstBlockingSection : null;
    if (!firstBlockingSection && strictMode && !isSectionSatisfiedForNext(section)) {
      firstBlockingSection = section;
    }

    const detail = sectionsById[section.id];
    const rawTopics = detail?.topics ?? [];
    const topicUnlockedList = computeTopicUnlockedList(rawTopics, strictMode && unlocked);
    const sectionTestUnlocked = unlocked && computeSectionTestUnlocked(rawTopics, strictMode);
    let firstBlockingTopic: TopicSummary | null = null;

    const secBlockReason = blockingSec
      ? blockingSec.topicCount === 0
        ? `Раздел «${blockingSec.title}» ещё не заполнен`
        : `Сначала сдайте тест раздела «${blockingSec.title}»`
      : null;

    const topics: SkillTreeTopicNode[] = rawTopics.map((topic, tIdx) => {
      const tUnlocked = unlocked && (topicUnlockedList[tIdx] ?? true);
      const blockingTopic = unlocked && !tUnlocked ? firstBlockingTopic : null;
      if (!firstBlockingTopic && strictMode && unlocked && !isTopicSatisfiedForNext(topic)) {
        firstBlockingTopic = topic;
      }

      const tState = resolveSkillState(topic.status, topic.testStatus, tUnlocked);
      totalTopics += 1;
      if (topic.status === '🟢' || isTestPassedStatus(topic.testStatus)) {
        completedTopics += 1;
      }
      return {
        topic,
        unlocked: tUnlocked,
        state: tState,
        prerequisiteLabel: !tUnlocked
          ? blockingSec
            ? blockingSec.topicCount === 0
              ? `Раздел «${blockingSec.title}» ещё не заполнен`
              : `Требуется сдать тест раздела «${blockingSec.title}»`
            : blockingTopic
              ? blockingTopic.blockCount === 0
                ? `Тема «${blockingTopic.title}» ещё не заполнена`
                : `Требуется сдать тест темы «${blockingTopic.title}»`
              : 'Требуется пройти предыдущий этап'
          : null,
      };
    });

    return {
      section,
      unlocked,
      state: resolveSkillState(section.status, section.testStatus, unlocked),
      sectionTestUnlocked,
      prerequisiteLabel: secBlockReason,
      topics,
    };
  });

  return {
    sections,
    courseTestUnlocked,
    completedTopics,
    totalTopics,
  };
}

export interface CourseSearchHit {
  id: string;
  kind: 'topic' | 'block' | 'question';
  topicId: number;
  topicTitle: string;
  sectionId: number;
  sectionTitle: string;
  blockIndex: number;
  questionIndex?: number;
  title: string;
  snippet: string;
  unlocked: boolean;
}

export function extractSearchSnippet(text: string, query: string, maxLen = 135): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const idx = clean.toLowerCase().indexOf(query.trim().toLowerCase());
  if (idx === -1) return `${clean.slice(0, maxLen - 1)}…`;
  const half = Math.floor((maxLen - query.trim().length) / 2);
  const start = Math.max(0, idx - half);
  const end = Math.min(clean.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

export function searchCourseMaterials(
  topics: readonly TopicStudy[],
  query: string,
  unlockedTopicIds?: ReadonlySet<number>,
  limit = 40
): CourseSearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: CourseSearchHit[] = [];

  for (const topic of topics) {
    const unlocked = unlockedTopicIds ? unlockedTopicIds.has(topic.id) : true;
    const topicText = `${topic.title} ${topic.description || ''}`.toLowerCase();
    if (topicText.includes(q)) {
      hits.push({
        id: `topic-${topic.id}`,
        kind: 'topic',
        topicId: topic.id,
        topicTitle: topic.title,
        sectionId: topic.sectionId,
        sectionTitle: topic.sectionTitle,
        blockIndex: 0,
        title: topic.title,
        snippet: extractSearchSnippet(topic.description || topic.title, query),
        unlocked,
      });
    }

    for (let bIdx = 0; bIdx < topic.blocks.length; bIdx++) {
      const block = topic.blocks[bIdx];
      if (block.textContent && block.textContent.toLowerCase().includes(q)) {
        hits.push({
          id: `block-${block.id}`,
          kind: 'block',
          topicId: topic.id,
          topicTitle: topic.title,
          sectionId: topic.sectionId,
          sectionTitle: topic.sectionTitle,
          blockIndex: bIdx,
          title: `Блок ${bIdx + 1} · ${topic.title}`,
          snippet: extractSearchSnippet(block.textContent, query),
          unlocked,
        });
      }

      for (let qIdx = 0; qIdx < block.questions.length; qIdx++) {
        const question = block.questions[qIdx];
        const optJoined = question.options.map((o) => o.text).join(' | ');
        const haystack = `${question.text} ${optJoined}`.toLowerCase();
        if (haystack.includes(q)) {
          const matchedSource = question.text.toLowerCase().includes(q)
            ? question.text
            : `${question.text} — ${optJoined}`;
          hits.push({
            id: `question-${question.id}`,
            kind: 'question',
            topicId: topic.id,
            topicTitle: topic.title,
            sectionId: topic.sectionId,
            sectionTitle: topic.sectionTitle,
            blockIndex: bIdx,
            questionIndex: qIdx,
            title: `Вопрос ${qIdx + 1} · Блок ${bIdx + 1}`,
            snippet: extractSearchSnippet(matchedSource, query),
            unlocked,
          });
        }
      }
      if (hits.length >= limit) break;
    }
    if (hits.length >= limit) break;
  }

  return hits.slice(0, limit);
}

export function applyTwinQuestionsToTest(
  questions: readonly QuestionItem[],
  twinByProtoId: Readonly<Record<number, QuestionTwinVariant>>,
  opts?: { ratio?: number; seed?: number }
): { questions: QuestionItem[]; twinCount: number } {
  const ratio = opts?.ratio ?? 0.5;
  const candidateIndices: number[] = [];
  questions.forEach((q, idx) => {
    if (q.twin || twinByProtoId[q.id]) {
      candidateIndices.push(idx);
    }
  });
  if (candidateIndices.length === 0) {
    return { questions: [...questions], twinCount: 0 };
  }

  const targetCount = Math.min(
    candidateIndices.length,
    Math.max(1, Math.round(questions.length * ratio))
  );

  let orderedIndices = [...candidateIndices];
  if (typeof opts?.seed === 'number') {
    const offset = Math.abs(opts.seed) % orderedIndices.length;
    orderedIndices = [...orderedIndices.slice(offset), ...orderedIndices.slice(0, offset)];
  } else {
    orderedIndices = shuffleArray(orderedIndices);
  }
  const chosenSet = new Set(orderedIndices.slice(0, targetCount));

  let twinCount = 0;
  const result = questions.map((orig, idx) => {
    if (!chosenSet.has(idx)) return orig;
    const twin = orig.twin ?? twinByProtoId[orig.id];
    if (!twin) return orig;
    twinCount += 1;
    return {
      ...orig,
      id: twin.id,
      text: twin.text,
      options: twin.options,
      prototypeQuestionId: orig.id,
    };
  });

  return { questions: result, twinCount };
}

export function resolvePrototypeQuestion(
  question: QuestionItem,
  prototypeMap?: Readonly<Record<number, QuestionItem>>
): QuestionItem {
  if (question.prototypeQuestionId != null && prototypeMap?.[question.prototypeQuestionId]) {
    return prototypeMap[question.prototypeQuestionId];
  }
  return question;
}

export function loadStudyCombo(userId: number | string | undefined): number {
  if (typeof window === 'undefined' || !window.sessionStorage || userId == null) return 0;
  try {
    const raw = window.sessionStorage.getItem(`lbt_study_combo_${userId}`);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function saveStudyCombo(userId: number | string | undefined, combo: number): void {
  if (typeof window === 'undefined' || !window.sessionStorage || userId == null) return;
  try {
    const safe = Math.max(0, Math.floor(combo));
    if (safe === 0) {
      window.sessionStorage.removeItem(`lbt_study_combo_${userId}`);
    } else {
      window.sessionStorage.setItem(`lbt_study_combo_${userId}`, String(safe));
    }
  } catch {
    // ignore storage errors
  }
}

export const BUG_REPORT_MIN_LEN = 5;
export const BUG_REPORT_MAX_LEN = 2000;
export const PREVIEW_BUG_REPORTS_KEY = 'lbt_preview_bug_reports_v1';

export function validateBugReportDescription(raw: string): {
  valid: boolean;
  trimmed: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (trimmed.length < BUG_REPORT_MIN_LEN) {
    return {
      valid: false,
      trimmed,
      error: `Опишите проблему подробнее (минимум ${BUG_REPORT_MIN_LEN} символов).`,
    };
  }
  if (trimmed.length > BUG_REPORT_MAX_LEN) {
    return {
      valid: false,
      trimmed,
      error: `Описание не должно превышать ${BUG_REPORT_MAX_LEN} символов.`,
    };
  }
  return { valid: true, trimmed };
}

export function filterBugReports(
  reports: readonly BugReportItem[],
  statusFilter: 'ALL' | BugReportStatus,
  query = ''
): BugReportItem[] {
  const q = query.trim().toLowerCase();
  return reports
    .filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (q) {
        const haystack = [
          r.description,
          r.questionText,
          r.reporterName,
          r.courseTitle,
          r.sectionTitle,
          r.topicTitle,
          r.adminComment || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'OPEN' ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
}

export function loadPreviewBugReports(seed: readonly BugReportItem[]): BugReportItem[] {
  if (typeof window === 'undefined' || !window.localStorage) return [...seed];
  try {
    const raw = window.localStorage.getItem(PREVIEW_BUG_REPORTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as BugReportItem[];
    }
  } catch {
    // ignore invalid JSON
  }
  return [...seed];
}

export function savePreviewBugReports(items: readonly BugReportItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PREVIEW_BUG_REPORTS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function addPreviewBugReport(
  seed: readonly BugReportItem[],
  input: {
    question: QuestionItem;
    description: string;
    reporterUserId?: number;
    reporterName?: string;
  }
): BugReportItem {
  const existing = loadPreviewBugReports(seed);
  const nowIso = new Date().toISOString();
  const nextId = existing.reduce((max, r) => Math.max(max, r.id), 900) + 1;
  const item: BugReportItem = {
    id: nextId,
    questionId: input.question.id,
    questionText: input.question.text,
    twinVariant: input.question.prototypeQuestionId != null,
    prototypeQuestionId: input.question.prototypeQuestionId ?? null,
    courseId: 1,
    courseTitle: input.question.courseTitle || 'Учебный курс',
    sectionTitle: input.question.sectionTitle || 'Раздел',
    topicTitle: input.question.topicTitle || 'Тема',
    blockIndex: input.question.blockIndex ?? 0,
    blockTitle: input.question.blockTitle || `Блок ${(input.question.blockIndex ?? 0) + 1}`,
    reporterUserId: input.reporterUserId ?? -2,
    reporterName: input.reporterName?.trim() || 'Веб-ученик (демо)',
    description: input.description.trim(),
    status: 'OPEN',
    adminComment: null,
    createdAt: nowIso,
    resolvedAt: null,
  };
  savePreviewBugReports([item, ...existing]);
  return item;
}

export function updatePreviewBugReport(
  seed: readonly BugReportItem[],
  id: number,
  status: BugReportStatus,
  adminComment?: string
): BugReportItem[] {
  const existing = loadPreviewBugReports(seed);
  const comment = adminComment?.trim() ? adminComment.trim() : null;
  const next = existing.map((r) =>
    r.id === id
      ? {
          ...r,
          status,
          adminComment: comment,
          resolvedAt: status === 'RESOLVED' ? new Date().toISOString() : null,
        }
      : r
  );
  savePreviewBugReports(next);
  return next;
}

export function deletePreviewBugReport(seed: readonly BugReportItem[], id: number): BugReportItem[] {
  const existing = loadPreviewBugReports(seed);
  const next = existing.filter((r) => r.id !== id);
  savePreviewBugReports(next);
  return next;
}

function formatTxtTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('ru-RU');
  } catch {
    return iso;
  }
}

export function buildBugReportsExportFilename(
  statusFilter: 'ALL' | BugReportStatus,
  now = new Date()
): string {
  const dateStr = getTodayDateString(now);
  const suffix = statusFilter === 'OPEN' ? 'open' : statusFilter === 'RESOLVED' ? 'resolved' : 'all';
  return `bug-reports-${suffix}-${dateStr}.txt`;
}

export function formatBugReportsToTxt(
  reports: readonly BugReportItem[],
  opts?: {
    statusFilter?: 'ALL' | BugReportStatus;
    searchQuery?: string;
    generatedAt?: Date;
  }
): string {
  const statusFilter = opts?.statusFilter ?? 'ALL';
  const searchQuery = opts?.searchQuery?.trim() ?? '';
  const generatedAt = opts?.generatedAt ?? new Date();

  const openCount = reports.filter((r) => r.status === 'OPEN').length;
  const resolvedCount = reports.length - openCount;
  const filterLabel =
    statusFilter === 'OPEN' ? 'Открытые' : statusFilter === 'RESOLVED' ? 'Решённые' : 'Все';

  const lines: string[] = [
    'БАГРЕПОРТЫ ПО ВОПРОСАМ УЧЕБНОГО ПОРТАЛА',
    `Дата выгрузки: ${generatedAt.toLocaleString('ru-RU')}`,
    `Фильтр: ${filterLabel}`,
  ];
  if (searchQuery) {
    lines.push(`Поисковый запрос: ${searchQuery}`);
  }
  lines.push(
    `Всего в выгрузке: ${reports.length} (Открытые: ${openCount}, Решённые: ${resolvedCount})`,
    '========================================================================',
    ''
  );

  if (reports.length === 0) {
    lines.push('По заданным фильтрам багрепорты не найдены.');
    return lines.join('\n') + '\n';
  }

  reports.forEach((r, idx) => {
    const statusLabel = r.status === 'OPEN' ? 'Открыт' : 'Решён';
    lines.push(
      `[${idx + 1}] Багрепорт #${r.id} | Статус: ${statusLabel} | Создан: ${formatTxtTimestamp(r.createdAt)}`
    );
    if (r.resolvedAt) {
      lines.push(`Решён: ${formatTxtTimestamp(r.resolvedAt)}`);
    }
    lines.push(`Курс: ${r.courseTitle}`);
    lines.push(`Раздел: ${r.sectionTitle}`);
    lines.push(`Тема: ${r.topicTitle}`);
    lines.push(`Блок: ${r.blockTitle}`);
    lines.push(
      r.twinVariant
        ? `Вопрос #${r.questionId} [Вариант-двойник, осн. #${r.prototypeQuestionId ?? r.questionId}]`
        : `Вопрос #${r.questionId}`
    );
    lines.push(
      r.reporterUserId != null
        ? `Автор: ${r.reporterName} (ID: ${r.reporterUserId})`
        : `Автор: ${r.reporterName}`
    );
    lines.push('');
    lines.push('Текст вопроса:');
    lines.push(r.questionText);
    lines.push('');
    lines.push('Описание проблемы от ученика:');
    lines.push(r.description);
    if (r.adminComment && r.adminComment.trim()) {
      lines.push('');
      lines.push('Комментарий администратора:');
      lines.push(r.adminComment.trim());
    }
    lines.push('');
    lines.push('------------------------------------------------------------------------');
    lines.push('');
  });

  return lines.join('\n');
}

export function triggerTextFileDownload(content: string, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function clampTestQuestionsPerBlock(value?: number | null): number {
  if (value == null || !Number.isFinite(value)) return 2;
  return Math.max(1, Math.min(20, Math.round(value)));
}

export type AdminNotificationCategoryFilter = 'ALL' | 'UNREAD' | 'SERVER' | 'STORAGE' | 'REPORTS';

export const ADMIN_NOTIFICATIONS_STORAGE_KEY = 'lbt_preview_admin_notifications';

export function filterAdminNotifications(
  items: AdminNotificationItem[],
  filter: AdminNotificationCategoryFilter,
  search: string
): AdminNotificationItem[] {
  const q = search.trim().toLowerCase();
  return items.filter((item) => {
    if (filter === 'UNREAD' && item.read) return false;
    if (filter === 'SERVER' && !['STARTUP', 'SHUTDOWN', 'MAINTENANCE'].includes(item.type)) return false;
    if (filter === 'STORAGE' && !['BACKUP', 'LOG_ARCHIVE'].includes(item.type)) return false;
    if (filter === 'REPORTS' && !['BUG_REPORT', 'HOURLY_DIGEST'].includes(item.type)) return false;

    if (!q) return true;
    if (item.title && item.title.toLowerCase().includes(q)) return true;
    if (item.message && item.message.toLowerCase().includes(q)) return true;
    if (item.lines && item.lines.some((l) => l.toLowerCase().includes(q))) return true;
    return false;
  });
}

export function getNotificationBadge(type: AdminNotificationType): {
  label: string;
  color: NeonColor;
  icon: NeonIconName;
} {
  switch (type) {
    case 'STARTUP':
      return { label: 'СТАРТ СЕРВЕРА', color: 'green', icon: 'server' };
    case 'SHUTDOWN':
      return { label: 'ОСТАНОВКА', color: 'red', icon: 'alert' };
    case 'MAINTENANCE':
      return { label: 'РЕЖИМ ТО', color: 'amber', icon: 'wrench' };
    case 'BACKUP':
      return { label: 'БЭКАП БД', color: 'purple', icon: 'database' };
    case 'LOG_ARCHIVE':
      return { label: 'ЛОГИ СЕРВЕРА', color: 'cyan', icon: 'file-text' };
    case 'BUG_REPORT':
      return { label: 'БАГРЕПОРТ', color: 'orange', icon: 'bug' };
    case 'HOURLY_DIGEST':
      return { label: 'СВОДКА', color: 'blue', icon: 'bar-chart' };
    case 'SYSTEM_ALERT':
    default:
      return { label: 'СИСТЕМА', color: 'cyan', icon: 'alert' };
  }
}

export function formatNotificationRelativeTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    const now = Date.now();
    const diffMs = now - d.getTime();
    if (diffMs < 0 || Number.isNaN(diffMs)) {
      return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    }
    const sec = Math.floor(diffMs / 1000);
    if (sec < 60) return 'только что';
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min} мин. назад`;
    const hours = Math.floor(min / 60);
    if (hours < 24) return `${hours} ч. назад`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} дн. назад`;
    return d.toLocaleDateString('ru-RU');
  } catch {
    return isoString;
  }
}

export function loadPreviewNotifications(initialItems: AdminNotificationItem[]): AdminNotificationItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return initialItems;
    const raw = window.localStorage.getItem(ADMIN_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return initialItems;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : initialItems;
  } catch {
    return initialItems;
  }
}

export function savePreviewNotifications(items: AdminNotificationItem[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ADMIN_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage error
  }
}

export interface ParsedNotificationLine {
  text: string;
  bullet: boolean;
  icon?: NeonIconName;
  iconColor?: NeonColor;
}

export function stripNotificationEmojis(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D✓✔✕✖⚠⚡⭐]+/gu, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/:\s+(?=[.,!?;:])/g, ':')
    .trim();
}

export function parseNotificationLine(rawLine: string): ParsedNotificationLine {
  const trimmed = rawLine.trim();
  const bullet = /^([•·\-*]\s+)/.test(trimmed);
  const withoutBullet = bullet ? trimmed.replace(/^([•·\-*]\s+)/, '') : trimmed;

  let icon: NeonIconName | undefined;
  let iconColor: NeonColor | undefined;

  if (/[✅✔✓🟢]/.test(withoutBullet)) {
    icon = 'check-circle';
    iconColor = 'green';
  } else if (/[❌✖✕🔴🛑]/.test(withoutBullet)) {
    icon = 'x';
    iconColor = 'red';
  } else if (/[⚠🟡]/.test(withoutBullet)) {
    icon = 'alert';
    iconColor = 'amber';
  }

  const text = stripNotificationEmojis(withoutBullet);
  return icon ? { text, bullet, icon, iconColor } : { text, bullet };
}


