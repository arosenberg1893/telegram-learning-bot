import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_BUG_REPORTS } from '../previewData';
import type { BugReportItem, QuestionItem } from '../types';
import {
  addPreviewBugReport,
  BUG_REPORT_MAX_LEN,
  BUG_REPORT_MIN_LEN,
  validateBugReportDescription,
} from '../utils/uiHelpers';
import { RichContent } from './ContentFormatting';
import { NeonIcon } from './NeonIcon';

interface BugReportModalProps {
  question: QuestionItem | null;
  previewMode: boolean;
  userId?: number;
  userName?: string;
  onClose: () => void;
  onSubmitted?: (report: BugReportItem) => void;
  onNotify: (msg: string) => void;
}

export function BugReportModal({
  question,
  previewMode,
  userId,
  userName,
  onClose,
  onSubmitted,
  onNotify,
}: BugReportModalProps) {
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setDescription('');
    setError(null);
    setSubmitting(false);
  }, [question?.id]);

  useEffect(() => {
    if (!question) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [question, submitting, onClose]);

  if (!question) return null;

  const trimmedLen = description.trim().length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateBugReportDescription(description);
    if (!check.valid) {
      setError(check.error || 'Проверьте описание проблемы');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      let created: BugReportItem;
      if (previewMode) {
        created = addPreviewBugReport(PREVIEW_BUG_REPORTS, {
          question,
          description: check.trimmed,
          reporterUserId: userId,
          reporterName: userName,
        });
      } else {
        created = await api.submitBugReport(question.id, check.trimmed);
      }
      onNotify('Багрепорт отправлен администратору');
      onSubmitted?.(created);
      onClose();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Не удалось отправить багрепорт';
      setError(msg);
      onNotify(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-bg"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bug-report-modal-title"
      onClick={() => !submitting && onClose()}
    >
      <div className="modal space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <NeonIcon name="bug" color="amber" size={18} className="shrink-0" />
            <h3 id="bug-report-modal-title" className="text-base font-bold text-[#e8ecf3] m-0">
              Сообщить о проблеме в вопросе
            </h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            className="lbt-btn text-xs min-h-[30px] px-2 shrink-0"
            aria-label="Закрыть окно багрепорта"
            onClick={onClose}
          >
            <NeonIcon name="x" color="muted" size={14} />
          </button>
        </div>

        <div className="svc-card space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8b94a8]">
            {question.courseTitle && <span>{question.courseTitle}</span>}
            {question.topicTitle && (
              <>
                {question.courseTitle && <span>›</span>}
                <span>{question.topicTitle}</span>
              </>
            )}
            {question.blockTitle && (
              <>
                <span>›</span>
                <span>{question.blockTitle}</span>
              </>
            )}
            {question.prototypeQuestionId != null && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#f59e0b]/15 text-[#fde68a] border border-[#f59e0b]/35">
                Вариант-двойник
              </span>
            )}
          </div>
          <div className="text-xs font-semibold text-[#e8ecf3] leading-relaxed max-h-28 overflow-y-auto">
            <RichContent text={question.text} />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="bug-report-textarea" className="text-xs font-semibold text-[#e8ecf3]">
                Описание проблемы
              </label>
              <span
                className={`text-[11px] tabular-nums ${
                  trimmedLen > BUG_REPORT_MAX_LEN
                    ? 'text-[#fca5a5]'
                    : trimmedLen >= BUG_REPORT_MIN_LEN
                      ? 'text-[#8b94a8]'
                      : 'text-[#fbbf24]'
                }`}
              >
                {trimmedLen} / {BUG_REPORT_MAX_LEN}
              </span>
            </div>
            <textarea
              id="bug-report-textarea"
              rows={4}
              autoFocus
              maxLength={BUG_REPORT_MAX_LEN}
              className="lbt-textarea text-xs"
              placeholder="Например: опечатка в формулировке, неточный вариант ответа, два правильных варианта или устаревшее пояснение..."
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (error) setError(null);
              }}
            />
            {error ? (
              <div className="text-xs text-[#fca5a5] mt-1 flex items-center gap-1.5">
                <NeonIcon name="alert" color="red" size={13} className="shrink-0" />
                <span>{error}</span>
              </div>
            ) : (
              <div className="text-[11px] text-[#8b94a8] mt-1">
                Администратор увидит ваш комментарий вместе с точным текстом вопроса и разделом курса.
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" disabled={submitting} className="lbt-btn text-xs" onClick={onClose}>
              Отмена
            </button>
            <button
              type="submit"
              disabled={submitting || trimmedLen < BUG_REPORT_MIN_LEN}
              className="lbt-btn primary text-xs"
            >
              <NeonIcon name="send" color="cyan" size={14} />
              {submitting ? 'Отправка...' : 'Отправить багрепорт'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
