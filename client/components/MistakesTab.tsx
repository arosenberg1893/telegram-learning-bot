import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_MISTAKES } from '../previewData';
import type { QuestionItem } from '../types';
import { NeonIcon } from './NeonIcon';
import { TestRunner } from './TestRunner';

interface MistakesTabProps {
  previewMode: boolean;
  autoNextOnCorrect?: boolean;
  onNotify: (msg: string) => void;
  onProgressChanged?: () => void;
}

export function MistakesTab({ previewMode, autoNextOnCorrect = true, onNotify, onProgressChanged }: MistakesTabProps) {
  const [mistakes, setMistakes] = useState<QuestionItem[]>([]);
  const [practiceQuestions, setPracticeQuestions] = useState<QuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [practicing, setPracticing] = useState(false);

  const loadMistakes = async () => {
    setLoading(true);
    try {
      const list = previewMode ? PREVIEW_MISTAKES : await api.getMistakes();
      setMistakes(list);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки списка ошибок');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMistakes();
  }, [previewMode]);

  if (practicing) {
    return (
      <TestRunner
        title="Работа над ошибками"
        questions={practiceQuestions}
        learningMode={true}
        autoNextOnCorrect={autoNextOnCorrect}
        previewMode={previewMode}
        onMistakeResolved={(qid) => {
          setMistakes((prev) => prev.filter((m) => m.id !== qid));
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
    <div className="lbt-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <span className="lbt-card-title mb-0">
          <NeonIcon name="alert" color="orange" size={15} />
          Работа над ошибками ({mistakes.length})
        </span>
        <div className="flex gap-2">
          <button type="button" className="lbt-btn text-xs" onClick={loadMistakes}>
            <NeonIcon name="refresh" color="cyan" size={14} />
            Обновить
          </button>
          {mistakes.length > 0 && (
            <button
              type="button"
              className="lbt-btn primary text-xs"
              onClick={() => {
                setPracticeQuestions(mistakes);
                setPracticing(true);
              }}
            >
              <NeonIcon name="play" color="cyan" size={14} />
              Исправить ошибки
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
          <p className="text-xs text-[#8b94a8]">Все сложные вопросы уже отработаны.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {mistakes.map((q) => (
            <div key={q.id} className="metric-row">
              <NeonIcon name="x-circle" color="red" size={16} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[#e8ecf3] truncate">{q.text}</div>
                <div className="text-xs text-[#8b94a8]">
                  {q.topicTitle} · {q.blockTitle}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
