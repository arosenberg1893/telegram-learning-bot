import type { CourseSummary } from '../types';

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

export function detectToastTone(message: string): ToastTone {
  const m = message.toLowerCase();
  if (
    m.includes('ошибк') ||
    m.includes('не удал') ||
    m.includes('неверн') ||
    m.includes('отключ') ||
    m.includes('не найден') ||
    m.includes('истёк')
  ) {
    return 'error';
  }
  if (
    m.includes('обслужив') ||
    m.includes('предпросмотр') ||
    m.includes('доступен при') ||
    m.includes('введите')
  ) {
    return 'warn';
  }
  if (
    m.includes('✓') ||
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
    m.includes('отправлен')
  ) {
    return 'success';
  }
  return 'info';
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
