import React, { useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_ANSWERS } from '../previewData';
import type { AnswerSubmitResponse, QuestionItem } from '../types';
import { NeonIcon, type NeonIconName } from './NeonIcon';

export interface TestAction {
  label: string;
  icon?: NeonIconName;
  primary?: boolean;
  onClick: () => void;
}

interface TestRunnerProps {
  title: string;
  questions: QuestionItem[];
  learningMode: boolean;
  autoNextOnCorrect?: boolean;
  testType?: 'TOPIC' | 'SECTION' | 'COURSE';
  testId?: number;
  previewMode: boolean;
  nextActions?: TestAction[];
  onCompleted?: (correct: number, wrong: number) => void;
  onExit: () => void;
  onNotify: (msg: string) => void;
  onMistakeResolved?: (questionId: number) => void;
}

export function TestRunner({
  title,
  questions,
  learningMode,
  autoNextOnCorrect = true,
  testType,
  testId,
  previewMode,
  nextActions,
  onCompleted,
  onExit,
  onNotify,
  onMistakeResolved,
}: TestRunnerProps) {
  const [idx, setIdx] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<AnswerSubmitResponse | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [finished, setFinished] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (questions.length === 0) {
    return (
      <div className="lbt-card">
        <div className="flex items-center justify-between mb-3">
          <span className="lbt-card-title mb-0">
            <NeonIcon name="alert" color="amber" size={14} />
            {title}
          </span>
          <button type="button" className="lbt-btn text-xs" onClick={onExit}>
            <NeonIcon name="chevron-left" color="cyan" size={14} />
            Назад
          </button>
        </div>
        <p className="text-sm text-[#8b94a8]">Вопросы для этого набора пока не добавлены.</p>
      </div>
    );
  }

  const current = questions[idx];

  const advanceOrFinish = async (finalCorrect: number, finalWrong: number) => {
    if (idx + 1 < questions.length) {
      setIdx((i) => i + 1);
      setSelectedOptionId(null);
      setFeedback(null);
      return;
    }

    setFinished(true);
    if (testType && testId && !previewMode) {
      try {
        await api.completeTest(testType, testId, finalCorrect, finalWrong);
      } catch (err) {
        onNotify(err instanceof ApiError ? err.message : 'Не удалось сохранить итог теста');
      }
    }
    onCompleted?.(finalCorrect, finalWrong);
  };

  const handleAnswer = async (optionId: number) => {
    if (feedback || submitting) return;
    setSelectedOptionId(optionId);
    setSubmitting(true);
    try {
      let res: AnswerSubmitResponse;
      if (previewMode) {
        const expected = PREVIEW_ANSWERS[current.id];
        const correct = expected ? expected.correctOptionId === optionId : optionId === current.options[0]?.id;
        res = {
          correct,
          correctOptionId: expected?.correctOptionId ?? current.options[0]?.id ?? null,
          explanation: expected?.explanation ?? 'Предпросмотр: верный ответ отмечен зелёным.',
        };
      } else {
        res = await api.submitAnswer(current.id, optionId, learningMode);
      }

      const nextCorrect = res.correct ? correctCount + 1 : correctCount;
      const nextWrong = res.correct ? wrongCount : wrongCount + 1;

      if (res.correct) {
        setCorrectCount(nextCorrect);
        onMistakeResolved?.(current.id);
      } else {
        setWrongCount(nextWrong);
      }

      if (res.correct && autoNextOnCorrect) {
        onNotify('✓ Верно!');
        await advanceOrFinish(nextCorrect, nextWrong);
        return;
      }

      setFeedback(res);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка проверки ответа');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = async () => {
    await advanceOrFinish(correctCount, wrongCount);
  };

  if (finished) {
    const total = correctCount + wrongCount;
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const tone = pct === 100 ? 'green' : pct >= 50 ? 'amber' : 'red';
    return (
      <div className="lbt-card">
        <div className="lbt-card-title">
          <NeonIcon name={pct >= 50 ? 'check-circle' : 'alert'} color={tone} size={15} />
          Итог тестирования · {title}
        </div>
        <div className="grid grid-cols-3 gap-2.5 my-4">
          <div className="metric-box">
            <div className="text-xl font-bold text-[#22c55e] tabular-nums">{correctCount}</div>
            <div className="text-xs text-[#8b94a8] mt-1">Правильных</div>
          </div>
          <div className="metric-box">
            <div className="text-xl font-bold text-[#ef4444] tabular-nums">{wrongCount}</div>
            <div className="text-xs text-[#8b94a8] mt-1">Ошибок</div>
          </div>
          <div className="metric-box">
            <div className="text-xl font-bold text-[#4fc3f7] tabular-nums">{pct}%</div>
            <div className="text-xs text-[#8b94a8] mt-1">Результат</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {nextActions &&
            nextActions.map((act, i) => (
              <button
                key={i}
                type="button"
                className={`lbt-btn ${act.primary ? 'primary' : ''}`}
                onClick={act.onClick}
              >
                {act.icon && <NeonIcon name={act.icon} color="cyan" size={14} />}
                {act.label}
              </button>
            ))}
          <button
            type="button"
            className={`lbt-btn ${nextActions && nextActions.some((a) => a.primary) ? '' : 'primary'}`}
            onClick={() => {
              setIdx(0);
              setSelectedOptionId(null);
              setFeedback(null);
              setCorrectCount(0);
              setWrongCount(0);
              setFinished(false);
            }}
          >
            <NeonIcon name="refresh" color="cyan" size={14} />
            Пройти ещё раз
          </button>
          <button type="button" className="lbt-btn" onClick={onExit}>
            <NeonIcon name="chevron-left" color="cyan" size={14} />
            Вернуться
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="lbt-card">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-[#2a3040]">
        <div>
          <div className="text-xs text-[#8b94a8] uppercase tracking-wider font-semibold">
            {title}
          </div>
          <div className="text-xs text-[#5f6879] mt-0.5 tabular-nums">
            Вопрос {idx + 1} из {questions.length}
            {current.topicTitle ? ` · ${current.topicTitle}` : ''}
          </div>
        </div>
        <button type="button" className="lbt-btn text-xs" onClick={onExit}>
          <NeonIcon name="x" color="muted" size={14} />
          Выйти
        </button>
      </div>

      <div className="h-1.5 w-full bg-[#232937] rounded-full overflow-hidden mb-4">
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${Math.round(((idx + (feedback ? 1 : 0)) / questions.length) * 100)}%`,
            background: 'linear-gradient(90deg, var(--accent), var(--accent2))',
          }}
        />
      </div>

      <h3 className="text-base font-semibold text-[#e8ecf3] mb-3 leading-relaxed whitespace-pre-wrap">{current.text}</h3>

      {current.images && current.images.filter((img) => img.hasFile && img.url).length > 0 && (
        <div className="space-y-2 mb-4">
          {current.images
            .filter((img) => img.hasFile && img.url)
            .map((img) => (
              <figure key={img.id} className="bg-[#0d0f14] border border-[#2a3040] rounded-xl p-2">
                <img src={img.url!} alt={img.description || 'Иллюстрация'} className="max-h-72 mx-auto rounded-lg" />
                {img.description && (
                  <figcaption className="text-xs text-[#8b94a8] text-center mt-1.5">{img.description}</figcaption>
                )}
              </figure>
            ))}
        </div>
      )}

      <div className="space-y-2">
        {current.options.map((opt) => {
          const isChosen = selectedOptionId === opt.id;
          const isCorrect = feedback?.correctOptionId === opt.id;
          let cls = 'lbt-btn w-full justify-start text-left whitespace-normal py-2.5';
          if (feedback) {
            if (isCorrect) cls = 'lbt-btn on w-full justify-start text-left whitespace-normal py-2.5';
            else if (isChosen && !feedback.correct)
              cls = 'lbt-btn warn w-full justify-start text-left whitespace-normal py-2.5';
          }
          return (
            <button
              key={opt.id}
              type="button"
              disabled={Boolean(feedback) || submitting}
              className={cls}
              onClick={() => handleAnswer(opt.id)}
            >
              <NeonIcon
                name={
                  feedback
                    ? isCorrect
                      ? 'check-circle'
                      : isChosen
                        ? 'x-circle'
                        : 'chevron-right'
                    : 'chevron-right'
                }
                color={feedback ? (isCorrect ? 'green' : isChosen ? 'red' : 'muted') : 'cyan'}
                size={15}
              />
              <span className="whitespace-pre-wrap">{opt.text}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`mt-4 p-3.5 rounded-xl border text-xs leading-relaxed ${
            feedback.correct
              ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#bbf7d0]'
              : 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#fecaca]'
          }`}
        >
          <div className="font-bold text-sm mb-1 flex items-center gap-2">
            <NeonIcon name={feedback.correct ? 'check-circle' : 'x-circle'} color={feedback.correct ? 'green' : 'red'} size={16} />
            {feedback.correct ? 'Верно!' : 'Неверно'}
          </div>
          {feedback.explanation && <p className="text-[#e8ecf3]/90 whitespace-pre-wrap">{feedback.explanation}</p>}
          <div className="mt-3">
            <button type="button" className="lbt-btn primary text-xs" onClick={handleNext}>
              <NeonIcon name="chevron-right" color="cyan" size={14} />
              {idx + 1 < questions.length ? 'Следующий вопрос' : 'Завершить тест'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
