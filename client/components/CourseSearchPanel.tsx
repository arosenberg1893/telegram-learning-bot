import React, { useMemo, useState } from 'react';
import type { TopicStudy } from '../types';
import { searchCourseMaterials, type CourseSearchHit } from '../utils/uiHelpers';
import { NeonIcon } from './NeonIcon';

interface CourseSearchPanelProps {
  topics: readonly TopicStudy[];
  unlockedTopicIds: ReadonlySet<number>;
  indexing?: boolean;
  onOpenHit: (hit: CourseSearchHit) => void;
}

const KIND_META: Record<
  CourseSearchHit['kind'],
  { label: string; color: 'cyan' | 'purple' | 'amber'; badgeCls: string }
> = {
  topic: {
    label: 'Тема',
    color: 'cyan',
    badgeCls: 'bg-[#4fc3f7]/15 text-[#4fc3f7] border-[#4fc3f7]/35',
  },
  block: {
    label: 'Теория',
    color: 'purple',
    badgeCls: 'bg-[#a855f7]/15 text-[#d8b4fe] border-[#a855f7]/35',
  },
  question: {
    label: 'Вопрос',
    color: 'amber',
    badgeCls: 'bg-[#f59e0b]/15 text-[#fbbf24] border-[#f59e0b]/35',
  },
};

export function CourseSearchPanel({
  topics,
  unlockedTopicIds,
  indexing = false,
  onOpenHit,
}: CourseSearchPanelProps) {
  const [query, setQuery] = useState('');

  const hits = useMemo(
    () => searchCourseMaterials(topics, query, unlockedTopicIds),
    [topics, query, unlockedTopicIds]
  );

  return (
    <div className="svc-card space-y-3 border-[#4fc3f7]/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-[#4fc3f7] flex items-center gap-1.5">
          <NeonIcon name="search" color="cyan" size={14} />
          Поиск по материалам курса
        </span>
        {indexing ? (
          <span className="text-[11px] text-[#8b94a8]">Индексируем темы и блоки...</span>
        ) : (
          <span className="text-[11px] text-[#8b94a8] tabular-nums">
            Проиндексировано тем: {topics.length}
          </span>
        )}
      </div>

      <div className="relative">
        <input
          className="lbt-input pr-8 text-xs"
          placeholder="Найти формулу, определение, блок теории или вопрос внутри курса..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#8b94a8] hover:text-[#e8ecf3] cursor-pointer"
            onClick={() => setQuery('')}
            aria-label="Очистить поиск по курсу"
          >
            ✕
          </button>
        )}
      </div>

      {query.trim() !== '' && (
        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {hits.length === 0 ? (
            <div className="text-xs text-[#8b94a8] py-3 text-center">
              По запросу «{query.trim()}» совпадений в темах, теории и вопросах не найдено.
            </div>
          ) : (
            hits.map((hit) => {
              const meta = KIND_META[hit.kind];
              return (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => onOpenHit(hit)}
                  className={`w-full text-left p-2.5 rounded-lg border border-[#2a3040] bg-[#0d0f14]/80 hover:border-[#4fc3f7]/45 transition-colors flex items-start justify-between gap-2.5 cursor-pointer ${
                    !hit.unlocked ? 'opacity-65' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${meta.badgeCls}`}>
                        {meta.label}
                      </span>
                      <span className="text-xs font-semibold text-[#e8ecf3] truncate">{hit.title}</span>
                      {!hit.unlocked && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#94a3b8]">
                          <NeonIcon name="lock" color="muted" size={11} />
                          Закрыто
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#94a3b8] leading-relaxed">{hit.snippet}</div>
                    <div className="text-[10px] text-[#5f6879] truncate">
                      {hit.sectionTitle} › {hit.topicTitle}
                    </div>
                  </div>
                  <NeonIcon
                    name={hit.unlocked ? 'chevron-right' : 'lock'}
                    color={hit.unlocked ? 'cyan' : 'muted'}
                    size={15}
                    className="shrink-0 mt-1"
                  />
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
