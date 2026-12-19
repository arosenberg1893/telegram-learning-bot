import React from 'react';
import type { CourseDetail, SectionDetail } from '../types';
import { buildCourseSkillTree, type SkillNodeState } from '../utils/uiHelpers';
import { NeonDot, NeonIcon, statusEmojiToDotColor, testStatusLabel } from './NeonIcon';

interface SkillTreeViewProps {
  course: CourseDetail;
  sectionsById: Record<number, SectionDetail | undefined>;
  strictMode: boolean;
  loadingSections?: boolean;
  onOpenSection: (sectionId: number) => void;
  onOpenTopic: (topicId: number) => void;
  onStartSectionTest: (sectionId: number, title: string) => void;
  onStartCourseTest: () => void;
}

const STATE_STYLES: Record<SkillNodeState, { border: string; bg: string; badge: string; label: string }> = {
  mastered: {
    border: 'border-[#22c55e]/55',
    bg: 'bg-[#22c55e]/10 hover:bg-[#22c55e]/15',
    badge: 'text-[#4ade80]',
    label: 'Освоено',
  },
  in_progress: {
    border: 'border-[#f59e0b]/55',
    bg: 'bg-[#f59e0b]/10 hover:bg-[#f59e0b]/15',
    badge: 'text-[#fbbf24]',
    label: 'В процессе',
  },
  failed: {
    border: 'border-[#ef4444]/60',
    bg: 'bg-[#ef4444]/10 hover:bg-[#ef4444]/15',
    badge: 'text-[#fca5a5]',
    label: 'Пересдать',
  },
  available: {
    border: 'border-[#4fc3f7]/55',
    bg: 'bg-[#4fc3f7]/10 hover:bg-[#4fc3f7]/15',
    badge: 'text-[#4fc3f7]',
    label: 'Доступно',
  },
  locked: {
    border: 'border-dashed border-[#2a3040]',
    bg: 'bg-[#0d0f14]/60 opacity-60',
    badge: 'text-[#64748b]',
    label: 'Заблокировано',
  },
};

export function SkillTreeView({
  course,
  sectionsById,
  strictMode,
  loadingSections = false,
  onOpenSection,
  onOpenTopic,
  onStartSectionTest,
  onStartCourseTest,
}: SkillTreeViewProps) {
  const tree = buildCourseSkillTree(course, sectionsById, strictMode);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="text-xs text-[#8b94a8] flex items-center gap-2">
          <NeonIcon name="layers" color="cyan" size={14} />
          <span>
            Дерево навыков: последовательность тем и проверочных рубежей
            {tree.totalTopics > 0 ? ` (${tree.completedTopics} из ${tree.totalTopics} тем освоено)` : ''}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#8b94a8]">
          <span className="inline-flex items-center gap-1">
            <NeonDot color="green" />
            Освоено
          </span>
          <span className="inline-flex items-center gap-1">
            <NeonDot color="amber" />
            В процессе
          </span>
          <span className="inline-flex items-center gap-1">
            <NeonDot color="red" />
            Пересдать
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-full bg-[#4fc3f7]" />
            Доступно
          </span>
          <span className="inline-flex items-center gap-1">
            <NeonIcon name="lock" color="muted" size={11} />
            Закрыто
          </span>
        </div>
      </div>

      {loadingSections && (
        <div className="p-3 rounded-xl border border-[#2a3040] bg-[#141822]/60 text-xs text-[#8b94a8]">
          Загружаем карту тем и зависимостей разделов...
        </div>
      )}

      <div className="relative space-y-4">
        {tree.sections.map((secNode, sIdx) => {
          const secStyle = STATE_STYLES[secNode.state];
          const isLastSection = sIdx + 1 >= tree.sections.length;
          return (
            <div key={secNode.section.id} className="relative">
              <div className={`rounded-xl border p-3.5 transition-colors space-y-3 ${secStyle.border} ${secStyle.bg}`}>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <button
                    type="button"
                    className="flex items-start sm:items-center gap-2 text-left min-w-0 w-full sm:w-auto sm:flex-1 group cursor-pointer"
                    onClick={() => onOpenSection(secNode.section.id)}
                  >
                    <span className="w-6 h-6 rounded-md bg-[#0d0f14] border border-[#2a3040] flex items-center justify-center text-[11px] font-bold text-[#e8ecf3] tabular-nums shrink-0 mt-0.5 sm:mt-0">
                      {sIdx + 1}
                    </span>
                    <span className="mt-1 sm:mt-0 shrink-0">
                      <NeonIcon
                        name={secNode.unlocked ? 'layers' : 'lock'}
                        color={secNode.unlocked ? 'purple' : 'muted'}
                        size={16}
                      />
                    </span>
                    <span className="text-sm font-bold text-[#e8ecf3] group-hover:text-[#4fc3f7] transition-colors break-words leading-snug">
                      {secNode.section.title}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
                    <span className={`text-[11px] font-semibold whitespace-nowrap ${secStyle.badge}`}>{secStyle.label}</span>
                    <button
                      type="button"
                      className={`lbt-btn text-[11px] min-h-[30px] sm:min-h-[28px] py-1 px-2.5 whitespace-nowrap ${
                        secNode.sectionTestUnlocked ? 'primary' : 'opacity-60'
                      }`}
                      onClick={() => onStartSectionTest(secNode.section.id, `Тест раздела: ${secNode.section.title}`)}
                      title={
                        secNode.sectionTestUnlocked
                          ? 'Пройти итоговый тест раздела'
                          : 'Сначала пройдите тесты всех тем этого раздела'
                      }
                    >
                      <NeonIcon
                        name={secNode.sectionTestUnlocked ? 'play' : 'lock'}
                        color={secNode.sectionTestUnlocked ? 'cyan' : 'muted'}
                        size={12}
                      />
                      Тест раздела ({testStatusLabel(secNode.section.testStatus)})
                    </button>
                  </div>
                </div>

                {secNode.prerequisiteLabel && (
                  <div className="text-[11px] text-[#94a3b8] flex items-center gap-1.5">
                    <NeonIcon name="lock" color="muted" size={12} />
                    <span>{secNode.prerequisiteLabel}</span>
                  </div>
                )}

                {secNode.topics.length > 0 && (
                  <div className="flex flex-wrap items-stretch gap-2 pt-1">
                    {secNode.topics.map((tNode, tIdx) => {
                      const tStyle = STATE_STYLES[tNode.state];
                      const answered = tNode.topic.answeredCount ?? 0;
                      const total = tNode.topic.questionCount ?? 0;
                      return (
                        <React.Fragment key={tNode.topic.id}>
                          <button
                            type="button"
                            onClick={() => onOpenTopic(tNode.topic.id)}
                            title={tNode.prerequisiteLabel || `${tNode.topic.title} (${tStyle.label})`}
                            className={`text-left rounded-lg border px-3 py-2 w-full sm:w-auto sm:min-w-[180px] sm:flex-1 sm:max-w-[280px] transition-all cursor-pointer space-y-1.5 ${tStyle.border} ${tStyle.bg}`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10px] font-mono uppercase tracking-wider text-[#8b94a8] tabular-nums">
                                Навык {sIdx + 1}.{tIdx + 1}
                              </span>
                              <NeonDot
                                color={
                                  tNode.unlocked
                                    ? statusEmojiToDotColor(tNode.topic.status)
                                    : 'gray'
                                }
                                scope="topic"
                                emoji={tNode.topic.status}
                                testStatus={tNode.topic.testStatus}
                              />
                            </div>
                            <div className="text-xs font-semibold text-[#e8ecf3] leading-snug line-clamp-2">
                              {tNode.topic.title}
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#8b94a8] tabular-nums">
                              <span>{total > 0 ? `${answered}/${total} вопр.` : `${tNode.topic.blockCount} блоков`}</span>
                              <span className="inline-flex items-center gap-1">
                                <NeonIcon
                                  name={tNode.unlocked ? 'check-circle' : 'lock'}
                                  color={tNode.unlocked ? (tNode.topic.testStatus === '🟢' ? 'green' : 'cyan') : 'muted'}
                                  size={11}
                                />
                                {tNode.unlocked ? tStyle.label : 'Закрыто'}
                              </span>
                            </div>
                          </button>

                          {tIdx + 1 < secNode.topics.length && (
                            <div className="hidden sm:flex items-center justify-center text-[#4fc3f7]/50 px-0.5 select-none">
                              <NeonIcon name="chevron-right" color={tNode.unlocked ? 'cyan' : 'muted'} size={15} />
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>

              {!isLastSection && (
                <div className="flex justify-center py-1">
                  <div className="flex flex-col items-center">
                    <div className="w-0.5 h-3 bg-[#2a3040]" />
                    <span className="text-[10px] text-[#5f6879] px-2 py-0.5 rounded bg-[#0d0f14] border border-[#2a3040]">
                      ↓ после сдачи теста раздела
                    </span>
                    <div className="w-0.5 h-2 bg-[#2a3040]" />
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {tree.sections.length > 0 && (
          <div className="flex flex-col items-center pt-1">
            <div className="w-0.5 h-3 bg-[#2a3040]" />
            <button
              type="button"
              onClick={onStartCourseTest}
              className={`w-full sm:w-auto rounded-xl border px-5 py-3 flex items-center justify-center gap-3 transition-all cursor-pointer ${
                tree.courseTestUnlocked
                  ? 'border-[#4fc3f7]/60 bg-gradient-to-r from-[#4fc3f7]/15 to-[#a855f7]/15 hover:from-[#4fc3f7]/25 hover:to-[#a855f7]/25'
                  : 'border-dashed border-[#2a3040] bg-[#0d0f14]/70 opacity-65'
              }`}
            >
              <NeonIcon
                name={course.status === '🟢' ? 'award' : tree.courseTestUnlocked ? 'play' : 'lock'}
                color={course.status === '🟢' ? 'amber' : tree.courseTestUnlocked ? 'cyan' : 'muted'}
                size={18}
              />
              <div className="text-left">
                <div className="text-xs font-bold text-[#e8ecf3]">
                  Финальный рубеж: Итоговый тест курса
                </div>
                <div className="text-[11px] text-[#8b94a8]">
                  {tree.courseTestUnlocked
                    ? `Статус: ${testStatusLabel(course.testStatus)} · Нажмите, чтобы начать`
                    : 'Откроется после прохождения итоговых тестов всех разделов'}
                </div>
              </div>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
