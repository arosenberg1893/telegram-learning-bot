import React, { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_MISTAKES } from '../previewData';
import type { QuestionItem } from '../types';
import {
  formatSrsIntervalLabel,
  getDueSrsCards,
  loadUserSrsMap,
  seedSrsFromMistakes,
  type SrsCard,
} from '../utils/uiHelpers';
import { RichContent } from './ContentFormatting';
import { BugReportModal } from './BugReportModal';
import { NeonIcon } from './NeonIcon';
import { TestRunner } from './TestRunner';

interface MistakesTabProps {
  previewMode: boolean;
  userId?: number;
  userName?: string;
  autoNextOnCorrect?: boolean;
  onOpenTopic?: (topicId: number, blockIndex?: number) => void;
  onNotify: (msg: string) => void;
  onProgressChanged?: () => void;
}

interface MistakeGroup {
  key: string;
  courseTitle: string;
  topicTitle: string;
  topicId?: number | null;
  items: QuestionItem[];
}

export function MistakesTab({
  previewMode,
  userId,
  userName,
  autoNextOnCorrect = true,
  onOpenTopic,
  onNotify,
  onProgressChanged,
}: MistakesTabProps) {
  const [mistakes, setMistakes] = useState<QuestionItem[]>([]);
  const [srsMap, setSrsMap] = useState<Record<number, SrsCard>>(() => loadUserSrsMap(userId));
  const [practiceQuestions, setPracticeQuestions] = useState<QuestionItem[]>([]);
  const [practiceTitle, setPracticeTitle] = useState('Работа над ошибками');
  const [loading, setLoading] = useState(true);
  const [practicing, setPracticing] = useState(false);
  const [bugReportQuestion, setBugReportQuestion] = useState<QuestionItem | null>(null);

  const loadMistakes = async () => {
    setLoading(true);
    try {
      const list = previewMode ? PREVIEW_MISTAKES : await api.getMistakes();
      setMistakes(list);
      const seeded = seedSrsFromMistakes(userId, list);
      setSrsMap({ ...seeded });
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки списка ошибок');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMistakes();
  }, [previewMode, userId]);

  const dueCards = useMemo(() => {
    void srsMap;
    return getDueSrsCards(userId);
  }, [userId, srsMap]);

  const scheduledCardsCount = useMemo(() => {
    const all = Object.values(srsMap);
    return all.filter((c) => c.repetitions > 0 && c.nextReviewAt > Date.now()).length;
  }, [srsMap]);

  const groups = useMemo<MistakeGroup[]>(() => {
    const map = new Map<string, MistakeGroup>();
    for (const q of mistakes) {
      const courseTitle = q.courseTitle || '';
      const topicTitle = q.topicTitle || 'Без темы';
      const key = `${courseTitle}::${q.topicId ?? topicTitle}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(q);
      } else {
        map.set(key, {
          key,
          courseTitle,
          topicTitle,
          topicId: q.topicId,
          items: [q],
        });
      }
    }
    return Array.from(map.values());
  }, [mistakes]);

  const startPractice = (qs: QuestionItem[], title: string) => {
    if (qs.length === 0) return;
    setPracticeQuestions(qs);
    setPracticeTitle(title);
    setPracticing(true);
  };

  if (practicing) {
    return (
      <TestRunner
        title={practiceTitle}
        questions={practiceQuestions}
        learningMode={true}
        autoNextOnCorrect={autoNextOnCorrect}
        userId={userId}
        userName={userName}
        previewMode={previewMode}
        onMistakeResolved={(qid) => {
          setMistakes((prev) => prev.filter((m) => m.id !== qid));
          if (previewMode) {
            const pIdx = PREVIEW_MISTAKES.findIndex((m) => m.id === qid);
            if (pIdx !== -1) PREVIEW_MISTAKES.splice(pIdx, 1);
          }
          setSrsMap({ ...loadUserSrsMap(userId) });
          onProgressChanged?.();
        }}
        onExit={() => {
          setPracticing(false);
          loadMistakes();
        }}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="lbt-card border-[#a78bfa]/35 bg-gradient-to-br from-[#a78bfa]/10 to-transparent space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <NeonIcon name="clock" color="purple" size={16} />
            <div>
              <h2 className="text-sm font-bold text-[#e8ecf3] m-0 leading-tight">
                Интервальное повторение (активная память)
              </h2>
              <p className="text-xs text-[#8b94a8] m-0 mt-0.5">
                Алгоритм возвращает сложные вопросы через 1 → 3 → 7 → 14 → 30 дней для долгосрочного запоминания
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="px-2.5 py-1 rounded-md bg-[#0d0f14]/80 border border-[#2a3040] text-xs tabular-nums">
              <span className="text-[#8b94a8]">Закреплено: </span>
              <span className="font-bold text-[#22c55e]">{scheduledCardsCount}</span>
            </div>
            <button
              type="button"
              disabled={dueCards.length === 0}
              className={`lbt-btn text-xs flex-1 sm:flex-none ${dueCards.length > 0 ? 'primary' : 'opacity-55'}`}
              onClick={() =>
                startPractice(
                  dueCards.map((c) => c.question),
                  `Интервальное повторение (${dueCards.length})`
                )
              }
            >
              <NeonIcon name="zap" color="cyan" size={14} />
              {dueCards.length > 0
                ? `Повторить (${dueCards.length})`
                : 'На сегодня всё'}
            </button>
          </div>
        </div>
      </div>

      <div className="lbt-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="lbt-card-title mb-0">
            <NeonIcon name="alert" color="orange" size={15} />
            Работа над ошибками ({mistakes.length})
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="lbt-btn text-xs" onClick={loadMistakes}>
              <NeonIcon name="refresh" color="cyan" size={14} />
              Обновить
            </button>
            {mistakes.length > 0 && (
              <button
                type="button"
                className="lbt-btn primary text-xs"
                onClick={() => startPractice(mistakes, 'Работа над ошибками (все темы)')}
              >
                <NeonIcon name="play" color="cyan" size={14} />
                Исправить все ({mistakes.length})
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="h-24 rounded-xl bg-[#232937]/60 animate-pulse" />
        ) : mistakes.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <NeonIcon name="check-circle" color="green" size={32} className="mx-auto" />
            <div className="text-sm font-semibold text-[#e8ecf3]">Ошибочных вопросов нет</div>
            <p className="text-xs text-[#8b94a8]">
              Все ошибки отработаны — сложные карточки появятся здесь по расписанию интервального повторения.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {groups.map((group) => (
              <div key={group.key} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1.5 border-b border-[#2a3040]">
                  <div className="min-w-0">
                    {group.courseTitle && (
                      <div className="text-[11px] text-[#8b94a8] truncate">{group.courseTitle}</div>
                    )}
                    <div className="text-xs font-bold text-[#e8ecf3] truncate">
                      {group.topicTitle} · <span className="text-[#f59e0b] tabular-nums">{group.items.length} ош.</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {group.topicId && onOpenTopic && (
                      <button
                        type="button"
                        className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
                        onClick={() => onOpenTopic(group.topicId!, 0)}
                      >
                        <NeonIcon name="book" color="purple" size={13} />
                        К теории
                      </button>
                    )}
                    <button
                      type="button"
                      className="lbt-btn primary text-xs min-h-[32px] py-1 px-2.5"
                      onClick={() => startPractice(group.items, `Ошибки · ${group.topicTitle}`)}
                    >
                      <NeonIcon name="play" color="cyan" size={13} />
                      Отработать ({group.items.length})
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {group.items.map((q) => {
                    const srs = srsMap[q.id];
                    const srsStatus = formatSrsIntervalLabel(srs);
                    return (
                      <div key={q.id} className="metric-row stack-mobile items-start">
                        <div className="flex items-start gap-2.5 flex-1 min-w-0">
                          <NeonIcon name="x-circle" color="red" size={16} className="mt-0.5 shrink-0" />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="text-sm font-medium text-[#e8ecf3] break-words">
                              <RichContent text={q.text} />
                            </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#8b94a8]">
                            <span>{q.blockTitle}</span>
                            <span>·</span>
                            <span
                              className={`font-medium ${
                                srsStatus.due ? 'text-[#fbbf24]' : 'text-[#22c55e]'
                              }`}
                            >
                              {srsStatus.label}
                            </span>
                            {srs && srs.lapses > 1 && (
                              <>
                                <span>·</span>
                                <span className="text-[#fca5a5]">Повторов ошибок: {srs.lapses}</span>
                              </>
                            )}
                          </div>
                        </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto shrink-0">
                          <button
                            type="button"
                            className="lbt-btn text-xs min-h-[32px] py-1 px-2"
                            title="Сообщить об ошибке в этом вопросе"
                            onClick={() => setBugReportQuestion(q)}
                          >
                            <NeonIcon name="bug" color="amber" size={13} />
                            <span className="hidden sm:inline">Багрепорт</span>
                          </button>
                          {q.topicId && onOpenTopic && (
                            <button
                              type="button"
                              className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
                              title="Открыть блок с этим вопросом в теории"
                              onClick={() => onOpenTopic(q.topicId!, q.blockIndex ?? 0)}
                            >
                              Блок
                            </button>
                          )}
                          <button
                            type="button"
                            className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
                            onClick={() => startPractice([q], `Разбор вопроса · ${q.topicTitle}`)}
                          >
                            Решить
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <BugReportModal
        question={bugReportQuestion}
        previewMode={previewMode}
        userId={userId}
        userName={userName}
        onClose={() => setBugReportQuestion(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
