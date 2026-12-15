import type { CourseSummary, QuestionItem } from '../types';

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
    .replace(/^[\s✓✔✅❌✕✖⚠🎉🚀👑🔥]+/u, '')
    .replace(/^\uFE0F+\s*/u, '')
    .trim();
}

export function detectToastTone(message: string): ToastTone {
  const m = message.toLowerCase();
  if (
    m.includes('❌') ||
    m.includes('✕') ||
    m.includes('ошибк') ||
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
    m.includes('введите') ||
    m.includes('сначала') ||
    m.includes('заблокир') ||
    m.includes('менее 50%')
  ) {
    return 'warn';
  }
  if (
    m.includes('✓') ||
    m.includes('✅') ||
    m.includes('верно') ||
    m.includes('сохран') ||
    m.includes('успеш') ||
    m.includes('выполнен') ||
    m.includes('подтвержден') ||
    m.includes('объедин') ||
    m.includes('сброшен') ||
    m.includes('создан') ||
    m.includes('пройден') ||
    m.includes('скопирован') ||
    m.includes('отправлен') ||
    m.includes('обновл') ||
    m.includes('добавлен') ||
    m.includes('удалён') ||
    m.includes('импортирован') ||
    m.includes('восстановлен')
  ) {
    return 'success';
  }
  return 'info';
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

export function computeTopicUnlockedList<T extends { questionCount: number; testStatus: string }>(
  topics: readonly T[],
  strictMode: boolean
): boolean[] {
  if (topics.length === 0) return [];
  if (!strictMode) return topics.map(() => true);
  return topics.map((_, idx) => {
    if (idx === 0) return true;
    const prev = topics[idx - 1];
    return prev.questionCount === 0 || isTestPassedStatus(prev.testStatus);
  });
}

export function computeSectionTestUnlocked<T extends { questionCount: number; testStatus: string }>(
  topics: readonly T[],
  strictMode: boolean
): boolean {
  if (!strictMode) return true;
  return topics.every((t) => t.questionCount === 0 || isTestPassedStatus(t.testStatus));
}

export function computeSectionUnlockedList<T extends { questionCount?: number; testStatus: string }>(
  sections: readonly T[],
  strictMode: boolean
): boolean[] {
  if (sections.length === 0) return [];
  if (!strictMode) return sections.map(() => true);
  return sections.map((_, idx) => {
    if (idx === 0) return true;
    const prev = sections[idx - 1];
    return (prev.questionCount ?? 0) === 0 || isTestPassedStatus(prev.testStatus);
  });
}

export function computeCourseTestUnlocked<T extends { questionCount?: number; testStatus: string }>(
  sections: readonly T[],
  strictMode: boolean
): boolean {
  if (!strictMode) return true;
  return sections.every((s) => (s.questionCount ?? 0) === 0 || isTestPassedStatus(s.testStatus));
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
