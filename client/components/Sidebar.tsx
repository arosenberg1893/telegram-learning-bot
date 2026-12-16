import React, { useEffect, useState } from 'react';
import type { AdminOverview, AuthSession, ResumeStudyInfo, StatsData } from '../types';
import { NeonDot, NeonIcon } from './NeonIcon';
import { formatStudyDuration } from './StatsTab';
import { getDueSrsCards, loadUserBookmarks, loadUserStreak } from '../utils/uiHelpers';

interface SidebarProps {
  session: AuthSession;
  previewMode: boolean;
  stats: StatsData | null;
  resumeInfo: ResumeStudyInfo | null;
  adminOverview: AdminOverview | null;
  onNavigate: (tab: 'courses' | 'mistakes' | 'stats' | 'settings' | 'admin' | 'runner') => void;
  onResumeLearning: () => void;
}

function formatTimerMMSS(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function Sidebar({
  session,
  previewMode,
  stats,
  resumeInfo,
  adminOverview,
  onNavigate,
  onResumeLearning,
}: SidebarProps) {
  const streak = loadUserStreak(session.userId);
  const bookmarks = loadUserBookmarks(session.userId);
  const dueSrsCards = getDueSrsCards(session.userId);
  const goalReached = streak.todayAnswers >= streak.dailyGoal;

  const [focusMinutes, setFocusMinutes] = useState<15 | 25>(25);
  const [focusSecondsLeft, setFocusSecondsLeft] = useState(25 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusSecondsLeft((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning]);

  const selectFocusPreset = (mins: 15 | 25) => {
    setFocusRunning(false);
    setFocusMinutes(mins);
    setFocusSecondsLeft(mins * 60);
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <span>Состояние портала</span>
        <span className="flex items-center gap-1.5 text-[11px] normal-case tracking-normal text-[#e8ecf3]">
          <NeonDot color={previewMode ? 'amber' : 'green'} />
          {previewMode ? 'Предпросмотр' : 'Онлайн'}
        </span>
      </div>

      <div className="sidebar-body space-y-3">
        <div className="svc-card space-y-1.5">
          <div className="flex items-center gap-2">
            <NeonIcon name={session.admin ? 'crown' : 'user'} color={session.admin ? 'amber' : 'cyan'} size={16} />
            <span className="text-sm font-bold text-[#e8ecf3] truncate">{session.name}</span>
          </div>
          <div className="text-xs text-[#8b94a8]">
            {session.admin ? 'Роль: Администратор' : 'Роль: Ученик'}
          </div>
          <div className="text-[11px] text-[#5f6879]">
            Платформы:{' '}
            {session.platforms.length > 0 ? session.platforms.join(' + ') : 'Веб-портал'}
          </div>
        </div>

        <div className="svc-card space-y-2 border-[#f59e0b]/35 bg-gradient-to-b from-[#f59e0b]/10 to-transparent">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#fbbf24] flex items-center gap-1.5">
              <NeonIcon name="flame" color="amber" size={14} />
              Серия учёбы
            </span>
            <span className="text-xs font-bold text-[#fbbf24] tabular-nums">
              {streak.currentStreak} {streak.currentStreak === 1 ? 'день' : streak.currentStreak >= 2 && streak.currentStreak <= 4 ? 'дня' : 'дней'}
            </span>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#8b94a8]">
              <span>Цель дня: ответы</span>
              <span className="text-[#e8ecf3] font-mono tabular-nums">
                {streak.todayAnswers} / {streak.dailyGoal}
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#232937] rounded-full overflow-hidden">
              <div
                className="h-full transition-all duration-300 rounded-full"
                style={{
                  width: `${Math.min(100, Math.round((streak.todayAnswers / streak.dailyGoal) * 100))}%`,
                  background: goalReached ? '#22c55e' : 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                }}
              />
            </div>
            {goalReached && (
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#22c55e] pt-0.5">
                <NeonIcon name="check-circle" color="green" size={12} />
                <span>Цель дня выполнена!</span>
              </div>
            )}
          </div>
        </div>

        {resumeInfo?.available && resumeInfo.topicId && (
          <div className="svc-card space-y-2 border-[#4fc3f7]/35">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#4fc3f7] flex items-center gap-1.5">
              <NeonIcon name="play" color="cyan" size={13} />
              Последняя тема
            </div>
            <div className="text-xs font-semibold text-[#e8ecf3] leading-snug">{resumeInfo.topicTitle}</div>
            <div className="text-[11px] text-[#8b94a8] truncate">
              {resumeInfo.courseTitle} · Блок {resumeInfo.blockIndex + 1}
              {resumeInfo.totalBlocks > 0 ? ` из ${resumeInfo.totalBlocks}` : ''}
            </div>
            <button type="button" className="lbt-btn primary w-full text-xs min-h-[34px] py-1.5" onClick={onResumeLearning}>
              <NeonIcon name="play" color="cyan" size={13} />
              Продолжить
            </button>
          </div>
        )}

        {stats && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#8b94a8] px-1">
              Учебный прогресс
            </div>
            <div className="metric-row clickable" onClick={() => onNavigate('stats')}>
              <NeonIcon name="book" color="cyan" size={15} />
              <div className="flex-1 text-xs text-[#8b94a8]">Начато курсов</div>
              <div className="text-xs font-bold text-[#e8ecf3] tabular-nums">{stats.totalStartedCourses}</div>
            </div>
            <div className="metric-row clickable" onClick={() => onNavigate('stats')}>
              <NeonIcon name="check-circle" color="green" size={15} />
              <div className="flex-1 text-xs text-[#8b94a8]">Завершено</div>
              <div className="text-xs font-bold text-[#22c55e] tabular-nums">{stats.completedCourses}</div>
            </div>
            <div
              className="metric-row clickable"
              onClick={() => {
                onNavigate('courses');
                setTimeout(() => window.dispatchEvent(new CustomEvent('lbt-open-bookmarks')), 0);
              }}
            >
              <NeonIcon name="star" color="amber" size={15} />
              <div className="flex-1 text-xs text-[#8b94a8]">В конспекте</div>
              <div className="text-xs font-bold text-[#fbbf24] tabular-nums">{bookmarks.length}</div>
            </div>
            {dueSrsCards.length > 0 && (
              <div
                className="metric-row clickable border-[#4fc3f7]/35 bg-[#4fc3f7]/5"
                onClick={() => onNavigate('mistakes')}
                title="Карточки интервального повторения на сегодня"
              >
                <NeonIcon name="refresh" color="cyan" size={15} />
                <div className="flex-1 text-xs text-[#e8ecf3] font-medium">Повторить сегодня</div>
                <div className="text-xs font-bold text-[#4fc3f7] tabular-nums">{dueSrsCards.length}</div>
              </div>
            )}
            <div className="metric-row clickable" onClick={() => onNavigate('mistakes')}>
              <NeonIcon name="alert" color={stats.mistakeCount > 0 ? 'orange' : 'green'} size={15} />
              <div className="flex-1 text-xs text-[#8b94a8]">Ошибок</div>
              <div className="text-xs font-bold text-[#e8ecf3] tabular-nums">{stats.mistakeCount}</div>
            </div>
            <div className="metric-row clickable" onClick={() => onNavigate('stats')}>
              <NeonIcon name="clock" color="purple" size={15} />
              <div className="flex-1 text-xs text-[#8b94a8]">Время учёбы</div>
              <div className="text-xs font-bold text-[#e8ecf3] tabular-nums">
                {formatStudyDuration(stats.totalStudySeconds)}
              </div>
            </div>
          </div>
        )}

        <div className="svc-card space-y-2 border-[#a855f7]/30">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#d8b4fe] flex items-center gap-1.5">
              <NeonIcon name="clock" color="purple" size={13} />
              Таймер потока
            </span>
            <div className="flex items-center gap-1">
              {([15, 25] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors ${
                    focusMinutes === m
                      ? 'border-[#a855f7]/60 bg-[#a855f7]/20 text-[#e9d5ff]'
                      : 'border-[#2a3040] bg-[#0d0f14]/60 text-[#8b94a8] hover:text-[#e8ecf3]'
                  }`}
                  onClick={() => selectFocusPreset(m)}
                >
                  {m}м
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`font-mono text-base font-bold tabular-nums ${
                focusSecondsLeft === 0 ? 'text-[#22c55e]' : focusRunning ? 'text-[#4fc3f7]' : 'text-[#e8ecf3]'
              }`}
            >
              {focusSecondsLeft === 0 ? 'Перерыв!' : formatTimerMMSS(focusSecondsLeft)}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={`lbt-btn text-[11px] min-h-[28px] py-1 px-2 ${focusRunning ? 'warn' : 'primary'}`}
                onClick={() => {
                  if (focusSecondsLeft === 0) {
                    setFocusSecondsLeft(focusMinutes * 60);
                    setFocusRunning(true);
                  } else {
                    setFocusRunning((r) => !r);
                  }
                }}
              >
                {focusRunning ? 'Пауза' : focusSecondsLeft === 0 ? 'Заново' : 'Старт'}
              </button>
              <button
                type="button"
                className="lbt-btn text-[11px] min-h-[28px] py-1 px-2"
                title="Сбросить таймер"
                onClick={() => selectFocusPreset(focusMinutes)}
              >
                <NeonIcon name="refresh" color="muted" size={12} />
              </button>
            </div>
          </div>
        </div>

        {session.admin && adminOverview && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#8b94a8] px-1">
              Администрирование
            </div>
            <div className="metric-row clickable" onClick={() => onNavigate('admin')}>
              <NeonIcon name="image" color={adminOverview.pendingImagesCount > 0 ? 'amber' : 'green'} size={15} />
              <div className="flex-1 text-xs text-[#8b94a8]">Ожидают фото</div>
              <div className="text-xs font-bold text-[#e8ecf3] tabular-nums">{adminOverview.pendingImagesCount}</div>
            </div>
            <div className="metric-row clickable" onClick={() => onNavigate('admin')}>
              <NeonIcon name="database" color="purple" size={15} />
              <div className="flex-1 text-xs text-[#8b94a8]">Бэкапов в облаке</div>
              <div className="text-xs font-bold text-[#e8ecf3] tabular-nums">{adminOverview.backupsCount}</div>
            </div>
            <div className="metric-row clickable" onClick={() => onNavigate('admin')}>
              <NeonDot color={adminOverview.maintenanceMode ? 'amber' : 'green'} />
              <div className="flex-1 text-xs text-[#8b94a8]">Режим ТО</div>
              <div className="text-xs font-bold text-[#e8ecf3]">
                {adminOverview.maintenanceMode ? 'Включён' : 'Выключен'}
              </div>
            </div>
          </div>
        )}

        <div className="svc-card text-[11px] text-[#8b94a8] leading-relaxed space-y-2">
          <div className="font-semibold text-[#e8ecf3] flex items-center justify-between gap-1.5">
            <span className="flex items-center gap-1.5">
              <NeonIcon name="link" color="cyan" size={13} />
              Синхронизация каналов
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(['TELEGRAM', 'VK'] as const).map((ch) => {
              const connected = session.platforms.includes(ch);
              return (
                <div
                  key={ch}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] ${
                    connected
                      ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#dcfce7]'
                      : 'border-[#2a3040] bg-[#0d0f14]/70 text-[#8b94a8]'
                  }`}
                >
                  <NeonDot color={connected ? 'green' : 'gray'} />
                  <span>{ch === 'TELEGRAM' ? 'Telegram' : 'ВКонтакте'}</span>
                </div>
              );
            })}
          </div>
          {session.platforms.length < 2 && (
            <button
              type="button"
              className="lbt-btn text-[11px] w-full min-h-[30px] py-1"
              onClick={() => onNavigate('settings')}
            >
              <NeonIcon name="link" color="cyan" size={12} />
              Привязать бота (/web)
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
