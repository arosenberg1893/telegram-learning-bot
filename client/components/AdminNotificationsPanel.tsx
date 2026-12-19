import React, { useState } from 'react';
import type { AdminNotificationItem } from '../types';
import {
  type AdminNotificationCategoryFilter,
  filterAdminNotifications,
  formatNotificationRelativeTime,
  getNotificationBadge,
  parseNotificationLine,
  stripNotificationEmojis,
} from '../utils/uiHelpers';
import { NeonDot, NeonIcon } from './NeonIcon';

interface AdminNotificationsPanelProps {
  notifications: AdminNotificationItem[];
  unreadCount: number;
  loading: boolean;
  busy: boolean;
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
  onDelete: (id: number) => void;
  onClearAll: () => void;
  onRefresh: () => void;
}

const FILTER_OPTIONS: { id: AdminNotificationCategoryFilter; label: string }[] = [
  { id: 'ALL', label: 'Все' },
  { id: 'UNREAD', label: 'Непрочитанные' },
  { id: 'SERVER', label: 'Сервер и ТО' },
  { id: 'STORAGE', label: 'Бэкапы и логи' },
  { id: 'REPORTS', label: 'Багрепорты и сводки' },
];

function getSeverityClasses(severity: AdminNotificationItem['severity'], read: boolean): string {
  if (read) {
    return 'opacity-80';
  }
  switch (severity) {
    case 'success':
      return '!border-l-[3px] !border-l-[#22c55e] !border-[#22c55e]/30 !bg-[#22c55e]/[0.05]';
    case 'warning':
      return '!border-l-[3px] !border-l-[#f59e0b] !border-[#f59e0b]/35 !bg-[#f59e0b]/[0.06]';
    case 'error':
      return '!border-l-[3px] !border-l-[#ef4444] !border-[#ef4444]/40 !bg-[#ef4444]/[0.07]';
    case 'info':
    default:
      return '!border-l-[3px] !border-l-[#4fc3f7] !border-[#4fc3f7]/35 !bg-[#4fc3f7]/[0.05]';
  }
}

function getBadgeTextClasses(color: string): string {
  switch (color) {
    case 'green':
      return 'bg-[#22c55e]/15 text-[#86efac] border-[#22c55e]/30';
    case 'amber':
      return 'bg-[#f59e0b]/15 text-[#fde68a] border-[#f59e0b]/35';
    case 'orange':
      return 'bg-[#fb923c]/15 text-[#fdba74] border-[#fb923c]/35';
    case 'red':
      return 'bg-[#ef4444]/15 text-[#fca5a5] border-[#ef4444]/35';
    case 'purple':
      return 'bg-[#a78bfa]/15 text-[#ddd6fe] border-[#a78bfa]/30';
    case 'blue':
    case 'cyan':
    default:
      return 'bg-[#4fc3f7]/15 text-[#7dd3fc] border-[#4fc3f7]/30';
  }
}

function formatFullTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('ru-RU');
  } catch {
    return iso;
  }
}

export function AdminNotificationsPanel({
  notifications,
  unreadCount,
  loading,
  busy,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onClearAll,
  onRefresh,
}: AdminNotificationsPanelProps) {
  const [filter, setFilter] = useState<AdminNotificationCategoryFilter>('ALL');
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = filterAdminNotifications(notifications, filter, query);

  return (
    <div className="lbt-card space-y-4">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="lbt-card-title mb-0 flex-wrap gap-y-1.5 min-w-0">
            <NeonIcon name="bell" color={unreadCount > 0 ? 'amber' : 'cyan'} size={15} />
            <span className="leading-snug">Лента уведомлений</span>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#f59e0b]/20 text-[#fde68a] tabular-nums whitespace-nowrap shrink-0">
                {unreadCount} новых
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busy}
                className="lbt-btn text-xs min-h-[30px] py-1 px-2.5"
                onClick={onMarkAllRead}
              >
                <NeonIcon name="check-circle" color="green" size={13} />
                Прочитать все
              </button>
            )}
            {notifications.length > 0 && !confirmClear && (
              <button
                type="button"
                disabled={busy}
                className="lbt-btn warn text-xs min-h-[30px] py-1 px-2.5"
                onClick={() => setConfirmClear(true)}
              >
                <NeonIcon name="trash" color="red" size={13} />
                Очистить
              </button>
            )}
            {confirmClear && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  className="lbt-btn warn text-xs min-h-[30px] py-1 px-2.5"
                  onClick={() => {
                    setConfirmClear(false);
                    onClearAll();
                  }}
                >
                  Подтвердить
                </button>
                <button
                  type="button"
                  className="lbt-btn text-xs min-h-[30px] py-1 px-2"
                  onClick={() => setConfirmClear(false)}
                >
                  Отмена
                </button>
              </div>
            )}
            <button
              type="button"
              disabled={busy}
              className="lbt-btn text-xs min-h-[30px] py-1 px-2"
              aria-label="Обновить ленту уведомлений"
              onClick={onRefresh}
            >
              <NeonIcon name="refresh" color="cyan" size={13} />
            </button>
          </div>
        </div>
        <p className="text-xs text-[#8b94a8] leading-relaxed">
          Сюда дублируются все системные события, которые сервер отправляет администраторам в боты: запуск и остановка, переключение ТО, бэкапы, выгрузка логов, багрепорты и часовые сводки.
        </p>
      </div>

      {/* Фильтры и поиск */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Фильтр уведомлений">
          {FILTER_OPTIONS.map((opt) => {
            const count =
              opt.id === 'ALL'
                ? notifications.length
                : opt.id === 'UNREAD'
                  ? unreadCount
                  : filterAdminNotifications(notifications, opt.id, '').length;
            return (
              <button
                key={opt.id}
                type="button"
                className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${filter === opt.id ? 'sel' : ''}`}
                onClick={() => setFilter(opt.id)}
              >
                <span>{opt.label}</span>
                <span className="text-[10px] opacity-75 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>

        <input
          type="search"
          className="lbt-input w-full text-xs py-1.5 min-h-[36px]"
          placeholder="Поиск по уведомлениям..."
          aria-label="Поиск по ленте уведомлений"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {/* Список уведомлений */}
      {loading ? (
        <div className="space-y-2.5">
          <div className="h-20 rounded-xl bg-[#232937]/60 animate-pulse" />
          <div className="h-20 rounded-xl bg-[#232937]/60 animate-pulse" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="svc-card py-10 text-center space-y-2">
          <NeonIcon name="bell" color="muted" size={26} className="mx-auto opacity-60" />
          <div className="text-sm font-semibold text-[#e8ecf3]">
            {notifications.length === 0 ? 'Лента уведомлений пуста' : 'По выбранному фильтру ничего не найдено'}
          </div>
          <p className="text-xs text-[#8b94a8]">
            {notifications.length === 0
              ? 'Новые события сервера, бэкапы и багрепорты появятся здесь автоматически.'
              : 'Попробуйте сбросить поисковый запрос или выбрать категорию «Все».'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5" data-testid="admin-notifications-list">
          {filtered.map((item) => {
            const badge = getNotificationBadge(item.type);
            const cleanTitle = stripNotificationEmojis(item.title) || badge.label;
            const lines =
              item.lines && item.lines.length > 0
                ? item.lines
                : item.message
                  ? item.message.split('\n').filter(Boolean)
                  : [];
            const parsedLines = lines
              .map((line) => parseNotificationLine(line))
              .filter((line) => line.text.length > 0);

            return (
              <article
                key={item.id}
                className={`svc-card space-y-2 transition-colors ${getSeverityClasses(item.severity, item.read)}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {!item.read && (
                      <NeonDot
                        color={item.severity === 'error' ? 'red' : item.severity === 'warning' ? 'amber' : 'green'}
                        title="Непрочитанное уведомление"
                      />
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold tracking-wide ${getBadgeTextClasses(badge.color)}`}
                    >
                      <NeonIcon name={badge.icon} color={badge.color} size={11} />
                      <span>{badge.label}</span>
                    </span>
                    <span
                      className="text-[11px] text-[#8b94a8] tabular-nums"
                      title={formatFullTimestamp(item.createdAt)}
                    >
                      {formatNotificationRelativeTime(item.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!item.read && (
                      <button
                        type="button"
                        disabled={busy}
                        className="lbt-btn text-[11px] min-h-[28px] py-0.5 px-2"
                        aria-label={`Отметить уведомление прочитанным: ${cleanTitle}`}
                        onClick={() => onMarkRead(item.id)}
                      >
                        <NeonIcon name="check" color="green" size={12} />
                        Прочитано
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      className="lbt-btn text-[11px] min-h-[28px] py-0.5 px-2"
                      aria-label={`Удалить уведомление: ${cleanTitle}`}
                      title="Удалить уведомление"
                      onClick={() => onDelete(item.id)}
                    >
                      <NeonIcon name="trash" color="muted" size={12} />
                    </button>
                  </div>
                </div>

                <h3 className={`text-sm font-semibold leading-snug ${item.read ? 'text-[#cbd5e1]' : 'text-[#e8ecf3]'}`}>
                  {cleanTitle}
                </h3>

                {parsedLines.length > 0 && (
                  <div className="space-y-1 pl-2.5 border-l border-[#2a3040] text-xs text-[#a5b0c6] leading-relaxed">
                    {parsedLines.map((line, idx) => (
                      <div key={idx} className="flex items-start gap-1.5 min-w-0">
                        {line.icon ? (
                          <span className="mt-0.5 shrink-0">
                            <NeonIcon name={line.icon} color={line.iconColor ?? 'cyan'} size={12} />
                          </span>
                        ) : line.bullet ? (
                          <span className="mt-[7px] w-1 h-1 rounded-full bg-[#4fc3f7]/60 shrink-0" aria-hidden="true" />
                        ) : null}
                        <span className="min-w-0 break-words">{line.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
