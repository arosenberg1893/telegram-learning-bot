import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import {
  PREVIEW_ANSWERS,
  PREVIEW_COURSES,
  PREVIEW_COURSE_DETAILS,
  PREVIEW_MISTAKES,
  PREVIEW_QUESTION_TWINS,
  PREVIEW_SECTIONS,
  PREVIEW_STATS,
  PREVIEW_TOPICS,
  PREVIEW_TWIN_ANSWERS,
  getPreviewPrototypeMap,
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
import { BookmarksModal } from './BookmarksModal';
import { BugReportModal } from './BugReportModal';
import { SkillTreeView } from './SkillTreeView';
import { CourseSearchPanel } from './CourseSearchPanel';
import {
  applyTwinQuestionsToTest,
  clampTestQuestionsPerBlock,
  computeBlockDotColor,
  computeBlockUnlockedList,
  computeCourseCompletionStatus,
  computeCourseTestUnlocked,
  computeLearningStatusEmoji,
  computeSectionTestUnlocked,
  computeSectionUnlockedList,
  computeTopicUnlockedList,
  filterCoursesByCriteria,
  getComboCheerMessage,
  isBlockPassed,
  loadActiveRecallMode,
  loadStudyCombo,
  loadUserBookmarks,
  recordAnswerStreakActivity,
  recordSrsAttempt,
  saveActiveRecallMode,
  saveStudyCombo,
  selectFollowUpQuestions,
  shuffleArray,
  toggleUserBookmark,
  type BookmarkItem,
  type CourseStatusFilter,
} from '../utils/uiHelpers';

interface CoursesTabProps {
  previewMode: boolean;
  userId?: number;
  userName?: string;
  isAdmin?: boolean;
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
      twinCount?: number;
      testType?: 'TOPIC' | 'SECTION' | 'COURSE';
      testId?: number;
      courseId?: number;
      nextActions?: TestAction[];
      back: () => void;
    };

function syncPreviewCourseRollup(courseId: number) {
  const previewCourse = PREVIEW_COURSE_DETAILS[courseId];
  if (!previewCourse) return;

  let allTopicsGreen = true;
  let totalAnswered = 0;
  let totalCorrect = 0;
  let totalQuestions = 0;

  for (const secSummary of previewCourse.sections) {
    const previewSec = PREVIEW_SECTIONS[secSummary.id];
    if (!previewSec) continue;

    let secAnswered = 0;
    let secCorrect = 0;
    let secTotal = 0;
    let secTopicsGreen = true;

    for (const secTopic of previewSec.topics) {
      const td = PREVIEW_TOPICS[secTopic.id];
      const tTotal = td
        ? td.blocks.reduce((sum, b) => sum + b.questions.length, 0)
        : secTopic.questionCount;
      const tAns = td ? Math.min(tTotal, td.answeredQuestionIds?.length ?? td.answeredCount ?? 0) : secTopic.answeredCount ?? 0;
      const tCor = td ? (td.correctQuestionIds?.length ?? 0) : 0;
      const tTestStatus = td ? td.testStatus : secTopic.testStatus;
      const tStatus = computeLearningStatusEmoji({
        totalQuestions: tTotal,
        answeredCount: tAns,
        correctCount: tCor,
        testStatus: tTestStatus,
      });
      if (td) {
        td.answeredCount = tAns;
        td.status = tStatus;
      }
      secTopic.answeredCount = tAns;
      secTopic.status = tStatus;
      secTopic.testStatus = tTestStatus;
      if (tTotal > 0 && tStatus !== '🟢') {
        secTopicsGreen = false;
        allTopicsGreen = false;
      }
      secAnswered += tAns;
      secCorrect += tCor;
      secTotal += tTotal;
    }

    const secStatus = computeLearningStatusEmoji({
      totalQuestions: secTotal,
      answeredCount: secAnswered,
      correctCount: secCorrect,
      testStatus: previewSec.testStatus,
      allSubCompleted: secTopicsGreen,
      anySubActivity: secAnswered > 0 || previewSec.topics.some((t) => t.testStatus !== '⚪'),
    });

    previewSec.questionCount = secTotal;
    previewSec.answeredCount = secAnswered;
    previewSec.correctCount = secCorrect;
    previewSec.status = secStatus;

    secSummary.questionCount = secTotal;
    secSummary.answeredCount = secAnswered;
    secSummary.correctCount = secCorrect;
    secSummary.status = secStatus;
    secSummary.testStatus = previewSec.testStatus;

    totalAnswered += secAnswered;
    totalCorrect += secCorrect;
    totalQuestions += secTotal;
  }

  const completion = computeCourseCompletionStatus({
    sections: previewCourse.sections.map((s) => ({
      questionCount: s.questionCount ?? 0,
      answeredCount: s.answeredCount ?? 0,
      correctCount: s.correctCount ?? 0,
      testStatus: s.testStatus,
    })),
    courseTestStatus: previewCourse.testStatus,
    allTopicsGreen,
  });

  previewCourse.questionCount = totalQuestions;
  previewCourse.answeredCount = totalAnswered;
  previewCourse.correctCount = totalCorrect;
  previewCourse.status = completion.status;
  previewCourse.withDistinction = completion.withDistinction;

  const listEntry = PREVIEW_COURSES.find((c) => c.id === courseId);
  if (listEntry) {
    listEntry.questionCount = totalQuestions;
    listEntry.answeredCount = totalAnswered;
    listEntry.correctCount = totalCorrect;
    listEntry.status = completion.status;
    listEntry.testStatus = previewCourse.testStatus;
    listEntry.withDistinction = completion.withDistinction;
  }

  const statRow = PREVIEW_STATS.courses.find((c) => c.courseId === courseId);
  if (statRow) {
    statRow.answered = totalAnswered;
    statRow.total = totalQuestions;
    statRow.percent = totalQuestions > 0 ? Math.round((totalAnswered * 100) / totalQuestions) : 0;
    statRow.status = completion.status;
    statRow.testStatus = previewCourse.testStatus;
    statRow.withDistinction = completion.withDistinction;
  }
  PREVIEW_STATS.completedCourses = PREVIEW_COURSES.filter((c) => c.status === '🟢').length;
}

function DistinctionBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#f59e0b]/15 text-[#fbbf24] border border-[#f59e0b]/40 shrink-0">
      <NeonIcon name="award" color="amber" size={12} />
      С отличием
    </span>
  );
}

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
  userName,
  isAdmin = false,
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
  const [topicCorrectIds, setTopicCorrectIds] = useState<number[]>([]);
  const [studiedBlockIds, setStudiedBlockIds] = useState<number[]>([]);
  const [shuffledOptionsByQId, setShuffledOptionsByQId] = useState<Record<number, QuestionItem['options']>>({});
  const [submittingQuestionId, setSubmittingQuestionId] = useState<number | null>(null);
  const [markingStudiedBlockId, setMarkingStudiedBlockId] = useState<number | null>(null);
  const [inspectCompletedQuestions, setInspectCompletedQuestions] = useState(false);
  const [adminBypassStrictByCourse, setAdminBypassStrictByCourse] = useState<Record<number, boolean>>(() => {
    try {
      if (typeof window === 'undefined' || !window.sessionStorage) return {};
      const raw = window.sessionStorage.getItem(`lbt_admin_strict_bypass_${userId ?? 'anon'}`);
      return raw ? (JSON.parse(raw) as Record<number, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [adminStrictPromptCourse, setAdminStrictPromptCourse] = useState<CourseDetail | null>(null);
  const [blockCombo, setBlockCombo] = useState<number>(() => loadStudyCombo(userId));
  const updateBlockCombo = useCallback(
    (next: number) => {
      setBlockCombo(next);
      saveStudyCombo(userId, next);
    },
    [userId]
  );
  const [activeRecallMode, setActiveRecallMode] = useState<boolean>(() => loadActiveRecallMode(userId));
  const [theoryRevealed, setTheoryRevealed] = useState(false);
  const [retryModeByQId, setRetryModeByQId] = useState<Record<number, boolean>>({});
  const [retryPickByQId, setRetryPickByQId] = useState<Record<number, number>>({});
  const [drillOnlyQIds, setDrillOnlyQIds] = useState<number[] | null>(null);
  const [bookmarksModalOpen, setBookmarksModalOpen] = useState(false);
  const [bookmarkedList, setBookmarkedList] = useState<BookmarkItem[]>(() => loadUserBookmarks(userId));
  const [courseViewMode, setCourseViewMode] = useState<'list' | 'tree'>('list');
  const [courseSearchOpen, setCourseSearchOpen] = useState(false);
  const [courseSectionsCache, setCourseSectionsCache] = useState<Record<number, SectionDetail>>({});
  const [courseTopicsCache, setCourseTopicsCache] = useState<Record<number, TopicStudy[]>>({});
  const [loadingCourseTree, setLoadingCourseTree] = useState(false);
  const [indexingCourseSearch, setIndexingCourseSearch] = useState(false);
  const [bugReportQuestion, setBugReportQuestion] = useState<QuestionItem | null>(null);
  const bookmarkedIds = new Set(bookmarkedList.map((b) => b.id));

  const handleToggleBookmark = useCallback(
    (item: BookmarkItem) => {
      const isNow = toggleUserBookmark(userId, item);
      setBookmarkedList(loadUserBookmarks(userId));
      onProgressChanged?.();
      onNotify(isNow ? `Добавлено в конспект: «${item.title}»` : `Удалено из конспекта: «${item.title}»`);
    },
    [userId, onNotify, onProgressChanged]
  );

  useEffect(() => {
    const onOpenBookmarks = () => setBookmarksModalOpen(true);
    window.addEventListener('lbt-open-bookmarks', onOpenBookmarks);
    return () => window.removeEventListener('lbt-open-bookmarks', onOpenBookmarks);
  }, []);

  const renderBookmarksModal = () => (
    <BookmarksModal
      open={bookmarksModalOpen}
      onClose={() => setBookmarksModalOpen(false)}
      bookmarks={bookmarkedList}
      onToggleBookmark={handleToggleBookmark}
      onOpenTopic={(topicId, blockIdx) => void openTopic(topicId, blockIdx ?? 0)}
    />
  );

  const lastAppliedHashRef = useRef<string>('');
  const searchMountedRef = useRef(false);

  const setAdminCourseBypass = useCallback(
    (courseId: number, bypass: boolean) => {
      setAdminBypassStrictByCourse((prev) => {
        const next = { ...prev, [courseId]: bypass };
        try {
          if (typeof window !== 'undefined' && window.sessionStorage) {
            window.sessionStorage.setItem(`lbt_admin_strict_bypass_${userId ?? 'anon'}`, JSON.stringify(next));
          }
        } catch {
          // ignore storage errors
        }
        return next;
      });
    },
    [userId]
  );

  const isEffectiveStrict = useCallback(
    (courseId?: number, courseStrictFlag?: boolean): boolean => {
      const enabled = courseStrictFlag ?? true;
      if (!enabled) return false;
      if (isAdmin && courseId != null && adminBypassStrictByCourse[courseId]) return false;
      return true;
    },
    [isAdmin, adminBypassStrictByCourse]
  );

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

  useEffect(() => {
    if (previewMode || view.kind !== 'course') return;
    if (courseViewMode !== 'tree' && !courseSearchOpen) return;
    let cancelled = false;
    const course = view.course;

    const loadCourseExtras = async () => {
      const missingSecIds = course.sections
        .map((s) => s.id)
        .filter((id) => !courseSectionsCache[id]);

      let mergedSections = courseSectionsCache;
      if (missingSecIds.length > 0) {
        setLoadingCourseTree(true);
        try {
          const fetched = await Promise.all(
            missingSecIds.map((id) => api.getSection(id).catch(() => null))
          );
          if (cancelled) return;
          const additions: Record<number, SectionDetail> = {};
          for (const sec of fetched) {
            if (sec) additions[sec.id] = sec;
          }
          if (Object.keys(additions).length > 0) {
            mergedSections = { ...courseSectionsCache, ...additions };
            setCourseSectionsCache((prev) => ({ ...prev, ...additions }));
          }
        } finally {
          if (!cancelled) setLoadingCourseTree(false);
        }
      }

      if (courseSearchOpen && !courseTopicsCache[course.id]) {
        const topicIds = course.sections.flatMap(
          (s) => (mergedSections[s.id]?.topics ?? []).map((t) => t.id)
        );
        if (topicIds.length > 0) {
          setIndexingCourseSearch(true);
          try {
            const topics = await Promise.all(
              topicIds.map((id) => api.getTopic(id).catch(() => null))
            );
            if (cancelled) return;
            const validTopics = topics.filter((t): t is TopicStudy => t !== null);
            setCourseTopicsCache((prev) => ({ ...prev, [course.id]: validTopics }));
          } finally {
            if (!cancelled) setIndexingCourseSearch(false);
          }
        } else {
          setCourseTopicsCache((prev) => ({ ...prev, [course.id]: [] }));
        }
      }
    };

    void loadCourseExtras();
    return () => {
      cancelled = true;
    };
  }, [previewMode, view, courseViewMode, courseSearchOpen, courseSectionsCache, courseTopicsCache]);

  const goCoursesList = () => {
    syncHash('#courses');
    setCourseSearchOpen(false);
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
        if (courseCtx?.id !== courseId) setCourseSearchOpen(false);
        setCourseCtx(detail);
        setSectionCtx((prev) => (prev?.courseId === courseId ? prev : null));
        setView({ kind: 'course', course: detail });
        if (isAdmin && (detail.strictMode ?? true) && adminBypassStrictByCourse[courseId] === undefined) {
          setAdminStrictPromptCourse(detail);
        }
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось открыть курс');
    }
  };

  const openSection = async (sectionId: number, updateHash = true) => {
    try {
      const detail = previewMode ? PREVIEW_SECTIONS[sectionId] : await api.getSection(sectionId);
      if (detail) {
        const cDetail =
          courseCtx?.id === detail.courseId
            ? courseCtx
            : await ensureCourseCtx(detail.courseId);
        const strict = isEffectiveStrict(detail.courseId, cDetail?.strictMode ?? detail.strictMode);
        if (strict && cDetail) {
          const unlocked = computeSectionUnlockedList(cDetail.sections, true);
          const idx = cDetail.sections.findIndex((s) => s.id === sectionId);
          if (idx >= 0 && !unlocked[idx]) {
            const hasUnpassedPrior = cDetail.sections
              .slice(0, idx)
              .some((s) => (s.questionCount ?? 0) > 0 && s.testStatus !== '🟡' && s.testStatus !== '🟢');
            onNotify(
              hasUnpassedPrior
                ? 'Сначала сдайте итоговый тест предыдущего раздела'
                : 'Предыдущий раздел курса ещё не заполнен'
            );
            if (!updateHash) {
              syncHash(`#course/${detail.courseId}`);
              setView({ kind: 'course', course: cDetail });
            }
            return;
          }
        }
        if (updateHash) syncHash(`#section/${sectionId}`);
        setSectionCtx(detail);
        setView({ kind: 'section', section: detail });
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
        const [cDetail, sDetail] = await Promise.all([
          ensureCourseCtx(detail.courseId),
          ensureSectionCtx(detail.sectionId),
        ]);
        const strict = isEffectiveStrict(detail.courseId, cDetail?.strictMode ?? detail.strictMode);
        if (strict && cDetail) {
          const secUnlocked = computeSectionUnlockedList(cDetail.sections, true);
          const sIdx = cDetail.sections.findIndex((s) => s.id === detail.sectionId);
          if (sIdx >= 0 && !secUnlocked[sIdx]) {
            onNotify('Сначала сдайте итоговый тест предыдущего раздела');
            if (!updateHash) {
              syncHash(`#course/${detail.courseId}`);
              setView({ kind: 'course', course: cDetail });
            }
            return;
          }
        }
        if (strict && sDetail) {
          const topicUnlocked = computeTopicUnlockedList(sDetail.topics, true);
          const tIdx = sDetail.topics.findIndex((t) => t.id === topicId);
          if (tIdx >= 0 && !topicUnlocked[tIdx]) {
            onNotify('Сначала сдайте итоговый тест предыдущей темы');
            if (!updateHash) {
              syncHash(`#section/${detail.sectionId}`);
              setView({ kind: 'section', section: sDetail });
            }
            return;
          }
        }

        const initialAnsIds = detail.answeredQuestionIds ?? [];
        const initialCorIds = detail.correctQuestionIds ?? initialAnsIds;
        const initialStudied = detail.studiedBlockIds ?? [];
        const blockUnlocked = computeBlockUnlockedList(detail.blocks, strict, {
          answeredIds: new Set(initialAnsIds),
          correctIds: new Set(initialCorIds),
          studiedBlockIds: new Set(initialStudied),
        });
        const maxUnlockedIdx = blockUnlocked.reduce((acc, ok, i) => (ok ? i : acc), 0);

        const maxBlockIdx = Math.max(0, detail.blocks.length - 1);
        let safeBlockIdx = Math.max(0, Math.min(initialBlockIdx, maxBlockIdx));
        if (strict && blockUnlocked.length > 0 && !blockUnlocked[safeBlockIdx]) {
          safeBlockIdx = maxUnlockedIdx;
        }
        const blockQCount = detail.blocks[safeBlockIdx]?.questions.length ?? 0;
        const safeQuestionIdx =
          blockQCount > 0 ? Math.max(0, Math.min(initialQuestionIdx, blockQCount - 1)) : 0;

        if (updateHash) syncHash(`#topic/${topicId}/block/${safeBlockIdx + 1}`);
        setBlockAnswers({});
        setShuffledOptionsByQId({});
        setInspectCompletedQuestions(false);
        setTheoryRevealed(false);
        setRetryModeByQId({});
        setRetryPickByQId({});
        setDrillOnlyQIds(null);
        setTopicAnsweredIds(initialAnsIds);
        setTopicCorrectIds(initialCorIds);
        setStudiedBlockIds(initialStudied);
        setView({
          kind: 'topic',
          topic: detail,
          blockIdx: safeBlockIdx,
          questionIdx: safeQuestionIdx,
          blockCompleted: false,
        });
        onProgressChanged?.();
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
      const targetCourseId =
        kind === 'COURSE'
          ? id
          : ctx?.courseId ??
            (kind === 'SECTION'
              ? PREVIEW_SECTIONS[id]?.courseId ?? sectionCtx?.courseId
              : PREVIEW_TOPICS[id]?.courseId ?? sectionCtx?.courseId);
      const courseForCheck = targetCourseId ? await ensureCourseCtx(targetCourseId) : courseCtx;
      const strict = isEffectiveStrict(courseForCheck?.id, courseForCheck?.strictMode);

      if (kind === 'SECTION') {
        const secForCheck = sectionCtx?.id === id ? sectionCtx : await ensureSectionCtx(id);
        if (strict && secForCheck && !computeSectionTestUnlocked(secForCheck.topics, true)) {
          const hasQuestions = secForCheck.topics.some((t) => t.questionCount > 0);
          onNotify(
            hasQuestions
              ? 'Сначала сдайте итоговые тесты всех тем раздела'
              : 'В этом разделе пока нет вопросов для итогового теста'
          );
          return;
        }
      } else if (kind === 'COURSE') {
        if (strict && courseForCheck && !computeCourseTestUnlocked(courseForCheck.sections, true)) {
          const hasQuestions = courseForCheck.sections.some((s) => (s.questionCount ?? 0) > 0);
          const hasEmptySection = courseForCheck.sections.some((s) => s.topicCount === 0);
          const hasUnpassedSection = courseForCheck.sections.some(
            (s) => (s.questionCount ?? 0) > 0 && s.testStatus !== '🟡' && s.testStatus !== '🟢'
          );
          onNotify(
            !hasQuestions
              ? 'В курсе пока нет вопросов для итогового теста'
              : hasUnpassedSection
                ? 'Сначала сдайте итоговые тесты всех разделов курса'
                : hasEmptySection
                  ? 'Курс ещё заполняется: не все разделы готовы к итоговому тесту'
                  : 'Сначала сдайте итоговые тесты всех разделов курса'
          );
          return;
        }
      }

      let qs: QuestionItem[];
      if (previewMode) {
        const perBlock = clampTestQuestionsPerBlock(courseForCheck?.testQuestionsPerBlock);
        const shuffleQ = (q: QuestionItem): QuestionItem => ({
          ...q,
          options: shuffleArray(q.options),
        });
        if (kind === 'TOPIC') {
          qs = (PREVIEW_TOPICS[id]?.blocks.flatMap((b) => b.questions) ?? []).map(shuffleQ);
        } else if (kind === 'SECTION') {
          const sec = PREVIEW_SECTIONS[id];
          qs = sec
            ? sec.topics.flatMap((t) =>
                (PREVIEW_TOPICS[t.id]?.blocks ?? []).flatMap((b) =>
                  shuffleArray(b.questions).slice(0, Math.min(perBlock, b.questions.length)).map(shuffleQ)
                )
              )
            : [];
        } else {
          const course = PREVIEW_COURSE_DETAILS[id];
          qs = course
            ? course.sections.flatMap((s) =>
                (PREVIEW_SECTIONS[s.id]?.topics ?? []).flatMap((t) => {
                  const allTopicQs = PREVIEW_TOPICS[t.id]?.blocks.flatMap((b) => b.questions) ?? [];
                  return shuffleArray(allTopicQs)
                    .slice(0, Math.min(perBlock, allTopicQs.length))
                    .map(shuffleQ);
                })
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

      const resolvedCourseId =
        kind === 'COURSE'
          ? id
          : ctx?.courseId ?? courseForCheck?.id ?? (kind === 'SECTION' ? PREVIEW_SECTIONS[id]?.courseId : undefined);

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
        const courseIdForSec = ctx?.courseId ?? sec?.courseId;
        const course = courseIdForSec ? await ensureCourseCtx(courseIdForSec) : courseCtx;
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

      const { questions: testQuestions, twinCount } = applyTwinQuestionsToTest(
        qs,
        previewMode ? PREVIEW_QUESTION_TWINS : {},
        { ratio: 0.5 }
      );

      setView({
        kind: 'test',
        title,
        questions: testQuestions,
        twinCount,
        testType: kind,
        testId: id,
        courseId: resolvedCourseId,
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
    justAnsweredCorrectly: boolean,
    nextBlockUnlocked = true
  ) => {
    if (drillOnlyQIds && view.kind === 'topic') {
      const curB = view.topic.blocks[curBlockIdx];
      if (curB) {
        const drillSet = new Set(drillOnlyQIds);
        const nextIdx = curB.questions.findIndex((bq, idx) => idx > curQuestionIdx && drillSet.has(bq.id));
        if (nextIdx !== -1) {
          if (justAnsweredCorrectly) onNotify('Верно!');
          setView((prev) =>
            prev.kind === 'topic' ? { ...prev, questionIdx: nextIdx, blockCompleted: false } : prev
          );
          return;
        }
      }
      setDrillOnlyQIds(null);
    } else if (curQuestionIdx + 1 < questionsCount) {
      if (justAnsweredCorrectly) onNotify('Верно!');
      setView((prev) =>
        prev.kind === 'topic' ? { ...prev, questionIdx: prev.questionIdx + 1, blockCompleted: false } : prev
      );
      return;
    }

    if (autoNextBlock && nextBlockUnlocked && curBlockIdx + 1 < totalBlocks) {
      const nextBlockIdx = curBlockIdx + 1;
      onNotify(
        justAnsweredCorrectly
          ? `Блок ${curBlockIdx + 1} пройден! Переход к Блоку ${nextBlockIdx + 1}`
          : `Переход к Блоку ${nextBlockIdx + 1}`
      );
      if (view.kind === 'topic') {
        syncHash(`#topic/${view.topic.id}/block/${nextBlockIdx + 1}`);
      }
      setInspectCompletedQuestions(false);
      setTheoryRevealed(false);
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

    if (!nextBlockUnlocked && curBlockIdx + 1 < totalBlocks) {
      onNotify('Набрано менее 50% верных ответов — пройдите блок заново');
    } else if (justAnsweredCorrectly) {
      onNotify('Все вопросы блока пройдены!');
    }
    setInspectCompletedQuestions(false);
    setView((prev) => (prev.kind === 'topic' ? { ...prev, blockCompleted: true } : prev));
  };

  const resetBlockQuestions = (blockQuestions: QuestionItem[]) => {
    const qIds = blockQuestions.map((q) => q.id);
    const idSet = new Set(qIds);
    setBlockAnswers((prev) => {
      const next = { ...prev };
      for (const id of qIds) {
        delete next[id];
      }
      return next;
    });
    setRetryModeByQId((prev) => {
      const next = { ...prev };
      for (const id of qIds) delete next[id];
      return next;
    });
    setRetryPickByQId((prev) => {
      const next = { ...prev };
      for (const id of qIds) delete next[id];
      return next;
    });
    setTopicAnsweredIds((prev) => prev.filter((id) => !idSet.has(id)));
    setTopicCorrectIds((prev) => prev.filter((id) => !idSet.has(id)));
    setShuffledOptionsByQId((prev) => {
      const next = { ...prev };
      for (const q of blockQuestions) {
        next[q.id] = shuffleArray(q.options);
      }
      return next;
    });
    setInspectCompletedQuestions(false);
    setDrillOnlyQIds(null);
    updateBlockCombo(0);
    setView((prev) => (prev.kind === 'topic' ? { ...prev, questionIdx: 0, blockCompleted: false } : prev));
  };

  const drillBlockMistakes = (blockQuestions: QuestionItem[], correctIdsSet: Set<number>) => {
    const missedIndices: number[] = [];
    const missedQuestions: QuestionItem[] = [];
    blockQuestions.forEach((q, idx) => {
      if (!correctIdsSet.has(q.id)) {
        missedIndices.push(idx);
        missedQuestions.push(q);
      }
    });
    if (missedQuestions.length === 0) {
      resetBlockQuestions(blockQuestions);
      return;
    }
    const missedIdSet = new Set(missedQuestions.map((q) => q.id));
    setBlockAnswers((prev) => {
      const next = { ...prev };
      for (const q of missedQuestions) delete next[q.id];
      return next;
    });
    setRetryModeByQId((prev) => {
      const next = { ...prev };
      for (const q of missedQuestions) delete next[q.id];
      return next;
    });
    setRetryPickByQId((prev) => {
      const next = { ...prev };
      for (const q of missedQuestions) delete next[q.id];
      return next;
    });
    setTopicAnsweredIds((prev) => prev.filter((id) => !missedIdSet.has(id)));
    setShuffledOptionsByQId((prev) => {
      const next = { ...prev };
      for (const q of missedQuestions) next[q.id] = shuffleArray(q.options);
      return next;
    });
    setInspectCompletedQuestions(false);
    setDrillOnlyQIds(missedQuestions.map((q) => q.id));
    updateBlockCombo(0);
    setView((prev) =>
      prev.kind === 'topic' ? { ...prev, questionIdx: missedIndices[0], blockCompleted: false } : prev
    );
    onNotify(`Повторяем ошибочные вопросы (${missedQuestions.length})`);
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
      const streakAfter = recordAnswerStreakActivity(userId);
      const currentQ =
        view.kind === 'topic'
          ? view.topic.blocks[curBlockIdx]?.questions.find((qq) => qq.id === questionId)
          : undefined;
      if (currentQ) {
        recordSrsAttempt(userId, currentQ, res.correct);
      }
      const goalJustReached = streakAfter.todayAnswers === streakAfter.dailyGoal;
      const nextCombo = res.correct ? blockCombo + 1 : 0;
      updateBlockCombo(nextCombo);
      let cheer = res.correct ? getComboCheerMessage(nextCombo) : null;
      if (res.correct && goalJustReached && !cheer) {
        cheer = '🎯 Цель дня выполнена! Отличный ритм!';
      }
      if (cheer) {
        onNotify(cheer);
      }
      setBlockAnswers((prev) => ({ ...prev, [questionId]: { selected: optionId, res } }));
      const nextAnsweredIds = topicAnsweredIds.includes(questionId)
        ? topicAnsweredIds
        : [...topicAnsweredIds, questionId];
      const nextCorrectIds = res.correct
        ? topicCorrectIds.includes(questionId)
          ? topicCorrectIds
          : [...topicCorrectIds, questionId]
        : topicCorrectIds.filter((id) => id !== questionId);
      setTopicAnsweredIds(nextAnsweredIds);
      setTopicCorrectIds(nextCorrectIds);
      onProgressChanged?.();

      if (previewMode && view.kind === 'topic') {
        const currentTopicId = view.topic.id;
        const previewTopic = PREVIEW_TOPICS[currentTopicId];
        if (previewTopic) {
          previewTopic.answeredQuestionIds = nextAnsweredIds;
          previewTopic.correctQuestionIds = nextCorrectIds;
          syncPreviewCourseRollup(previewTopic.courseId);

          setView((prev) =>
            prev.kind === 'topic' && prev.topic.id === currentTopicId
              ? { ...prev, topic: { ...prev.topic, status: previewTopic.status } }
              : prev
          );
        }
      } else if (!previewMode && view.kind === 'topic') {
        const currentTopicId = view.topic.id;
        void api.getTopic(currentTopicId).then((fresh) => {
          if (fresh.answeredQuestionIds) setTopicAnsweredIds(fresh.answeredQuestionIds);
          if (fresh.correctQuestionIds) setTopicCorrectIds(fresh.correctQuestionIds);
          if (fresh.studiedBlockIds) setStudiedBlockIds(fresh.studiedBlockIds);
          setView((prev) =>
            prev.kind === 'topic' && prev.topic.id === currentTopicId
              ? { ...prev, topic: { ...prev.topic, status: fresh.status, testStatus: fresh.testStatus } }
              : prev
          );
        }).catch(() => undefined);
      }

      if (res.correct && autoNextOnCorrect) {
        let canAdvanceBlock = true;
        if (view.kind === 'topic' && curQuestionIdx + 1 >= blockQuestionsCount) {
          const curBlock = view.topic.blocks[curBlockIdx];
          if (curBlock && isEffectiveStrict(view.topic.courseId, courseCtx?.strictMode)) {
            const cSet = new Set(nextCorrectIds);
            const aSet = new Set(nextAnsweredIds);
            canAdvanceBlock = isBlockPassed({
              totalQuestions: curBlock.questions.length,
              answeredCount: curBlock.questions.filter((bq) => aSet.has(bq.id)).length,
              correctCount: curBlock.questions.filter((bq) => cSet.has(bq.id)).length,
            });
          }
        }
        advanceAfterQuestion(
          curBlockIdx,
          curQuestionIdx,
          blockQuestionsCount,
          totalBlocks,
          !cheer,
          canAdvanceBlock
        );
      }
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось проверить ответ');
    } finally {
      setSubmittingQuestionId(null);
    }
  };

  const handleMarkBlockStudied = async (topicId: number, courseId: number, blockId: number, nextBlockIdx?: number) => {
    setMarkingStudiedBlockId(blockId);
    try {
      if (previewMode) {
        const pt = PREVIEW_TOPICS[topicId];
        if (pt) {
          const existing = pt.studiedBlockIds ?? [];
          if (!existing.includes(blockId)) pt.studiedBlockIds = [...existing, blockId];
        }
      } else {
        await api.completeEmptyBlock(blockId);
      }
      setStudiedBlockIds((prev) => (prev.includes(blockId) ? prev : [...prev, blockId]));
      if (nextBlockIdx !== undefined) {
        onNotify(`Материал изучен! Переход к Блоку ${nextBlockIdx + 1}`);
        syncHash(`#topic/${topicId}/block/${nextBlockIdx + 1}`);
        setInspectCompletedQuestions(false);
        setTheoryRevealed(false);
        setView((prev) =>
          prev.kind === 'topic' ? { ...prev, blockIdx: nextBlockIdx, questionIdx: 0, blockCompleted: false } : prev
        );
        if (scrollToTopOnBlock) window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        onNotify('Материал блока отмечен изученным');
      }
      void isEffectiveStrict(courseId, courseCtx?.strictMode);
      onProgressChanged?.();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Не удалось отметить блок изученным');
    } finally {
      setMarkingStudiedBlockId(null);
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
    const effectiveOptions = shuffledOptionsByQId[q.id] ?? q.options;

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (!answered && submittingQuestionId !== q.id && /^[1-9]$/.test(e.key)) {
        const opt = effectiveOptions[Number(e.key) - 1];
        if (opt) {
          e.preventDefault();
          void answerInlineQuestion(q.id, opt.id, blockIdx, safeIdx, block.questions.length, topic.blocks.length);
        }
      } else if (answered && (e.key === 'Enter' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const strict = isEffectiveStrict(topic.courseId, courseCtx?.strictMode ?? topic.strictMode);
        const aSet = new Set(topicAnsweredIds);
        const cSet = new Set(topicCorrectIds);
        for (const [k, v] of Object.entries(blockAnswers)) {
          aSet.add(Number(k));
          if (v.res.correct) cSet.add(Number(k));
          else cSet.delete(Number(k));
        }
        const canNext =
          !strict ||
          isBlockPassed({
            totalQuestions: block.questions.length,
            answeredCount: block.questions.filter((bq) => aSet.has(bq.id)).length,
            correctCount: block.questions.filter((bq) => cSet.has(bq.id)).length,
          });
        advanceAfterQuestion(blockIdx, safeIdx, block.questions.length, topic.blocks.length, false, canNext);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, blockAnswers, submittingQuestionId, shuffledOptionsByQId, topicAnsweredIds, topicCorrectIds, courseCtx, isEffectiveStrict]);

  if (view.kind === 'test') {
    const tType = view.testType;
    const tId = view.testId;
    const tCourseId = view.courseId;

    const handleFetchFollowUps =
      tType === 'SECTION' || tType === 'COURSE'
        ? async (wrongQ: QuestionItem, excludeIds: number[]) => {
            if (!tId) return [];
            if (previewMode) {
              const pool: QuestionItem[] =
                tType === 'SECTION'
                  ? (PREVIEW_SECTIONS[tId]?.topics ?? []).flatMap(
                      (t) => PREVIEW_TOPICS[t.id]?.blocks.flatMap((b) => b.questions) ?? []
                    )
                  : (PREVIEW_COURSE_DETAILS[tId]?.sections ?? []).flatMap((s) =>
                      (PREVIEW_SECTIONS[s.id]?.topics ?? []).flatMap(
                        (t) => PREVIEW_TOPICS[t.id]?.blocks.flatMap((b) => b.questions) ?? []
                      )
                    );
              return selectFollowUpQuestions({
                testType: tType,
                pool,
                wrongQuestion: wrongQ,
                excludeIds: new Set(excludeIds),
              });
            }
            return api.getTestFollowUps(tType, tId, wrongQ.id, excludeIds);
          }
        : undefined;

    const handleEarlyFailRollback = (info: {
      correct: number;
      wrong: number;
      rollbackType: 'TOPIC' | 'SECTION';
      rollbackId: number;
    }) => {
      if (previewMode) {
        if (info.rollbackType === 'TOPIC') {
          const td = PREVIEW_TOPICS[info.rollbackId];
          if (td) {
            td.testStatus = '🔴';
            const sec = PREVIEW_SECTIONS[td.sectionId];
            if (sec) sec.testStatus = '🔴';
            syncPreviewCourseRollup(td.courseId);
          }
        } else {
          const sec = PREVIEW_SECTIONS[info.rollbackId];
          if (sec) {
            sec.testStatus = '🔴';
            const course = PREVIEW_COURSE_DETAILS[sec.courseId];
            if (course) course.testStatus = '🔴';
            syncPreviewCourseRollup(sec.courseId);
          }
        }
      } else {
        setCourseCtx(null);
        setSectionCtx(null);
      }
      onProgressChanged?.();
    };

    const handleTestCompleted = (
      _correct: number,
      wrong: number,
      meta?: { passed: boolean; failedEarly: boolean }
    ) => {
      if (previewMode && tType && tId && !meta?.failedEarly) {
        const resultEmoji: '🟢' | '🟡' | '🔴' = !meta?.passed ? '🔴' : wrong === 0 ? '🟢' : '🟡';
        if (tType === 'TOPIC' && PREVIEW_TOPICS[tId]) {
          PREVIEW_TOPICS[tId].testStatus = resultEmoji;
          syncPreviewCourseRollup(PREVIEW_TOPICS[tId].courseId);
        } else if (tType === 'SECTION' && PREVIEW_SECTIONS[tId]) {
          PREVIEW_SECTIONS[tId].testStatus = resultEmoji;
          syncPreviewCourseRollup(PREVIEW_SECTIONS[tId].courseId);
        } else if (tType === 'COURSE' && PREVIEW_COURSE_DETAILS[tId]) {
          PREVIEW_COURSE_DETAILS[tId].testStatus = resultEmoji;
          syncPreviewCourseRollup(tId);
        }
      } else if (!previewMode) {
        if (tCourseId) void ensureCourseCtx(tCourseId);
        setCourseCtx(null);
        setSectionCtx(null);
      }
      onProgressChanged?.();
    };

    return (
      <TestRunner
        title={view.title}
        questions={view.questions}
        twinCount={view.twinCount}
        learningMode={false}
        autoNextOnCorrect={autoNextOnCorrect}
        testType={tType}
        testId={tId}
        userId={userId}
        userName={userName}
        previewMode={previewMode}
        prototypeMap={previewMode ? getPreviewPrototypeMap() : undefined}
        twinAnswers={previewMode ? PREVIEW_TWIN_ANSWERS : undefined}
        nextActions={view.nextActions}
        onFetchFollowUps={handleFetchFollowUps}
        onEarlyFailRollback={handleEarlyFailRollback}
        onOpenTopic={(topicId) => openTopic(topicId)}
        onCompleted={handleTestCompleted}
        onMistakeRecorded={(protoQ) => {
          if (previewMode && !PREVIEW_MISTAKES.some((m) => m.id === protoQ.id)) {
            PREVIEW_MISTAKES.push(protoQ);
            PREVIEW_STATS.mistakeCount = PREVIEW_MISTAKES.length;
          }
        }}
        onMistakeResolved={(questionId) => {
          if (previewMode) {
            const mIdx = PREVIEW_MISTAKES.findIndex((m) => m.id === questionId);
            if (mIdx !== -1) {
              PREVIEW_MISTAKES.splice(mIdx, 1);
              PREVIEW_STATS.mistakeCount = PREVIEW_MISTAKES.length;
            }
          }
        }}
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
    const correctIdSet = new Set<number>(topicCorrectIds);
    const studiedBlockIdSet = new Set<number>(studiedBlockIds);
    for (const [qIdStr, ans] of Object.entries(blockAnswers)) {
      const qId = Number(qIdStr);
      answeredIdSet.add(qId);
      if (ans.res.correct) correctIdSet.add(qId);
      else correctIdSet.delete(qId);
    }
    const totalTopicQuestions =
      topic.blocks.reduce((sum, b) => sum + b.questions.length, 0) || (topic.questionCount ?? 0);
    const topicAnsweredCount = Math.min(totalTopicQuestions, answeredIdSet.size);

    const courseStrictFlag = courseCtx?.id === topic.courseId ? courseCtx.strictMode : topic.strictMode;
    const strict = isEffectiveStrict(topic.courseId, courseStrictFlag);
    const blockUnlockedList = computeBlockUnlockedList(topic.blocks, strict, {
      answeredIds: answeredIdSet,
      correctIds: correctIdSet,
      studiedBlockIds: studiedBlockIdSet,
    });
    const nextBlockUnlocked = isLastBlock || Boolean(blockUnlockedList[blockIdx + 1]);

    const sectionTopics = sectionCtx && sectionCtx.id === topic.sectionId ? sectionCtx.topics : [];
    const topicIdx = sectionTopics.findIndex((t) => t.id === topic.id);
    const prevTopic = topicIdx > 0 ? sectionTopics[topicIdx - 1] : null;
    const nextTopic = topicIdx >= 0 && topicIdx + 1 < sectionTopics.length ? sectionTopics[topicIdx + 1] : null;
    const topicUnlockedList = computeTopicUnlockedList(sectionTopics, strict);
    const nextTopicUnlocked =
      !nextTopic || !strict || (topicIdx >= 0 && Boolean(topicUnlockedList[topicIdx + 1]));
    const sectionTestUnlocked = computeSectionTestUnlocked(sectionTopics, strict);

    const courseSections = courseCtx && courseCtx.id === topic.courseId ? courseCtx.sections : [];
    const secIdx = courseSections.findIndex((s) => s.id === topic.sectionId);
    const nextSection = secIdx >= 0 && secIdx + 1 < courseSections.length ? courseSections[secIdx + 1] : null;
    const sectionUnlockedList = computeSectionUnlockedList(courseSections, strict);
    const nextSectionUnlocked =
      !nextSection || !strict || (secIdx >= 0 && Boolean(sectionUnlockedList[secIdx + 1]));

    const switchBlock = (nextBlockIdx: number) => {
      if (strict && nextBlockIdx >= 0 && nextBlockIdx < blockUnlockedList.length && !blockUnlockedList[nextBlockIdx]) {
        onNotify('Сначала пройдите предыдущий блок (не менее 50% верных ответов)');
        return;
      }
      syncHash(`#topic/${topic.id}/block/${nextBlockIdx + 1}`);
      setInspectCompletedQuestions(false);
      setTheoryRevealed(false);
      setDrillOnlyQIds(null);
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
              {isAdmin && (courseStrictFlag ?? true) && (
                <button
                  type="button"
                  className={`lbt-btn text-xs ${adminBypassStrictByCourse[topic.courseId] ? 'sel' : ''}`}
                  onClick={() => {
                    const nextBypass = !adminBypassStrictByCourse[topic.courseId];
                    setAdminCourseBypass(topic.courseId, nextBypass);
                    onNotify(nextBypass ? 'Свободный доступ админа включён' : 'Включён строгий режим ученика');
                  }}
                >
                  <NeonIcon name={adminBypassStrictByCourse[topic.courseId] ? 'unlock' : 'lock'} color="amber" size={14} />
                  {adminBypassStrictByCourse[topic.courseId] ? 'Свободный доступ' : 'Строгий режим'}
                </button>
              )}
              <button
                type="button"
                className={`lbt-btn text-xs ${bookmarkedList.length > 0 ? 'text-[#fbbf24]' : ''}`}
                title="Открыть личный конспект"
                onClick={() => setBookmarksModalOpen(true)}
              >
                <NeonIcon name="star" color={bookmarkedList.length > 0 ? 'amber' : 'muted'} size={14} />
                <span>Конспект ({bookmarkedList.length})</span>
              </button>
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
                title="Тест по теме можно сдать экстерном в любой момент"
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
                const correctInB = b.questions.filter((bq) => correctIdSet.has(bq.id)).length;
                const isStudied = studiedBlockIdSet.has(b.id);
                const unlocked = Boolean(blockUnlockedList[i]);
                const blockDotColor = computeBlockDotColor({
                  totalQuestions: totalQs,
                  answeredCount: answeredInB,
                  correctCount: correctInB,
                  isStudied,
                });
                const blockTitle = !unlocked
                  ? `Блок ${i + 1}: заблокирован (пройдите предыдущий блок ≥50%)`
                  : totalQs === 0
                    ? isStudied
                      ? `Блок ${i + 1}: материал изучен`
                      : `Блок ${i + 1}: без вопросов (нажмите «Материал изучен»)`
                    : `Блок ${i + 1}: верно ${correctInB} из ${totalQs} (отвечено ${answeredInB})`;
                return (
                  <button
                    key={b.id}
                    type="button"
                    title={blockTitle}
                    className={`lbt-btn text-xs px-3 py-1.5 min-h-[32px] tabular-nums ${
                      i === blockIdx ? 'sel' : ''
                    } ${!unlocked ? 'opacity-55' : ''}`}
                    onClick={() => switchBlock(i)}
                  >
                    {!unlocked ? (
                      <NeonIcon name="lock" color="muted" size={12} />
                    ) : (
                      <NeonDot color={blockDotColor} />
                    )}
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
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#2a3040]">
              <div className="lbt-card-title mb-0">
                <NeonIcon name="file-text" color="cyan" size={14} />
                <span>Блок {blockIdx + 1} из {topic.blocks.length}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {block.questions.length > 0 && (
                  <button
                    type="button"
                    className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${activeRecallMode ? 'sel' : ''}`}
                    title="Скрывать теорию при ответах на вопросы для тренировки активного вспоминания"
                    onClick={() => {
                      const next = !activeRecallMode;
                      setActiveRecallMode(next);
                      setTheoryRevealed(false);
                      saveActiveRecallMode(userId, next);
                      onNotify(
                        next
                          ? 'Режим активного вспоминания включён — теория скрыта до подсказки'
                          : 'Режим активного вспоминания выключен'
                      );
                    }}
                  >
                    <NeonIcon name="zap" color={activeRecallMode ? 'cyan' : 'muted'} size={13} />
                    <span>Режим памяти</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`lbt-btn text-xs min-h-[30px] py-1 px-2.5 ${bookmarkedIds.has(`b-${block.id}`) ? 'sel' : ''}`}
                  title="Добавить теорию блока в личный конспект"
                  onClick={() =>
                    handleToggleBookmark({
                      id: `b-${block.id}`,
                      kind: 'block',
                      title: `Блок ${blockIdx + 1}: ${topic.title}`,
                      text: block.textContent.slice(0, 220),
                      topicId: topic.id,
                      topicTitle: topic.title,
                      courseId: topic.courseId,
                      blockIdx,
                      savedAt: new Date().toISOString(),
                    })
                  }
                >
                  <NeonIcon name="star" color={bookmarkedIds.has(`b-${block.id}`) ? 'amber' : 'muted'} size={13} />
                  <span>{bookmarkedIds.has(`b-${block.id}`) ? 'В конспекте' : 'В конспект'}</span>
                </button>
              </div>
            </div>

            {activeRecallMode && block.questions.length > 0 && !theoryRevealed && !blockCompleted ? (
              <div className="svc-card flex flex-wrap items-center justify-between gap-3 border-[#4fc3f7]/35 bg-[#4fc3f7]/5">
                <div className="flex items-center gap-2 text-xs text-[#cbd5e1]">
                  <NeonIcon name="zap" color="cyan" size={15} />
                  <span>Теория скрыта для активного вспоминания. Попробуйте ответить по памяти!</span>
                </div>
                <button
                  type="button"
                  className="lbt-btn text-xs min-h-[30px] py-1 px-2.5 shrink-0"
                  onClick={() => setTheoryRevealed(true)}
                >
                  Показать теорию (подсказка)
                </button>
              </div>
            ) : (
              <>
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
              </>
            )}

            {block.questions.length === 0 && (
              <div className="svc-card flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#cbd5e1]">
                  <NeonDot color={studiedBlockIdSet.has(block.id) ? 'green' : 'gray'} />
                  <span>
                    {studiedBlockIdSet.has(block.id)
                      ? 'Материал блока изучен'
                      : 'В этом блоке нет вопросов — отметьте изучение, чтобы двигаться дальше'}
                  </span>
                </div>
                {!isLastBlock ? (
                  <button
                    type="button"
                    disabled={markingStudiedBlockId === block.id}
                    className="lbt-btn primary text-xs"
                    onClick={() => handleMarkBlockStudied(topic.id, topic.courseId, block.id, blockIdx + 1)}
                  >
                    <NeonIcon name="check-circle" color="green" size={14} />
                    {studiedBlockIdSet.has(block.id)
                      ? `Перейти к Блоку ${blockIdx + 2}`
                      : `Материал изучен → Блок ${blockIdx + 2}`}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={markingStudiedBlockId === block.id}
                    className={`lbt-btn text-xs ${studiedBlockIdSet.has(block.id) ? 'on' : 'primary'}`}
                    onClick={() => handleMarkBlockStudied(topic.id, topic.courseId, block.id)}
                  >
                    <NeonIcon name="check-circle" color="green" size={14} />
                    {studiedBlockIdSet.has(block.id) ? 'Материал изучен' : 'Отметить материал изученным'}
                  </button>
                )}
              </div>
            )}

            {block.questions.length > 0 && (() => {
              const safeIdx = Math.min(questionIdx, block.questions.length - 1);
              const q = block.questions[safeIdx];
              const answered = q ? blockAnswers[q.id] : undefined;
              const isLastQuestion = safeIdx + 1 >= block.questions.length;
              const correctInBlock = block.questions.filter((bq) => correctIdSet.has(bq.id)).length;
              const answeredInBlock = block.questions.filter((bq) => answeredIdSet.has(bq.id)).length;
              const isRedBlock =
                answeredInBlock >= block.questions.length && correctInBlock * 2 < block.questions.length;
              const blockCanProceed = !strict || nextBlockUnlocked;
              const progressPct = blockCompleted
                ? 100
                : Math.round(((safeIdx + (answered ? 1 : 0)) / block.questions.length) * 100);

              const manualNextLabel = !isLastQuestion
                ? 'Следующий вопрос'
                : !blockCanProceed
                  ? 'Завершить и повторить блок'
                  : autoNextBlock && !isLastBlock
                    ? `Перейти к Блоку ${blockIdx + 2}`
                    : 'Завершить вопросы блока';

              const renderedOptions = q ? shuffledOptionsByQId[q.id] ?? q.options : [];

              return (
                <div className="pt-3 border-t border-[#2a3040] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-[#8b94a8] flex items-center gap-2 tabular-nums">
                        <NeonIcon
                          name={blockCompleted && isRedBlock ? 'alert' : 'check-circle'}
                          color={blockCompleted && isRedBlock ? 'red' : 'green'}
                          size={14}
                        />
                        {blockCompleted
                          ? isRedBlock
                            ? `Блок не пройден (${correctInBlock} из ${block.questions.length} верно)`
                            : `Вопросы блока пройдены (${correctInBlock} из ${block.questions.length} верно)`
                          : `Вопрос ${safeIdx + 1} из ${block.questions.length}`}
                      </div>
                      {!blockCompleted && blockCombo >= 2 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#f59e0b]/15 text-[#fbbf24] border border-[#f59e0b]/30">
                          <NeonIcon name="flame" color="amber" size={12} />
                          {blockCombo} подряд!
                        </span>
                      )}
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
                          name={isRedBlock ? 'alert' : 'check-circle'}
                          color={
                            correctInBlock === block.questions.length
                              ? 'green'
                              : isRedBlock
                                ? 'red'
                                : 'amber'
                          }
                          size={20}
                        />
                        <div>
                          <div className="text-sm font-semibold text-[#e8ecf3]">
                            {isRedBlock && strict
                              ? 'Блок не пройден (менее 50% верных ответов)'
                              : 'Все вопросы блока завершены'}
                          </div>
                          <div className="text-xs text-[#8b94a8] tabular-nums">
                            Правильных ответов: {correctInBlock} из {block.questions.length}
                            {isRedBlock && strict ? ' · Пройдите блок заново (варианты ответов перемешаются)' : ''}
                          </div>
                        </div>
                      </div>
                      {isRedBlock && (
                        <div className="p-2.5 rounded-lg border border-[#f59e0b]/35 bg-[#f59e0b]/10 text-xs text-[#fde68a] flex items-start gap-2">
                          <NeonIcon name="zap" color="amber" size={14} className="shrink-0 mt-0.5" />
                          <span>
                            До прохождения блока (50%) не хватило всего{' '}
                            <strong className="text-[#fbbf24]">
                              {Math.max(1, Math.ceil(block.questions.length * 0.5) - correctInBlock)} верн. отв.
                            </strong>{' '}
                            Можно повторить только ошибочные вопросы или пройти весь блок заново.
                          </span>
                        </div>
                      )}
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
                        {correctInBlock < block.questions.length && (
                          <button
                            type="button"
                            className={`lbt-btn text-xs ${isRedBlock && strict ? 'primary' : 'warn'}`}
                            onClick={() => drillBlockMistakes(block.questions, correctIdSet)}
                          >
                            <NeonIcon name="alert" color={isRedBlock ? 'cyan' : 'amber'} size={14} />
                            Тренировать ошибки блока ({block.questions.length - correctInBlock})
                          </button>
                        )}
                        <button
                          type="button"
                          className={`lbt-btn text-xs ${isRedBlock && strict && correctInBlock >= block.questions.length ? 'primary' : ''}`}
                          onClick={() => resetBlockQuestions(block.questions)}
                        >
                          <NeonIcon name="refresh" color="cyan" size={14} />
                          Пройти блок заново
                        </button>
                        {!isLastBlock ? (
                          <button
                            type="button"
                            className={`lbt-btn text-xs ${!blockCanProceed ? 'opacity-55' : 'primary'}`}
                            onClick={() => switchBlock(blockIdx + 1)}
                          >
                            {!blockCanProceed && <NeonIcon name="lock" color="muted" size={13} />}
                            Перейти к Блоку {blockIdx + 2}
                            {blockCanProceed && <NeonIcon name="chevron-right" color="cyan" size={14} />}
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
                                className={`lbt-btn text-xs ${nextTopicUnlocked ? 'primary' : 'opacity-55'}`}
                                onClick={() => openTopic(nextTopic.id)}
                              >
                                {!nextTopicUnlocked && <NeonIcon name="lock" color="muted" size={13} />}
                                Следующая тема: {nextTopic.title}
                                {nextTopicUnlocked && <NeonIcon name="chevron-right" color="cyan" size={14} />}
                              </button>
                            ) : nextSection ? (
                              <button
                                type="button"
                                className={`lbt-btn text-xs ${nextSectionUnlocked ? 'primary' : 'opacity-55'}`}
                                onClick={() => openSection(nextSection.id)}
                              >
                                {!nextSectionUnlocked && <NeonIcon name="lock" color="muted" size={13} />}
                                Следующий раздел: {nextSection.title}
                                {nextSectionUnlocked && <NeonIcon name="chevron-right" color="cyan" size={14} />}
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
                              <div key={bq.id} className="metric-row stack-mobile items-start">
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
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    className="lbt-btn text-xs min-h-[32px] py-1 px-2"
                                    title="Сообщить об ошибке в этом вопросе"
                                    onClick={() => setBugReportQuestion(bq)}
                                  >
                                    <NeonIcon name="bug" color="amber" size={12} />
                                    <span className="hidden sm:inline">Багрепорт</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="lbt-btn text-xs min-h-[32px] py-1 px-2.5"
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
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div key={q.id} className="svc-card space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-semibold text-[#e8ecf3] leading-relaxed flex-1 min-w-0 break-words">
                          <RichContent text={q.text} />
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            className="lbt-btn text-xs min-h-[28px] py-0.5 px-2"
                            title="Сообщить об ошибке в этом вопросе"
                            onClick={() => setBugReportQuestion(q)}
                          >
                            <NeonIcon name="bug" color="amber" size={12} />
                            <span className="hidden sm:inline">Багрепорт</span>
                          </button>
                          <button
                            type="button"
                            className={`lbt-btn text-xs min-h-[28px] py-0.5 px-2 ${bookmarkedIds.has(`q-${q.id}`) ? 'sel' : ''}`}
                            title="Сохранить вопрос в конспект для повторения"
                            onClick={() =>
                              handleToggleBookmark({
                                id: `q-${q.id}`,
                                kind: 'question',
                                title: `Вопрос: ${q.text.slice(0, 70)}`,
                                text: q.text,
                                topicId: topic.id,
                                topicTitle: topic.title,
                                courseId: topic.courseId,
                                blockIdx,
                                savedAt: new Date().toISOString(),
                              })
                            }
                          >
                            <NeonIcon name="star" color={bookmarkedIds.has(`q-${q.id}`) ? 'amber' : 'muted'} size={12} />
                            <span className="hidden sm:inline">{bookmarkedIds.has(`q-${q.id}`) ? 'В конспекте' : 'В закладки'}</span>
                          </button>
                        </div>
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

                      {(() => {
                        const retryActive = Boolean(retryModeByQId[q.id]);
                        const retryPick = retryPickByQId[q.id];
                        const retrySolved = Boolean(
                          answered &&
                            !answered.res.correct &&
                            answered.res.correctOptionId != null &&
                            retryPick === answered.res.correctOptionId
                        );
                        return (
                          <>
                            <div className="space-y-1.5">
                              {renderedOptions.map((opt, optIdx) => {
                                const isChosen = answered?.selected === opt.id;
                                const isRetryChosen = retryPick === opt.id;
                                const canShowGreen = Boolean(
                                  answered && (answered.res.correct || !retryActive || retrySolved)
                                );
                                const isCorrect = canShowGreen && answered?.res.correctOptionId === opt.id;
                                const canClickRetry = Boolean(
                                  answered &&
                                    !answered.res.correct &&
                                    retryActive &&
                                    !retrySolved &&
                                    !isChosen &&
                                    !isRetryChosen
                                );
                                let cls = 'lbt-btn option-btn w-full text-xs py-2';
                                if (answered) {
                                  if (isCorrect) cls = 'lbt-btn option-btn on w-full text-xs py-2';
                                  else if (
                                    (isChosen && !answered.res.correct) ||
                                    (isRetryChosen && opt.id !== answered.res.correctOptionId)
                                  )
                                    cls = 'lbt-btn option-btn warn w-full text-xs py-2';
                                }
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    disabled={(Boolean(answered) && !canClickRetry) || submittingQuestionId === q.id}
                                    className={cls}
                                    onClick={() => {
                                      if (canClickRetry) {
                                        setRetryPickByQId((prev) => ({ ...prev, [q.id]: opt.id }));
                                        if (opt.id === answered?.res.correctOptionId) {
                                          setRetryModeByQId((prev) => ({ ...prev, [q.id]: false }));
                                        }
                                      } else {
                                        void answerInlineQuestion(
                                          q.id,
                                          opt.id,
                                          blockIdx,
                                          safeIdx,
                                          block.questions.length,
                                          topic.blocks.length
                                        );
                                      }
                                    }}
                                  >
                                    <span className="hidden sm:inline-flex items-center justify-center font-mono text-[10px] font-semibold text-[#8b94a8] bg-[#121620] border border-[#2a3040] rounded px-1.5 py-0.5 shrink-0 shadow-inner">
                                      {optIdx + 1}
                                    </span>
                                    <span className="sm:hidden font-mono text-[11px] text-[#8b94a8] min-w-[16px] text-center tabular-nums shrink-0">
                                      {optIdx + 1}.
                                    </span>
                                    <span className="whitespace-pre-wrap flex-1">{opt.text}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {!answered && renderedOptions.length > 0 && (
                              <div className="hidden sm:block text-[11px] text-[#5f6879]">
                                Клавиши 1–{Math.min(9, renderedOptions.length)} для быстрого ответа
                              </div>
                            )}

                            {answered && (
                              <div
                                className={`p-3 rounded-lg text-xs border space-y-2.5 ${
                                  answered.res.correct
                                    ? 'border-[#22c55e]/40 bg-[#22c55e]/10 text-[#bbf7d0]'
                                    : retrySolved
                                      ? 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fde68a]'
                                      : 'border-[#ef4444]/40 bg-[#ef4444]/10 text-[#fecaca]'
                                }`}
                              >
                                <div className="font-bold flex items-center gap-1.5">
                                  <NeonIcon
                                    name={answered.res.correct || retrySolved ? 'check-circle' : 'x-circle'}
                                    color={answered.res.correct ? 'green' : retrySolved ? 'amber' : 'red'}
                                    size={15}
                                  />
                                  {answered.res.correct
                                    ? 'Верно!'
                                    : retrySolved
                                      ? 'Найдено со 2-й попытки (без зачёта в блок)'
                                      : retryActive
                                        ? 'Выберите верный вариант выше (без зачёта)'
                                        : 'Неверно.'}
                                </div>
                                {answered.res.explanation ? (
                                  <div className="text-[#e8ecf3]/90 leading-relaxed">
                                    <RichContent text={answered.res.explanation} />
                                  </div>
                                ) : !answered.res.correct && !retryActive ? (
                                  <div className="text-[#e8ecf3]/80">
                                    Правильный вариант выделен зелёным цветом выше.
                                  </div>
                                ) : null}
                                <div className="flex flex-wrap items-center gap-2">
                                  {!answered.res.correct &&
                                    answered.res.correctOptionId != null &&
                                    !retryActive &&
                                    !retrySolved && (
                                      <button
                                        type="button"
                                        className="lbt-btn text-xs"
                                        onClick={() => {
                                          setRetryModeByQId((prev) => ({ ...prev, [q.id]: true }));
                                          setRetryPickByQId((prev) => {
                                            const next = { ...prev };
                                            delete next[q.id];
                                            return next;
                                          });
                                        }}
                                      >
                                        <NeonIcon name="refresh" color="amber" size={14} />
                                        Попробовать ещё раз (без зачёта)
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    className="lbt-btn primary text-xs"
                                    onClick={() =>
                                      advanceAfterQuestion(
                                        blockIdx,
                                        safeIdx,
                                        block.questions.length,
                                        topic.blocks.length,
                                        false,
                                        blockCanProceed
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
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                className="lbt-btn text-xs flex-1 sm:flex-none px-2.5 sm:px-3.5"
                disabled={blockIdx === 0}
                onClick={() => switchBlock(blockIdx - 1)}
              >
                <NeonIcon name="chevron-left" color="cyan" size={14} />
                <span className="sm:hidden">Пред. блок</span>
                <span className="hidden sm:inline">Предыдущий блок</span>
              </button>
              {!isLastBlock ? (
                <button
                  type="button"
                  className={`lbt-btn text-xs flex-1 sm:flex-none px-2.5 sm:px-3.5 ${nextBlockUnlocked ? 'primary' : 'opacity-55'}`}
                  onClick={() => switchBlock(blockIdx + 1)}
                >
                  {!nextBlockUnlocked && <NeonIcon name="lock" color="muted" size={13} />}
                  <span className="sm:hidden">След. блок</span>
                  <span className="hidden sm:inline">Следующий блок</span>
                  {nextBlockUnlocked && <NeonIcon name="chevron-right" color="cyan" size={14} />}
                </button>
              ) : (
                <button
                  type="button"
                  className="lbt-btn on text-xs flex-1 sm:flex-none px-2.5 sm:px-3.5"
                  onClick={startTopicTest}
                >
                  <NeonIcon name="check-circle" color="green" size={14} />
                  <span>Тест темы</span>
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
                <button
                  type="button"
                  className={`lbt-btn text-xs ${nextTopicUnlocked ? 'primary' : 'opacity-55'}`}
                  onClick={() => openTopic(nextTopic.id)}
                >
                  {!nextTopicUnlocked && <NeonIcon name="lock" color="muted" size={13} />}
                  <span className="truncate max-w-[220px]">След. тема: {nextTopic.title}</span>
                  {nextTopicUnlocked && <NeonIcon name="chevron-right" color="cyan" size={14} />}
                </button>
              ) : (
                <>
                  {sectionTopics.length > 1 && (
                    <button
                      type="button"
                      className={`lbt-btn text-xs ${!sectionTestUnlocked ? 'opacity-55' : ''}`}
                      onClick={() =>
                        startTest('SECTION', topic.sectionId, `Тест раздела: ${topic.sectionTitle}`, () =>
                          openSection(topic.sectionId)
                        )
                      }
                    >
                      <NeonIcon name={sectionTestUnlocked ? 'play' : 'lock'} color={sectionTestUnlocked ? 'cyan' : 'muted'} size={14} />
                      Тест по разделу
                    </button>
                  )}
                  {nextSection && (
                    <button
                      type="button"
                      className={`lbt-btn text-xs ${nextSectionUnlocked ? 'primary' : 'opacity-55'}`}
                      onClick={() => openSection(nextSection.id)}
                    >
                      {!nextSectionUnlocked && <NeonIcon name="lock" color="muted" size={13} />}
                      <span className="truncate max-w-[220px]">След. раздел: {nextSection.title}</span>
                      {nextSectionUnlocked && <NeonIcon name="chevron-right" color="cyan" size={14} />}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
        {renderBookmarksModal()}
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

  if (view.kind === 'section') {
    const { section } = view;
    const sectionTotal =
      section.questionCount ?? section.topics.reduce((sum, t) => sum + (t.questionCount ?? 0), 0);
    const sectionAnswered =
      section.answeredCount ?? section.topics.reduce((sum, t) => sum + (t.answeredCount ?? 0), 0);
    const courseStrictFlag = courseCtx?.id === section.courseId ? courseCtx.strictMode : section.strictMode;
    const strict = isEffectiveStrict(section.courseId, courseStrictFlag);
    const topicUnlockedList = computeTopicUnlockedList(section.topics, strict);
    const sectionTestUnlocked = computeSectionTestUnlocked(section.topics, strict);

    const courseSections = courseCtx && courseCtx.id === section.courseId ? courseCtx.sections : [];
    const secIdx = courseSections.findIndex((s) => s.id === section.id);
    const prevSection = secIdx > 0 ? courseSections[secIdx - 1] : null;
    const nextSection = secIdx >= 0 && secIdx + 1 < courseSections.length ? courseSections[secIdx + 1] : null;
    const sectionUnlockedList = computeSectionUnlockedList(courseSections, strict);
    const nextSectionUnlocked =
      !nextSection || !strict || (secIdx >= 0 && Boolean(sectionUnlockedList[secIdx + 1]));
    const courseTestUnlocked = computeCourseTestUnlocked(courseSections, strict);

    return (
      <div className="lbt-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="lbt-btn text-xs" onClick={() => openCourse(section.courseId)}>
            <NeonIcon name="chevron-left" color="cyan" size={14} />
            К разделам курса
          </button>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (courseStrictFlag ?? true) && (
              <button
                type="button"
                className={`lbt-btn text-xs ${adminBypassStrictByCourse[section.courseId] ? 'sel' : ''}`}
                onClick={() => {
                  const nextBypass = !adminBypassStrictByCourse[section.courseId];
                  setAdminCourseBypass(section.courseId, nextBypass);
                  onNotify(nextBypass ? 'Свободный доступ админа включён' : 'Включён строгий режим ученика');
                }}
              >
                <NeonIcon name={adminBypassStrictByCourse[section.courseId] ? 'unlock' : 'lock'} color="amber" size={14} />
                {adminBypassStrictByCourse[section.courseId] ? 'Свободный доступ' : 'Строгий режим'}
              </button>
            )}
            <button
              type="button"
              className={`lbt-btn text-xs ${bookmarkedList.length > 0 ? 'text-[#fbbf24]' : ''}`}
              title="Открыть личный конспект"
              onClick={() => setBookmarksModalOpen(true)}
            >
              <NeonIcon name="star" color={bookmarkedList.length > 0 ? 'amber' : 'muted'} size={14} />
              <span>Конспект ({bookmarkedList.length})</span>
            </button>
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
              className={`lbt-btn text-xs ${sectionTestUnlocked ? 'primary' : 'opacity-55'}`}
              title={sectionTestUnlocked ? 'Пройти итоговый тест по разделу' : 'Сначала сдайте тесты всех тем раздела'}
              onClick={() =>
                startTest('SECTION', section.id, `Тест раздела: ${section.title}`, () => openSection(section.id), {
                  courseId: section.courseId,
                })
              }
            >
              <NeonIcon name={sectionTestUnlocked ? 'play' : 'lock'} color={sectionTestUnlocked ? 'cyan' : 'muted'} size={14} />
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
            section.topics.map((t, idx) => {
              const unlocked = topicUnlockedList[idx] ?? true;
              return (
                <div
                  key={t.id}
                  className={`metric-row clickable ${!unlocked ? 'opacity-55' : ''}`}
                  onClick={() => openTopic(t.id)}
                >
                  <NeonIcon name={unlocked ? 'file-text' : 'lock'} color={unlocked ? 'cyan' : 'muted'} size={18} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#e8ecf3] truncate">{t.title}</span>
                      {t.testStatus === '🔴' && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#ef4444]/15 text-[#fca5a5] border border-[#ef4444]/35 shrink-0">
                          Нужно пересдать тест
                        </span>
                      )}
                    </div>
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
                  <NeonIcon name={unlocked ? 'chevron-right' : 'lock'} color="muted" size={16} />
                </div>
              );
            })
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
              <button
                type="button"
                className={`lbt-btn text-xs ${nextSectionUnlocked ? 'primary' : 'opacity-55'}`}
                onClick={() => openSection(nextSection.id)}
              >
                {!nextSectionUnlocked && <NeonIcon name="lock" color="muted" size={13} />}
                <span className="truncate max-w-[220px]">След. раздел: {nextSection.title}</span>
                {nextSectionUnlocked && <NeonIcon name="chevron-right" color="cyan" size={14} />}
              </button>
            ) : (
              <button
                type="button"
                className={`lbt-btn text-xs ${courseTestUnlocked ? 'primary' : 'opacity-55'}`}
                onClick={() =>
                  startTest('COURSE', section.courseId, `Итоговый тест: ${section.courseTitle}`, () =>
                    openCourse(section.courseId)
                  )
                }
              >
                <NeonIcon name={courseTestUnlocked ? 'play' : 'lock'} color={courseTestUnlocked ? 'cyan' : 'muted'} size={14} />
                Итоговый тест курса
              </button>
            )}
          </div>
        )}
        {renderBookmarksModal()}
      </div>
    );
  }

  if (view.kind === 'course') {
    const { course } = view;
    const courseTotal =
      course.questionCount ?? course.sections.reduce((sum, s) => sum + (s.questionCount ?? 0), 0);
    const courseAnswered =
      course.answeredCount ?? course.sections.reduce((sum, s) => sum + (s.answeredCount ?? 0), 0);
    const strict = isEffectiveStrict(course.id, course.strictMode);
    const sectionUnlockedList = computeSectionUnlockedList(course.sections, strict);
    const courseTestUnlocked = computeCourseTestUnlocked(course.sections, strict);

    const sectionsByIdForCourse: Record<number, SectionDetail | undefined> = {};
    for (const s of course.sections) {
      sectionsByIdForCourse[s.id] = previewMode ? PREVIEW_SECTIONS[s.id] : courseSectionsCache[s.id];
    }
    const unlockedTopicIds = new Set<number>();
    course.sections.forEach((s, sIdx) => {
      if (!(sectionUnlockedList[sIdx] ?? true)) return;
      const sec = sectionsByIdForCourse[s.id];
      if (!sec) return;
      const tUnlocked = computeTopicUnlockedList(sec.topics, strict);
      sec.topics.forEach((t, tIdx) => {
        if (tUnlocked[tIdx] ?? true) unlockedTopicIds.add(t.id);
      });
    });
    const indexedTopicsForSearch: TopicStudy[] = previewMode
      ? course.sections.flatMap((s) =>
          (PREVIEW_SECTIONS[s.id]?.topics ?? [])
            .map((t) => PREVIEW_TOPICS[t.id])
            .filter((t): t is TopicStudy => Boolean(t))
        )
      : courseTopicsCache[course.id] ?? [];

    return (
      <div className="space-y-3">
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
              {isAdmin && (course.strictMode ?? true) && (
                <button
                  type="button"
                  className={`lbt-btn text-xs ${adminBypassStrictByCourse[course.id] ? 'sel' : ''}`}
                  onClick={() => {
                    const nextBypass = !adminBypassStrictByCourse[course.id];
                    setAdminCourseBypass(course.id, nextBypass);
                    onNotify(nextBypass ? 'Свободный доступ админа включён' : 'Включён строгий режим ученика');
                  }}
                >
                  <NeonIcon name={adminBypassStrictByCourse[course.id] ? 'unlock' : 'lock'} color="amber" size={14} />
                  {adminBypassStrictByCourse[course.id] ? 'Свободный доступ' : 'Строгий режим'}
                </button>
              )}
              <button
                type="button"
                className={`lbt-btn text-xs ${bookmarkedList.length > 0 ? 'text-[#fbbf24]' : ''}`}
                title="Открыть личный конспект"
                onClick={() => setBookmarksModalOpen(true)}
              >
                <NeonIcon name="star" color={bookmarkedList.length > 0 ? 'amber' : 'muted'} size={14} />
                <span>Конспект ({bookmarkedList.length})</span>
              </button>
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
                className={`lbt-btn text-xs ${courseTestUnlocked ? 'primary' : 'opacity-55'}`}
                title={courseTestUnlocked ? 'Пройти итоговый тест курса' : 'Сначала сдайте итоговые тесты всех разделов'}
                onClick={() => startTest('COURSE', course.id, `Итоговый тест: ${course.title}`, () => openCourse(course.id))}
              >
                <NeonIcon name={courseTestUnlocked ? 'play' : 'lock'} color={courseTestUnlocked ? 'cyan' : 'muted'} size={14} />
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
            <div className="flex flex-wrap items-center gap-2.5">
              <NeonDot
                color={statusEmojiToDotColor(course.status)}
                title={statusEmojiLabel(course.status)}
                scope="course"
                emoji={course.status}
                testStatus={course.testStatus}
              />
              <h2 className="text-lg font-bold text-[#e8ecf3]">{course.title}</h2>
              {course.withDistinction && <DistinctionBadge />}
              {course.strictMode !== false && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-[#4fc3f7]/10 text-[#4fc3f7] border border-[#4fc3f7]/30">
                  <NeonIcon name={strict ? 'lock' : 'unlock'} color="cyan" size={11} />
                  {strict ? 'Последовательный курс' : 'Свободный доступ админа'}
                </span>
              )}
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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2a3040]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[32px] py-1 px-3 ${courseViewMode === 'list' ? 'sel' : ''}`}
                onClick={() => setCourseViewMode('list')}
              >
                <NeonIcon name="book" color="cyan" size={13} />
                Список
              </button>
              <button
                type="button"
                className={`lbt-btn text-xs min-h-[32px] py-1 px-3 ${courseViewMode === 'tree' ? 'sel' : ''}`}
                onClick={() => setCourseViewMode('tree')}
              >
                <NeonIcon name="layers" color="purple" size={13} />
                Дерево навыков
              </button>
            </div>
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[32px] py-1 px-3 ${courseSearchOpen ? 'sel' : ''}`}
              onClick={() => setCourseSearchOpen((v) => !v)}
            >
              <NeonIcon name="search" color="cyan" size={13} />
              Поиск по курсу
            </button>
          </div>

          {courseSearchOpen && (
            <CourseSearchPanel
              topics={indexedTopicsForSearch}
              unlockedTopicIds={unlockedTopicIds}
              indexing={indexingCourseSearch}
              onOpenHit={(hit) => void openTopic(hit.topicId, hit.blockIndex, hit.questionIndex ?? 0)}
            />
          )}

          {courseViewMode === 'tree' ? (
            <SkillTreeView
              course={course}
              sectionsById={sectionsByIdForCourse}
              strictMode={strict}
              loadingSections={loadingCourseTree}
              onOpenSection={(secId) => void openSection(secId)}
              onOpenTopic={(tId) => void openTopic(tId)}
              onStartSectionTest={(secId, testTitle) =>
                void startTest('SECTION', secId, testTitle, () => openCourse(course.id), { courseId: course.id })
              }
              onStartCourseTest={() =>
                void startTest('COURSE', course.id, `Итоговый тест: ${course.title}`, () => openCourse(course.id))
              }
            />
          ) : (
            <div>
              {course.sections.length === 0 ? (
                <p className="text-sm text-[#8b94a8]">В курсе пока нет разделов.</p>
              ) : (
                course.sections.map((s, idx) => {
                  const unlocked = sectionUnlockedList[idx] ?? true;
                  const sTotal = s.questionCount ?? 0;
                  const sCorrect = s.correctCount ?? 0;
                  const bankPct = sTotal > 0 ? Math.round((sCorrect * 100) / sTotal) : 100;
                  return (
                    <div
                      key={s.id}
                      className={`metric-row clickable ${!unlocked ? 'opacity-55' : ''}`}
                      onClick={() => openSection(s.id)}
                    >
                      <NeonIcon name={unlocked ? 'layers' : 'lock'} color={unlocked ? 'purple' : 'muted'} size={18} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#e8ecf3] truncate">{s.title}</span>
                          {s.testStatus === '🔴' && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#ef4444]/15 text-[#fca5a5] border border-[#ef4444]/35 shrink-0">
                              Нужно пересдать тест
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#8b94a8] tabular-nums">
                          <span>{s.topicCount} тем · {sTotal} вопр.</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1.5">
                            <NeonDot color={statusEmojiToDotColor(s.testStatus)} scope="test" emoji={s.testStatus} />
                            <span>Тест: {testStatusLabel(s.testStatus)}</span>
                          </span>
                          {sTotal > 0 && (
                            <>
                              <span>·</span>
                              <span className={bankPct >= 50 ? 'text-[#22c55e]' : 'text-[#8b94a8]'}>
                                Банк: {bankPct}%{bankPct < 50 ? ' (нужно ≥50%)' : ''}
                              </span>
                            </>
                          )}
                        </div>
                        <ProgressBar answered={s.answeredCount ?? 0} total={sTotal} compact />
                      </div>
                      <NeonDot
                        color={statusEmojiToDotColor(s.status)}
                        title={statusEmojiLabel(s.status)}
                        scope="section"
                        emoji={s.status}
                        testStatus={s.testStatus}
                      />
                      <NeonIcon name={unlocked ? 'chevron-right' : 'lock'} color="muted" size={16} />
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {adminStrictPromptCourse && (
          <div className="modal-bg" role="dialog" aria-modal="true" aria-label="Режим администратора">
            <div className="modal space-y-4">
              <div className="flex items-center gap-2.5 text-[#4fc3f7]">
                <NeonIcon name="crown" color="amber" size={20} />
                <h3 className="text-base font-bold text-[#e8ecf3]">Режим прохождения курса</h3>
              </div>
              <p className="text-xs text-[#cbd5e1] leading-relaxed">
                В курсе «{adminStrictPromptCourse.title}» включён строгий последовательный режим. Как открыть курс для вас в этой сессии?
              </p>
              <div className="flex flex-col sm:flex-row justify-end gap-2 pt-1">
                <button
                  type="button"
                  className="lbt-btn text-xs"
                  onClick={() => {
                    setAdminCourseBypass(adminStrictPromptCourse.id, false);
                    setAdminStrictPromptCourse(null);
                    onNotify('Включён строгий режим (как ученик)');
                  }}
                >
                  <NeonIcon name="lock" color="cyan" size={14} />
                  Проходить как ученик
                </button>
                <button
                  type="button"
                  className="lbt-btn primary text-xs"
                  onClick={() => {
                    setAdminCourseBypass(adminStrictPromptCourse.id, true);
                    setAdminStrictPromptCourse(null);
                    onNotify('Включён свободный доступ администратора');
                  }}
                >
                  <NeonIcon name="unlock" color="cyan" size={14} />
                  Свободный доступ админа
                </button>
              </div>
            </div>
          </div>
        )}
        {renderBookmarksModal()}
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

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs text-[#8b94a8] truncate">
                {resumeInfo.courseTitle} · {resumeInfo.sectionTitle}
              </div>
              <div className="text-base font-bold text-[#e8ecf3] leading-snug sm:truncate">{resumeInfo.topicTitle}</div>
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
              className="lbt-btn primary text-xs w-full sm:w-auto shrink-0"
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
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
          <span className="lbt-card-title mb-0">
            <NeonIcon name="book" color="cyan" size={15} />
            Каталог курсов
          </span>
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2 sm:px-3 flex-1 sm:flex-none ${bookmarkedList.length > 0 ? 'text-[#fbbf24]' : ''}`}
              onClick={() => setBookmarksModalOpen(true)}
              title="Открыть личный конспект со всеми сохранёнными материалами и вопросами"
            >
              <NeonIcon name="star" color={bookmarkedList.length > 0 ? 'amber' : 'muted'} size={13} />
              <span className="truncate">Конспект ({bookmarkedList.length})</span>
            </button>
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2 sm:px-3 flex-1 sm:flex-none ${filter === 'all' ? 'sel' : ''}`}
              onClick={() => setFilter('all')}
            >
              <span className="sm:hidden">Все</span>
              <span className="hidden sm:inline">Все курсы</span>
            </button>
            <button
              type="button"
              className={`lbt-btn text-xs min-h-[34px] sm:min-h-[32px] py-1 px-2 sm:px-3 flex-1 sm:flex-none ${filter === 'my' ? 'sel' : ''}`}
              onClick={() => setFilter('my')}
            >
              <span className="sm:hidden">Мои</span>
              <span className="hidden sm:inline">Мои курсы</span>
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
        <div className="relative flex-1 min-w-0">
          <input
            className="lbt-input pr-8"
            placeholder="Поиск курсов..."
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
        <button type="submit" className="lbt-btn px-3 shrink-0">
          <NeonIcon name="search" color="cyan" size={15} />
          <span className="hidden sm:inline">Найти</span>
        </button>
      </form>

      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 mb-3">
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
            className={`lbt-btn text-[11px] min-h-[32px] sm:min-h-[28px] py-1 px-2.5 ${statusFilter === st.id ? 'sel' : ''}`}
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
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#e8ecf3] truncate">{c.title}</span>
                    {c.withDistinction && <DistinctionBadge />}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#8b94a8] tabular-nums">
                    <span>{c.sectionCount} разд. · {c.questionCount} вопр.</span>
                    <span className="inline-flex items-center gap-1.5">
                      <NeonDot color={statusEmojiToDotColor(c.testStatus)} scope="test" emoji={c.testStatus} />
                      <span>Тест: {testStatusLabel(c.testStatus)}</span>
                    </span>
                    {c.strictMode !== false && (
                      <span className="inline-flex items-center gap-1 text-[#4fc3f7]/80">
                        <NeonIcon name="lock" color="cyan" size={11} />
                        <span>Строгий</span>
                      </span>
                    )}
                    {c.lastAccessed ? <span>{c.lastAccessed}</span> : null}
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
      {renderBookmarksModal()}
    </div>
  );
}
