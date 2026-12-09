import {
  Webinar,
  Homework,
  Submission,
  StudentProfile,
  RegisteredStudent,
  TGNotification,
} from '../types';
import { getCurrentMonthLabel, getFormattedDateTime } from '../lib/dateUtils';

export const initialWebinars: Webinar[] = [];

export const initialHomeworks: Homework[] = [
  {
    id: 'hw-1',
    webinarId: 'web-2',
    title: 'Экспресс-тест: Грамматика и времена (Past Simple vs Present Perfect)',
    block: 'grammar_vocabulary',
    type: 'test',
    deadline: 'Сегодня, 23:59',
    deadlineDate: '2026-08-05T23:59:00',
    maxPoints: 10,
    description: 'Автоматический тест из 5 вопросов на знание временных форм и маркеров для проверки материала вебинара №2.',
    testQuestions: [
      {
        id: 'q1',
        question: 'Выберите правильную форму глагола: "She ___ (already / finish) her homework before dinner."',
        type: 'choice',
        options: [
          { id: 'opt1', text: 'has already finished' },
          { id: 'opt2', text: 'already finished' },
          { id: 'opt3', text: 'was already finishing' },
          { id: 'opt4', text: 'had already finish' },
        ],
        correctAnswer: 'opt1',
        explanation: 'Маркер "already" в значении результата к данному моменту требует использования Present Perfect (has finished).',
      },
      {
        id: 'q2',
        question: 'Вставьте нужную форму: "Yesterday I ___ (visit) my grandparents in Moscow."',
        type: 'input',
        correctAnswer: 'visited',
        explanation: 'Указатель точного прошлого времени "Yesterday" требует использования Past Simple (visited).',
      },
      {
        id: 'q3',
        question: 'Сопоставьте маркер с правильным временем:',
        type: 'choice',
        options: [
          { id: 'opt-a', text: 'Since last Monday -> Present Perfect' },
          { id: 'opt-b', text: 'In 2018 -> Present Perfect' },
          { id: 'opt-c', text: 'Last week -> Present Perfect' },
        ],
        correctAnswer: 'opt-a',
        explanation: 'Конструкция "since + точка отсчета" указывает на действие от прошлого до настоящего (Present Perfect).',
      },
      {
        id: 'q4',
        question: 'Выберите предложение БЕЗ грамматической ошибки:',
        type: 'choice',
        options: [
          { id: 'opt11', text: 'I have seen this movie two days ago.' },
          { id: 'opt12', text: 'I saw this movie two days ago.' },
          { id: 'opt13', text: 'I have see this movie two days ago.' },
        ],
        correctAnswer: 'opt12',
        explanation: 'Маркер "two days ago" исключает Present Perfect. Правильно: Past Simple (I saw).',
      },
      {
        id: 'q5',
        question: 'Заполните пропуск: "How long ___ (you / know) your best friend?"',
        type: 'input',
        correctAnswer: 'have you known',
        explanation: 'Вопрос о длительности состояния от прошлого до настоящего формулируется в Present Perfect (have you known).',
      },
    ],
  },
  {
    id: 'hw-2',
    webinarId: 'web-1',
    title: 'Speaking Задание 3: Ответы на вопросы интервьютеля (ФИПИ)',
    block: 'speaking',
    type: 'speaking',
    deadline: 'Завтра, 18:00',
    deadlineDate: '2026-08-06T18:00:00',
    maxPoints: 4,
    description: 'Запишите ответы на 5 вопросов социологического опроса по теме "Learning Languages". Таймер подтоговки — 40 секунд на вопрос.',
    speakingPrompt: {
      taskNumber: 'Задание 3 (Устная часть)',
      textPrompt: 'You are going to give an interview about learning foreign languages. You will have to answer 5 questions. Give full answers (2–3 sentences) to each question.',
      imageUrl: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=800&q=80',
      preparationSeconds: 40,
      answerSeconds: 90,
      requirements: [
        'Давать полные развернутые ответы (минимум 2-3 предложения)',
        'Не делать длинных пауз более 3 секунд',
        'Использовать вводные слова и линкеры (In my opinion, As far as I know)',
        'Избегать односложных "Yes/No" ответов',
      ],
    },
  },
  {
    id: 'hw-3',
    webinarId: 'web-3',
    title: 'Письменное задание 38: Анализ таблицы "Why people in Zetland choose IT careers"',
    block: 'writing',
    type: 'written',
    deadline: '08 августа, 23:59',
    deadlineDate: '2026-08-08T23:59:00',
    maxPoints: 14,
    description: 'Напишите эссе-проект объемом 200–250 слов по предложенной таблице результатов социологического опроса в стране Zetland. Загрузите рукописное фото или PDF документ.',
    writtenPrompt: {
      taskTitle: 'Задание 38.1 (Проектная работа)',
      instructions: 'Imagine that you are doing a project on why people in Zetland choose a career in IT. You have found some data on the subject — the results of the opinion polls (see the table below). Write 200–250 words following the outline.',
      minWords: 200,
      maxWords: 250,
      samplePdfUrl: '#',
    },
  },
  {
    id: 'hw-reading-10',
    title: 'ЕГЭ Чтение: Задание 10 (Соответствие заголовков)',
    block: 'reading',
    type: 'test',
    deadline: '15 августа, 23:59',
    deadlineDate: '2026-08-15T23:59:00',
    maxPoints: 7,
    description: 'Установите соответствие между текстами A–G и заголовками 1–8. Помните: один заголовок лишний!',
    tasks: [
      {
        id: 'task-read-10',
        taskNumber: 'Задание 10',
        block: 'reading',
        taskType: 'match_headings',
        taskPrompt: 'Установите соответствие между текстами A–G и заголовками 1–8. Занесите свои ответы в таблицу. Используйте каждую цифру только один раз. В задании один заголовок лишний.',
        headings: [
          'A royal pastime',
          'Modern transformations',
          'Global influence',
          'A healthy discipline',
          'Historical roots',
          'Popular entertainment',
          'Equipment and rules',
          'A costly activity',
        ],
        paragraphs: [
          {
            letter: 'A',
            text: 'Martial arts date back thousands of years. Early forms were developed in ancient civilizations, including Egypt, Greece, and various Asian cultures, primarily for warfare and self-defense. Over time, these practices evolved from survival techniques into structured philosophies emphasizing honor and personal growth.',
          },
          {
            letter: 'B',
            text: 'Practicing martial arts provides comprehensive benefits for the human body. Regular training strengthens muscles, boosts cardiovascular endurance, and enhances flexibility. Beyond physical gains, practitioners learn focus and mental resilience, reducing stress levels effectively.',
          },
          {
            letter: 'C',
            text: 'In medieval Europe, fencing and archery were considered noble pursuits reserved almost exclusively for aristocrats and monarchs. Kings and knights spent hours mastering the blade, viewing martial excellence as a divine marker of leadership and royal authority.',
          },
          {
            letter: 'D',
            text: 'To participate in traditional kendo or taekwondo, students must acquire specific gear, such as bamboo swords, padded armor, or specialized doboks. Moreover, participants must strictly abide by formal etiquette, bowing before every bout to show deep mutual respect.',
          },
          {
            letter: 'E',
            text: 'During the 20th and 21st centuries, martial arts transitioned from secretive school traditions into mainstream global Olympic sports like judo and karate. Digital apps, video tutorials, and international federations have made these disciplines accessible to millions around the globe.',
          },
          {
            letter: 'F',
            text: 'Cinema played a massive role in spreading enthusiasm for Eastern combat arts worldwide. Iconic movie stars such as Bruce Lee and Jackie Chan captivated generations of viewers, inspiring millions of teenagers to enroll in neighborhood dojos and clubs.',
          },
          {
            letter: 'G',
            text: 'Today, martial arts concepts have permeated everyday language, fitness regimes, video games, and even military training across every continent. Their universal principles of respect and perseverance resonate with people of all ages and cultures.',
          },
        ],
        correctAnswers: {
          A: '5',
          B: '4',
          C: '1',
          D: '7',
          E: '2',
          F: '6',
          G: '3',
        },
      },
    ],
  },
  {
    id: 'hw-reading-11',
    title: 'ЕГЭ Чтение: Задание 11 (Заполнение пропусков частями предложений)',
    block: 'reading',
    type: 'test',
    deadline: '18 августа, 23:59',
    deadlineDate: '2026-08-18T23:59:00',
    maxPoints: 6,
    description: 'Прочитайте текст и заполните пропуски A–F частями предложений 1–7. Помните: одна часть в списке лишняя!',
    tasks: [
      {
        id: 'task-read-11',
        taskNumber: 'Задание 11',
        block: 'reading',
        taskType: 'sentence_gaps',
        taskPrompt: 'Прочитайте текст и заполните пропуски A–F частями предложений, обозначенными цифрами 1–7. Одна из частей в списке 1–7 лишняя. Занесите цифры, обозначающие соответствующие части предложений, в таблицу.',
        textTitle: 'The Sydney Opera House',
        textWithGaps: `The Sydney Opera House is one of the 20th century's most distinctive and famous buildings. Situated on Bennelong Point in Sydney Harbour, with parkland to the south and close to the enormous Sydney Harbour Bridge, the building and its surroundings form an iconic Australian image.\n\nThe building is of modern expressionist design, with a series of large precast concrete "shells", each composed of sections of a sphere of 75.2 metres radius, A_________.\n\nThe design was by Danish architect Jørn Utzon, B_________.\n\nAfter the international competition, Utzon arrived in Sydney in 1957 to supervise the construction, C_________.\n\nThe government pushed for work to begin early, D_________. Many design elements were still unresolved when foundation work commenced. The project experienced significant delays, rising costs, and political controversy, E_________.\n\nDespite all the complications during construction, the Sydney Opera House was finally completed in 1973 F_________.\n\nIn 2007, it officially became a UNESCO World Heritage Site.`,
        sentenceParts: [
          'which was formally opened by Queen Elizabeth II',
          'whose entry was selected as the winner from 233 entries from 32 countries',
          'forming the roofs of the structure',
          'which became an immediate tourist sensation',
          'which eventually led to Utzon resigning from the project in 1966',
          'fearing that funding would be canceled if there were delays',
          'which was originally estimated to take four years',
        ],
        correctAnswers: {
          A: '3',
          B: '2',
          C: '7',
          D: '6',
          E: '5',
          F: '1',
        },
      },
    ],
  },
  {
    id: 'hw-listening-1',
    title: 'ЕГЭ Аудирование: Задание 1 (Установление соответствия)',
    block: 'listening',
    type: 'test',
    deadline: '20 августа, 23:59',
    deadlineDate: '2026-08-20T23:59:00',
    maxPoints: 6,
    description: 'Прослушайте 6 высказываний (A–F) и установите соответствие между каждым говорящим и утверждениями 1–7. Одно утверждение лишнее!',
    tasks: [
      {
        id: 'task-listen-1',
        taskNumber: 'Задание 1',
        block: 'listening',
        taskType: 'listening_match',
        taskPrompt: 'Вы услышите 6 высказываний. Установите соответствие между высказываниями каждого говорящего A–F и утверждениями, данными в списке 1–7. Используйте каждое утверждение, обозначенное соответствующей цифрой, только один раз. В задании есть одно лишнее утверждение. Вы услышите запись дважды.',
        audioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
        statements: [
          'Learning a foreign language helps you make friends abroad.',
          'Online courses are more flexible than traditional classes.',
          'Reading books in the original is the best way to expand vocabulary.',
          'Speaking practice is essential to overcome the language barrier.',
          'Watching films with subtitles improves listening comprehension.',
          'Studying grammar rules is the most challenging part of language learning.',
          'Traveling to another country motivates you to study harder.',
        ],
        correctAnswers: {
          A: '4',
          B: '1',
          C: '7',
          D: '2',
          E: '5',
          F: '3',
        },
      },
    ],
  },
];

export const initialSubmissions: Submission[] = [
  {
    id: 'sub-1',
    homeworkId: 'hw-2',
    studentName: 'Дмитрий Волков',
    submittedAt: getFormattedDateTime(new Date(Date.now() - 3600000 * 24)),
    status: 'graded',
    type: 'speaking',
    speakingAudioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
    speakingDurationSeconds: 74,
    criteriaScores: {
      k1_taskSolution: 3,
      k2_organization: 1,
      k3_vocabulary: 0,
      k4_grammar: 0,
    },
    totalScore: 4,
    maxScore: 4,
    teacherFeedbackText: 'Дима, великолепный разбор! Голос уверенный, ответы развернутые. В 3-м вопросе отлично использовал вводную фразу "From my perspective". Пауз практически нет!',
    teacherVoiceAudioUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
    teacherCheckedAt: getFormattedDateTime(new Date(Date.now() - 3600000 * 20)),
  },
  {
    id: 'sub-2',
    homeworkId: 'hw-3',
    studentName: 'Дмитрий Волков',
    submittedAt: getFormattedDateTime(new Date(Date.now() - 3600000 * 2)),
    status: 'pending',
    type: 'written',
    writtenFileName: 'Эссе_Задание_38_Волков.pdf',
    writtenFileUrl: '#',
    essayText: `Imagine that I am doing a project on why teenagers in Zetland choose a career in IT. I have found a table with the results of some opinion polls. I am going to analyze the data and express my opinion on the subject.

According to the table, the most popular reason for choosing IT is "High salary", which accounts for 42% of the respondents. The second most common response is "Opportunity to work remotely", chosen by 28%. The least popular option is "Prestige of the profession", mentioned by only 6% of the survey participants.

Comparing the data, it is noticeable that high salary is 14% more popular than remote work opportunities. It is logical because financial stability is a key factor for young specialists choosing a career path.

One problem that can arise with choosing a career in IT is high competition among junior specialists. To solve this problem, young people should develop unique portfolio projects and continuously upgrade their practical skills.

In conclusion, I strongly believe that an IT career is very prospective for young people because it offers immense personal and professional development opportunities.`,
    aiPreviewFeedback: `✨ **ИИ-Предпроверка «Делай и Точка»**:
• **Объем**: 214 слов (отлично попадает в норму 200–250 слов!).
• **Сильные стороны**: Четкое деление на 5 абзацев, правильные логические мостики (According to, Comparing the data, In conclusion).
• **Предварительный прогноз**: ~12-13 баллов из 14.
*(Ждем финального вердикта от Ангелины!)*`,
  },
];

export const initialStudentProfile: StudentProfile = {
  name: 'Дмитрий Волков',
  telegramHandle: '@dima_volk',
  avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80',
  streakDays: 7,
  streakHistory: [true, true, true, true, true, true, true],
  totalHwSubmitted: 0,
  averageScorePercent: 0,
  targetExamScore: 90,
  badges: [
    {
      id: 'b1',
      title: '🔥 Спринтер 7 Дней',
      description: 'Сдавай ДЗ и смотри вебинары 7 дней подряд без пропусков',
      iconName: 'Flame',
      unlocked: true,
      unlockedAt: 'Сегодня',
    },
    {
      id: 'b2',
      title: '👑 Королева Speaking',
      description: 'Получи максимум 4/4 за устные ДЗ',
      iconName: 'Crown',
      unlocked: false,
    },
    {
      id: 'b3',
      title: '⚡ Грамматический ниндзя',
      description: 'Реши тест на грамматику на 100% результат',
      iconName: 'Zap',
      unlocked: false,
    },
    {
      id: 'b4',
      title: '✍️ Мастер Эссе',
      description: 'Получи высший балл за письменную работу',
      iconName: 'Feather',
      unlocked: false,
    },
  ],
  examProgress: [],
};

export const initialNotifications: TGNotification[] = [];

export const initialRegisteredStudents: RegisteredStudent[] = [
  {
    id: 'st-3',
    name: 'Дмитрий Волков',
    login: 'dima',
    telegramHandle: '@dima_volk',
    password: '123',
    addedAt: '03 Авг',
    isFirstLogin: false,
  },
  {
    id: 'st-2',
    name: '',
    login: 'sofi',
    telegramHandle: '@sofi_eng',
    password: '',
    addedAt: '02 Авг',
    isFirstLogin: true,
  },
  {
    id: 'st-4',
    name: '',
    login: 'elena',
    telegramHandle: '@elena_k',
    password: '',
    addedAt: '04 Авг',
    isFirstLogin: true,
  },
];
