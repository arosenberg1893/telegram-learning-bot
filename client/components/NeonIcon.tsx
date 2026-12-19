import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type NeonColor =
  | 'cyan'
  | 'purple'
  | 'green'
  | 'amber'
  | 'orange'
  | 'red'
  | 'blue'
  | 'muted'
  | 'default';

export type NeonIconName =
  | 'bot'
  | 'book'
  | 'layers'
  | 'file-text'
  | 'check-circle'
  | 'check'
  | 'x-circle'
  | 'x'
  | 'alert'
  | 'search'
  | 'bar-chart'
  | 'pie-chart'
  | 'clock'
  | 'settings'
  | 'link'
  | 'database'
  | 'archive'
  | 'upload'
  | 'download'
  | 'refresh'
  | 'trash'
  | 'edit'
  | 'plus'
  | 'play'
  | 'lock'
  | 'unlock'
  | 'shield'
  | 'key'
  | 'user'
  | 'crown'
  | 'image'
  | 'terminal'
  | 'server'
  | 'wrench'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'globe'
  | 'zap'
  | 'flame'
  | 'star'
  | 'mail'
  | 'send'
  | 'copy'
  | 'maximize'
  | 'minimize'
  | 'chevron-up'
  | 'rocket'
  | 'award'
  | 'bug'
  | 'bell';

const PATHS: Record<NeonIconName, React.ReactNode> = {
  mail: (
    <>
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </>
  ),
  send: (
    <>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </>
  ),
  bot: (
    <>
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2M20 14h2M15 13v2M9 13v2" />
    </>
  ),
  book: (
    <>
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
    </>
  ),
  layers: (
    <>
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </>
  ),
  'file-text': (
    <>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M10 9H8M16 13H8M16 17H8" />
    </>
  ),
  'check-circle': (
    <>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <path d="m9 11 3 3L22 4" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  'x-circle': (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="m15 9-6 6M9 9l6 6" />
    </>
  ),
  x: <path d="M18 6 6 18M6 6l12 12" />,
  alert: (
    <>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  'bar-chart': (
    <>
      <line x1="12" x2="12" y1="20" y2="10" />
      <line x1="18" x2="18" y1="20" y2="4" />
      <line x1="6" x2="6" y1="20" y2="16" />
    </>
  ),
  'pie-chart': (
    <>
      <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
      <path d="M22 12A10 10 0 0 0 12 2v10z" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M3 5V19A9 3 0 0 0 21 19V5" />
      <path d="M3 12A9 3 0 0 0 21 12" />
    </>
  ),
  archive: (
    <>
      <rect width="20" height="5" x="2" y="3" rx="1" />
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4" />
    </>
  ),
  upload: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
    </>
  ),
  download: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </>
  ),
  refresh: (
    <>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6" />
    </>
  ),
  edit: (
    <>
      <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" />
    </>
  ),
  plus: <path d="M5 12h14M12 5v14" />,
  play: <polygon points="6 3 20 12 6 21 6 3" />,
  lock: (
    <>
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </>
  ),
  unlock: (
    <>
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </>
  ),
  shield: (
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
  ),
  key: (
    <>
      <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" />
      <path d="m21 2-9.6 9.6" />
      <circle cx="7.5" cy="15.5" r="5.5" />
    </>
  ),
  user: (
    <>
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </>
  ),
  crown: (
    <path d="M4 7l4 5 4-7 4 7 4-5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
  ),
  image: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </>
  ),
  terminal: (
    <>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" x2="20" y1="19" y2="19" />
    </>
  ),
  server: (
    <>
      <rect width="20" height="8" x="2" y="2" rx="2" ry="2" />
      <rect width="20" height="8" x="2" y="14" rx="2" ry="2" />
      <line x1="6" x2="6.01" y1="6" y2="6" />
      <line x1="6" x2="6.01" y1="18" y2="18" />
    </>
  ),
  wrench: (
    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
  ),
  'chevron-left': <path d="m15 18-6-6 6-6" />,
  'chevron-right': <path d="m9 18 6-6-6-6" />,
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </>
  ),
  zap: (
    <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
  ),
  flame: (
    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  ),
  star: (
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  ),
  copy: (
    <>
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  maximize: (
    <>
      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
    </>
  ),
  minimize: (
    <>
      <path d="M8 3v3a2 2 0 0 1-2 2H3" />
      <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
      <path d="M3 16h3a2 2 0 0 1 2 2v3" />
      <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
    </>
  ),
  'chevron-up': <path d="m18 15-6-6-6 6" />,
  rocket: (
    <>
      <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
      <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
      <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
      <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
    </>
  ),
  award: (
    <>
      <circle cx="12" cy="8" r="6" />
      <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
    </>
  ),
  bug: (
    <>
      <path d="m8 2 1.88 1.88" />
      <path d="M14.12 3.88 16 2" />
      <path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6" />
      <path d="M12 20v-9" />
      <path d="M6.53 9C4.6 8.8 3 7.1 3 5" />
      <path d="M6 13H2" />
      <path d="M3 21c0-2.1 1.7-3.9 3.8-4" />
      <path d="M20.97 5c0 2.1-1.6 3.8-3.5 4" />
      <path d="M22 13h-4" />
      <path d="M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ),
};

export function NeonIcon({
  name,
  color = 'cyan',
  size = 16,
  className = '',
}: {
  name: NeonIconName;
  color?: NeonColor;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={`svg-neon ${color} ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

export type StatusDotScope = 'topic' | 'section' | 'course' | 'test';

export function statusEmojiToDotColor(emoji?: string): 'green' | 'amber' | 'red' | 'gray' {
  if (emoji === '🟢') return 'green';
  if (emoji === '🟡') return 'amber';
  if (emoji === '🔴') return 'red';
  return 'gray';
}

export function statusEmojiLabel(emoji?: string): string {
  if (emoji === '🟢') return 'Завершён';
  if (emoji === '🟡') return 'В процессе';
  if (emoji === '🔴') return 'Нужно повторить';
  return 'Не начат';
}

export function testStatusLabel(emoji?: string): string {
  if (emoji === '🟢') return '100% (сдан)';
  if (emoji === '🟡') return '50–99%';
  if (emoji === '🔴') return '<50%';
  return 'не сдавался';
}

export function NeonDot({
  color = 'gray',
  title,
  scope,
  emoji,
  testStatus,
}: {
  color?: 'green' | 'amber' | 'orange' | 'red' | 'gray';
  title?: string;
  scope?: StatusDotScope;
  emoji?: string;
  testStatus?: string;
}) {
  const dotRef = useRef<HTMLSpanElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; above: boolean } | null>(null);

  const hasTooltip = Boolean(scope || title);

  const showTooltip = () => {
    if (!hasTooltip || !dotRef.current) return;
    const rect = dotRef.current.getBoundingClientRect();
    const tooltipW = scope ? 304 : 210;
    const left = Math.max(12, Math.min(rect.left + rect.width / 2 - tooltipW / 2, window.innerWidth - tooltipW - 12));
    const above = rect.top > 260;
    const top = above ? rect.top - 8 : rect.bottom + 8;
    setCoords({ left, top, above });
  };

  const hideTooltip = () => setCoords(null);

  const scopeTitle =
    scope === 'topic'
      ? 'Статус темы'
      : scope === 'section'
        ? 'Статус раздела'
        : scope === 'course'
          ? 'Статус курса'
          : 'Итоговый тест';
  const currentLabel = title || (scope === 'test' ? testStatusLabel(emoji) : statusEmojiLabel(emoji));

  return (
    <>
      <span
        ref={dotRef}
        className={`neon-dot ${color} ${hasTooltip ? 'help' : ''}`.trim()}
        title={hasTooltip ? currentLabel : undefined}
        tabIndex={hasTooltip ? 0 : undefined}
        aria-label={hasTooltip ? currentLabel : undefined}
        onMouseEnter={showTooltip}
        onMouseLeave={hideTooltip}
        onFocus={showTooltip}
        onBlur={hideTooltip}
      />
      {coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="neon-dot-tooltip"
            style={{
              left: coords.left,
              top: coords.top,
              width: scope ? 304 : 'auto',
              transform: coords.above ? 'translateY(-100%)' : 'none',
            }}
            role="tooltip"
          >
            {scope === 'test' ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-semibold text-[#e8ecf3]">
                  <span className={`neon-dot ${color} shrink-0`} />
                  <span>
                    {scopeTitle}: {currentLabel}
                  </span>
                </div>
                <div className="border-t border-[#2a3040] pt-1.5 space-y-1 text-[11px] text-[#8b94a8]">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot green shrink-0" />
                      <span>100% (нужно для завершения)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot amber shrink-0" />
                      <span>50–99%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot red shrink-0" />
                      <span>&lt;50%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot gray shrink-0" />
                      <span>не сдавался</span>
                    </span>
                  </div>
                </div>
              </div>
            ) : scope ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-semibold text-[#e8ecf3]">
                  <span className={`neon-dot ${color} shrink-0`} />
                  <span>
                    {scopeTitle}: {currentLabel}
                  </span>
                </div>

                <div className="border-t border-[#2a3040] pt-1.5 space-y-1 text-[11px] text-[#8b94a8]">
                  {scope === 'topic' ? (
                    <>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot green mt-1 shrink-0" />
                        <span>На все вопросы темы в последний раз дан верный ответ и тест темы сдан на 100%.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot amber mt-1 shrink-0" />
                        <span>Изучение начато (≥ 50% верных ответов), есть пропуски или тест темы сдан не на 100%.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot red mt-1 shrink-0" />
                        <span>Менее 50% верных ответов — тему стоит повторить.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot gray mt-1 shrink-0" />
                        <span>Обучение не начато и тест темы не сдавался.</span>
                      </div>
                    </>
                  ) : scope === 'section' ? (
                    <>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot green mt-1 shrink-0" />
                        <span>Все темы раздела завершены (вопросы и тесты тем = 100%) и тест раздела сдан на 100%.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot amber mt-1 shrink-0" />
                        <span>Есть незавершённые темы (≥ 50% верных ответов) или тест раздела сдан не на 100%.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot red mt-1 shrink-0" />
                        <span>Менее 50% верных ответов в разделе — рекомендуется повторение.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot gray mt-1 shrink-0" />
                        <span>Обучение не начато и тесты не сдавались.</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot green mt-1 shrink-0" />
                        <span>Все разделы сданы, в каждом банке решено ≥ 50% вопросов и итоговый тест курса сдан.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot amber mt-1 shrink-0" />
                        <span>Обучение в процессе: выполнены не все условия завершения курса.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot red mt-1 shrink-0" />
                        <span>Менее 50% верных ответов в курсе — требуется повторение.</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <span className="neon-dot gray mt-1 shrink-0" />
                        <span>Обучение не начато и тесты не сдавались.</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="border-t border-[#2a3040] pt-1.5 space-y-1 text-[11px] text-[#8b94a8]">
                  {testStatus ? (
                    <div className="flex items-center gap-1.5 font-medium text-[#e8ecf3]">
                      <span className={`neon-dot ${statusEmojiToDotColor(testStatus)} shrink-0`} />
                      <span>Итоговый тест: {testStatusLabel(testStatus)}</span>
                    </div>
                  ) : (
                    <div className="font-medium text-[#e8ecf3]">Критерии итогового теста:</div>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot green shrink-0" />
                      <span>100%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot amber shrink-0" />
                      <span>50–99%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot red shrink-0" />
                      <span>&lt;50%</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="neon-dot gray shrink-0" />
                      <span>не сдавался</span>
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 font-medium text-[#e8ecf3]">
                <span className={`neon-dot ${color} shrink-0`} />
                <span>{currentLabel}</span>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
