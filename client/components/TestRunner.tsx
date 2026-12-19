import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { PREVIEW_ANSWERS } from '../previewData';
import type { AnswerSubmitResponse, QuestionItem } from '../types';
import {
  getComboCheerMessage,
  groupMistakesByTopic,
  recordAnswerStreakActivity,
  recordSrsAttempt,
  resolvePrototypeQuestion,
} from '../utils/uiHelpers';
import { RichContent, ZoomableImage } from './ContentFormatting';
import { BugReportModal } from './BugReportModal';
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
  userId?: number;
  userName?: string;
  previewMode: boolean;
  nextActions?: TestAction[];
  onFetchFollowUps?: (wrongQ: QuestionItem, excludeIds: number[]) => Promise<QuestionItem[]>;
  onEarlyFailRollback?: (info: {
    correct: number;
    wrong: number;
    rollbackType: 'TOPIC' | 'SECTION';
    rollbackId: number;
  }) => Promise<void> | void;
  onOpenTopic?: (topicId: number) => void;
  onCompleted?: (correct: number, wrong: number, meta?: { passed: boolean; failedEarly: boolean }) => void;
  onExit: () => void;
  onNotify: (msg: string) => void;
  onMistakeResolved?: (questionId: number) => void;
  prototypeMap?: Record<number, QuestionItem>;
  twinAnswers?: Record<number, { correctOptionId: number; explanation: string }>;
  twinCount?: number;
  onMistakeRecorded?: (prototypeQuestion: QuestionItem) => void;
}

export function TestRunner({
  title,
  questions,
  learningMode,
  autoNextOnCorrect = true,
  testType,
  testId,
  userId,
  userName,
  previewMode,
  nextActions,
  onFetchFollowUps,
  onEarlyFailRollback,
  onOpenTopic,
  onCompleted,
  onExit,
  onNotify,
  onMistakeResolved,
  prototypeMap,
  twinAnswers,
  twinCount = 0,
  onMistakeRecorded,
}: TestRunnerProps) {
  const [activeQuestions, setActiveQuestions] = useState<QuestionItem[]>(questions);
  const [practiceOnly, setPracticeOnly] = useState(false);
  const [idx, setIdx] = useState(0);
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<AnswerSubmitResponse | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [comboCount, setComboCount] = useState(0);
  const [wrongAttempts, setWrongAttempts] = useState<WrongAttempt[]>([]);
  const [questionResults, setQuestionResults] = useState<('correct' | 'wrong' | null)[]>(() =>
    questions.map(() => null)
  );
  const [errorsByScope, setErrorsByScope] = useState<Record<number, number>>({});
  const [failedEarly, setFailedEarly] = useState<EarlyFailState | null>(null);
  const [earlyFailModalOpen, setEarlyFailModalOpen] = useState(false);
  const [followUpBanner, setFollowUpBanner] = useState<string | null>(null);
  const [bugReportQuestion, setBugReportQuestion] = useState<QuestionItem | null>(null);
  const [finished, setFinished] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [secondTryActive, setSecondTryActive] = useState(false);
  const [secondTryOptionId, setSecondTryOptionId] = useState<number | null>(null);
  const [answerRevealed, setAnswerRevealed] = useState(false);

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
    setSecondTryActive(false);
    setSecondTryOptionId(null);
    setAnswerRevealed(false);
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
        setSecondTryActive(false);
        setSecondTryOptionId(null);
        setAnswerRevealed(false);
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
          const expected =
            (current.prototypeQuestionId ? twinAnswers?.[current.id] : undefined) ??
            PREVIEW_ANSWERS[current.id];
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

        const canonicalQuestion = resolvePrototypeQuestion(current, prototypeMap);
        const streakAfter = recordAnswerStreakActivity(userId);
        recordSrsAttempt(userId, canonicalQuestion, res.correct);
        const goalJustReached = streakAfter.todayAnswers === streakAfter.dailyGoal;

        let cheer: string | null = null;
        if (res.correct) {
          setCorrectCount(nextCorrect);
          const nextCombo = comboCount + 1;
          setComboCount(nextCombo);
          cheer = getComboCheerMessage(nextCombo);
          if (goalJustReached && !cheer) {
            cheer = '🎯 Цель дня выполнена! Отличный ритм!';
          }
          if (cheer && !autoNextOnCorrect) {
            onNotify(cheer);
          }
          onMistakeResolved?.(canonicalQuestion.id);
        } else {
          setWrongCount(nextWrong);
          setComboCount(0);
          setSecondTryActive(false);
          setSecondTryOptionId(null);
          setAnswerRevealed(effectiveLearningMode);
          onMistakeRecorded?.(canonicalQuestion);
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
          onNotify(cheer ?? 'Верно!');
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
      comboCount,
      idx,
      autoNextOnCorrect,
      userId,
      prototypeMap,
      twinAnswers,
      onMistakeResolved,
      onMistakeRecorded,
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
    if (finished || confirmExit || earlyFailModalOpen || bugReportQuestion || !current) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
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
  }, [finished, confirmExit, earlyFailModalOpen, bugReportQuestion, current, feedback, submitting, handleAnswer, handleNext]);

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
    const remediations = groupMistakesByTopic(wrongAttempts.map((w) => w.question));
    const restartFull = () => {
      setActiveQuestions(questions);
      setPracticeOnly(false);
      setIdx(0);
      setSelectedOptionId(null);
      setFeedback(null);
      setCorrectCount(0);
      setWrongCount(0);
      setComboCount(0);
      setWrongAttempts([]);
      setQuestionResults(questions.map(() => null));
      setErrorsByScope({});
      setFailedEarly(null);
      setEarlyFailModalOpen(false);
      setFollowUpBanner(null);
      setFinished(false);
    };
    const startMistakesPractice = () => {
      const seenIds = new Set<number>();
      const missedQuestions: QuestionItem[] = [];
      for (const w of wrongAttempts) {
        const proto = resolvePrototypeQuestion(w.question, prototypeMap);
        if (!seenIds.has(proto.id)) {
          seenIds.add(proto.id);
          missedQuestions.push(proto);
        }
      }
      if (missedQuestions.length === 0) return;
      setActiveQuestions(missedQuestions);
      setPracticeOnly(true);
      setIdx(0);
      setSelectedOptionId(null);
      setFeedback(null);
      setCorrectCount(0);
      setWrongCount(0);
      setComboCount(0);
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
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5 my-4">
            <div className="metric-box">
              <div className="text-lg sm:text-xl font-bold text-[#22c55e] tabular-nums">{correctCount}</div>
              <div className="text-[11px] sm:text-xs text-[#8b94a8] mt-1">Правильных</div>
            </div>
            <div className="metric-box">
              <div className="text-lg sm:text-xl font-bold text-[#ef4444] tabular-nums">{wrongCount}</div>
              <div className="text-[11px] sm:text-xs text-[#8b94a8] mt-1">Ошибок</div>
            </div>
            <div className="metric-box">
              <div className="text-lg sm:text-xl font-bold text-[#4fc3f7] tabular-nums">{pct}%</div>
              <div className="text-[11px] sm:text-xs text-[#8b94a8] mt-1">Результат</div>
            </div>
          </div>
          {!passed && !failedEarly && total > 0 && (
            <div className="mb-4 p-3 rounded-xl border border-[#f59e0b]/35 bg-[#f59e0b]/10 text-xs text-[#fde68a] flex items-start gap-2">
              <NeonIcon name="zap" color="amber" size={15} className="shrink-0 mt-0.5" />
              <div>
                До прохождения порога 50% не хватило всего{' '}
                <span className="font-bold text-[#fbbf24]">
                  {Math.max(1, Math.ceil(total * 0.5) - correctCount)} верн. отв.
                </span>{' '}
                Ошибки — это точка роста: отработайте их прямо сейчас и попробуйте снова.
              </div>
            </div>
          )}
          {twinCount > 0 && !practiceOnly && (
            <div className="mb-3 px-3 py-2 rounded-lg border border-[#a855f7]/35 bg-[#a855f7]/10 text-[11px] text-[#e9d5ff] flex items-center gap-2">
              <NeonIcon name="zap" color="purple" size={14} className="shrink-0" />
              <span>
                В тесте использовано перефразированных вопросов-двойников: <strong>{twinCount}</strong>. Ошибочные
                вопросы добавлены в «Мои ошибки» в их классической формулировке.
              </span>
            </div>
          )}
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

        {remediations.length > 0 && (
          <div className="lbt-card border-[#ef4444]/35 bg-[#141822] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#fca5a5]">
                <NeonIcon name="alert" color="red" size={16} />
                <span>Диагностика пробелов и план повторения</span>
              </div>
              <span className="text-[11px] text-[#8b94a8]">План подготовки</span>
            </div>
            <p className="text-xs text-[#cbd5e1] leading-relaxed">
              Чтобы успешно сдать тест, рекомендуется повторить следующие темы перед повторной попыткой:
            </p>
            <div className="space-y-2">
              {remediations.map((rem, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0d0f14]/80 border border-[#2a3040]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#e8ecf3] truncate">{rem.topicTitle}</div>
                    <div className="text-[11px] text-[#fca5a5] tabular-nums font-medium">
                      Ошибок: {rem.mistakeCount}
                      {rem.sectionTitle ? ` · Раздел: ${rem.sectionTitle}` : ''}
                    </div>
                  </div>
                  {onOpenTopic && rem.topicId && (
                    <button
                      type="button"
                      className="lbt-btn primary text-xs py-1 px-2.5 shrink-0"
                      onClick={() => onOpenTopic(rem.topicId!)}
                    >
                      <NeonIcon name="book" color="cyan" size={13} />
                      Повторить тему →
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {wrongAttempts.length > 0 && (
          <div className="lbt-card space-y-3">
            <div className="lbt-card-title mb-0 text-[#fca5a5]">
              <NeonIcon name="alert" color="red" size={15} />
              Разбор допущенных ошибок ({wrongAttempts.length})
            </div>
            <div className="space-y-2.5">
              {wrongAttempts.map((item, i) => (
                <div key={`${item.question.id}-${i}`} className="svc-card space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 sm:gap-2">
                    <div className="text-sm font-semibold text-[#e8ecf3] leading-relaxed flex-1 min-w-0 break-words">
                      <RichContent text={item.question.text} />
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
                      {item.question.topicTitle && (
                        <span className="text-[11px] text-[#8b94a8] truncate max-w-[220px]">{item.question.topicTitle}</span>
                      )}
                      <button
                        type="button"
                        className="lbt-btn text-xs min-h-[28px] py-0.5 px-2"
                        title="Сообщить об ошибке в этом вопросе"
                        onClick={() => setBugReportQuestion(item.question)}
                      >
                        <NeonIcon name="bug" color="amber" size={12} />
                        <span className="hidden sm:inline">Багрепорт</span>
                      </button>
                    </div>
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

  const hasProgress = idx > 0 || Boolean(feedback);

  return (
    <div className="lbt-card">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 mb-4 border-b border-[#2a3040]">
        <div className="min-w-0 flex-1">
          <div className="text-xs text-[#8b94a8] uppercase tracking-wider font-semibold break-words">
            {practiceOnly
              ? `Отработка ошибок · ${title}`
              : failedEarly
                ? `${title} · Самопроверка (не засчитан)`
                : title}
          </div>
          <div className="text-xs text-[#5f6879] mt-0.5 tabular-nums flex flex-wrap items-center gap-2">
            <span>
              Вопрос {idx + 1} из {activeQuestions.length}
              {current.topicTitle ? ` · ${current.topicTitle}` : ''}
            </span>
            {comboCount >= 2 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#f59e0b]/15 text-[#fde68a] border border-[#f59e0b]/35">
                <NeonIcon name="flame" color="orange" size={12} />
                {comboCount} подряд!
              </span>
            )}
          </div>
        </div>
        {!confirmExit ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
              title="Сообщить об ошибке в этом вопросе"
              onClick={() => setBugReportQuestion(current)}
            >
              <NeonIcon name="bug" color="amber" size={13} />
              <span className="hidden sm:inline">Багрепорт</span>
            </button>
            <button
              type="button"
              className="lbt-btn text-xs"
              onClick={() => (hasProgress ? setConfirmExit(true) : onExit())}
            >
              <NeonIcon name="x" color="muted" size={14} />
              Выйти
            </button>
          </div>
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
          const isSecondChosen = secondTryOptionId === opt.id;
          const secondTrySolved = Boolean(
            feedback && !feedback.correct && feedback.correctOptionId != null && secondTryOptionId === feedback.correctOptionId
          );
          const canRevealCorrect = Boolean(
            feedback && (feedback.correct || effectiveLearningMode || answerRevealed || secondTrySolved)
          );
          const isCorrect = canRevealCorrect && feedback?.correctOptionId === opt.id;
          const canClickSecondTry = Boolean(
            secondTryActive && !secondTrySolved && !isChosen && !isSecondChosen && !submitting
          );

          let cls = 'lbt-btn option-btn w-full py-2.5';
          if (feedback) {
            if (isCorrect) cls = 'lbt-btn option-btn on w-full py-2.5';
            else if ((isChosen && !feedback.correct) || (isSecondChosen && opt.id !== feedback.correctOptionId))
              cls = 'lbt-btn option-btn warn w-full py-2.5';
          }
          return (
            <button
              key={opt.id}
              type="button"
              disabled={(Boolean(feedback) && !canClickSecondTry) || submitting}
              className={cls}
              onClick={() => {
                if (canClickSecondTry) {
                  setSecondTryOptionId(opt.id);
                  if (opt.id === feedback?.correctOptionId) {
                    setAnswerRevealed(true);
                    setSecondTryActive(false);
                  }
                } else {
                  void handleAnswer(opt.id);
                }
              }}
            >
              <span className="hidden sm:inline-flex items-center justify-center font-mono text-[10px] font-semibold text-[#8b94a8] bg-[#121620] border border-[#2a3040] rounded px-1.5 py-0.5 shrink-0 shadow-inner">
                {optIdx + 1}
              </span>
              <span className="sm:hidden font-mono text-[11px] text-[#8b94a8] min-w-[16px] text-center tabular-nums shrink-0">
                {optIdx + 1}.
              </span>
              <NeonIcon
                name={
                  feedback
                    ? isCorrect
                      ? 'check-circle'
                      : (isChosen && !feedback.correct) || (isSecondChosen && opt.id !== feedback.correctOptionId)
                        ? 'x-circle'
                        : 'chevron-right'
                    : 'chevron-right'
                }
                color={
                  feedback
                    ? isCorrect
                      ? 'green'
                      : (isChosen && !feedback.correct) || (isSecondChosen && opt.id !== feedback.correctOptionId)
                        ? 'red'
                        : 'muted'
                    : 'cyan'
                }
                size={15}
              />
              <span className="whitespace-pre-wrap">{opt.text}</span>
            </button>
          );
        })}
      </div>

      {!feedback && current.options.length > 0 && (
        <div className="hidden sm:block text-[11px] text-[#5f6879] mt-2">
          Подсказка: клавиши 1–{Math.min(9, current.options.length)} для выбора ответа, Enter для перехода
        </div>
      )}

      {feedback && (() => {
        const secondTrySolved = Boolean(
          !feedback.correct && feedback.correctOptionId != null && secondTryOptionId === feedback.correctOptionId
        );
        const showExplanation = Boolean(feedback.correct || effectiveLearningMode || answerRevealed || secondTrySolved);
        return (
          <div
            className={`mt-4 p-3.5 rounded-xl border text-xs leading-relaxed ${
              feedback.correct
                ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#bbf7d0]'
                : secondTrySolved
                  ? 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fde68a]'
                  : 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#fecaca]'
            }`}
          >
            <div className="font-bold text-sm mb-1 flex items-center gap-2">
              <NeonIcon
                name={feedback.correct || secondTrySolved ? 'check-circle' : 'x-circle'}
                color={feedback.correct ? 'green' : secondTrySolved ? 'amber' : 'red'}
                size={16}
              />
              {feedback.correct
                ? 'Верно!'
                : secondTrySolved
                  ? 'Найдено со 2-й попытки (в зачёт теста не идёт)'
                  : secondTryActive
                    ? 'Выберите правильный вариант выше (без зачёта)'
                    : 'Неверно'}
            </div>
            {secondTryActive && secondTryOptionId != null && !secondTrySolved && (
              <div className="text-[#fca5a5] mb-2">И этот вариант неверный — попробуйте ещё раз или посмотрите ответ.</div>
            )}
            {showExplanation && feedback.explanation && (
              <div className="text-[#e8ecf3]/90">
                <RichContent text={feedback.explanation} />
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!feedback.correct &&
                !effectiveLearningMode &&
                feedback.correctOptionId != null &&
                !secondTrySolved &&
                !answerRevealed && (
                  <>
                    {!secondTryActive && (
                      <button
                        type="button"
                        className="lbt-btn text-xs"
                        onClick={() => {
                          setSecondTryActive(true);
                          setSecondTryOptionId(null);
                        }}
                      >
                        <NeonIcon name="refresh" color="amber" size={14} />
                        Вторая попытка (без зачёта)
                      </button>
                    )}
                    <button
                      type="button"
                      className="lbt-btn text-xs"
                      onClick={() => {
                        setAnswerRevealed(true);
                        setSecondTryActive(false);
                      }}
                    >
                      Показать ответ
                    </button>
                  </>
                )}
              <button type="button" className="lbt-btn primary text-xs" onClick={handleNext}>
                <NeonIcon name="chevron-right" color="cyan" size={14} />
                {idx + 1 < activeQuestions.length ? 'Следующий вопрос' : 'Завершить тест'}
              </button>
              <span className="hidden sm:inline text-[11px] text-[#8b94a8]">Enter или →</span>
            </div>
          </div>
        );
      })()}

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
              {onOpenTopic && failedEarly.rollbackType === 'TOPIC' && (
                <button
                  type="button"
                  className="lbt-btn text-xs"
                  onClick={() => {
                    setEarlyFailModalOpen(false);
                    onOpenTopic(failedEarly.rollbackId);
                  }}
                >
                  <NeonIcon name="book" color="cyan" size={13} />
                  Повторить тему «{failedEarly.scopeLabel}»
                </button>
              )}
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
