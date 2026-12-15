import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  ResumeStudyInfo,
  SectionDetail,
  TopicStudy,
} from '../types';
import { RichContent, ZoomableImage } from './ContentFormatting';
import { NeonDot, NeonIcon, statusEmojiLabel, statusEmojiToDotColor, testStatusLabel } from './NeonIcon';
import { TestRunner, type TestAction } from './TestRunner';
import { filterCoursesByCriteria, type CourseStatusFilter } from '../utils/uiHelpers';

interface CoursesTabProps {
  previewMode: boolean;
  userId?: number;
  autoNextOnCorrect?: boolean;
  autoNextBlock?: boolean;
  scrollToTopOnBlock?: boolean;
  resumeInfo?: ResumeStudyInfo | null;
  resumeTrigger?: { topicId: number; blockIndex: number; questionIndex: number; nonce: number } | null;
  onResumeLearning?: () => void;
  onUpdateAutoSettings?: (patch: { autoNextOnCorrect?: boolean; autoNextBlock?: boolean }) => void;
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
      nextActions?: TestAction[];
      back: () => void;
    };

function ProgressBar({
  answered,
  total,
  label,
  compact = false,
}: {
  answered: number;
  total: number;
  label?: string;
  compact?: boolean;
}) {
  const safeTotal = Math.max(0, total);
  const safeAnswered = safeTotal > 0 ? Math.min(safeTotal, Math.max(0, answered)) : 0;
  const pct = safeTotal > 0 ? Math.round((safeAnswered * 100) / safeTotal) : 0;
  const isComplete = safeTotal > 0 && safeAnswered >= safeTotal;
  const barStyle = isComplete
    ? { width: `${pct}%`, background: 'linear-gradient(90deg, var(--ok), #16a34a)' }
    : { width: `${pct}%`, background: 'linear-gradient(90deg, var(--accent), var(--accent2))' };

  return (
    <div className={compact ? 'mt-1.5 space-y-1' : 'mt-3 space-y-1.5'}>
      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
        <span className="text-[#8b94a8] font-medium">
          {label ? `${label}: ` : ''}
          {safeTotal > 0 ? `${safeAnswered} из ${safeTotal} вопр.` : 'Нет вопросов'}
        </span>
        <span className={isComplete ? 'text-[#22c55e] font-bold' : 'text-[#00e5ff] font-bold'}>
          {pct}%
        </span>
      </div>
      <div className={`${compact ? 'h-1.5' : 'h-2'} w-full bg-[#232937] rounded-full overflow-hidden`}>
        <div className="h-full transition-all duration-300" style={barStyle} />
      </div>
    </div>
  );
}

export function CoursesTab({
  previewMode,
  userId,
  autoNextOnCorrect = true,
  autoNextBlock = true,
  scrollToTopOnBlock = false,
  resumeInfo,
  resumeTrigger,
  onResumeLearning,
  onUpdateAutoSettings,
  onNotify,
  onProgressChanged,
}: CoursesTabProps) {
  const [filter, setFilter] = useState<'all' | 'my'>('all');
  const [statusFilter, setStatusFilter] = useState<CourseStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewState>({ kind: 'list' });
  const [courseCtx, setCourseCtx] = useState<CourseDetail | null>(null);
  const [sectionCtx, setSectionCtx] = useState<SectionDetail | null>(null);
  const [blockAnswers, setBlockAnswers] = useState<Record<number, { selected: number; res: AnswerSubmitResponse }>>({});
  const [topicAnsweredIds, setTopicAnsweredIds] = useState<number[]>([]);
  const [submittingQuestionId, setSubmittingQuestionId] = useState<number | null>(null);
  const [inspectCompletedQuestions, setInspectCompletedQuestions] = useState(false);
  const lastAppliedHashRef = useRef<string>('');
  const searchMountedRef = useRef(false);

  const syncHash = useCallback((nextHash: string) => {
    if (typeof window === 'undefined') return;
    lastAppliedHashRef.current = nextHash;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  const ensureCourseCtx = async (courseId: number): Promise<CourseDetail | null> => {
    if (courseCtx && courseCtx.id === courseId) return courseCtx;
    try {
      const detail = previewMode ? PREVIEW_COURSE_DETAILS[courseId] : await api.getCourse(courseId);
      if (detail) setCourseCtx(detail);
      return detail ?? null;
    } catch {
      return null;
    }
  };

  const ensureSectionCtx = async (sectionId: number): Promise<SectionDetail | null> => {
    if (sectionCtx && sectionCtx.id === sectionId) return sectionCtx;
    try {
      const detail = previewMode ? PREVIEW_SECTIONS[sectionId] : await api.getSection(sectionId);
      if (detail) setSectionCtx(detail);
      return detail ?? null;
    } catch {
      return null;
    }
  };

  const goCoursesList = () => {
    syncHash('#courses');
    setView({ kind: 'list' });
    loadList(filter, query);
  };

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

  useEffect(() => {
    if (!searchMountedRef.current) {
      searchMountedRef.current = true;
      return;
    }
    if (view.kind !== 'list') return;
    const timer = setTimeout(() => {
      void loadList(filter, query);
    }, previewMode ? 80 : 250);
    return () => clearTimeout(timer);
  }, [query]);

  const openCourse = async (courseId: number, updateHash = true) => {
    try {
      const detail = previewMode ? PREVIEW_COURSE_DETAILS[courseId] : await api.getCourse(courseId);
      if (detail) {
        if (updateHash) syncHash(`#course/${courseId}`);
        setCourseCtx(detail);
        setSectionCtx((prev) => (prev?.courseId === courseId ? prev : null));
        setView({ kind: 'course', course: detail });
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось открыть курс');
    }
  };

  const openSection = async (sectionId: number, updateHash = true) => {
    try {
      const detail = previewMode ? PREVIEW_SECTIONS[sectionId] : await api.getSection(sectionId);
      if (detail) {
        if (updateHash) syncHash(`#section/${sectionId}`);
        setSectionCtx(detail);
        setView({ kind: 'section', section: detail });
        if (!courseCtx || courseCtx.id !== detail.courseId) {
          void ensureCourseCtx(detail.courseId);
        }
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось открыть раздел');
    }
  };

  const openTopic = async (
    topicId: number,
    initialBlockIdx = 0,
    initialQuestionIdx = 0,
    updateHash = true
  ) => {
    try {
      const detail = previewMode ? PREVIEW_TOPICS[topicId] : await api.getTopic(topicId);
      if (detail) {
        const maxBlockIdx = Math.max(0, detail.blocks.length - 1);
        const safeBlockIdx = Math.max(0, Math.min(initialBlockIdx, maxBlockIdx));
        const blockQCount = detail.blocks[safeBlockIdx]?.questions.length ?? 0;
        const safeQuestionIdx =
          blockQCount > 0 ? Math.max(0, Math.min(initialQuestionIdx, blockQCount - 1)) : 0;

        if (updateHash) syncHash(`#topic/${topicId}/block/${safeBlockIdx + 1}`);
        setBlockAnswers({});
        setInspectCompletedQuestions(false);
        setTopicAnsweredIds(detail.answeredQuestionIds ?? []);
        setView({
          kind: 'topic',
          topic: detail,
          blockIdx: safeBlockIdx,
          questionIdx: safeQuestionIdx,
          blockCompleted: false,
        });
        onProgressChanged?.();
        if (!sectionCtx || sectionCtx.id !== detail.sectionId) {
          void ensureSectionCtx(detail.sectionId);
        }
        if (!courseCtx || courseCtx.id !== detail.courseId) {
          void ensureCourseCtx(detail.courseId);
        }
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось открыть тему');
    }
  };

  const applyHashRoute = useCallback(
    (hash: string) => {
      if (!hash || hash === '#courses') {
        if (view.kind !== 'list') {
          setView({ kind: 'list' });
          loadList(filter, query);
        }
        return;
      }
      const courseMatch = hash.match(/^#course\/(\d+)$/);
      if (courseMatch) {
        const id = Number(courseMatch[1]);
        if (view.kind !== 'course' || view.course.id !== id) {
          void openCourse(id, false);
        }
        return;
      }
      const sectionMatch = hash.match(/^#section\/(\d+)$/);
      if (sectionMatch) {
        const id = Number(sectionMatch[1]);
        if (view.kind !== 'section' || view.section.id !== id) {
          void openSection(id, false);
        }
        return;
      }
      const topicMatch = hash.match(/^#topic\/(\d+)(?:\/block\/(\d+))?$/);
      if (topicMatch) {
        const id = Number(topicMatch[1]);
        const bIdx = topicMatch[2] ? Math.max(0, Number(topicMatch[2]) - 1) : 0;
        if (view.kind !== 'topic' || view.topic.id !== id) {
          void openTopic(id, bIdx, 0, false);
        } else if (view.blockIdx !== bIdx && bIdx < view.topic.blocks.length) {
          setInspectCompletedQuestions(false);
          setView({ ...view, blockIdx: bIdx, questionIdx: 0, blockCompleted: false });
        }
      }
    },
    [view, filter, query]
  );

  useEffect(() => {
    if (resumeTrigger) return;
    const h = window.location.hash;
    if (/^#(course|section|topic)\//.test(h) && h !== lastAppliedHashRef.current) {
      lastAppliedHashRef.current = h;
      applyHashRoute(h);
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash;
      if (h === lastAppliedHashRef.current) return;
      if (h === '#courses' || /^#(course|section|topic)\//.test(h) || h === '') {
        lastAppliedHashRef.current = h;
        applyHashRoute(h || '#courses');
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [applyHashRoute]);

  useEffect(() => {
    if (!resumeTrigger) return;
    openTopic(resumeTrigger.topicId, resumeTrigger.blockIndex, resumeTrigger.questionIndex);
  }, [resumeTrigger?.nonce]);

  useEffect(() => {
    if (view.kind !== 'topic' || userId === undefined) return;
    try {
      const totalQs = view.topic.blocks.reduce((sum, b) => sum + b.questions.length, 0);
      const answeredCount = Math.min(totalQs, topicAnsweredIds.length);
      localStorage.setItem(
        `lbt_resume_pos_${userId}`,
        JSON.stringify({
          topicId: view.topic.id,
          blockIndex: view.blockIdx,
          questionIndex: view.questionIdx,
          answeredCount,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [view, topicAnsweredIds, userId]);

  const startTest = async (
    kind: 'TOPIC' | 'SECTION' | 'COURSE',
    id: number,
    title: string,
    backFn: () => void,
    ctx?: { sectionId?: number; courseId?: number }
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

      const nextActions: TestAction[] = [];
      if (kind === 'TOPIC') {
        const sec = ctx?.sectionId ? await ensureSectionCtx(ctx.sectionId) : sectionCtx;
        const course = ctx?.courseId
          ? await ensureCourseCtx(ctx.courseId)
          : sec
            ? await ensureCourseCtx(sec.courseId)
            : courseCtx;
        const topics = sec?.topics ?? [];
        const tIdx = topics.findIndex((t) => t.id === id);
        const nextTopic = tIdx >= 0 && tIdx + 1 < topics.length ? topics[tIdx + 1] : null;
        const sections = course?.sections ?? [];
        const sIdx = sec ? sections.findIndex((s) => s.id === sec.id) : -1;
        const nextSection = sIdx >= 0 && sIdx + 1 < sections.length ? sections[sIdx + 1] : null;

        if (nextTopic) {
          nextActions.push({
            label: `Следующая тема: ${nextTopic.title}`,
            icon: 'chevron-right',
            primary: true,
            onClick: () => openTopic(nextTopic.id),
          });
        } else {
          if (sec && sec.topics.length > 1) {
            nextActions.push({
              label: `Тест по разделу: ${sec.title}`,
              icon: 'play',
              primary: true,
              onClick: () =>
                startTest('SECTION', sec.id, `Тест раздела: ${sec.title}`, () => openSection(sec.id), {
                  courseId: sec.courseId,
                }),
            });
            if (nextSection) {
              nextActions.push({
                label: `Следующий раздел: ${nextSection.title}`,
                icon: 'chevron-right',
                onClick: () => openSection(nextSection.id),
              });
            }
          } else {
            if (nextSection) {
              nextActions.push({
                label: `Следующий раздел: ${nextSection.title}`,
                icon: 'chevron-right',
                primary: true,
                onClick: () => openSection(nextSection.id),
              });
            }
            if (sec) {
              nextActions.push({
                label: 'Тест по разделу',
                icon: 'play',
                primary: !nextSection,
                onClick: () =>
                  startTest('SECTION', sec.id, `Тест раздела: ${sec.title}`, () => openSection(sec.id), {
                    courseId: sec.courseId,
                  }),
              });
            }
          }
        }
        if (sec) {
          nextActions.push({
            label: 'К темам раздела',
            icon: 'layers',
            onClick: () => openSection(sec.id),
          });
        }
      } else if (kind === 'SECTION') {
        const sec = sectionCtx?.id === id ? sectionCtx : await ensureSectionCtx(id);
        const targetCourseId = ctx?.courseId ?? sec?.courseId;
        const course = targetCourseId ? await ensureCourseCtx(targetCourseId) : courseCtx;
        const sections = course?.sections ?? [];
        const sIdx = sections.findIndex((s) => s.id === id);
        const nextSection = sIdx >= 0 && sIdx + 1 < sections.length ? sections[sIdx + 1] : null;

        if (nextSection) {
          nextActions.push({
            label: `Следующий раздел: ${nextSection.title}`,
            icon: 'chevron-right',
            primary: true,
            onClick: () => openSection(nextSection.id),
          });
        } else if (course) {
          nextActions.push({
            label: `Итоговый тест курса: ${course.title}`,
            icon: 'play',
            primary: true,
            onClick: () =>
              startTest('COURSE', course.id, `Итоговый тест: ${course.title}`, () => openCourse(course.id)),
          });
        }
        if (course) {
          nextActions.push({
            label: 'К разделам курса',
            icon: 'book',
            onClick: () => openCourse(course.id),
          });
        }
      } else if (kind === 'COURSE') {
        nextActions.push({
          label: 'Все курсы',
          icon: 'book',
          primary: true,
          onClick: goCoursesList,
        });
      }

      setView({
        kind: 'test',
        title,
        questions: qs,
        testType: kind,
        testId: id,
        nextActions,
        back: backFn,
      });
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Ошибка загрузки теста');
    }
  };

  const advanceAfterQuestion = (
    curBlockIdx: number,
    curQuestionIdx: number,
    questionsCount: number,
    totalBlocks: number,
    justAnsweredCorrectly: boolean
  ) => {
    if (curQuestionIdx + 1 < questionsCount) {
      if (justAnsweredCorrectly) onNotify('✓ Верно!');
      setView((prev) =>
        prev.kind === 'topic' ? { ...prev, questionIdx: prev.questionIdx + 1, blockCompleted: false } : prev
      );
      return;
    }

    if (autoNextBlock && curBlockIdx + 1 < totalBlocks) {
      const nextBlockIdx = curBlockIdx + 1;
      onNotify(`✓ Блок ${curBlockIdx + 1} пройден! Переход к Блоку ${nextBlockIdx + 1}`);
      if (view.kind === 'topic') {
        syncHash(`#topic/${view.topic.id}/block/${nextBlockIdx + 1}`);
      }
      setInspectCompletedQuestions(false);
      setView((prev) =>
        prev.kind === 'topic'
          ? { ...prev, blockIdx: nextBlockIdx, questionIdx: 0, blockCompleted: false }
          : prev
      );
      if (scrollToTopOnBlock) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }

    if (justAnsweredCorrectly) onNotify('✓ Все вопросы блока пройдены!');
    setInspectCompletedQuestions(false);
    setView((prev) => (prev.kind === 'topic' ? { ...prev, blockCompleted: true } : prev));
  };

  const resetBlockQuestions = (questionIds: number[]) => {
    setBlockAnswers((prev) => {
      const next = { ...prev };
      for (const id of questionIds) {
        delete next[id];
      }
      return next;
    });
    setInspectCompletedQuestions(false);
    setView((prev) => (prev.kind === 'topic' ? { ...prev, questionIdx: 0, blockCompleted: false } : prev));
  };

  const answerInlineQuestion = async (
    questionId: number,
    optionId: number,
    curBlockIdx: number,
    curQuestionIdx: number,
    blockQuestionsCount: number,
    totalBlocks: number
  ) => {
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
      setTopicAnsweredIds((prev) => (prev.includes(questionId) ? prev : [...prev, questionId]));
      onProgressChanged?.();

      if (!previewMode && view.kind === 'topic') {
        const currentTopicId = view.topic.id;
        void api.getTopic(currentTopicId).then((fresh) => {
          setView((prev) =>
            prev.kind === 'topic' && prev.topic.id === currentTopicId
              ? { ...prev, topic: { ...prev.topic, status: fresh.status, testStatus: fresh.testStatus } }
              : prev
          );
        }).catch(() => undefined);
      }

      if (res.correct && autoNextOnCorrect) {
        advanceAfterQuestion(curBlockIdx, curQuestionIdx, blockQuestionsCount, totalBlocks, true);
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

  useEffect(() => {
    if (view.kind !== 'topic') return;
    const { topic, blockIdx, questionIdx, blockCompleted } = view;
    const block = topic.blocks[blockIdx];
    if (!block || block.questions.length === 0 || blockCompleted) return;
    const safeIdx = Math.min(questionIdx, block.questions.length - 1);
    const q = block.questions[safeIdx];
    if (!q) return;
    const answered = blockAnswers[q.id];

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (!answered && submittingQuestionId !== q.id && /^[1-9]$/.test(e.key)) {
        const opt = q.options[Number(e.key) - 1];
        if (opt) {
          e.preventDefault();
          void answerInlineQuestion(q.id, opt.id, blockIdx, safeIdx, block.questions.length, topic.blocks.length);
        }
      } else if (answered && (e.key === 'Enter' || e.key === 'ArrowRight')) {
        e.preventDefault();
        advanceAfterQuestion(blockIdx, safeIdx, block.questions.length, topic.blocks.length, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, blockAnswers, submittingQuestionId]);

  if (view.kind === 'test') {
    return (
      <TestRunner
        title={view.title}
        questions={view.questions}
        learningMode={false}
        autoNextOnCorrect={autoNextOnCorrect}
        testType={view.testType}
        testId={view.testId}
        previewMode={previewMode}
        nextActions={view.nextActions}
        onCompleted={() => onProgressChanged?.()}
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
    const isLastBlock = blockIdx + 1 >= topic.blocks.length;
    const answeredIdSet = new Set<number>(topicAnsweredIds);
    for (const qIdStr of Object.keys(blockAnswers)) {
      answeredIdSet.add(Number(qIdStr));
    }
    const totalTopicQuestions =
      topic.blocks.reduce((sum, b) => sum + b.questions.length, 0) || (topic.questionCount ?? 0);
    const topicAnsweredCount = Math.min(totalTopicQuestions, answeredIdSet.size);

    const sectionTopics = sectionCtx && sectionCtx.id === topic.sectionId ? sectionCtx.topics : [];
    const topicIdx = sectionTopics.findIndex((t) => t.id === topic.id);
    const prevTopic = topicIdx > 0 ? sectionTopics[topicIdx - 1] : null;
    const nextTopic = topicIdx >= 0 && topicIdx + 1 < sectionTopics.length ? sectionTopics[topicIdx + 1] : null;

    const courseSections = courseCtx && courseCtx.id === topic.courseId ? courseCtx.sections : [];
    const secIdx = courseSections.findIndex((s) => s.id === topic.sectionId);
    const nextSection = secIdx >= 0 && secIdx + 1 < courseSections.length ? courseSections[secIdx + 1] : null;

    const switchBlock = (nextBlockIdx: number) => {
      syncHash(`#topic/${topic.id}/block/${nextBlockIdx + 1}`);
      setInspectCompletedQuestions(false);
      setView({ kind: 'topic', topic, blockIdx: nextBlockIdx, questionIdx: 0, blockCompleted: false });
      if (scrollToTopOnBlock) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    const startTopicTest = () =>
      startTest('TOPIC', topic.id, `Тест: ${topic.title}`, () => openTopic(topic.id), {
        sectionId: topic.sectionId,
        courseId: topic.courseId,
      });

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
                onClick={startTopicTest}
              >
                <NeonIcon name="play" color="cyan" size={14} />
                Тест по теме
              </button>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#8b94a8] mb-1.5" aria-label="Навигация">
            <button type="button" className="hover:text-[#4fc3f7] transition-colors cursor-pointer" onClick={goCoursesList}>
              Все курсы
            </button>
            <span className="text-[#5f6879]">›</span>
            <button
              type="button"
              className="hover:text-[#4fc3f7] transition-colors cursor-pointer truncate max-w-[200px]"
              onClick={() => openCourse(topic.courseId)}
            >
              {topic.courseTitle}
            </button>
            <span className="text-[#5f6879]">›</span>
            <button
              type="button"
              className="hover:text-[#4fc3f7] transition-colors cursor-pointer truncate max-w-[200px]"
              onClick={() => openSection(topic.sectionId)}
            >
              {topic.sectionTitle}
            </button>
            <span className="text-[#5f6879]">›</span>
            <span className="text-[#e8ecf3] font-medium truncate max-w-[240px]">{topic.title}</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <NeonDot
              color={statusEmojiToDotColor(topic.status)}
              title={statusEmojiLabel(topic.status)}
              scope="topic"
              emoji={topic.status}
              testStatus={topic.testStatus}
            />
            <h2 className="text-lg font-bold text-[#e8ecf3]">{topic.title}</h2>
          </div>
          {topic.description && <p className="text-xs text-[#8b94a8] mt-1.5">{topic.description}</p>}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#8b94a8] mt-1.5">
            <span className="inline-flex items-center gap-1.5">
              <NeonDot
                color={statusEmojiToDotColor(topic.testStatus)}
                scope="test"
                emoji={topic.testStatus}
              />
              <span>
                Тест темы: <span className="text-[#e8ecf3] font-medium">{testStatusLabel(topic.testStatus)}</span>
              </span>
            </span>
          </div>

          <ProgressBar label="Прогресс темы" answered={topicAnsweredCount} total={totalTopicQuestions} />

          {topic.blocks.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-4 pt-3 border-t border-[#2a3040]">
              {topic.blocks.map((b, i) => {
                const totalQs = b.questions.length;
                const answeredInB = b.questions.filter((bq) => answeredIdSet.has(bq.id)).length;
                const hasWrongInSession = b.questions.some((bq) => blockAnswers[bq.id]?.res.correct === false);
                const blockDotColor: 'green' | 'amber' | 'red' | 'gray' =
                  hasWrongInSession
                    ? 'amber'
                    : totalQs > 0 && answeredInB >= totalQs
                      ? 'green'
                      : answeredInB > 0
                        ? 'amber'
                        : 'gray';
                const blockTitle =
                  totalQs === 0
                    ? `Блок ${i + 1}: без вопросов`
                    : `Блок ${i + 1}: отвечено ${answeredInB} из ${totalQs}`;
                return (
                  <button
                    key={b.id}
                    type="button"
                    title={blockTitle}
                    className={`lbt-btn text-xs px-3 py-1.5 min-h-[32px] tabular-nums ${i === blockIdx ? 'sel' : ''}`}
                    onClick={() => switchBlock(i)}
                  >
                    {totalQs > 0 && <NeonDot color={blockDotColor} />}
                    <span>Блок {i + 1}</span>
                  </button>
                );
              })}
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

            <div className="text-sm text-[#e8ecf3] leading-relaxed">
              <RichContent text={block.textContent} />
            </div>

            {block.images.filter((i) => i.hasFile && i.url).length > 0 && (
              <div className="space-y-2">
                {block.images
                  .filter((i) => i.hasFile && i.url)
                  .map((img) => (
                    <ZoomableImage
                      key={img.id}
                      src={img.url!}
                      alt={img.description || 'Материал'}
                      caption={img.description}
                      maxHeightClass="max-h-80"
                    />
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

              const manualNextLabel = !isLastQuestion
                ? 'Следующий вопрос'
                : autoNextBlock && !isLastBlock
                  ? `Перейти к Блоку ${blockIdx + 2}`
                  : 'Завершить вопросы блока';

              return (
                <div className="pt-3 border-t border-[#2a3040] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#8b94a8] flex items-center gap-2 tabular-nums">
                      <NeonIcon name="check-circle" color="green" size={14} />
                      {blockCompleted
                        ? `Вопросы блока пройдены (${correctInBlock} из ${block.questions.length} верно)`
                        : `Вопрос ${safeIdx + 1} из ${block.questions.length}`}
                    </div>
                    {onUpdateAutoSettings && (
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-1.5 text-[11px] text-[#8b94a8] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            className="lbt-chk"
                            style={{ width: 15, height: 15 }}
                            checked={autoNextOnCorrect}
                            onChange={(e) => onUpdateAutoSettings({ autoNextOnCorrect: e.target.checked })}
                          />
                          <span>Сразу далее при верном ответе</span>
                        </label>
                        {!isLastBlock && (
                          <label className="flex items-center gap-1.5 text-[11px] text-[#8b94a8] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              className="lbt-chk"
                              style={{ width: 15, height: 15 }}
                              checked={autoNextBlock}
                              onChange={(e) => onUpdateAutoSettings({ autoNextBlock: e.target.checked })}
                            />
                            <span>Сразу следующий блок</span>
                          </label>
                        )}
                      </div>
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
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="lbt-btn text-xs"
                          onClick={() => setInspectCompletedQuestions((v) => !v)}
                        >
                          <NeonIcon name="file-text" color="cyan" size={14} />
                          {inspectCompletedQuestions
                            ? 'Скрыть вопросы блока'
                            : `Посмотреть вопросы (${block.questions.length})`}
                        </button>
                        <button
                          type="button"
                          className="lbt-btn text-xs"
                          onClick={() => resetBlockQuestions(block.questions.map((bq) => bq.id))}
                        >
                          <NeonIcon name="refresh" color="cyan" size={14} />
                          Пройти блок заново
                        </button>
                        {!isLastBlock ? (
                          <button
                            type="button"
                            className="lbt-btn primary text-xs"
                            onClick={() => switchBlock(blockIdx + 1)}
                          >
                            Перейти к Блоку {blockIdx + 2}
                            <NeonIcon name="chevron-right" color="cyan" size={14} />
                          </button>
                        ) : (
                          <>
                            <button type="button" className="lbt-btn on text-xs" onClick={startTopicTest}>
                              <NeonIcon name="check-circle" color="green" size={14} />
                              Пройти тест темы
                            </button>
                            {nextTopic ? (
                              <button
                                type="button"
                                className="lbt-btn primary text-xs"
                                onClick={() => openTopic(nextTopic.id)}
                              >
                                Следующая тема: {nextTopic.title}
                                <NeonIcon name="chevron-right" color="cyan" size={14} />
                              </button>
                            ) : nextSection ? (
                              <button
                                type="button"
                                className="lbt-btn primary text-xs"
                                onClick={() => openSection(nextSection.id)}
                              >
                                Следующий раздел: {nextSection.title}
                                <NeonIcon name="chevron-right" color="cyan" size={14} />
                              </button>
                            ) : null}
                          </>
                        )}
                      </div>

                      {inspectCompletedQuestions && (
                        <div className="space-y-2 pt-2 border-t border-[#2a3040]">
                          {block.questions.map((bq, bqIdx) => {
                            const ans = blockAnswers[bq.id];
                            return (
                              <div key={bq.id} className="metric-row items-start">
                                <NeonIcon
                                  name={ans ? (ans.res.correct ? 'check-circle' : 'x-circle') : 'check-circle'}
                                  color={ans ? (ans.res.correct ? 'green' : 'red') : 'cyan'}
                                  size={15}
                                  className="mt-0.5 shrink-0"
                                />
                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="text-xs font-medium text-[#e8ecf3]">
                                    <RichContent text={bq.text} />
                                  </div>
                                  {ans?.res.explanation && (
                                    <div className="text-[11px] text-[#8b94a8]">
                                      <RichContent text={ans.res.explanation} />
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="lbt-btn text-xs min-h-[32px] py-1 px-2.5 shrink-0"
                                  onClick={() => {
                                    setBlockAnswers((prev) => {
                                      const next = { ...prev };
                                      delete next[bq.id];
                                      return next;
                                    });
                                    setInspectCompletedQuestions(false);
                                    setView((prev) =>
                                      prev.kind === 'topic'
                                        ? { ...prev, questionIdx: bqIdx, blockCompleted: false }
                                        : prev
                                    );
                                  }}
                                >
                                  Перерешать
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div key={q.id} className="svc-card space-y-2.5">
                      <div className="text-sm font-semibold text-[#e8ecf3] leading-relaxed">
                        <RichContent text={q.text} />
                      </div>

                      {q.images && q.images.filter((img) => img.hasFile && img.url).length > 0 && (
                        <div className="space-y-2">
                          {q.images
                            .filter((img) => img.hasFile && img.url)
                            .map((img) => (
                              <ZoomableImage
                                key={img.id}
                                src={img.url!}
                                alt={img.description || 'Иллюстрация'}
                                caption={img.description}
                                maxHeightClass="max-h-64"
                              />
                            ))}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        {q.options.map((opt, optIdx) => {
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
                              onClick={() =>
                                answerInlineQuestion(
                                  q.id,
                                  opt.id,
                                  blockIdx,
                                  safeIdx,
                                  block.questions.length,
                                  topic.blocks.length
                                )
                              }
                            >
                              <span className="font-mono text-[11px] text-[#8b94a8] min-w-[16px] text-center tabular-nums shrink-0">
                                {optIdx + 1}.
                              </span>
                              <span className="whitespace-pre-wrap">{opt.text}</span>
                            </button>
                          );
                        })}
                      </div>

                      {!answered && q.options.length > 0 && (
                        <div className="hidden sm:block text-[11px] text-[#5f6879]">
                          Клавиши 1–{Math.min(9, q.options.length)} для быстрого ответа
                        </div>
                      )}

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
                            <div className="text-[#e8ecf3]/90 leading-relaxed">
                              <RichContent text={answered.res.explanation} />
                            </div>
                          ) : !answered.res.correct ? (
                            <div className="text-[#e8ecf3]/80">
                              Правильный вариант выделен зелёным цветом выше.
                            </div>
                          ) : null}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              className="lbt-btn primary text-xs"
                              onClick={() =>
                                advanceAfterQuestion(
                                  blockIdx,
                                  safeIdx,
                                  block.questions.length,
                                  topic.blocks.length,
                                  false
                                )
                              }
                            >
                              <NeonIcon name="chevron-right" color="cyan" size={14} />
                              {manualNextLabel}
                            </button>
                            <span className="hidden sm:inline text-[11px] text-[#8b94a8]">Enter или →</span>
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
              {!isLastBlock ? (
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
                  onClick={startTopicTest}
                >
                  <NeonIcon name="check-circle" color="green" size={14} />
                  Пройти тест темы
                </button>
              )}
            </div>
          </div>
        )}

        {(prevTopic || nextTopic || nextSection) && (
          <div className="lbt-card flex flex-wrap items-center justify-between gap-2 py-3">
            {prevTopic ? (
              <button type="button" className="lbt-btn text-xs" onClick={() => openTopic(prevTopic.id)}>
                <NeonIcon name="chevron-left" color="cyan" size={14} />
                <span className="truncate max-w-[220px]">Пред. тема: {prevTopic.title}</span>
              </button>
            ) : (
              <button type="button" className="lbt-btn text-xs" onClick={() => openSection(topic.sectionId)}>
                <NeonIcon name="layers" color="purple" size={14} />
                К темам раздела
              </button>
            )}

            {topicIdx >= 0 && (
              <span className="text-[11px] text-[#8b94a8] tabular-nums">
                Тема {topicIdx + 1} из {sectionTopics.length}
              </span>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {nextTopic ? (
                <button type="button" className="lbt-btn primary text-xs" onClick={() => openTopic(nextTopic.id)}>
                  <span className="truncate max-w-[220px]">След. тема: {nextTopic.title}</span>
                  <NeonIcon name="chevron-right" color="cyan" size={14} />
                </button>
              ) : (
                <>
                  {sectionTopics.length > 1 && (
                    <button
                      type="button"
                      className="lbt-btn text-xs"
                      onClick={() =>
                        startTest('SECTION', topic.sectionId, `Тест раздела: ${topic.sectionTitle}`, () =>
                          openSection(topic.sectionId)
                        )
                      }
                    >
                      <NeonIcon name="play" color="cyan" size={14} />
                      Тест по разделу
                    </button>
                  )}
                  {nextSection && (
                    <button
                      type="button"
                      className="lbt-btn primary text-xs"
                      onClick={() => openSection(nextSection.id)}
                    >
                      <span className="truncate max-w-[220px]">След. раздел: {nextSection.title}</span>
                      <NeonIcon name="chevron-right" color="cyan" size={14} />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view.kind === 'section') {
    const { section } = view;
    const sectionTotal =
      section.questionCount ?? section.topics.reduce((sum, t) => sum + (t.questionCount ?? 0), 0);
    const sectionAnswered =
      section.answeredCount ?? section.topics.reduce((sum, t) => sum + (t.answeredCount ?? 0), 0);
    const courseSections = courseCtx && courseCtx.id === section.courseId ? courseCtx.sections : [];
    const secIdx = courseSections.findIndex((s) => s.id === section.id);
    const prevSection = secIdx > 0 ? courseSections[secIdx - 1] : null;
    const nextSection = secIdx >= 0 && secIdx + 1 < courseSections.length ? courseSections[secIdx + 1] : null;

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
                startTest('SECTION', section.id, `Тест раздела: ${section.title}`, () => openSection(section.id), {
                  courseId: section.courseId,
                })
              }
            >
              <NeonIcon name="play" color="cyan" size={14} />
              Тест по разделу
            </button>
          </div>
        </div>

        <div>
          <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#8b94a8] mb-1" aria-label="Навигация">
            <button type="button" className="hover:text-[#4fc3f7] transition-colors cursor-pointer" onClick={goCoursesList}>
              Все курсы
            </button>
            <span className="text-[#5f6879]">›</span>
            <button
              type="button"
              className="hover:text-[#4fc3f7] transition-colors cursor-pointer truncate max-w-[220px]"
              onClick={() => openCourse(section.courseId)}
            >
              {section.courseTitle}
            </button>
            <span className="text-[#5f6879]">›</span>
            <span className="text-[#e8ecf3] font-medium truncate max-w-[240px]">{section.title}</span>
          </nav>
          <div className="flex items-center gap-2.5 mt-0.5">
            <NeonDot
              color={statusEmojiToDotColor(section.status)}
              title={statusEmojiLabel(section.status)}
              scope="section"
              emoji={section.status}
              testStatus={section.testStatus}
            />
            <h2 className="text-lg font-bold text-[#e8ecf3]">{section.title}</h2>
          </div>
          {section.description && <p className="text-xs text-[#8b94a8] mt-1">{section.description}</p>}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#8b94a8] mt-1.5">
            <span className="inline-flex items-center gap-1.5">
              <NeonDot
                color={statusEmojiToDotColor(section.testStatus)}
                scope="test"
                emoji={section.testStatus}
              />
              <span>
                Тест раздела: <span className="text-[#e8ecf3] font-medium">{testStatusLabel(section.testStatus)}</span>
              </span>
            </span>
          </div>
          <ProgressBar label="Прогресс раздела" answered={sectionAnswered} total={sectionTotal} />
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
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#8b94a8] tabular-nums">
                    <span>{t.blockCount} блоков · {t.questionCount} вопросов</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <NeonDot color={statusEmojiToDotColor(t.testStatus)} scope="test" emoji={t.testStatus} />
                      <span>Тест: {testStatusLabel(t.testStatus)}</span>
                    </span>
                  </div>
                  <ProgressBar answered={t.answeredCount ?? 0} total={t.questionCount ?? 0} compact />
                </div>
                <NeonDot
                  color={statusEmojiToDotColor(t.status)}
                  title={statusEmojiLabel(t.status)}
                  scope="topic"
                  emoji={t.status}
                  testStatus={t.testStatus}
                />
                <NeonIcon name="chevron-right" color="muted" size={16} />
              </div>
            ))
          )}
        </div>

        {(prevSection || nextSection) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#2a3040]">
            {prevSection ? (
              <button type="button" className="lbt-btn text-xs" onClick={() => openSection(prevSection.id)}>
                <NeonIcon name="chevron-left" color="cyan" size={14} />
                <span className="truncate max-w-[220px]">Пред. раздел: {prevSection.title}</span>
              </button>
            ) : (
              <button type="button" className="lbt-btn text-xs" onClick={() => openCourse(section.courseId)}>
                <NeonIcon name="book" color="purple" size={14} />
                К разделам курса
              </button>
            )}

            {secIdx >= 0 && (
              <span className="text-[11px] text-[#8b94a8] tabular-nums">
                Раздел {secIdx + 1} из {courseSections.length}
              </span>
            )}

            {nextSection ? (
              <button type="button" className="lbt-btn primary text-xs" onClick={() => openSection(nextSection.id)}>
                <span className="truncate max-w-[220px]">След. раздел: {nextSection.title}</span>
                <NeonIcon name="chevron-right" color="cyan" size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="lbt-btn primary text-xs"
                onClick={() =>
                  startTest('COURSE', section.courseId, `Итоговый тест: ${section.courseTitle}`, () =>
                    openCourse(section.courseId)
                  )
                }
              >
                <NeonIcon name="play" color="cyan" size={14} />
                Итоговый тест курса
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (view.kind === 'course') {
    const { course } = view;
    const courseTotal =
      course.questionCount ?? course.sections.reduce((sum, s) => sum + (s.questionCount ?? 0), 0);
    const courseAnswered =
      course.answeredCount ?? course.sections.reduce((sum, s) => sum + (s.answeredCount ?? 0), 0);

    return (
      <div className="lbt-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="lbt-btn text-xs"
            onClick={goCoursesList}
          >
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
          <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[#8b94a8] mb-1" aria-label="Навигация">
            <button type="button" className="hover:text-[#4fc3f7] transition-colors cursor-pointer" onClick={goCoursesList}>
              Все курсы
            </button>
            <span className="text-[#5f6879]">›</span>
            <span className="text-[#e8ecf3] font-medium truncate max-w-[260px]">{course.title}</span>
          </nav>
          <div className="flex items-center gap-2.5">
            <NeonDot
              color={statusEmojiToDotColor(course.status)}
              title={statusEmojiLabel(course.status)}
              scope="course"
              emoji={course.status}
              testStatus={course.testStatus}
            />
            <h2 className="text-lg font-bold text-[#e8ecf3]">{course.title}</h2>
          </div>
          {course.description && <p className="text-xs text-[#8b94a8] mt-1">{course.description}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#8b94a8] mt-1.5">
            <span className="inline-flex items-center gap-1.5">
              <NeonDot
                color={statusEmojiToDotColor(course.testStatus)}
                scope="test"
                emoji={course.testStatus}
              />
              <span>
                Итоговый тест курса: <span className="text-[#e8ecf3] font-medium">{testStatusLabel(course.testStatus)}</span>
              </span>
            </span>
            {course.lastAccessed && (
              <span className="text-[#5f6879]">Последний визит: {course.lastAccessed}</span>
            )}
          </div>
          <ProgressBar label="Прогресс курса" answered={courseAnswered} total={courseTotal} />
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
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#8b94a8] tabular-nums">
                    <span>{s.topicCount} тем · {s.questionCount ?? 0} вопр.</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <NeonDot color={statusEmojiToDotColor(s.testStatus)} scope="test" emoji={s.testStatus} />
                      <span>Тест: {testStatusLabel(s.testStatus)}</span>
                    </span>
                  </div>
                  <ProgressBar answered={s.answeredCount ?? 0} total={s.questionCount ?? 0} compact />
                </div>
                <NeonDot
                  color={statusEmojiToDotColor(s.status)}
                  title={statusEmojiLabel(s.status)}
                  scope="section"
                  emoji={s.status}
                  testStatus={s.testStatus}
                />
                <NeonIcon name="chevron-right" color="muted" size={16} />
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {resumeInfo?.available && resumeInfo.topicId && (
        <div className="lbt-card border-[#4fc3f7]/45 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="lbt-card-title mb-0 text-[#4fc3f7]">
              <NeonIcon name="play" color="cyan" size={14} />
              Продолжить обучение
            </span>
            {resumeInfo.lastAccessed && (
              <span className="text-[11px] text-[#8b94a8] tabular-nums">{resumeInfo.lastAccessed}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs text-[#8b94a8] truncate">
                {resumeInfo.courseTitle} · {resumeInfo.sectionTitle}
              </div>
              <div className="text-base font-bold text-[#e8ecf3] truncate">{resumeInfo.topicTitle}</div>
              <div className="text-xs text-[#8b94a8] tabular-nums">
                {resumeInfo.totalBlocks > 0
                  ? `Блок ${resumeInfo.blockIndex + 1} из ${resumeInfo.totalBlocks}`
                  : 'Материал темы'}
                {resumeInfo.questionCount > 0 && resumeInfo.answeredCount >= resumeInfo.questionCount
                  ? ' · Все вопросы пройдены (можно пройти тест темы)'
                  : resumeInfo.questionCount > 0
                    ? ` · Вопрос ${resumeInfo.questionIndex + 1}`
                    : ''}
              </div>
            </div>

            <button
              type="button"
              className="lbt-btn primary text-xs shrink-0"
              onClick={() =>
                onResumeLearning
                  ? onResumeLearning()
                  : openTopic(resumeInfo.topicId!, resumeInfo.blockIndex, resumeInfo.questionIndex)
              }
            >
              <NeonIcon name="play" color="cyan" size={14} />
              Продолжить
            </button>
          </div>

          <ProgressBar
            label="Прогресс темы"
            answered={resumeInfo.answeredCount}
            total={resumeInfo.questionCount}
            compact
          />
        </div>
      )}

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
        className="flex gap-2 mb-3"
        onSubmit={(e) => {
          e.preventDefault();
          loadList(filter, query);
        }}
      >
        <div className="relative flex-1">
          <input
            className="lbt-input pr-8"
            placeholder="Поиск курсов по названию или описанию..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#8b94a8] hover:text-[#e8ecf3] cursor-pointer"
              onClick={() => setQuery('')}
              aria-label="Очистить поиск"
              title="Очистить поиск"
            >
              ✕
            </button>
          )}
        </div>
        <button type="submit" className="lbt-btn">
          <NeonIcon name="search" color="cyan" size={15} />
          Найти
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {(
          [
            { id: 'all', label: 'Все статусы' },
            { id: 'in_progress', label: 'В процессе', dot: 'amber' as const },
            { id: 'completed', label: 'Пройдены', dot: 'green' as const },
            { id: 'not_started', label: 'Не начатые', dot: 'gray' as const },
          ] as const
        ).map((st) => (
          <button
            key={st.id}
            type="button"
            className={`lbt-btn text-[11px] min-h-[28px] py-1 px-2.5 ${statusFilter === st.id ? 'sel' : ''}`}
            onClick={() => setStatusFilter(st.id)}
          >
            {'dot' in st && <NeonDot color={st.dot} />}
            <span>{st.label}</span>
          </button>
        ))}
      </div>

      {(() => {
        const visibleCourses = filterCoursesByCriteria(courses, filter, statusFilter, query);
        if (loading) {
          return (
            <div className="space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 rounded-xl bg-[#232937]/60 animate-pulse" />
              ))}
            </div>
          );
        }
        if (visibleCourses.length === 0) {
          return (
            <div className="text-center py-8 text-sm text-[#8b94a8] space-y-2">
              <div>
                {filter === 'my' && courses.length === 0
                  ? 'У вас пока нет начатых курсов. Переключитесь на «Все курсы», чтобы начать обучение.'
                  : 'По выбранным фильтрам курсы не найдены.'}
              </div>
              {(statusFilter !== 'all' || query.trim() !== '') && (
                <button
                  type="button"
                  className="lbt-btn text-xs min-h-[32px] py-1 px-3"
                  onClick={() => {
                    setStatusFilter('all');
                    setQuery('');
                  }}
                >
                  Сбросить фильтры
                </button>
              )}
            </div>
          );
        }
        return (
          <div>
            {visibleCourses.map((c) => (
              <div key={c.id} className="metric-row clickable" onClick={() => openCourse(c.id)}>
                <NeonIcon name="book" color="cyan" size={18} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-[#e8ecf3] truncate">{c.title}</div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#8b94a8] tabular-nums">
                    <span>{c.sectionCount} разд. · {c.questionCount} вопр.</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <NeonDot color={statusEmojiToDotColor(c.testStatus)} scope="test" emoji={c.testStatus} />
                      <span>Тест: {testStatusLabel(c.testStatus)}</span>
                    </span>
                    {c.lastAccessed ? <span>· {c.lastAccessed}</span> : null}
                  </div>
                  <ProgressBar answered={c.answeredCount ?? 0} total={c.questionCount ?? 0} compact />
                </div>
                <NeonDot
                  color={statusEmojiToDotColor(c.status)}
                  title={statusEmojiLabel(c.status)}
                  scope="course"
                  emoji={c.status}
                  testStatus={c.testStatus}
                />
                <NeonIcon name="chevron-right" color="muted" size={16} />
              </div>
            ))}
          </div>
        );
      })()}
      </div>
    </div>
  );
}
