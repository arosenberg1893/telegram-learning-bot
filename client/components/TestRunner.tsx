import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_ANSWERS } from '../previewData';
import type { AnswerSubmitResponse, QuestionItem } from '../types';
import { RichContent, ZoomableImage } from './ContentFormatting';
import { NeonIcon, type NeonIconName } from './NeonIcon';

export interface TestAction {
  label: string;
  icon?: NeonIconName;
  primary?: boolean;
  onClick: () => void;
}

interface WrongAttempt {
  question: QuestionItem;
  chosenText: string;
  correctText: string;
  explanation: string | null;
}

interface EarlyFailState {
  scopeLabel: string;
  rollbackType: 'TOPIC' | 'SECTION';
  rollbackId: number;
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
  onFetchFollowUps?: (wrongQ: QuestionItem, excludeIds: number[]) => Promise<QuestionItem[]>;
  onEarlyFailRollback?: (info: {
    correct: number;
    wrong: number;
    rollbackType: 'TOPIC' | 'SECTION';
    rollbackId: number;
  }) => Promise<void> | void;
  onCompleted?: (correct: number, wrong: number, meta?: { passed: boolean; failedEarly: boolean }) => void;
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
  onFetchFollowUps,
  onEarlyFailRollback,
  onCompleted,
  onExit,
  onNotify,
  onMistakeResolved,
}: TestRunnerProps) {
  const [activeQuestions, setActiveQuestions] = useState<QuestionItem[]>(questions);
  const [practiceOnly, setPracticeOnly] = useState(false);
  const [idx, setIdx] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<AnswerSubmitResponse | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [wrongAttempts, setWrongAttempts] = useState<WrongAttempt[]>([]);
  const [questionResults, setQuestionResults] = useState<('correct' | 'wrong' | null)[]>(() =>
    questions.map(() => null)
  );
  const [errorsByScope, setErrorsByScope] = useState<Record<number, number>>({});
  const [failedEarly, setFailedEarly] = useState<EarlyFailState | null>(null);
  const [earlyFailModalOpen, setEarlyFailModalOpen] = useState(false);
  const [followUpBanner, setFollowUpBanner] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  useEffect(() => {
    setActiveQuestions(questions);
    setPracticeOnly(false);
    setIdx(0);
    setSelectedOptionId(null);
    setFeedback(null);
    setCorrectCount(0);
    setWrongCount(0);
    setWrongAttempts([]);
    setQuestionResults(questions.map(() => null));
    setErrorsByScope({});
    setFailedEarly(null);
    setEarlyFailModalOpen(false);
    setFollowUpBanner(null);
    setFinished(false);
    setConfirmExit(false);
  }, [questions]);

  const effectiveLearningMode = practiceOnly ? true : learningMode;
  const effectiveTestType = practiceOnly ? undefined : testType;
  const effectiveTestId = practiceOnly ? undefined : testId;

  const current = activeQuestions[idx];

  const advanceOrFinish = useCallback(
    async (finalCorrect: number, finalWrong: number) => {
      if (idx + 1 < activeQuestions.length) {
        setIdx((i) => i + 1);
        setSelectedOptionId(null);
        setFeedback(null);
        return;
      }

      setFinished(true);
      const total = finalCorrect + finalWrong;
      const passedByRatio = total > 0 && finalCorrect * 2 >= total;
      const overallPassed = !failedEarly && passedByRatio;

      if (effectiveTestType && effectiveTestId && !previewMode) {
        try {
          await api.completeTest(effectiveTestType, effectiveTestId, finalCorrect, finalWrong, {
            passed: overallPassed,
          });
        } catch (err) {
          onNotify(err instanceof ApiError ? err.message : 'Не удалось сохранить итог теста');
        }
      }
      onCompleted?.(finalCorrect, finalWrong, {
        passed: overallPassed,
        failedEarly: Boolean(failedEarly),
      });
    },
    [idx, activeQuestions.length, failedEarly, effectiveTestType, effectiveTestId, previewMode, onNotify, onCompleted]
  );

  const handleAnswer = useCallback(
    async (optionId: number) => {
      if (!current || feedback || submitting) return;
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
          res = await api.submitAnswer(current.id, optionId, effectiveLearningMode);
        }

        const nextCorrect = res.correct ? correctCount + 1 : correctCount;
        const nextWrong = res.correct ? wrongCount : wrongCount + 1;
        setQuestionResults((prev) => {
          const next = [...prev];
          next[idx] = res.correct ? 'correct' : 'wrong';
          return next;
        });

        if (res.correct) {
          setCorrectCount(nextCorrect);
          onMistakeResolved?.(current.id);
        } else {
          setWrongCount(nextWrong);
          const chosenText = current.options.find((o) => o.id === optionId)?.text ?? '';
          const correctText = current.options.find((o) => o.id === res.correctOptionId)?.text ?? '';
          setWrongAttempts((prev) => [
            ...prev,
            {
              question: current,
              chosenText,
              correctText,
              explanation: res.explanation,
            },
          ]);

          // Adaptive follow-ups & 3-error rollback for SECTION and COURSE tests
          if ((effectiveTestType === 'SECTION' || effectiveTestType === 'COURSE') && !failedEarly) {
            const scopeId = effectiveTestType === 'SECTION' ? current.topicId : current.sectionId;
            if (scopeId != null) {
              const nextScopeErrors = (errorsByScope[scopeId] ?? 0) + 1;
              setErrorsByScope((prev) => ({ ...prev, [scopeId]: nextScopeErrors }));

              if (nextScopeErrors >= 3) {
                const rollbackType: 'TOPIC' | 'SECTION' =
                  effectiveTestType === 'SECTION' ? 'TOPIC' : 'SECTION';
                const scopeLabel =
                  effectiveTestType === 'SECTION'
                    ? current.topicTitle || 'теме'
                    : current.sectionTitle || 'разделу';
                setFailedEarly({ scopeLabel, rollbackType, rollbackId: scopeId });
                setEarlyFailModalOpen(true);
                setFollowUpBanner(
                  `Тест не засчитан: 3 ошибки в «${scopeLabel}». ${
                    rollbackType === 'TOPIC' ? 'Тест темы' : 'Тест раздела'
                  } сброшен.`
                );
                onNotify(`Тест не засчитан: допущено 3 ошибки в «${scopeLabel}»`);

                if (!previewMode && effectiveTestId) {
                  try {
                    await api.completeTest(effectiveTestType, effectiveTestId, nextCorrect, nextWrong, {
                      passed: false,
                      rollbackType,
                      rollbackId: scopeId,
                    });
                  } catch {
                    // keep UI rollback consistent even if network hiccup
                  }
                }
                await onEarlyFailRollback?.({
                  correct: nextCorrect,
                  wrong: nextWrong,
                  rollbackType,
                  rollbackId: scopeId,
                });
              } else if (onFetchFollowUps) {
                const excludeIds = activeQuestions.map((aq) => aq.id);
                try {
                  const extras = await onFetchFollowUps(current, excludeIds);
                  const existingSet = new Set(excludeIds);
                  const uniqueExtras = extras.filter((eq) => !existingSet.has(eq.id));
                  if (uniqueExtras.length > 0) {
                    setActiveQuestions((prev) => [...prev, ...uniqueExtras]);
                    setQuestionResults((prev) => [...prev, ...uniqueExtras.map(() => null)]);
                    const scopeName =
                      effectiveTestType === 'SECTION'
                        ? current.topicTitle
                          ? `по теме «${current.topicTitle}»`
                          : 'по теме'
                        : 'по теме и разделу';
                    const msg = `Добавлено доп. вопросов (${uniqueExtras.length}) ${scopeName}`;
                    setFollowUpBanner(msg);
                    onNotify(msg);
                  }
                } catch {
                  // ignore follow-up fetch error
                }
              }
            }
          }
        }

        if (res.correct && autoNextOnCorrect) {
          onNotify('Верно!');
          await advanceOrFinish(nextCorrect, nextWrong);
          return;
        }

        setFeedback(res);
      } catch (err) {
        onNotify(err instanceof ApiError ? err.message : 'Ошибка проверки ответа');
      } finally {
        setSubmitting(false);
      }
    },
    [
      current,
      feedback,
      submitting,
      previewMode,
      effectiveLearningMode,
      effectiveTestType,
      effectiveTestId,
      failedEarly,
      errorsByScope,
      activeQuestions,
      correctCount,
      wrongCount,
      idx,
      autoNextOnCorrect,
      onMistakeResolved,
      onFetchFollowUps,
      onEarlyFailRollback,
      onNotify,
      advanceOrFinish,
    ]
  );

  const handleNext = useCallback(async () => {
    await advanceOrFinish(correctCount, wrongCount);
  }, [advanceOrFinish, correctCount, wrongCount]);

  useEffect(() => {
    if (finished || confirmExit || earlyFailModalOpen || !current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (!feedback && !submitting && /^[1-9]$/.test(e.key)) {
        const optionIdx = Number(e.key) - 1;
        const opt = current.options[optionIdx];
        if (opt) {
          e.preventDefault();
          void handleAnswer(opt.id);
        }
      } else if (feedback && (e.key === 'Enter' || e.key === 'ArrowRight')) {
        e.preventDefault();
        void handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished, confirmExit, earlyFailModalOpen, current, feedback, submitting, handleAnswer, handleNext]);

  if (activeQuestions.length === 0) {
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

  if (finished) {
    const total = correctCount + wrongCount;
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const passed = !failedEarly && pct >= 50;
    const tone = failedEarly ? 'red' : pct === 100 ? 'green' : pct >= 50 ? 'amber' : 'red';
    const restartFull = () => {
      setActiveQuestions(questions);
      setPracticeOnly(false);
      setIdx(0);
      setSelectedOptionId(null);
      setFeedback(null);
      setCorrectCount(0);
      setWrongCount(0);
      setWrongAttempts([]);
      setQuestionResults(questions.map(() => null));
      setErrorsByScope({});
      setFailedEarly(null);
      setEarlyFailModalOpen(false);
      setFollowUpBanner(null);
      setFinished(false);
    };
    const startMistakesPractice = () => {
      const missedQuestions = wrongAttempts.map((w) => w.question);
      if (missedQuestions.length === 0) return;
      setActiveQuestions(missedQuestions);
      setPracticeOnly(true);
      setIdx(0);
      setSelectedOptionId(null);
      setFeedback(null);
      setCorrectCount(0);
      setWrongCount(0);
      setWrongAttempts([]);
      setQuestionResults(missedQuestions.map(() => null));
      setErrorsByScope({});
      setFailedEarly(null);
      setEarlyFailModalOpen(false);
      setFollowUpBanner(null);
      setFinished(false);
    };

    return (
      <div className="space-y-3">
        <div className="lbt-card">
          <div className="lbt-card-title">
            <NeonIcon name={passed ? 'check-circle' : 'alert'} color={tone} size={15} />
            {practiceOnly ? `Отработка ошибок · ${title}` : `Итог тестирования · ${title}`}
          </div>
          {failedEarly && (
            <div className="mt-2 p-3 rounded-xl border border-[#ef4444]/40 bg-[#ef4444]/10 text-xs text-[#fecaca] flex items-start gap-2">
              <NeonIcon name="alert" color="red" size={16} className="shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-sm text-[#fca5a5]">Тест не засчитан (режим самопроверки)</div>
                <div className="mt-0.5">
                  Допущено 3 ошибки в «{failedEarly.scopeLabel}».{' '}
                  {failedEarly.rollbackType === 'TOPIC'
                    ? 'Необходимо пересдать итоговый тест этой темы.'
                    : 'Необходимо пересдать итоговый тест этого раздела.'}
                </div>
              </div>
            </div>
          )}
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
            {wrongAttempts.length > 0 && (
              <button type="button" className="lbt-btn warn text-xs" onClick={startMistakesPractice}>
                <NeonIcon name="alert" color="red" size={14} />
                Отработать ошибки ({wrongAttempts.length})
              </button>
            )}
            {!failedEarly &&
              nextActions &&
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
            {!failedEarly && (
              <button
                type="button"
                className={`lbt-btn ${nextActions && nextActions.some((a) => a.primary) ? '' : 'primary'}`}
                onClick={restartFull}
              >
                <NeonIcon name="refresh" color="cyan" size={14} />
                {practiceOnly ? 'Пройти весь тест заново' : 'Пройти ещё раз'}
              </button>
            )}
            <button type="button" className={`lbt-btn ${failedEarly ? 'primary' : ''}`} onClick={onExit}>
              <NeonIcon name="chevron-left" color="cyan" size={14} />
              Вернуться
            </button>
          </div>
        </div>

        {wrongAttempts.length > 0 && (
          <div className="lbt-card space-y-3">
            <div className="lbt-card-title mb-0 text-[#fca5a5]">
              <NeonIcon name="alert" color="red" size={15} />
              Разбор допущенных ошибок ({wrongAttempts.length})
            </div>
            <div className="space-y-2.5">
              {wrongAttempts.map((item, i) => (
                <div key={`${item.question.id}-${i}`} className="svc-card space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-[#e8ecf3] leading-relaxed">
                      <RichContent text={item.question.text} />
                    </div>
                    {item.question.topicTitle && (
                      <span className="text-[11px] text-[#8b94a8] shrink-0">{item.question.topicTitle}</span>
                    )}
                  </div>
                  <div className="space-y-1 text-xs">
                    {item.chosenText && (
                      <div className="flex items-start gap-1.5 text-[#fecaca]">
                        <NeonIcon name="x-circle" color="red" size={14} className="mt-0.5 shrink-0" />
                        <span>Ваш ответ: {item.chosenText}</span>
                      </div>
                    )}
                    {item.correctText && (
                      <div className="flex items-start gap-1.5 text-[#bbf7d0]">
                        <NeonIcon name="check-circle" color="green" size={14} className="mt-0.5 shrink-0" />
                        <span>Правильный ответ: {item.correctText}</span>
                      </div>
                    )}
                  </div>
                  {item.explanation && (
                    <div className="text-xs text-[#cbd5e1] border-t border-[#2a3040] pt-2 leading-relaxed">
                      <RichContent text={item.explanation} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const hasProgress = idx > 0 || Boolean(feedback);

  return (
    <div className="lbt-card">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-[#2a3040]">
        <div>
          <div className="text-xs text-[#8b94a8] uppercase tracking-wider font-semibold">
            {practiceOnly
              ? `Отработка ошибок · ${title}`
              : failedEarly
                ? `${title} · Самопроверка (не засчитан)`
                : title}
          </div>
          <div className="text-xs text-[#5f6879] mt-0.5 tabular-nums">
            Вопрос {idx + 1} из {activeQuestions.length}
            {current.topicTitle ? ` · ${current.topicTitle}` : ''}
          </div>
        </div>
        {!confirmExit ? (
          <button
            type="button"
            className="lbt-btn text-xs"
            onClick={() => (hasProgress ? setConfirmExit(true) : onExit())}
          >
            <NeonIcon name="x" color="muted" size={14} />
            Выйти
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#f59e0b]">Прервать тест?</span>
            <button type="button" className="lbt-btn warn text-xs min-h-[32px] py-1 px-2.5" onClick={onExit}>
              Выйти
            </button>
            <button
              type="button"
              className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
              onClick={() => setConfirmExit(false)}
            >
              Продолжить
            </button>
          </div>
        )}
      </div>

      {followUpBanner && (
        <div
          className={`mb-3 px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
            failedEarly
              ? 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#fecaca]'
              : 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fde68a]'
          }`}
        >
          <NeonIcon name={failedEarly ? 'alert' : 'zap'} color={failedEarly ? 'red' : 'amber'} size={14} />
          <span>{followUpBanner}</span>
        </div>
      )}

      <div
        className="flex items-center gap-1 mb-4"
        aria-label={`Прогресс теста: вопрос ${idx + 1} из ${activeQuestions.length}`}
      >
        {activeQuestions.map((aq, segIdx) => {
          const outcome = questionResults[segIdx];
          const isCurrent = segIdx === idx;
          let bg = '#232937';
          let shadow = 'none';
          if (outcome === 'correct') {
            bg = '#22c55e';
            shadow = '0 0 6px rgba(34, 197, 94, 0.5)';
          } else if (outcome === 'wrong') {
            bg = '#ef4444';
            shadow = '0 0 6px rgba(239, 68, 68, 0.5)';
          } else if (isCurrent) {
            bg = '#4fc3f7';
            shadow = '0 0 8px rgba(79, 195, 247, 0.65)';
          }
          return (
            <div
              key={`${aq.id}-${segIdx}`}
              className="flex-1 h-1.5 rounded-sm transition-all duration-200"
              style={{
                background: bg,
                boxShadow: shadow,
                transform: isCurrent && !outcome ? 'scaleY(1.35)' : undefined,
              }}
              title={`Вопрос ${segIdx + 1}: ${
                outcome === 'correct' ? 'верно' : outcome === 'wrong' ? 'ошибка' : isCurrent ? 'текущий' : 'ожидает'
              }`}
            />
          );
        })}
      </div>

      <div className="text-base font-semibold text-[#e8ecf3] mb-3 leading-relaxed">
        <RichContent text={current.text} />
      </div>

      {current.images && current.images.filter((img) => img.hasFile && img.url).length > 0 && (
        <div className="space-y-2 mb-4">
          {current.images
            .filter((img) => img.hasFile && img.url)
            .map((img) => (
              <ZoomableImage
                key={img.id}
                src={img.url!}
                alt={img.description || 'Иллюстрация'}
                caption={img.description}
                maxHeightClass="max-h-72"
              />
            ))}
        </div>
      )}

      <div className="space-y-2">
        {current.options.map((opt, optIdx) => {
          const isChosen = selectedOptionId === opt.id;
          const isCorrect = feedback?.correctOptionId === opt.id;
          let cls = 'lbt-btn option-btn w-full py-2.5';
          if (feedback) {
            if (isCorrect) cls = 'lbt-btn option-btn on w-full py-2.5';
            else if (isChosen && !feedback.correct)
              cls = 'lbt-btn option-btn warn w-full py-2.5';
          }
          return (
            <button
              key={opt.id}
              type="button"
              disabled={Boolean(feedback) || submitting}
              className={cls}
              onClick={() => handleAnswer(opt.id)}
            >
              <span className="font-mono text-[11px] text-[#8b94a8] min-w-[18px] text-center tabular-nums shrink-0">
                {optIdx + 1}.
              </span>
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

      {!feedback && current.options.length > 0 && (
        <div className="hidden sm:block text-[11px] text-[#5f6879] mt-2">
          Подсказка: нажмите клавишу 1–{Math.min(9, current.options.length)} для выбора ответа
        </div>
      )}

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
          {feedback.explanation && (
            <div className="text-[#e8ecf3]/90">
              <RichContent text={feedback.explanation} />
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="lbt-btn primary text-xs" onClick={handleNext}>
              <NeonIcon name="chevron-right" color="cyan" size={14} />
              {idx + 1 < activeQuestions.length ? 'Следующий вопрос' : 'Завершить тест'}
            </button>
            <span className="hidden sm:inline text-[11px] text-[#8b94a8]">Enter или →</span>
          </div>
        </div>
      )}

      {earlyFailModalOpen && failedEarly && (
        <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Тест не засчитан">
          <div className="modal space-y-4">
            <div className="flex items-center gap-2.5 text-[#fca5a5]">
              <NeonIcon name="alert" color="red" size={22} />
              <h3 className="text-base font-bold">Тест не засчитан</h3>
            </div>
            <p className="text-xs text-[#cbd5e1] leading-relaxed">
              Допущено 3 ошибки в «{failedEarly.scopeLabel}». Итоговый тест{' '}
              {failedEarly.rollbackType === 'TOPIC' ? 'этой темы' : 'этого раздела'} сброшен и требует пересдачи.
            </p>
            <p className="text-xs text-[#8b94a8] leading-relaxed">
              Вы можете выйти прямо сейчас или продолжить до конца для самопроверки — ошибки сохранятся в «Моих ошибках», но тест останется незасчитанным.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                className="lbt-btn warn text-xs"
                onClick={() => {
                  setEarlyFailModalOpen(false);
                  onExit();
                }}
              >
                Выйти из теста
              </button>
              <button
                type="button"
                className="lbt-btn primary text-xs"
                onClick={() => setEarlyFailModalOpen(false)}
              >
                Продолжить для самопроверки
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
