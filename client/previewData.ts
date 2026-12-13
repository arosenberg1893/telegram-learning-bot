import type {
  AdminCourseNode,
  AdminOverview,
  BackupEntry,
  CourseDetail,
  CourseSummary,
  QuestionItem,
  ResumeStudyInfo,
  SectionDetail,
  StatsData,
  TopicStudy,
  UserSettingsData,
} from './types';

export const PREVIEW_COURSES: CourseSummary[] = [
  {
    id: 1,
    title: 'Математический анализ',
    description: 'Пределы, производные, интегралы и числовые ряды с проверочными заданиями.',
    sectionCount: 2,
    questionCount: 4,
    answeredCount: 2,
    status: '🟡',
    testStatus: '🟡',
    lastAccessed: '12 мин назад',
  },
  {
    id: 2,
    title: 'Алгоритмы и структуры данных',
    description: 'Сложность алгоритмов, графы, деревья поиска и динамическое программирование.',
    sectionCount: 1,
    questionCount: 2,
    answeredCount: 2,
    status: '🟢',
    testStatus: '🟢',
    lastAccessed: 'вчера',
  },
];

export const PREVIEW_COURSE_DETAILS: Record<number, CourseDetail> = {
  1: {
    id: 1,
    title: 'Математический анализ',
    description: 'Пределы, производные, интегралы и числовые ряды с проверочными заданиями.',
    questionCount: 4,
    answeredCount: 2,
    status: '🟡',
    testStatus: '🟡',
    lastAccessed: '12 мин назад',
    sections: [
      {
        id: 10,
        courseId: 1,
        title: '1. Теория пределов',
        description: 'Числовые последовательности, предел функции и первый замечательный предел.',
        orderIndex: 0,
        topicCount: 2,
        questionCount: 3,
        answeredCount: 2,
        status: '🟡',
        testStatus: '🟡',
        lastAccessed: '11.12.2026 21:20',
      },
      {
        id: 11,
        courseId: 1,
        title: '2. Дифференциальное исчисление',
        description: 'Производная, правила дифференцирования и формула Тейлора.',
        orderIndex: 1,
        topicCount: 1,
        questionCount: 1,
        answeredCount: 0,
        status: '⚪',
        testStatus: '⚪',
        lastAccessed: '',
      },
    ],
  },
  2: {
    id: 2,
    title: 'Алгоритмы и структуры данных',
    description: 'Сложность алгоритмов, графы, деревья поиска и динамическое программирование.',
    questionCount: 2,
    answeredCount: 2,
    status: '🟢',
    testStatus: '🟢',
    lastAccessed: 'вчера',
    sections: [
      {
        id: 20,
        courseId: 2,
        title: '1. Асимптотика и базовые структуры',
        description: 'O-нотация, массивы, стеки, очереди и хэш-таблицы.',
        orderIndex: 0,
        topicCount: 1,
        questionCount: 2,
        answeredCount: 2,
        status: '🟢',
        testStatus: '🟢',
        lastAccessed: '10.12.2026 19:40',
      },
    ],
  },
};

export const PREVIEW_SECTIONS: Record<number, SectionDetail> = {
  10: {
    id: 10,
    courseId: 1,
    courseTitle: 'Математический анализ',
    title: '1. Теория пределов',
    description: 'Числовые последовательности, предел функции и первый замечательный предел.',
    questionCount: 3,
    answeredCount: 2,
    status: '🟡',
    testStatus: '🟡',
    lastAccessed: '11.12.2026 21:20',
    topics: [
      {
        id: 100,
        sectionId: 10,
        title: '1.1 Предел последовательности',
        description: 'Определение Коши, единственность предела и сходимость монотонных последовательностей.',
        orderIndex: 0,
        blockCount: 2,
        questionCount: 2,
        answeredCount: 2,
        status: '🟢',
        testStatus: '🟢',
      },
      {
        id: 101,
        sectionId: 10,
        title: '1.2 Замечательные пределы',
        description: 'Раскрытие неопределённостей вида 0/0 и 1^∞.',
        orderIndex: 1,
        blockCount: 1,
        questionCount: 1,
        answeredCount: 0,
        status: '🟡',
        testStatus: '⚪',
      },
    ],
  },
  11: {
    id: 11,
    courseId: 1,
    courseTitle: 'Математический анализ',
    title: '2. Дифференциальное исчисление',
    description: 'Производная, правила дифференцирования и формула Тейлора.',
    questionCount: 1,
    answeredCount: 0,
    status: '⚪',
    testStatus: '⚪',
    lastAccessed: '',
    topics: [
      {
        id: 102,
        sectionId: 11,
        title: '2.1 Понятие производной',
        description: 'Геометрический и физический смысл производной.',
        orderIndex: 0,
        blockCount: 1,
        questionCount: 1,
        answeredCount: 0,
        status: '⚪',
        testStatus: '⚪',
      },
    ],
  },
  20: {
    id: 20,
    courseId: 2,
    courseTitle: 'Алгоритмы и структуры данных',
    title: '1. Асимптотика и базовые структуры',
    description: 'O-нотация, массивы, стеки, очереди и хэш-таблицы.',
    questionCount: 2,
    answeredCount: 2,
    status: '🟢',
    testStatus: '🟢',
    lastAccessed: '10.12.2026 19:40',
    topics: [
      {
        id: 200,
        sectionId: 20,
        title: '1.1 Оценка сложности O(n)',
        description: 'Верхняя, нижняя и точная асимптотические оценки.',
        orderIndex: 0,
        blockCount: 1,
        questionCount: 2,
        answeredCount: 2,
        status: '🟢',
        testStatus: '🟢',
      },
    ],
  },
};

export const PREVIEW_TOPICS: Record<number, TopicStudy> = {
  100: {
    id: 100,
    sectionId: 10,
    sectionTitle: '1. Теория пределов',
    courseId: 1,
    courseTitle: 'Математический анализ',
    title: '1.1 Предел последовательности',
    description: 'Определение Коши, единственность предела и сходимость монотонных последовательностей.',
    questionCount: 2,
    answeredCount: 2,
    answeredQuestionIds: [5001, 5002],
    status: '🟢',
    testStatus: '🟢',
    blocks: [
      {
        id: 1001,
        orderIndex: 0,
        textContent:
          'Число A называется пределом числовой последовательности xₙ при n → ∞, если для любого ε > 0 существует такой номер N(ε), что для всех n > N выполняется неравенство |xₙ − A| < ε.',
        images: [],
        questions: [
          {
            id: 5001,
            blockId: 1001,
            blockTitle: 'Блок 1',
            topicTitle: '1.1 Предел последовательности',
            text: 'Сколько пределов может иметь сходящаяся числовая последовательность?',
            images: [],
            options: [
              { id: 1, text: 'Только один', orderIndex: 0 },
              { id: 2, text: 'Два, если она осциллирует', orderIndex: 1 },
              { id: 3, text: 'Бесконечно много', orderIndex: 2 },
            ],
          },
        ],
      },
      {
        id: 1002,
        orderIndex: 1,
        textContent:
          'Теорема Вейерштрасса: всякая монотонная и ограниченная последовательность имеет конечный предел. Если последовательность возрастает и ограничена сверху, её предел равен точной верхней грани.',
        images: [],
        questions: [
          {
            id: 5002,
            blockId: 1002,
            blockTitle: 'Блок 2',
            topicTitle: '1.1 Предел последовательности',
            text: 'Какое условие гарантирует сходимость возрастающей последовательности?',
            images: [],
            options: [
              { id: 4, text: 'Ограниченность сверху', orderIndex: 0 },
              { id: 5, text: 'Положительность всех членов', orderIndex: 1 },
              { id: 6, text: 'Периодичность', orderIndex: 2 },
            ],
          },
        ],
      },
    ],
  },
  101: {
    id: 101,
    sectionId: 10,
    sectionTitle: '1. Теория пределов',
    courseId: 1,
    courseTitle: 'Математический анализ',
    title: '1.2 Замечательные пределы',
    description: 'Раскрытие неопределённостей вида 0/0 и 1^∞.',
    questionCount: 1,
    answeredCount: 0,
    answeredQuestionIds: [],
    status: '🟡',
    testStatus: '⚪',
    blocks: [
      {
        id: 1003,
        orderIndex: 0,
        textContent:
          'Первый замечательный предел: lim (sin x / x) = 1 при x → 0. Второй замечательный предел: lim (1 + 1/x)^x = e при x → ∞.',
        images: [],
        questions: [
          {
            id: 5003,
            blockId: 1003,
            blockTitle: 'Блок 1',
            topicTitle: '1.2 Замечательные пределы',
            topicId: 101,
            blockIndex: 0,
            courseTitle: 'Математический анализ',
            text: 'Чему равен предел lim (1 + 1/n)^n при n → ∞?',
            images: [],
            options: [
              { id: 7, text: 'Числу Эйлера e ≈ 2.71828', orderIndex: 0 },
              { id: 8, text: 'Единице', orderIndex: 1 },
              { id: 9, text: 'Числу π', orderIndex: 2 },
            ],
          },
        ],
      },
    ],
  },
  102: {
    id: 102,
    sectionId: 11,
    sectionTitle: '2. Дифференциальное исчисление',
    courseId: 1,
    courseTitle: 'Математический анализ',
    title: '2.1 Понятие производной',
    description: 'Геометрический и физический смысл производной.',
    questionCount: 1,
    answeredCount: 0,
    answeredQuestionIds: [],
    status: '⚪',
    testStatus: '⚪',
    blocks: [
      {
        id: 1004,
        orderIndex: 0,
        textContent:
          'Производная функции f(x) в точке x₀ — это предел отношения приращения функции Δf к приращению аргумента Δx при Δx → 0. Геометрически равна угловому коэффициенту касательной.',
        images: [],
        questions: [
          {
            id: 5004,
            blockId: 1004,
            blockTitle: 'Блок 1',
            topicTitle: '2.1 Понятие производной',
            text: 'Чему геометрически равна производная функции в точке x₀?',
            images: [],
            options: [
              { id: 10, text: 'Тангенсу угла наклона касательной', orderIndex: 0 },
              { id: 11, text: 'Площади под графиком', orderIndex: 1 },
              { id: 12, text: 'Длине дуги кривой', orderIndex: 2 },
            ],
          },
        ],
      },
    ],
  },
  200: {
    id: 200,
    sectionId: 20,
    sectionTitle: '1. Асимптотика и базовые структуры',
    courseId: 2,
    courseTitle: 'Алгоритмы и структуры данных',
    title: '1.1 Оценка сложности O(n)',
    description: 'Верхняя, нижняя и точная асимптотические оценки.',
    questionCount: 1,
    answeredCount: 1,
    answeredQuestionIds: [5005],
    status: '🟢',
    testStatus: '🟢',
    blocks: [
      {
        id: 2001,
        orderIndex: 0,
        textContent:
          'Двоичный поиск на отсортированном массиве делит область поиска пополам на каждом шаге и работает за время O(log n).',
        images: [],
        questions: [
          {
            id: 5005,
            blockId: 2001,
            blockTitle: 'Блок 1',
            topicTitle: '1.1 Оценка сложности O(n)',
            text: 'Какова временная сложность бинарного поиска в отсортированном массиве?',
            images: [],
            options: [
              { id: 13, text: 'O(log n)', orderIndex: 0 },
              { id: 14, text: 'O(n)', orderIndex: 1 },
              { id: 15, text: 'O(n log n)', orderIndex: 2 },
            ],
          },
        ],
      },
    ],
  },
};

export const PREVIEW_ANSWERS: Record<number, { correctOptionId: number; explanation: string }> = {
  5001: { correctOptionId: 1, explanation: 'По теореме о единственности предела сходящаяся последовательность имеет ровно один предел.' },
  5002: { correctOptionId: 4, explanation: 'По теореме Вейерштрасса монотонная возрастающая последовательность сходится тогда и только тогда, когда ограничена сверху.' },
  5003: { correctOptionId: 7, explanation: 'Это определение второго замечательного предела, равного основанию натурального логарифма e.' },
  5004: { correctOptionId: 10, explanation: 'f\'(x₀) = tg(α), где α — угол между касательной к графику в точке x₀ и положительным направлением оси OX.' },
  5005: { correctOptionId: 13, explanation: 'На каждом шаге диапазон поиска уменьшается вдвое, поэтому число шагов не превышает log₂(n).' },
};

export const PREVIEW_MISTAKES: QuestionItem[] = [
  PREVIEW_TOPICS[101].blocks[0].questions[0],
];

export const PREVIEW_STATS: StatsData = {
  totalStartedCourses: 2,
  completedCourses: 1,
  hardestCourse: 'Математический анализ (25% ошибок)',
  totalStudySeconds: 4380,
  mistakeCount: 1,
  courses: [
    { courseId: 1, title: 'Математический анализ', percent: 67, answered: 2, total: 3, status: '🟡', testStatus: '🟡' },
    { courseId: 2, title: 'Алгоритмы и структуры данных', percent: 100, answered: 2, total: 2, status: '🟢', testStatus: '🟢' },
  ],
};

export const PREVIEW_RESUME: ResumeStudyInfo = {
  available: true,
  courseId: 1,
  courseTitle: 'Математический анализ',
  sectionId: 10,
  sectionTitle: '1. Теория пределов',
  topicId: 101,
  topicTitle: '1.2 Замечательные пределы',
  blockIndex: 0,
  questionIndex: 0,
  totalBlocks: 1,
  answeredCount: 0,
  questionCount: 1,
  lastAccessed: '12 мин назад',
};

export const PREVIEW_SETTINGS: UserSettingsData = {
  shuffleOptions: true,
  pageSize: 5,
  testQuestionsPerBlock: 2,
  showExplanations: false,
  includeQuestionsInPdf: true,
  autoNextOnCorrect: true,
  autoNextBlock: true,
  scrollToTopOnBlock: false,
};

export const PREVIEW_ADMIN_OVERVIEW: AdminOverview = {
  coursesCount: 2,
  sectionsCount: 3,
  topicsCount: 4,
  questionsCount: 5,
  pendingImagesCount: 0,
  maintenanceMode: false,
  backupsCount: 2,
};

export const PREVIEW_ADMIN_COURSES: AdminCourseNode[] = [
  {
    id: 1,
    title: 'Математический анализ',
    description: 'Пределы, производные, интегралы и числовые ряды.',
    pendingImages: 0,
    sections: [
      {
        id: 10,
        title: '1. Теория пределов',
        description: 'Числовые последовательности и замечательные пределы.',
        topics: [
          { id: 100, title: '1.1 Предел последовательности', description: '', questionCount: 2 },
          { id: 101, title: '1.2 Замечательные пределы', description: '', questionCount: 1 },
        ],
      },
      {
        id: 11,
        title: '2. Дифференциальное исчисление',
        description: 'Производная и формула Тейлора.',
        topics: [{ id: 102, title: '2.1 Понятие производной', description: '', questionCount: 1 }],
      },
    ],
  },
  {
    id: 2,
    title: 'Алгоритмы и структуры данных',
    description: 'Асимптотика, графы, деревья и динамическое программирование.',
    pendingImages: 0,
    sections: [
      {
        id: 20,
        title: '1. Асимптотика и базовые структуры',
        description: 'O-нотация и базовые контейнеры.',
        topics: [{ id: 200, title: '1.1 Оценка сложности O(n)', description: '', questionCount: 2 }],
      },
    ],
  },
];

export const PREVIEW_BACKUPS: BackupEntry[] = [
  { fileName: 'backup_2026-12-11_09-00-00.dump', timestamp: '2026-12-11T09:00:00Z', sizeBytes: 184320 },
  { fileName: 'backup_2026-12-10_09-00-00.dump', timestamp: '2026-12-10T09:00:00Z', sizeBytes: 179200 },
];
