import test from 'node:test';
import assert from 'node:assert/strict';
import type { CourseSummary, QuestionItem } from '../types';
import {
  computeBlockDotColor,
  computeBlockUnlockedList,
  computeCourseCompletionStatus,
  computeCourseTestUnlocked,
  computeLearningStatusEmoji,
  computeSectionTestUnlocked,
  computeSectionUnlockedList,
  computeTopicUnlockedList,
  detectToastTone,
  extractFencedCodeBlock,
  filterCoursesByCriteria,
  isBlockPassed,
  parseMarkdownTable,
  sanitizeToastMessage,
  selectFollowUpQuestions,
  calculateUpdatedStreak,
  groupMistakesByTopic,
  getComboCheerMessage,
  resolveToastPresentation,
  computeNextSrsState,
  formatSrsIntervalLabel,
  buildCourseSkillTree,
  searchCourseMaterials,
  applyTwinQuestionsToTest,
  resolvePrototypeQuestion,
  validateBugReportDescription,
  filterBugReports,
  buildBugReportsExportFilename,
  formatBugReportsToTxt,
  clampTestQuestionsPerBlock,
  filterAdminNotifications,
  getNotificationBadge,
  formatNotificationRelativeTime,
  parseNotificationLine,
  stripNotificationEmojis,
} from './uiHelpers';
import type { AdminNotificationItem, BugReportItem } from '../types';

const sampleCourses: CourseSummary[] = [
  {
    id: 1,
    title: 'Java Core',
    description: 'Основы языка и ООП',
    sectionCount: 3,
    questionCount: 30,
    answeredCount: 15,
    status: '🟡',
    testStatus: '⚪',
    lastAccessed: 'Сегодня',
  },
  {
    id: 2,
    title: 'SQL и PostgreSQL',
    description: 'Запросы и индексы',
    sectionCount: 2,
    questionCount: 20,
    answeredCount: 20,
    status: '🟢',
    testStatus: '🟢',
    lastAccessed: 'Вчера',
  },
  {
    id: 3,
    title: 'Docker и Linux',
    description: 'Контейнеры',
    sectionCount: 2,
    questionCount: 10,
    answeredCount: 0,
    status: '⚪',
    testStatus: '⚪',
    lastAccessed: '',
  },
];

test('sanitizeToastMessage, detectToastTone, and resolveToastPresentation strip all emojis and map neon icons', () => {
  assert.equal(sanitizeToastMessage('✓ Верно!'), 'Верно!');
  assert.equal(sanitizeToastMessage('✅ Блок 1 пройден! 🎉'), 'Блок 1 пройден!');
  assert.equal(sanitizeToastMessage('❌ Ошибка входа'), 'Ошибка входа');
  assert.equal(sanitizeToastMessage('5 без единой ошибки! Превосходно 👑'), '5 без единой ошибки! Превосходно');
  assert.equal(sanitizeToastMessage('2 верно подряд! ⚡'), '2 верно подряд!');

  assert.equal(detectToastTone('Верно!'), 'success');
  assert.equal(detectToastTone('Блок 1 пройден! Переход к Блоку 2'), 'success');
  assert.equal(detectToastTone('Настройки сохранены'), 'success');
  assert.equal(detectToastTone('5 без единой ошибки! Превосходно'), 'success');
  assert.equal(detectToastTone('3 в ряд! Отличная концентрация'), 'success');
  assert.equal(detectToastTone('4 подряд! В состоянии потока'), 'success');
  assert.equal(detectToastTone('Ошибка загрузки курсов'), 'error');
  assert.equal(detectToastTone('Тест не засчитан: допущено 3 ошибки'), 'error');
  assert.equal(detectToastTone('Неверный код или срок истёк'), 'error');
  assert.equal(detectToastTone('PDF доступен при подключении к серверу'), 'warn');
  assert.equal(detectToastTone('Код сформирован'), 'info');

  const combo5 = resolveToastPresentation('5 без единой ошибки! Превосходно 👑');
  assert.equal(combo5.message, '5 без единой ошибки! Превосходно');
  assert.equal(combo5.tone, 'success');
  assert.equal(combo5.icon, 'crown');
  assert.equal(combo5.iconColor, 'amber');

  const combo4 = resolveToastPresentation(getComboCheerMessage(4)!);
  assert.equal(combo4.tone, 'success');
  assert.equal(combo4.icon, 'rocket');
  assert.equal(combo4.iconColor, 'cyan');

  const combo3 = resolveToastPresentation(getComboCheerMessage(3)!);
  assert.equal(combo3.tone, 'success');
  assert.equal(combo3.icon, 'flame');

  const combo2 = resolveToastPresentation(getComboCheerMessage(2)!);
  assert.equal(combo2.tone, 'success');
  assert.equal(combo2.icon, 'zap');

  assert.equal(resolveToastPresentation('Добавлено в конспект: «Предел»').icon, 'star');
  assert.equal(resolveToastPresentation('Сначала сдайте итоговый тест предыдущего раздела').icon, 'lock');
  assert.equal(resolveToastPresentation('Формируем PDF...').icon, 'download');
  assert.equal(resolveToastPresentation('Блок 1 пройден! Переход к Блоку 2').icon, 'award');
});

test('computeBlockDotColor assigns gray, green, amber (>=50%), and red (<50%) accurately', () => {
  assert.equal(computeBlockDotColor({ totalQuestions: 0, answeredCount: 0, correctCount: 0 }), 'gray');
  assert.equal(computeBlockDotColor({ totalQuestions: 0, answeredCount: 0, correctCount: 0, isStudied: true }), 'green');
  assert.equal(computeBlockDotColor({ totalQuestions: 3, answeredCount: 0, correctCount: 0 }), 'gray');
  assert.equal(computeBlockDotColor({ totalQuestions: 3, answeredCount: 3, correctCount: 3 }), 'green');
  assert.equal(computeBlockDotColor({ totalQuestions: 3, answeredCount: 3, correctCount: 2 }), 'amber');
  assert.equal(computeBlockDotColor({ totalQuestions: 2, answeredCount: 2, correctCount: 1 }), 'amber');
  assert.equal(computeBlockDotColor({ totalQuestions: 3, answeredCount: 3, correctCount: 1 }), 'red');
  assert.equal(computeBlockDotColor({ totalQuestions: 2, answeredCount: 2, correctCount: 0 }), 'red');
  assert.equal(computeBlockDotColor({ totalQuestions: 3, answeredCount: 1, correctCount: 1 }), 'amber');
  assert.equal(computeBlockDotColor({ totalQuestions: 3, answeredCount: 1, correctCount: 0 }), 'red');
});

test('strict mode block unlocking requires >=50% (amber/green) or studied empty block', () => {
  assert.equal(isBlockPassed({ totalQuestions: 0, answeredCount: 0, correctCount: 0, isStudied: false }), false);
  assert.equal(isBlockPassed({ totalQuestions: 0, answeredCount: 0, correctCount: 0, isStudied: true }), true);
  assert.equal(isBlockPassed({ totalQuestions: 2, answeredCount: 2, correctCount: 1 }), true);
  assert.equal(isBlockPassed({ totalQuestions: 2, answeredCount: 2, correctCount: 0 }), false);

  const blocks = [
    { id: 1, questions: [{ id: 11 }, { id: 12 }] },
    { id: 2, questions: [] },
    { id: 3, questions: [{ id: 31 }] },
  ];
  assert.deepEqual(
    computeBlockUnlockedList(blocks, true, {
      answeredIds: new Set([11, 12]),
      correctIds: new Set([11]), // 1/2 = 50% -> amber -> unlocks Block 2
      studiedBlockIds: new Set(),
    }),
    [true, true, false]
  );
  assert.deepEqual(
    computeBlockUnlockedList(blocks, true, {
      answeredIds: new Set([11, 12]),
      correctIds: new Set(), // 0/2 = red -> blocks Block 2
      studiedBlockIds: new Set(),
    }),
    [true, false, false]
  );
  assert.deepEqual(
    computeBlockUnlockedList(blocks, true, {
      answeredIds: new Set([11, 12]),
      correctIds: new Set([11]),
      studiedBlockIds: new Set([2]), // empty block 2 studied -> unlocks Block 3
    }),
    [true, true, true]
  );
  assert.deepEqual(
    computeBlockUnlockedList(blocks, false, { answeredIds: new Set(), correctIds: new Set() }),
    [true, true, true]
  );
});

test('strict mode unlocks topics, section test, sections, and course test by passed (>=50%) prerequisite tests', () => {
  const topics = [
    { questionCount: 3, testStatus: '🟡' },
    { questionCount: 3, testStatus: '🔴' },
    { questionCount: 3, testStatus: '⚪' },
  ];
  assert.deepEqual(computeTopicUnlockedList(topics, true), [true, true, false]);
  assert.equal(computeSectionTestUnlocked(topics, true), false);
  assert.equal(computeSectionTestUnlocked([topics[0], { questionCount: 3, testStatus: '🟢' }], true), true);

  const sections = [
    { questionCount: 5, testStatus: '🟡' },
    { questionCount: 5, testStatus: '⚪' },
  ];
  assert.deepEqual(computeSectionUnlockedList(sections, true), [true, true]);
  assert.equal(computeCourseTestUnlocked(sections, true), false);
  assert.equal(computeCourseTestUnlocked([sections[0], { questionCount: 5, testStatus: '🟢' }], true), true);
  assert.equal(computeCourseTestUnlocked(sections, false), true);
});

test('strict mode cumulatively locks unfilled empty sections and topics when an earlier section test is not passed', () => {
  // Section 1 has unpassed test, Sections 2..3 are empty skeletons, Section 4 has questions:
  // ALL sections after Section 1 must remain locked!
  const partialCourseSections = [
    { topicCount: 2, questionCount: 10, testStatus: '⚪' },
    { topicCount: 0, questionCount: 0, testStatus: '⚪' },
    { topicCount: 0, questionCount: 0, testStatus: '⚪' },
    { topicCount: 1, questionCount: 5, testStatus: '⚪' },
  ];
  assert.deepEqual(computeSectionUnlockedList(partialCourseSections, true), [true, false, false, false]);
  assert.equal(computeCourseTestUnlocked(partialCourseSections, true), false);

  // Even if Section 1 is passed, unfilled skeleton Section 2 (topicCount: 0) blocks Section 3 and final course test
  const passedFirstThenSkeleton = [
    { topicCount: 2, questionCount: 10, testStatus: '🟢' },
    { topicCount: 0, questionCount: 0, testStatus: '⚪' },
    { topicCount: 1, questionCount: 5, testStatus: '⚪' },
  ];
  assert.deepEqual(computeSectionUnlockedList(passedFirstThenSkeleton, true), [true, true, false]);
  assert.equal(computeCourseTestUnlocked(passedFirstThenSkeleton, true), false);

  // All-empty course/section cannot unlock section/course tests in strict mode
  assert.equal(computeSectionTestUnlocked([], true), false);
  assert.equal(computeSectionTestUnlocked([{ questionCount: 0, blockCount: 0, testStatus: '⚪' }], true), false);
  assert.equal(computeCourseTestUnlocked([{ topicCount: 0, questionCount: 0, testStatus: '⚪' }], true), false);

  // Cumulative lock for topics with an intermediate 0-question topic
  const partialTopics = [
    { questionCount: 3, blockCount: 1, testStatus: '⚪' },
    { questionCount: 0, blockCount: 1, testStatus: '⚪' },
    { questionCount: 3, blockCount: 1, testStatus: '⚪' },
  ];
  assert.deepEqual(computeTopicUnlockedList(partialTopics, true), [true, false, false]);
});

test('computeLearningStatusEmoji returns red below 50% correct or failed test, and green only at 100% with test passed', () => {
  assert.equal(
    computeLearningStatusEmoji({ totalQuestions: 4, answeredCount: 0, correctCount: 0, testStatus: '⚪' }),
    '⚪'
  );
  assert.equal(
    computeLearningStatusEmoji({ totalQuestions: 4, answeredCount: 4, correctCount: 1, testStatus: '⚪' }),
    '🔴'
  );
  assert.equal(
    computeLearningStatusEmoji({ totalQuestions: 4, answeredCount: 4, correctCount: 4, testStatus: '🔴' }),
    '🔴'
  );
  assert.equal(
    computeLearningStatusEmoji({ totalQuestions: 4, answeredCount: 4, correctCount: 2, testStatus: '⚪' }),
    '🟡'
  );
  assert.equal(
    computeLearningStatusEmoji({ totalQuestions: 4, answeredCount: 4, correctCount: 4, testStatus: '🟡' }),
    '🟡'
  );
  assert.equal(
    computeLearningStatusEmoji({ totalQuestions: 4, answeredCount: 4, correctCount: 4, testStatus: '🟢' }),
    '🟢'
  );
});

test('computeCourseCompletionStatus distinguishes passed course (green) from distinction (100%) and checks 50% per section', () => {
  // Passed course test + all section tests >=50% + >=50% solved in EACH section => completed (green), NOT distinction
  const completedNormal = computeCourseCompletionStatus({
    sections: [
      { questionCount: 10, answeredCount: 6, correctCount: 5, testStatus: '🟡' },
      { questionCount: 10, answeredCount: 7, correctCount: 6, testStatus: '🟢' },
    ],
    courseTestStatus: '🟡',
    allTopicsGreen: false,
  });
  assert.deepEqual(completedNormal, { status: '🟢', completed: true, withDistinction: false });

  // One section below 50% solved => NOT completed even if course test passed
  const missingSectionHalf = computeCourseCompletionStatus({
    sections: [
      { questionCount: 10, answeredCount: 10, correctCount: 10, testStatus: '🟢' },
      { questionCount: 10, answeredCount: 4, correctCount: 4, testStatus: '🟡' },
    ],
    courseTestStatus: '🟢',
    allTopicsGreen: false,
  });
  assert.deepEqual(missingSectionHalf, { status: '🟡', completed: false, withDistinction: false });

  // 100% everywhere => completed + distinction
  const distinction = computeCourseCompletionStatus({
    sections: [
      { questionCount: 10, answeredCount: 10, correctCount: 10, testStatus: '🟢' },
    ],
    courseTestStatus: '🟢',
    allTopicsGreen: true,
  });
  assert.deepEqual(distinction, { status: '🟢', completed: true, withDistinction: true });
});

test('selectFollowUpQuestions picks unique follow-ups for SECTION (3 same topic / fallback section) and COURSE (1 topic + 1 other-topic section)', () => {
  const mkQ = (id: number, topicId: number, sectionId: number): QuestionItem => ({
    id,
    blockId: topicId * 10,
    blockTitle: 'Блок 1',
    topicTitle: `Тема ${topicId}`,
    topicId,
    sectionId,
    text: `Q${id}`,
    images: [],
    options: [],
  });
  const pool: QuestionItem[] = [
    mkQ(1, 100, 10),
    mkQ(2, 100, 10),
    mkQ(3, 100, 10),
    mkQ(4, 100, 10),
    mkQ(5, 101, 10),
    mkQ(6, 101, 10),
    mkQ(7, 200, 20),
  ];

  // SECTION: wrong on Q1 (topic 100) -> 3 unique questions from topic 100 (2, 3, 4)
  const secFollowUps = selectFollowUpQuestions({
    testType: 'SECTION',
    pool,
    wrongQuestion: pool[0],
    excludeIds: new Set([1]),
  });
  assert.equal(secFollowUps.length, 3);
  assert.ok(secFollowUps.every((q) => q.topicId === 100 && q.id !== 1));
  assert.equal(new Set(secFollowUps.map((q) => q.id)).size, 3);

  // SECTION shortage fallback: if topic 100 only has Q2 left, fill rest from same section (topic 101)
  const secFallback = selectFollowUpQuestions({
    testType: 'SECTION',
    pool,
    wrongQuestion: pool[0],
    excludeIds: new Set([1, 3, 4]),
  });
  assert.equal(secFallback.length, 3);
  assert.ok(secFallback.some((q) => q.id === 2));
  assert.ok(secFallback.every((q) => q.sectionId === 10 && ![1, 3, 4].includes(q.id)));

  // COURSE: wrong on Q1 (topic 100, section 10) -> 1 from topic 100 + 1 from section 10 different topic (101)
  const courseFollowUps = selectFollowUpQuestions({
    testType: 'COURSE',
    pool,
    wrongQuestion: pool[0],
    excludeIds: new Set([1]),
  });
  assert.equal(courseFollowUps.length, 2);
  assert.equal(courseFollowUps.filter((q) => q.topicId === 100).length, 1);
  assert.equal(courseFollowUps.filter((q) => q.sectionId === 10 && q.topicId !== 100).length, 1);
});

test('filterCoursesByCriteria filters by tab, status, and search query', () => {
  assert.equal(filterCoursesByCriteria(sampleCourses, 'all', 'all', '').length, 3);
  assert.equal(filterCoursesByCriteria(sampleCourses, 'my', 'all', '').length, 2);
  assert.deepEqual(
    filterCoursesByCriteria(sampleCourses, 'all', 'completed', '').map((c) => c.id),
    [2]
  );
  assert.deepEqual(
    filterCoursesByCriteria(sampleCourses, 'all', 'in_progress', '').map((c) => c.id),
    [1]
  );
  assert.deepEqual(
    filterCoursesByCriteria(sampleCourses, 'all', 'not_started', '').map((c) => c.id),
    [3]
  );
  assert.deepEqual(
    filterCoursesByCriteria(sampleCourses, 'all', 'all', 'индексы').map((c) => c.id),
    [2]
  );
});

test('parseMarkdownTable extracts headers, alignments, rows, and nextIndex', () => {
  const lines = [
    '| Команда | Назначение | Порт |',
    '| :--- | :---: | ---: |',
    '| docker ps | Список | 80 |',
    '| docker logs | Логи | 443 |',
    '',
    'Обычный текст',
  ];
  const parsed = parseMarkdownTable(lines, 0);
  assert.ok(parsed);
  assert.deepEqual(parsed.headers, ['Команда', 'Назначение', 'Порт']);
  assert.deepEqual(parsed.alignments, ['left', 'center', 'right']);
  assert.equal(parsed.rows.length, 2);
  assert.deepEqual(parsed.rows[0], ['docker ps', 'Список', '80']);
  assert.equal(parsed.nextIndex, 4);
});

test('extractFencedCodeBlock separates language tag from code', () => {
  const res = extractFencedCodeBlock('```java\nSystem.out.println("ok");\n```');
  assert.equal(res.lang, 'java');
  assert.equal(res.code, 'System.out.println("ok");');

  const noLang = extractFencedCodeBlock('```\necho hi\n```');
  assert.equal(noLang.lang, null);
  assert.equal(noLang.code, 'echo hi');
});

test('calculateUpdatedStreak calculates consecutive days and daily goals accurately', () => {
  const d1 = new Date('2026-12-15T10:00:00Z');
  const d2SameDay = new Date('2026-12-15T14:30:00Z');
  const d3NextDay = new Date('2026-12-16T09:00:00Z');
  const d4SkipDay = new Date('2026-12-18T12:00:00Z');

  // Initial day
  const s1 = calculateUpdatedStreak(null, d1, 10);
  assert.equal(s1.currentStreak, 1);
  assert.equal(s1.todayAnswers, 1);
  assert.equal(s1.lastDate, '2026-12-15');

  // Same day increments todayAnswers
  const s2 = calculateUpdatedStreak(s1, d2SameDay, 10);
  assert.equal(s2.currentStreak, 1);
  assert.equal(s2.todayAnswers, 2);
  assert.equal(s2.lastDate, '2026-12-15');

  // Next consecutive day increments streak and resets todayAnswers to 1
  const s3 = calculateUpdatedStreak(s2, d3NextDay, 10);
  assert.equal(s3.currentStreak, 2);
  assert.equal(s3.todayAnswers, 1);
  assert.equal(s3.lastDate, '2026-12-16');

  // Skipped day resets streak to 1
  const s4 = calculateUpdatedStreak(s3, d4SkipDay, 10);
  assert.equal(s4.currentStreak, 1);
  assert.equal(s4.todayAnswers, 1);
  assert.equal(s4.lastDate, '2026-12-18');
});

test('groupMistakesByTopic aggregates wrong answers by topic and sorts descending by mistakeCount', () => {
  const questions = [
    { id: 1, topicId: 101, topicTitle: 'Пределы', sectionTitle: 'Теория пределов' },
    { id: 2, topicId: 102, topicTitle: 'Производные', sectionTitle: 'Дифференциалы' },
    { id: 3, topicId: 101, topicTitle: 'Пределы', sectionTitle: 'Теория пределов' },
    { id: 4, topicId: 101, topicTitle: 'Пределы', sectionTitle: 'Теория пределов' },
  ];
  const grouped = groupMistakesByTopic(questions);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].topicTitle, 'Пределы');
  assert.equal(grouped[0].mistakeCount, 3);
  assert.deepEqual(grouped[0].questionIds, [1, 3, 4]);
  assert.equal(grouped[1].topicTitle, 'Производные');
  assert.equal(grouped[1].mistakeCount, 1);
});

test('getComboCheerMessage returns emoji-free motivating copy for streaks of 2, 3, 4, 5', () => {
  assert.equal(getComboCheerMessage(2), '2 верно подряд!');
  assert.equal(getComboCheerMessage(3), '3 в ряд! Отличная концентрация');
  assert.equal(getComboCheerMessage(4), '4 подряд! В состоянии потока');
  assert.equal(getComboCheerMessage(5), '5 без единой ошибки! Превосходно');
  assert.equal(getComboCheerMessage(1), null);
});

test('computeNextSrsState schedules intervals 1 -> 3 -> 7 -> 14 -> 30 days and resets on mistake', () => {
  const q: QuestionItem = {
    id: 777,
    blockId: 10,
    blockTitle: 'Блок 1',
    topicTitle: 'Пределы',
    text: 'Вопрос',
    images: [],
    options: [],
  };
  const t0 = 1_700_000_000_000;
  const day = 86_400_000;

  // Mistake schedules immediately with 0 days and 1 lapse
  const afterWrong = computeNextSrsState(null, q, false, t0);
  assert.equal(afterWrong.intervalDays, 0);
  assert.equal(afterWrong.repetitions, 0);
  assert.equal(afterWrong.lapses, 1);
  assert.equal(afterWrong.nextReviewAt, t0);
  assert.deepEqual(formatSrsIntervalLabel(afterWrong, t0), { label: 'Повторить сейчас', due: true });

  // 1st correct -> 1 day
  const r1 = computeNextSrsState(afterWrong, q, true, t0);
  assert.equal(r1.intervalDays, 1);
  assert.equal(r1.repetitions, 1);
  assert.equal(r1.nextReviewAt, t0 + 1 * day);
  assert.deepEqual(formatSrsIntervalLabel(r1, t0), { label: 'Повтор через 1 дн.', due: false });

  // 2nd correct -> 3 days
  const r2 = computeNextSrsState(r1, q, true, t0 + 1 * day);
  assert.equal(r2.intervalDays, 3);
  assert.equal(r2.repetitions, 2);

  // 3rd correct -> 7 days
  const r3 = computeNextSrsState(r2, q, true, t0 + 4 * day);
  assert.equal(r3.intervalDays, 7);

  // 4th correct -> 14 days
  const r4 = computeNextSrsState(r3, q, true, t0 + 11 * day);
  assert.equal(r4.intervalDays, 14);

  // Wrong resets repetitions back to 0 and increments lapses
  const relapsed = computeNextSrsState(r4, q, false, t0 + 25 * day);
  assert.equal(relapsed.repetitions, 0);
  assert.equal(relapsed.intervalDays, 0);
  assert.equal(relapsed.lapses, 2);
});

test('buildCourseSkillTree computes locked/available/mastered states across sections and topics', () => {
  const course = {
    id: 1,
    title: 'Математика',
    description: '',
    status: '🟡',
    testStatus: '⚪',
    lastAccessed: '',
    sections: [
      {
        id: 10,
        courseId: 1,
        title: 'Раздел 1',
        description: '',
        orderIndex: 0,
        topicCount: 2,
        questionCount: 4,
        status: '🟡',
        testStatus: '⚪',
        lastAccessed: '',
      },
      {
        id: 11,
        courseId: 1,
        title: 'Раздел 2',
        description: '',
        orderIndex: 1,
        topicCount: 1,
        questionCount: 2,
        status: '⚪',
        testStatus: '⚪',
        lastAccessed: '',
      },
    ],
  };

  const sectionsById = {
    10: {
      id: 10,
      courseId: 1,
      courseTitle: 'Математика',
      title: 'Раздел 1',
      description: '',
      status: '🟡',
      testStatus: '⚪',
      lastAccessed: '',
      topics: [
        { id: 100, sectionId: 10, title: 'Тема 1', description: '', orderIndex: 0, blockCount: 1, questionCount: 2, status: '🟢', testStatus: '🟢' },
        { id: 101, sectionId: 10, title: 'Тема 2', description: '', orderIndex: 1, blockCount: 1, questionCount: 2, status: '⚪', testStatus: '⚪' },
      ],
    },
    11: {
      id: 11,
      courseId: 1,
      courseTitle: 'Математика',
      title: 'Раздел 2',
      description: '',
      status: '⚪',
      testStatus: '⚪',
      lastAccessed: '',
      topics: [
        { id: 102, sectionId: 11, title: 'Тема 3', description: '', orderIndex: 0, blockCount: 1, questionCount: 2, status: '⚪', testStatus: '⚪' },
      ],
    },
  };

  const tree = buildCourseSkillTree(course, sectionsById, true);
  assert.equal(tree.totalTopics, 3);
  assert.equal(tree.completedTopics, 1);
  assert.equal(tree.courseTestUnlocked, false);
  assert.equal(tree.sections[0].unlocked, true);
  assert.equal(tree.sections[0].topics[0].state, 'mastered');
  assert.equal(tree.sections[0].topics[1].state, 'available');
  assert.equal(tree.sections[0].sectionTestUnlocked, false);
  assert.equal(tree.sections[1].unlocked, false);
  assert.equal(tree.sections[1].topics[0].state, 'locked');
  assert.ok(tree.sections[1].topics[0].prerequisiteLabel?.includes('Раздел 1'));
});

test('searchCourseMaterials matches topics, block theory, and question text with unlocked state', () => {
  const topics = [
    {
      id: 100,
      sectionId: 10,
      sectionTitle: 'Пределы',
      courseId: 1,
      courseTitle: 'Матан',
      title: '1.1 Предел последовательности',
      description: 'Определение Коши',
      status: '🟡',
      testStatus: '⚪',
      blocks: [
        {
          id: 1001,
          orderIndex: 0,
          textContent: 'Теорема Вейерштрасса о монотонной ограниченной последовательности.',
          images: [],
          questions: [
            {
              id: 5001,
              blockId: 1001,
              blockTitle: 'Блок 1',
              topicTitle: '1.1 Предел последовательности',
              text: 'Что гарантирует теорема Вейерштрасса?',
              images: [],
              options: [{ id: 1, text: 'Сходимость к пределу', orderIndex: 0 }],
            },
          ],
        },
      ],
    },
  ];
  const hits = searchCourseMaterials(topics, 'вейерштрасс', new Set([100]));
  assert.equal(hits.length, 2);
  assert.equal(hits[0].kind, 'block');
  assert.equal(hits[1].kind, 'question');
  assert.equal(hits[0].unlocked, true);
});

test('applyTwinQuestionsToTest replaces ~50% with twins and resolvePrototypeQuestion maps mistakes back', () => {
  const originals: QuestionItem[] = [
    {
      id: 1,
      blockId: 10,
      blockTitle: 'Б1',
      topicTitle: 'Т1',
      text: 'Оригинал 1',
      images: [],
      options: [{ id: 11, text: 'Да', orderIndex: 0 }],
    },
    {
      id: 2,
      blockId: 10,
      blockTitle: 'Б1',
      topicTitle: 'Т1',
      text: 'Оригинал 2',
      images: [],
      options: [{ id: 21, text: 'Нет', orderIndex: 0 }],
    },
  ];
  const twins = {
    1: {
      id: 9001,
      prototypeQuestionId: 1,
      text: 'Двойник 1',
      options: [{ id: 911, text: 'Верно (перефразировано)', orderIndex: 0 }],
    },
    2: {
      id: 9002,
      prototypeQuestionId: 2,
      text: 'Двойник 2',
      options: [{ id: 921, text: 'Неверно (перефразировано)', orderIndex: 0 }],
    },
  };
  const applied = applyTwinQuestionsToTest(originals, twins, { ratio: 0.5, seed: 0 });
  assert.equal(applied.twinCount, 1);
  assert.equal(applied.questions[0].id, 9001);
  assert.equal(applied.questions[0].prototypeQuestionId, 1);
  assert.equal(applied.questions[1].id, 2);

  const protoMap = { 1: originals[0], 2: originals[1] };
  const resolved = resolvePrototypeQuestion(applied.questions[0], protoMap);
  assert.equal(resolved.id, 1);
  assert.equal(resolved.text, 'Оригинал 1');
});

test('validateBugReportDescription trims input and enforces min/max bounds', () => {
  assert.equal(validateBugReportDescription('   ').valid, false);
  assert.equal(validateBugReportDescription('ош  ').valid, false);
  const ok = validateBugReportDescription('  Опечатка в формуле второго варианта  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.trimmed, 'Опечатка в формуле второго варианта');
  const tooLong = validateBugReportDescription('а'.repeat(2001));
  assert.equal(tooLong.valid, false);
});

test('filterBugReports filters by status and search text and orders OPEN before RESOLVED', () => {
  const reports: BugReportItem[] = [
    {
      id: 1,
      questionId: 10,
      questionText: 'Что такое предел?',
      twinVariant: false,
      courseId: 1,
      courseTitle: 'Математический анализ',
      sectionTitle: 'Пределы',
      topicTitle: 'Последовательности',
      blockIndex: 0,
      blockTitle: 'Блок 1',
      reporterUserId: -2,
      reporterName: 'Алиса',
      description: 'Уточнить обозначение эпсилон',
      status: 'RESOLVED',
      createdAt: '2026-12-17T12:00:00Z',
      resolvedAt: '2026-12-17T13:00:00Z',
    },
    {
      id: 2,
      questionId: 11,
      questionText: 'Производная синуса равна?',
      twinVariant: true,
      prototypeQuestionId: 9,
      courseId: 1,
      courseTitle: 'Математический анализ',
      sectionTitle: 'Производные',
      topicTitle: 'Таблица производных',
      blockIndex: 1,
      blockTitle: 'Блок 2',
      reporterUserId: -3,
      reporterName: 'Борис',
      description: 'В двойнике перепутан знак',
      status: 'OPEN',
      createdAt: '2026-12-16T10:00:00Z',
    },
  ];

  const all = filterBugReports(reports, 'ALL', '');
  assert.deepEqual(all.map((r) => r.id), [2, 1]);
  assert.deepEqual(filterBugReports(reports, 'OPEN', '').map((r) => r.id), [2]);
  assert.deepEqual(filterBugReports(reports, 'ALL', 'борис').map((r) => r.id), [2]);
  assert.deepEqual(filterBugReports(reports, 'RESOLVED', 'эпсилон').map((r) => r.id), [1]);
});

test('resolveToastPresentation styles bug report notifications as green success with bug neon icon', () => {
  const sent = resolveToastPresentation('Багрепорт отправлен администратору');
  assert.equal(sent.tone, 'success');
  assert.equal(sent.icon, 'bug');
  assert.equal(sent.iconColor, 'green');

  const exported = resolveToastPresentation('Багрепорты выгружены в bug-reports-open-2026-12-17.txt');
  assert.equal(exported.tone, 'success');
  assert.equal(exported.icon, 'bug');
  assert.equal(exported.iconColor, 'green');
});

test('buildBugReportsExportFilename and formatBugReportsToTxt generate clean readable .txt output', () => {
  const now = new Date('2026-12-17T10:30:00Z');
  assert.equal(buildBugReportsExportFilename('OPEN', now), 'bug-reports-open-2026-12-17.txt');
  assert.equal(buildBugReportsExportFilename('RESOLVED', now), 'bug-reports-resolved-2026-12-17.txt');
  assert.equal(buildBugReportsExportFilename('ALL', now), 'bug-reports-all-2026-12-17.txt');

  const sample: BugReportItem[] = [
    {
      id: 901,
      questionId: 5002,
      questionText: 'Чему равна производная e^x?',
      twinVariant: true,
      prototypeQuestionId: 5001,
      courseId: 1,
      courseTitle: 'Математический анализ',
      sectionTitle: '2. Производные',
      topicTitle: '2.1 Таблица производных',
      blockIndex: 0,
      blockTitle: 'Блок 1',
      reporterUserId: -2,
      reporterName: 'Алиса',
      description: 'В варианте Б лишний минус',
      status: 'OPEN',
      adminComment: 'Взято в работу',
      createdAt: '2026-12-17T09:15:00Z',
    },
  ];

  const txt = formatBugReportsToTxt(sample, {
    statusFilter: 'OPEN',
    searchQuery: 'минус',
    generatedAt: now,
  });
  assert.ok(txt.includes('БАГРЕПОРТЫ ПО ВОПРОСАМ УЧЕБНОГО ПОРТАЛА'));
  assert.ok(txt.includes('Фильтр: Открытые'));
  assert.ok(txt.includes('Поисковый запрос: минус'));
  assert.ok(txt.includes('Всего в выгрузке: 1 (Открытые: 1, Решённые: 0)'));
  assert.ok(txt.includes('[1] Багрепорт #901 | Статус: Открыт'));
  assert.ok(txt.includes('Вопрос #5002 [Вариант-двойник, осн. #5001]'));
  assert.ok(txt.includes('Автор: Алиса (ID: -2)'));
  assert.ok(txt.includes('В варианте Б лишний минус'));
  assert.ok(txt.includes('Комментарий администратора:\nВзято в работу'));

  const emptyTxt = formatBugReportsToTxt([], { statusFilter: 'RESOLVED', generatedAt: now });
  assert.ok(emptyTxt.includes('Фильтр: Решённые'));
  assert.ok(emptyTxt.includes('По заданным фильтрам багрепорты не найдены.'));
});

test('clampTestQuestionsPerBlock enforces 1..20 bounds and defaults to 2 on missing/invalid inputs', () => {
  assert.equal(clampTestQuestionsPerBlock(undefined), 2);
  assert.equal(clampTestQuestionsPerBlock(null), 2);
  assert.equal(clampTestQuestionsPerBlock(Number.NaN), 2);
  assert.equal(clampTestQuestionsPerBlock(0), 1);
  assert.equal(clampTestQuestionsPerBlock(-5), 1);
  assert.equal(clampTestQuestionsPerBlock(1), 1);
  assert.equal(clampTestQuestionsPerBlock(4), 4);
  assert.equal(clampTestQuestionsPerBlock(3.6), 4);
  assert.equal(clampTestQuestionsPerBlock(20), 20);
  assert.equal(clampTestQuestionsPerBlock(99), 20);
});

test('filterAdminNotifications filters by category, unread status, and search query', () => {
  const sample: AdminNotificationItem[] = [
    {
      id: 1,
      type: 'STARTUP',
      severity: 'success',
      title: '🟢 Сервер запущен',
      message: 'Telegram активен',
      lines: ['Режим ТО: ВКЛЮЧЁН'],
      read: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 2,
      type: 'BACKUP',
      severity: 'success',
      title: '💾 Бэкап завершён',
      message: 'backup_2026.dump',
      read: true,
      createdAt: new Date().toISOString(),
    },
    {
      id: 3,
      type: 'BUG_REPORT',
      severity: 'warning',
      title: '🐞 Багрепорт #12',
      message: 'Опечатка в вопросе',
      read: false,
      createdAt: new Date().toISOString(),
    },
  ];

  assert.equal(filterAdminNotifications(sample, 'ALL', '').length, 3);
  assert.deepEqual(filterAdminNotifications(sample, 'UNREAD', '').map((n) => n.id), [1, 3]);
  assert.deepEqual(filterAdminNotifications(sample, 'SERVER', '').map((n) => n.id), [1]);
  assert.deepEqual(filterAdminNotifications(sample, 'STORAGE', '').map((n) => n.id), [2]);
  assert.deepEqual(filterAdminNotifications(sample, 'REPORTS', '').map((n) => n.id), [3]);
  assert.deepEqual(filterAdminNotifications(sample, 'ALL', 'включён').map((n) => n.id), [1]);
  assert.deepEqual(filterAdminNotifications(sample, 'UNREAD', 'опечатка').map((n) => n.id), [3]);
});

test('getNotificationBadge and formatNotificationRelativeTime produce readable outputs', () => {
  assert.equal(getNotificationBadge('MAINTENANCE').label, 'РЕЖИМ ТО');
  assert.equal(getNotificationBadge('SHUTDOWN').color, 'red');
  assert.equal(getNotificationBadge('LOG_ARCHIVE').icon, 'file-text');

  assert.equal(formatNotificationRelativeTime(new Date(Date.now() - 10_000).toISOString()), 'только что');
  assert.equal(formatNotificationRelativeTime(new Date(Date.now() - 5 * 60_000).toISOString()), '5 мин. назад');
  assert.equal(formatNotificationRelativeTime(new Date(Date.now() - 2 * 3_600_000).toISOString()), '2 ч. назад');
  assert.equal(formatNotificationRelativeTime(new Date(Date.now() - 3 * 86_400_000).toISOString()), '3 дн. назад');
});

test('stripNotificationEmojis and parseNotificationLine remove emojis and map status lines to neon icons', () => {
  assert.equal(
    stripNotificationEmojis('🟢 Сервер Learn-By-Tests (LBT) успешно запущен'),
    'Сервер Learn-By-Tests (LBT) успешно запущен'
  );
  assert.equal(
    stripNotificationEmojis('📊 Сводка активности за последний час'),
    'Сводка активности за последний час'
  );
  assert.equal(stripNotificationEmojis('🔧 Режим обслуживания (ТО) ВКЛЮЧЁН'), 'Режим обслуживания (ТО) ВКЛЮЧЁН');
  assert.equal(stripNotificationEmojis('💾 Плановое резервное копирование'), 'Плановое резервное копирование');
  assert.equal(stripNotificationEmojis('🐞 Получен новый багрепорт #901'), 'Получен новый багрепорт #901');
  assert.equal(stripNotificationEmojis('📋 Архивация логов сервера'), 'Архивация логов сервера');

  assert.deepEqual(parseNotificationLine('• Яндекс.Диск: ✅ выгружен (server_logs)'), {
    text: 'Яндекс.Диск: выгружен (server_logs)',
    bullet: true,
    icon: 'check-circle',
    iconColor: 'green',
  });
  assert.deepEqual(parseNotificationLine('• Google Drive: ❌ ошибка загрузки'), {
    text: 'Google Drive: ошибка загрузки',
    bullet: true,
    icon: 'x',
    iconColor: 'red',
  });
  assert.deepEqual(parseNotificationLine('⚠️ Режим ТО включён'), {
    text: 'Режим ТО включён',
    bullet: false,
    icon: 'alert',
    iconColor: 'amber',
  });
  assert.deepEqual(parseNotificationLine('• Время запуска: 18.12.2026 12:28:44 МСК'), {
    text: 'Время запуска: 18.12.2026 12:28:44 МСК',
    bullet: true,
  });
});


