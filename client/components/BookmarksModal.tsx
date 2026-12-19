import React, { useMemo, useState } from 'react';
import type { BookmarkItem } from '../utils/uiHelpers';
import { RichContent } from './ContentFormatting';
import { NeonIcon } from './NeonIcon';

interface BookmarksModalProps {
  open: boolean;
  onClose: () => void;
  bookmarks: BookmarkItem[];
  onToggleBookmark: (item: BookmarkItem) => void;
  onOpenTopic: (topicId: number, blockIndex?: number) => void;
}

export function BookmarksModal({
  open,
  onClose,
  bookmarks,
  onToggleBookmark,
  onOpenTopic,
}: BookmarksModalProps) {
  const [filterType, setFilterType] = useState<'all' | 'block' | 'question'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredBookmarks = useMemo(() => {
    let list = bookmarks;
    if (filterType !== 'all') {
      list = list.filter((b) => b.kind === filterType);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.text.toLowerCase().includes(q) ||
          b.topicTitle.toLowerCase().includes(q)
      );
    }
    return list;
  }, [bookmarks, filterType, searchQuery]);

  if (!open) return null;

  const blockCount = bookmarks.filter((b) => b.kind === 'block').length;
  const questionCount = bookmarks.filter((b) => b.kind === 'question').length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Личный конспект"
    >
      <div
        className="lbt-card max-w-2xl w-full max-h-[90vh] flex flex-col !p-0 overflow-hidden shadow-2xl border-[#f59e0b]/40"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-[#2a3040] bg-[#141822]">
          <div className="flex items-center gap-2">
            <NeonIcon name="star" color="amber" size={18} />
            <div>
              <h2 className="text-base font-bold text-[#e8ecf3] leading-tight m-0">Личный конспект</h2>
              <p className="text-xs text-[#8b94a8] m-0">
                Всего сохранённых заметок: {bookmarks.length}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
            onClick={onClose}
            aria-label="Закрыть конспект"
          >
            <NeonIcon name="x" color="muted" size={16} />
          </button>
        </div>

        <div className="p-3 border-b border-[#2a3040] bg-[#0f131a] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${filterType === 'all' ? 'sel' : ''}`}
                onClick={() => setFilterType('all')}
              >
                Все ({bookmarks.length})
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${filterType === 'block' ? 'sel' : ''}`}
                onClick={() => setFilterType('block')}
              >
                Теория ({blockCount})
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${filterType === 'question' ? 'sel' : ''}`}
                onClick={() => setFilterType('question')}
              >
                Вопросы ({questionCount})
              </button>
            </div>
          </div>
          <div className="relative">
            <input
              type="text"
              className="lbt-input text-xs w-full pr-8 py-1.5"
              placeholder="Поиск по конспекту..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#8b94a8] hover:text-[#e8ecf3]"
                onClick={() => setSearchQuery('')}
                aria-label="Очистить поиск"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredBookmarks.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="flex justify-center">
                <NeonIcon name="star" color="muted" size={36} />
              </div>
              <p className="text-sm font-medium text-[#e8ecf3]">
                {bookmarks.length === 0
                  ? 'Конспект пока пуст'
                  : 'Ничего не найдено по вашему запросу'}
              </p>
              <p className="text-xs text-[#8b94a8] max-w-sm mx-auto leading-relaxed">
                {bookmarks.length === 0
                  ? 'Нажимайте на звёздочку «В конспект» рядом с теорией блоков или вопросами, чтобы сохранять важные мысли и возвращаться к ним в один клик.'
                  : 'Попробуйте изменить поисковую строку или переключить вкладку фильтра.'}
              </p>
            </div>
          ) : (
            filteredBookmarks.map((item) => (
              <div
                key={item.id}
                className="svc-card space-y-2 border-[#2a3040] hover:border-[#f59e0b]/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          item.kind === 'block'
                            ? 'bg-[#38bdf8]/15 text-[#38bdf8] border border-[#38bdf8]/30'
                            : 'bg-[#f59e0b]/15 text-[#fbbf24] border border-[#f59e0b]/30'
                        }`}
                      >
                        {item.kind === 'block' ? 'Теория' : 'Вопрос'}
                      </span>
                      {item.topicTitle && (
                        <span className="text-[11px] text-[#8b94a8] truncate">
                          Тема: {item.topicTitle}
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-[#e8ecf3] leading-snug">
                      {item.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="lbt-btn text-xs min-h-[28px] py-0.5 px-2 text-[#fca5a5] hover:text-[#ef4444] shrink-0"
                    title="Удалить из конспекта"
                    onClick={() => onToggleBookmark(item)}
                  >
                    <NeonIcon name="trash" color="red" size={13} />
                    <span className="hidden sm:inline">Удалить</span>
                  </button>
                </div>

                <div className="text-xs text-[#cbd5e1] bg-[#0d0f14]/60 p-2.5 rounded border border-[#2a3040]/70 leading-relaxed line-clamp-3">
                  <RichContent text={item.text} />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    className="lbt-btn primary text-xs min-h-[30px] py-1 px-3"
                    onClick={() => {
                      onClose();
                      onOpenTopic(item.topicId, item.blockIdx ?? 0);
                    }}
                  >
                    <NeonIcon name="book" color="cyan" size={13} />
                    Перейти к материалу →
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="p-3 border-t border-[#2a3040] bg-[#141822] flex justify-end">
          <button type="button" className="lbt-btn text-xs min-h-[32px] py-1 px-4" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
