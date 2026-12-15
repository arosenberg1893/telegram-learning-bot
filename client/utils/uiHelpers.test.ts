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
} from './uiHelpers';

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

test('sanitizeToastMessage and detectToastTone strip redundant icons and classify messages', () => {
  assert.equal(sanitizeToastMessage('✓ Верно!'), 'Верно!');
  assert.equal(sanitizeToastMessage('✅ Блок 1 пройден!'), 'Блок 1 пройден!');
  assert.equal(sanitizeToastMessage('❌ Ошибка входа'), 'Ошибка входа');
  assert.equal(detectToastTone('Верно!'), 'success');
  assert.equal(detectToastTone('Блок 1 пройден! Переход к Блоку 2'), 'success');
  assert.equal(detectToastTone('Настройки сохранены'), 'success');
  assert.equal(detectToastTone('Ошибка загрузки курсов'), 'error');
  assert.equal(detectToastTone('Неверный код или срок истёк'), 'error');
  assert.equal(detectToastTone('PDF доступен при подключении к серверу'), 'warn');
  assert.equal(detectToastTone('Код сформирован'), 'info');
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
