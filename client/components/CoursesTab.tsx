import React, { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import {
  PREVIEW_ANSWERS,
  PREVIEW_COURSES,
  PREVIEW_COURSE_DETAILS,
  PREVIEW_SECTIONS,
  PREVIEW_TOPICS,
} from '../previewData';
import type {
  AnswerSubmitResponse,
  CourseDetail,
  CourseSummary,
  QuestionItem,
  SectionDetail,
  TopicStudy,
} from '../types';
import { NeonDot, NeonIcon, statusEmojiLabel, statusEmojiToDotColor } from './NeonIcon';
import { TestRunner } from './TestRunner';

interface CoursesTabProps {
  previewMode: boolean;
  showExplanations?: boolean;
  onToggleShowExplanations?: (next: boolean) => void;
  onNotify: (msg: string) => void;
  onProgressChanged?: () => void;
}

type ViewState =
  | { kind: 'list' }
  | { kind: 'course'; course: CourseDetail }
  | { kind: 'section'; section: SectionDetail }
  | { kind: 'topic'; topic: TopicStudy; blockIdx: number; questionIdx: number; blockCompleted: boolean }
  | {
      kind: 'test';
      title: string;
      questions: QuestionItem[];
      testType?: 'TOPIC' | 'SECTION' | 'COURSE';
      testId?: number;
      back: () => void;
    };

export function CoursesTab({
  previewMode,
  showExplanations = false,
  onToggleShowExplanations,
  onNotify,
  onProgressChanged,
}: CoursesTabProps) {
  const [filter, setFilter] = useState<'all' | 'my'>('all');
  const [query, setQuery] = useState('');
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewState>({ kind: 'list' });
  const [blockAnswers, setBlockAnswers] = useState<Record<number, { selected: number; res: AnswerSubmitResponse }>>({});
  const [submittingQuestionId, setSubmittingQuestionId] = useState<number | null>(null);

  const loadList = async (activeFilter = filter, activeQuery = query) => {
    setLoading(true);
    try {
      if (previewMode) {
        const q = activeQuery.trim().toLowerCase();
        const filtered = PREVIEW_COURSES.filter((c) => {
          if (activeFilter === 'my' && c.status === '⚪') return false;
          if (q && !c.title.toLowerCase().includes(q) && !c.description.toLowerCase().includes(q)) return false;
          return true;
        });
        setCourses(filtered);
      } else {
        const res = await api.listCourses(activeFilter, activeQuery, 0, 50);
        setCourses(res.items);
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки курсов');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (view.kind === 'list') {
      loadList(filter, query);
    }
  }, [filter, previewMode]);

  const openCourse = async (courseId: number) => {
    try {
      const detail = previewMode ? PREVIEW_COURSE_DETAILS[courseId] : await api.getCourse(courseId);
      if (detail) setView({ kind: 'course', course: detail });
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось открыть курс');
    }
  };

  const openSection = async (sectionId: number) => {
    try {
      const detail = previewMode ? PREVIEW_SECTIONS[sectionId] : await api.getSection(sectionId);
      if (detail) setView({ kind: 'section', section: detail });
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось открыть раздел');
    }
  };

  const openTopic = async (topicId: number) => {
    try {
      const detail = previewMode ? PREVIEW_TOPICS[topicId] : await api.getTopic(topicId);
      if (detail) {
        setBlockAnswers({});
        setView({ kind: 'topic', topic: detail, blockIdx: 0, questionIdx: 0, blockCompleted: false });
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось открыть тему');
    }
  };

  const startTest = async (
    kind: 'TOPIC' | 'SECTION' | 'COURSE',
    id: number,
    title: string,
    backFn: () => void
  ) => {
    try {
      let qs: QuestionItem[];
      if (previewMode) {
        if (kind === 'TOPIC') {
          qs = PREVIEW_TOPICS[id]?.blocks.flatMap((b) => b.questions) ?? [];
        } else if (kind === 'SECTION') {
          const sec = PREVIEW_SECTIONS[id];
          qs = sec ? sec.topics.flatMap((t) => PREVIEW_TOPICS[t.id]?.blocks.flatMap((b) => b.questions) ?? []) : [];
        } else {
          const course = PREVIEW_COURSE_DETAILS[id];
          qs = course
            ? course.sections.flatMap(
                (s) =>
                  PREVIEW_SECTIONS[s.id]?.topics.flatMap((t) => PREVIEW_TOPICS[t.id]?.blocks.flatMap((b) => b.questions) ?? []) ??
                  []
              )
            : [];
        }
      } else {
        qs =
          kind === 'TOPIC'
            ? await api.getTopicTest(id)
            : kind === 'SECTION'
              ? await api.getSectionTest(id)
              : await api.getCourseTest(id);
      }
      setView({ kind: 'test', title, questions: qs, testType: kind, testId: id, back: backFn });
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки теста');
    }
  };

  const advanceBlockQuestion = (questionsCount: number) => {
    setView((prev) => {
      if (prev.kind !== 'topic') return prev;
      if (prev.questionIdx + 1 < questionsCount) {
        return { ...prev, questionIdx: prev.questionIdx + 1, blockCompleted: false };
      }
      return { ...prev, blockCompleted: true };
    });
  };

  const resetBlockQuestions = (questionIds: number[]) => {
    setBlockAnswers((prev) => {
      const next = { ...prev };
      for (const id of questionIds) {
        delete next[id];
      }
      return next;
    });
    setView((prev) => (prev.kind === 'topic' ? { ...prev, questionIdx: 0, blockCompleted: false } : prev));
  };

  const answerInlineQuestion = async (questionId: number, optionId: number, blockQuestionsCount: number) => {
    if (blockAnswers[questionId] || submittingQuestionId === questionId) return;
    setSubmittingQuestionId(questionId);
    try {
      let res: AnswerSubmitResponse;
      if (previewMode) {
        const expected = PREVIEW_ANSWERS[questionId];
        res = {
          correct: expected ? expected.correctOptionId === optionId : true,
          correctOptionId: expected?.correctOptionId ?? optionId,
          explanation: expected?.explanation ?? 'Ответ принят в локальном режиме предпросмотра.',
        };
      } else {
        res = await api.submitAnswer(questionId, optionId, true);
      }
      setBlockAnswers((prev) => ({ ...prev, [questionId]: { selected: optionId, res } }));
      onProgressChanged?.();

      if (res.correct && !showExplanations) {
        onNotify('✓ Верно!');
        advanceBlockQuestion(blockQuestionsCount);
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось проверить ответ');
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  const handleExportPdf = async (scope: 'course' | 'section' | 'topic', id: number, title: string) => {
    if (previewMode) {
      onNotify('Экспорт PDF доступен при запуске Spring Boot сервера (./run_local.sh)');
      return;
    }
    try {
      onNotify('Формируем PDF...');
      if (scope === 'course') await api.downloadCoursePdf(id, title);
      else if (scope === 'section') await api.downloadSectionPdf(id, title);
      else await api.downloadTopicPdf(id, title);
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка генерации PDF');
    }
  };

  if (view.kind === 'test') {
    return (
      <TestRunner
        title={view.title}
        questions={view.questions}
        learningMode={false}
        showExplanations={showExplanations}
        testType={view.testType}
        testId={view.testId}
        previewMode={previewMode}
        onExit={() => {
          view.back();
          onProgressChanged?.();
        }}
        onNotify={onNotify}
      />
    );
  }

  if (view.kind === 'topic') {
    const { topic, blockIdx, questionIdx, blockCompleted } = view;
    const block = topic.blocks[blockIdx];
    const switchBlock = (nextBlockIdx: number) => {
      setView({ kind: 'topic', topic, blockIdx: nextBlockIdx, questionIdx: 0, blockCompleted: false });
    };
    return (
      <div className="space-y-3">
        <div className="lbt-card">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <button type="button" className="lbt-btn text-xs" onClick={() => openSection(topic.sectionId)}>
              <NeonIcon name="chevron-left" color="cyan" size={14} />
              К темам раздела
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="lbt-btn text-xs"
                onClick={() => handleExportPdf('topic', topic.id, topic.title)}
              >
                <NeonIcon name="download" color="purple" size={14} />
                PDF темы
              </button>
              <button
                type="button"
                className="lbt-btn primary text-xs"
                onClick={() => startTest('TOPIC', topic.id, `Тест: ${topic.title}`, () => openTopic(topic.id))}
              >
                <NeonIcon name="play" color="cyan" size={14} />
                Тест по теме
              </button>
            </div>
          </div>

          <div className="text-xs text-[#8b94a8] mb-1">
            {topic.courseTitle} · {topic.sectionTitle}
          </div>
          <div className="flex items-center gap-2.5">
            <NeonDot color={statusEmojiToDotColor(topic.status)} title={statusEmojiLabel(topic.status)} />
            <h2 className="text-lg font-bold text-[#e8ecf3]">{topic.title}</h2>
          </div>
          {topic.description && <p className="text-xs text-[#8b94a8] mt-1.5">{topic.description}</p>}

          {topic.blocks.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-4 pt-3 border-t border-[#2a3040]">
              {topic.blocks.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  className={`lbt-btn text-xs px-3 py-1.5 min-h-[32px] tabular-nums ${i === blockIdx ? 'sel' : ''}`}
                  onClick={() => switchBlock(i)}
                >
                  Блок {i + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        {!block ? (
          <div className="lbt-card text-sm text-[#8b94a8]">В этой теме пока нет учебных блоков.</div>
        ) : (
          <div className="lbt-card space-y-4">
            <div className="lbt-card-title mb-0">
              <NeonIcon name="file-text" color="cyan" size={14} />
              Блок {blockIdx + 1} из {topic.blocks.length}
            </div>

            <div className="text-sm text-[#e8ecf3] leading-relaxed whitespace-pre-wrap">{block.textContent}</div>

            {block.images.filter((i) => i.hasFile && i.url).length > 0 && (
              <div className="space-y-2">
                {block.images
                  .filter((i) => i.hasFile && i.url)
                  .map((img) => (
                    <figure key={img.id} className="bg-[#0d0f14] border border-[#2a3040] rounded-xl p-2">
                      <img src={img.url!} alt={img.description || 'Материал'} className="max-h-80 mx-auto rounded-lg" />
                      {img.description && (
                        <figcaption className="text-xs text-[#8b94a8] text-center mt-1.5">
                          {img.description}
                        </figcaption>
                      )}
                    </figure>
                  ))}
              </div>
            )}

            {block.questions.length > 0 && (() => {
              const safeIdx = Math.min(questionIdx, block.questions.length - 1);
              const q = block.questions[safeIdx];
              const answered = q ? blockAnswers[q.id] : undefined;
              const isLastQuestion = safeIdx + 1 >= block.questions.length;
              const correctInBlock = block.questions.filter((bq) => blockAnswers[bq.id]?.res.correct).length;
              const progressPct = blockCompleted
                ? 100
                : Math.round(((safeIdx + (answered ? 1 : 0)) / block.questions.length) * 100);

              return (
                <div className="pt-3 border-t border-[#2a3040] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#8b94a8] flex items-center gap-2 tabular-nums">
                      <NeonIcon name="check-circle" color="green" size={14} />
                      {blockCompleted
                        ? `Вопросы блока пройдены (${correctInBlock} из ${block.questions.length} верно)`
                        : `Вопрос ${safeIdx + 1} из ${block.questions.length}`}
                    </div>
                    {onToggleShowExplanations && (
                      <label className="flex items-center gap-2 text-[11px] text-[#8b94a8] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          className="lbt-chk"
                          style={{ width: 15, height: 15 }}
                          checked={showExplanations}
                          onChange={(e) => onToggleShowExplanations(e.target.checked)}
                        />
                        <span>Пояснение при верном ответе</span>
                      </label>
                    )}
                  </div>

                  <div className="h-1.5 w-full bg-[#232937] rounded-full overflow-hidden">
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${progressPct}%`,
                        background: 'linear-gradient(90deg, var(--accent), var(--accent2))',
                      }}
                    />
                  </div>

                  {blockCompleted ? (
                    <div className="svc-card space-y-3">
                      <div className="flex items-center gap-2.5">
                        <NeonIcon
                          name="check-circle"
                          color={correctInBlock === block.questions.length ? 'green' : 'cyan'}
                          size={20}
                        />
                        <div>
                          <div className="text-sm font-semibold text-[#e8ecf3]">
                            Все вопросы блока завершены
                          </div>
                          <div className="text-xs text-[#8b94a8] tabular-nums">
                            Правильных ответов: {correctInBlock} из {block.questions.length}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="lbt-btn text-xs"
                        onClick={() => resetBlockQuestions(block.questions.map((bq) => bq.id))}
                      >
                        <NeonIcon name="refresh" color="cyan" size={14} />
                        Пройти вопросы блока заново
                      </button>
                    </div>
                  ) : (
                    <div key={q.id} className="svc-card space-y-2.5">
                      <div className="text-sm font-semibold text-[#e8ecf3] whitespace-pre-wrap leading-relaxed">
                        {q.text}
                      </div>

                      {q.images && q.images.filter((img) => img.hasFile && img.url).length > 0 && (
                        <div className="space-y-2">
                          {q.images
                            .filter((img) => img.hasFile && img.url)
                            .map((img) => (
                              <figure key={img.id} className="bg-[#0d0f14] border border-[#2a3040] rounded-xl p-2">
                                <img
                                  src={img.url!}
                                  alt={img.description || 'Иллюстрация'}
                                  className="max-h-64 mx-auto rounded-lg"
                                />
                                {img.description && (
                                  <figcaption className="text-xs text-[#8b94a8] text-center mt-1.5">
                                    {img.description}
                                  </figcaption>
                                )}
                              </figure>
                            ))}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {q.options.map((opt) => {
                          const isChosen = answered?.selected === opt.id;
                          const isCorrect = answered?.res.correctOptionId === opt.id;
                          let cls = 'lbt-btn w-full justify-start text-left whitespace-normal text-xs py-2';
                          if (answered) {
                            if (isCorrect) cls = 'lbt-btn on w-full justify-start text-left whitespace-normal text-xs py-2';
                            else if (isChosen && !answered.res.correct)
                              cls = 'lbt-btn warn w-full justify-start text-left whitespace-normal text-xs py-2';
                          }
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={Boolean(answered) || submittingQuestionId === q.id}
                              className={cls}
                              onClick={() => answerInlineQuestion(q.id, opt.id, block.questions.length)}
                            >
                              <span className="whitespace-pre-wrap">{opt.text}</span>
                            </button>
                          );
                        })}
                      </div>

                      {answered && (
                        <div
                          className={`p-3 rounded-lg text-xs border space-y-2.5 ${
                            answered.res.correct
                              ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#bbf7d0]'
                              : 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#fecaca]'
                          }`}
                        >
                          <div className="font-bold flex items-center gap-1.5">
                            <NeonIcon
                              name={answered.res.correct ? 'check-circle' : 'x-circle'}
                              color={answered.res.correct ? 'green' : 'red'}
                              size={15}
                            />
                            {answered.res.correct ? 'Верно!' : 'Неверно.'}
                          </div>
                          {answered.res.explanation ? (
                            <div className="text-[#e8ecf3]/90 whitespace-pre-wrap leading-relaxed">
                              {answered.res.explanation}
                            </div>
                          ) : !answered.res.correct ? (
                            <div className="text-[#e8ecf3]/80">
                              Правильный вариант выделен зелёным цветом выше.
                            </div>
                          ) : null}
                          <div>
                            <button
                              type="button"
                              className="lbt-btn primary text-xs"
                              onClick={() => advanceBlockQuestion(block.questions.length)}
                            >
                              <NeonIcon name="chevron-right" color="cyan" size={14} />
                              {isLastQuestion ? 'Завершить вопросы блока' : 'Следующий вопрос'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                className="lbt-btn text-xs"
                disabled={blockIdx === 0}
                onClick={() => switchBlock(blockIdx - 1)}
              >
                <NeonIcon name="chevron-left" color="cyan" size={14} />
                Предыдущий блок
              </button>
              {blockIdx + 1 < topic.blocks.length ? (
                <button
                  type="button"
                  className="lbt-btn primary text-xs"
                  onClick={() => switchBlock(blockIdx + 1)}
                >
                  Следующий блок
                  <NeonIcon name="chevron-right" color="cyan" size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  className="lbt-btn on text-xs"
                  onClick={() => startTest('TOPIC', topic.id, `Тест: ${topic.title}`, () => openTopic(topic.id))}
                >
                  <NeonIcon name="check-circle" color="green" size={14} />
                  Пройти тест темы
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view.kind === 'section') {
    const { section } = view;
    return (
      <div className="lbt-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="lbt-btn text-xs" onClick={() => openCourse(section.courseId)}>
            <NeonIcon name="chevron-left" color="cyan" size={14} />
            К разделам курса
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="lbt-btn text-xs"
              onClick={() => handleExportPdf('section', section.id, section.title)}
            >
              <NeonIcon name="download" color="purple" size={14} />
              PDF раздела
            </button>
            <button
              type="button"
              className="lbt-btn primary text-xs"
              onClick={() =>
                startTest('SECTION', section.id, `Тест раздела: ${section.title}`, () => openSection(section.id))
              }
            >
              <NeonIcon name="play" color="cyan" size={14} />
              Тест по разделу
            </button>
          </div>
        </div>

        <div>
          <div className="text-xs text-[#8b94a8]">{section.courseTitle}</div>
          <div className="flex items-center gap-2.5 mt-0.5">
            <NeonDot color={statusEmojiToDotColor(section.status)} title={statusEmojiLabel(section.status)} />
            <h2 className="text-lg font-bold text-[#e8ecf3]">{section.title}</h2>
          </div>
          {section.description && <p className="text-xs text-[#8b94a8] mt-1">{section.description}</p>}
        </div>

        <div>
          {section.topics.length === 0 ? (
            <p className="text-sm text-[#8b94a8]">В разделе пока нет тем.</p>
          ) : (
            section.topics.map((t) => (
              <div key={t.id} className="metric-row clickable" onClick={() => openTopic(t.id)}>
                <NeonIcon name="file-text" color="cyan" size={18} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-[#e8ecf3] truncate">{t.title}</div>
                  <div className="text-xs text-[#8b94a8] tabular-nums">
                    {t.blockCount} блоков · {t.questionCount} вопросов · Тест: {statusEmojiLabel(t.testStatus)}
                  </div>
                </div>
                <NeonDot color={statusEmojiToDotColor(t.status)} title={statusEmojiLabel(t.status)} />
                <NeonIcon name="chevron-right" color="muted" size={16} />
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  if (view.kind === 'course') {
    const { course } = view;
    return (
      <div className="lbt-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="lbt-btn text-xs" onClick={() => setView({ kind: 'list' })}>
            <NeonIcon name="chevron-left" color="cyan" size={14} />
            Все курсы
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="lbt-btn text-xs"
              onClick={() => handleExportPdf('course', course.id, course.title)}
            >
              <NeonIcon name="download" color="purple" size={14} />
              PDF курса
            </button>
            <button
              type="button"
              className="lbt-btn primary text-xs"
              onClick={() => startTest('COURSE', course.id, `Итоговый тест: ${course.title}`, () => openCourse(course.id))}
            >
              <NeonIcon name="play" color="cyan" size={14} />
              Итоговый тест
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2.5">
            <NeonDot color={statusEmojiToDotColor(course.status)} title={statusEmojiLabel(course.status)} />
            <h2 className="text-lg font-bold text-[#e8ecf3]">{course.title}</h2>
          </div>
          {course.description && <p className="text-xs text-[#8b94a8] mt-1">{course.description}</p>}
          {course.lastAccessed && (
            <div className="text-xs text-[#5f6879] mt-1">Последний визит: {course.lastAccessed}</div>
          )}
        </div>

        <div>
          {course.sections.length === 0 ? (
            <p className="text-sm text-[#8b94a8]">В курсе пока нет разделов.</p>
          ) : (
            course.sections.map((s) => (
              <div key={s.id} className="metric-row clickable" onClick={() => openSection(s.id)}>
                <NeonIcon name="layers" color="purple" size={18} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-[#e8ecf3] truncate">{s.title}</div>
                  <div className="text-xs text-[#8b94a8] tabular-nums">
                    {s.topicCount} тем · Тест: {statusEmojiLabel(s.testStatus)}
                  </div>
                </div>
                <NeonDot color={statusEmojiToDotColor(s.status)} title={statusEmojiLabel(s.status)} />
                <NeonIcon name="chevron-right" color="muted" size={16} />
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="lbt-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="lbt-card-title mb-0">
          <NeonIcon name="book" color="cyan" size={15} />
          Каталог курсов
        </span>
        <div className="flex gap-1.5">
          <button
            type="button"
            className={`lbt-btn text-xs min-h-[32px] py-1 px-3 ${filter === 'all' ? 'sel' : ''}`}
            onClick={() => setFilter('all')}
          >
            Все курсы
          </button>
          <button
            type="button"
            className={`lbt-btn text-xs min-h-[32px] py-1 px-3 ${filter === 'my' ? 'sel' : ''}`}
            onClick={() => setFilter('my')}
          >
            Мои курсы
          </button>
        </div>
      </div>

      <form
        className="flex gap-2 mb-4"
        onSubmit={(e) => {
          e.preventDefault();
          loadList(filter, query);
        }}
      >
        <input
          className="lbt-input"
          placeholder="Поиск курсов по названию или описанию..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="lbt-btn">
          <NeonIcon name="search" color="cyan" size={15} />
          Найти
        </button>
      </form>

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-14 rounded-xl bg-[#232937]/60 animate-pulse" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="text-center py-8 text-sm text-[#8b94a8]">
          {filter === 'my'
            ? 'У вас пока нет начатых курсов. Переключитесь на «Все курсы», чтобы начать обучение.'
            : 'Курсы не найдены.'}
        </div>
      ) : (
        <div>
          {courses.map((c) => (
            <div key={c.id} className="metric-row clickable" onClick={() => openCourse(c.id)}>
              <NeonIcon name="book" color="cyan" size={18} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-[#e8ecf3] truncate">{c.title}</div>
                <div className="text-xs text-[#8b94a8] tabular-nums truncate">
                  {c.sectionCount} разд. · {c.questionCount} вопр.
                  {c.lastAccessed ? ` · ${c.lastAccessed}` : ''}
                </div>
              </div>
              <NeonDot color={statusEmojiToDotColor(c.status)} title={statusEmojiLabel(c.status)} />
              <NeonIcon name="chevron-right" color="muted" size={16} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
