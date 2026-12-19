import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_STATS } from '../previewData';
import type { StatsData } from '../types';
import { NeonDot, NeonIcon, statusEmojiLabel, statusEmojiToDotColor, testStatusLabel } from './NeonIcon';

interface StatsTabProps {
  previewMode: boolean;
  onOpenCourse?: (courseId: number) => void;
  onNotify: (msg: string) => void;
}

export function formatStudyDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} ч ${m} мин`;
  return `${m} мин`;
}

export function StatsTab({ previewMode, onOpenCourse, onNotify }: StatsTabProps) {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = async () => {
    setLoading(true);
    try {
      const data = previewMode ? PREVIEW_STATS : await api.getStats();
      setStats(data);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки статистики');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, [previewMode]);

  const handleDownloadStats = async () => {
    if (previewMode) {
      onNotify('PDF статистики доступен при подключении к Spring Boot серверу');
      return;
    }
    try {
      onNotify('Генерируем PDF статистики...');
      await api.downloadStatsPdf();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка выгрузки PDF');
    }
  };

  return (
    <div className="lbt-card space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="lbt-card-title mb-0">
          <NeonIcon name="bar-chart" color="purple" size={15} />
          Статистика обучения
        </span>
        <div className="flex gap-2">
          <button type="button" className="lbt-btn text-xs" onClick={loadStats}>
            <NeonIcon name="refresh" color="cyan" size={14} />
            Обновить
          </button>
          <button type="button" className="lbt-btn primary text-xs" onClick={handleDownloadStats}>
            <NeonIcon name="download" color="cyan" size={14} />
            Скачать PDF
          </button>
        </div>
      </div>

      {loading || !stats ? (
        <div className="h-32 rounded-xl bg-[#232937]/60 animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="metric-box">
              <div className="text-lg font-bold text-[#4fc3f7] tabular-nums">{stats.totalStartedCourses}</div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Начато курсов</div>
            </div>
            <div className="metric-box">
              <div className="text-lg font-bold text-[#22c55e] tabular-nums">{stats.completedCourses}</div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Пройдено</div>
            </div>
            <div className="metric-box">
              <div className="text-lg font-bold text-[#a78bfa] tabular-nums">
                {formatStudyDuration(stats.totalStudySeconds)}
              </div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Время учёбы</div>
            </div>
            <div className="metric-box">
              <div className="text-lg font-bold text-[#f59e0b] tabular-nums">{stats.mistakeCount}</div>
              <div className="text-[11px] text-[#8b94a8] mt-1">Ошибок в работе</div>
            </div>
          </div>

          <div className="metric-row">
            <NeonIcon name="flame" color="orange" size={16} />
            <div className="flex-1 min-w-0">
              <div className="text-xs text-[#8b94a8]">Самый трудный курс</div>
              <div className="text-sm font-semibold text-[#e8ecf3] truncate">{stats.hardestCourse}</div>
            </div>
          </div>

          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#8b94a8] mb-2">
              Прогресс по курсам
            </div>
            {stats.courses.length === 0 ? (
              <p className="text-xs text-[#8b94a8]">Нет курсов с вопросами.</p>
            ) : (
              <div className="space-y-2">
                {stats.courses.map((row) => (
                  <button
                    key={row.courseId}
                    type="button"
                    onClick={() => onOpenCourse?.(row.courseId)}
                    className={`svc-card w-full text-left space-y-2 block ${
                      onOpenCourse ? 'cursor-pointer hover:border-[#4fc3f7]/60 transition-colors' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <NeonDot
                          color={statusEmojiToDotColor(row.status)}
                          title={statusEmojiLabel(row.status)}
                          scope="course"
                          emoji={row.status}
                          testStatus={row.testStatus}
                        />
                        <span className="text-sm font-semibold text-[#e8ecf3] truncate">{row.title}</span>
                        {row.withDistinction && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#f59e0b]/15 text-[#fbbf24] border border-[#f59e0b]/40 shrink-0">
                            <NeonIcon name="award" color="amber" size={12} />
                            С отличием
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                        <span className="text-xs font-mono text-[#4fc3f7] tabular-nums">
                          {row.percent}% ({row.answered}/{row.total})
                        </span>
                        {onOpenCourse && <NeonIcon name="chevron-right" color="muted" size={14} />}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#8b94a8]">
                      <span className="inline-flex items-center gap-1.5">
                        <NeonDot
                          color={statusEmojiToDotColor(row.testStatus)}
                          scope="test"
                          emoji={row.testStatus}
                        />
                        <span>
                          Итоговый тест:{' '}
                          <span className="text-[#e8ecf3] font-medium">{testStatusLabel(row.testStatus)}</span>
                        </span>
                      </span>
                    </div>
                    <div className="h-2 bg-[#0d0f14] rounded-full overflow-hidden border border-[#2a3040]">
                      <div
                        className="h-full transition-all duration-300"
                        style={{
                          width: `${row.percent}%`,
                          background:
                            row.percent === 100
                              ? 'var(--ok)'
                              : 'linear-gradient(90deg, var(--accent), var(--accent2))',
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
