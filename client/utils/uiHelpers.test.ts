import test from 'node:test';
import assert from 'node:assert/strict';
import type { CourseSummary } from '../types';
import {
  detectToastTone,
  extractFencedCodeBlock,
  filterCoursesByCriteria,
  parseMarkdownTable,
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

test('detectToastTone classifies success, error, warn, and info messages', () => {
  assert.equal(detectToastTone('✓ Верно!'), 'success');
  assert.equal(detectToastTone('Настройки сохранены'), 'success');
  assert.equal(detectToastTone('Ошибка загрузки курсов'), 'error');
  assert.equal(detectToastTone('Неверный код или срок истёк'), 'error');
  assert.equal(detectToastTone('PDF доступен при подключении к серверу'), 'warn');
  assert.equal(detectToastTone('Код сформирован'), 'info');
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
