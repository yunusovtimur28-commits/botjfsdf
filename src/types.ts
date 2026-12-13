export type UserRole = 'student' | 'teacher';

export type BlockCategory = 'listening' | 'reading' | 'grammar_vocabulary' | 'writing' | 'speaking' | 'free_webinars';

export interface Timecode {
  timeInSeconds: number;
  timeStr?: string;
  label: string;
}

export interface MaterialFile {
  id: string;
  name: string;
  type: 'pdf' | 'doc' | 'script' | 'checklist';
  size: string;
  url: string;
}

export interface Webinar {
  id: string;
  title: string;
  block: BlockCategory;
  description: string;
  videoUrl: string;
  videoUrlPart2?: string;
  thumbnailUrl: string;
  duration: string;
  durationSeconds: number;
  timecodes: Timecode[];
  materials: MaterialFile[];
  date: string;
  viewedPositionSeconds?: number;
  month?: string;
  linkedHomeworkId?: string;
}

export type HomeworkType = 'test' | 'speaking' | 'written';

export type HomeworkStatus = 'todo' | 'pending' | 'graded' | 'overdue' | 'archive';

export interface TestOption {
  id: string;
  text: string;
}

export interface TestQuestion {
  id: string;
  question: string;
  type: 'choice' | 'input' | 'match';
  options?: TestOption[];
  correctAnswer: string;
  explanation: string;
}

export interface EgeGapFillItem {
  id: string;
  number: string;
  text: string; // Текст абзаца, где пропуск обозначается как ___
  baseWord: string; // Базовое слово (КАПСОМ)
  correctAnswer: string;
  explanation: string;
}

export interface QnaItem {
  id: string;
  question: string;
  correctAnswer: string;
}

export interface HomeworkTask {
  id: string;
  block: BlockCategory;
  taskType?: 'test' | 'written' | 'speaking' | 'gap_fill' | 'ege_gap_fill' | 'text_bank' | 'qna' | 'bracket_gaps' | 'match_headings' | 'sentence_gaps' | 'listening_match'; // Тип задания: тест, письмо, говорение, текст с пропусками, ЕГЭ 19-29, банк слов, вопрос-ответ, вставка слов в пропуски [ответы], сопоставление заголовков (Задание 10), вставка частей предложений (Задание 11), аудирование соответствие (Задание 1)
  taskNumber: string; // "Задание №1", "Задание №19", "Задание №37", etc.
  instruction?: string; // Инструкция к заданию
  taskPrompt: string; // Задание / Условие / Заголовок текста
  taskImageUrl?: string; // Фото / Схема / Иллюстрация к заданию
  taskImageUrls?: string[]; // Фотографии к заданию (до 5 шт)
  taskFileLink?: string; // Ссылка на файл (PDF, Doc)
  taskFileName?: string; // Название файла
  taskAudioUrl?: string; // Голосовое / Аудиозапись к заданию (от учителя)
  taskVideoUrl?: string; // Видео к заданию (Reels / TikTok / MP4)
  options?: string[]; // Варианты ответов для тестовых заданий
  correctOptionIndex?: number; // Индекс правильного ответа (0, 1, 2, 3...)
  correctAnswer?: string; // Текст правильного ответа
  explanation?: string; // Объяснение при ошибке (автопроверка)
  sampleAnswer?: string;
  baseWord?: string; // Базовое слово капсом для заданий 19-24 и 25-29
  egeItems?: EgeGapFillItem[]; // Список абзацев с пропусками формата ЕГЭ 19-24 и 25-29
  wordBank?: string; // Видимый банк слов для текста (Task 1, 2)
  textWithGaps?: string; // Сплошной текст, пропуски обозначаются как ___
  gapAnswers?: string[]; // Массив правильных ответов для пропусков по порядку
  qnaItems?: { id: string; question: string; correctAnswer: string; }[]; // Для списка вопросов (Task 3, 4)
  bracketText?: string; // Текст с ответами в квадратных скобках [слово] для инлайн-пропусков
  bracketAnswers?: string[]; // Массив правильных ответов для квадратных скобок по порядку
  headings?: string[]; // Список заголовков для задания 10 (1-8)
  paragraphs?: { letter: string; text: string; }[]; // Тексты абзацев A-G
  correctAnswers?: Record<string, string>; // Соответствия { A: '3', B: '7', ... }
  textTitle?: string; // Заголовок текста (для задания 11 и текстов)
  sentenceParts?: string[]; // Список частей предложений для задания 11 (1-7)
  audioUrl?: string; // Общая аудиозапись для задания 1 (Аудирование)
  audioUrls?: Record<string, string>; // Отдельные аудиозаписи для говорящих A-F { A: 'url1', B: 'url2', ... }
  statements?: string[]; // Список утверждений 1-7 для задания 1 (Аудирование)
}

export interface Homework {
  id: string;
  webinarId?: string;
  title: string;
  block: BlockCategory;
  type: HomeworkType;
  deadline: string; // ISO or readable
  deadlineDate: string;
  month?: string; // Месяц для группировки ("Май 2026", "Апрель 2026", etc.)
  createdAt?: string; // ISO дата публикации
  maxPoints: number;
  description: string;
  tasks?: HomeworkTask[];
  testQuestions?: TestQuestion[];
  speakingPrompt?: {
    taskNumber: string;
    textPrompt: string;
    imageUrl?: string;
    preparationSeconds: number; // e.g. 40
    answerSeconds: number; // e.g. 90
    requirements: string[];
  };
  writtenPrompt?: {
    taskTitle: string;
    instructions: string;
    minWords?: number;
    maxWords?: number;
    samplePdfUrl?: string;
  };
}

export interface FipiCriteriaScores {
  k1_taskSolution: number; // Max 3 or 4
  k2_organization: number; // Max 3
  k3_vocabulary: number; // Max 3
  k4_grammar: number; // Max 3
}

export interface Submission {
  id: string;
  homeworkId: string;
  studentName: string;
  studentLogin?: string;
  studentId?: string;
  submittedAt: string;
  status: HomeworkStatus;
  type: HomeworkType;
  isLate?: boolean;
  // Test data
  testAnswers?: Record<string, string>;
  testScore?: number | null;
  // Speaking data
  speakingAudioUrl?: string;
  speakingAudioBase64?: string;
  speakingDurationSeconds?: number;
  reRecordRequestedTaskIds?: string[]; // IDs of tasks teacher requested re-recording for
  // Multi-task answers
  taskAnswers?: Record<
    string,
    {
      textAnswer?: string;
      voiceAudioUrl?: string;
      voiceAudioBase64?: string;
      imageUrls?: string[];
      selectedOptionIndex?: number;
      egeAnswers?: Record<string, string>;
      gapInputs?: string[];
      qnaInputs?: Record<string, string>;
      matchHeadingsInputs?: Record<string, string>;
      sentenceGapsInputs?: Record<string, string>;
      listeningMatchInputs?: Record<string, string>;
    }
  >;
  // Written data
  writtenFileUrl?: string;
  writtenFileName?: string;
  writtenImageUrls?: string[];
  essayText?: string;
  // Feedback from Angelina
  criteriaScores?: FipiCriteriaScores;
  totalScore?: number | null;
  maxScore?: number | null;
  schoolGrade?: number | null;
  taskFeedbacks?: Record<string, { comment?: string; score?: number | null }>;
  teacherFeedbackText?: string;
  teacherVoiceAudioUrl?: string;
  teacherCheckedAt?: string;
  // AI Pre-check feedback
  aiPreviewFeedback?: string;
}

export interface Badge {
  id: string;
  title: string;
  description: string;
  iconName: string;
  unlocked: boolean;
  unlockedAt?: string;
  progressCurrent?: number;
  progressTarget?: number;
  progressLabel?: string;
}

export interface ExamBlockScore {
  trialName: string;
  date: string;
  listening: number; // out of 20
  reading: number; // out of 20
  grammarVocabulary: number; // out of 20
  writing: number; // out of 20
  speaking: number; // out of 20
  total: number; // out of 100
  rawScore?: number;
  maxScore?: number;
  timestamp?: number;
}

export interface StudentProfile {
  name: string;
  telegramHandle: string;
  avatarUrl: string;
  streakDays: number;
  maxStreakDays?: number;
  streakHistory: boolean[]; // last 7 days
  totalHwSubmitted: number;
  totalHwGraded?: number;
  averageScorePercent: number;
  targetExamScore: number;
  badges: Badge[];
  examProgress: ExamBlockScore[];
  firstLoginDate?: string;
}

export interface RegisteredStudent {
  id: string;
  name: string;
  login: string;
  telegramHandle?: string;
  password?: string;
  addedAt: string;
  isFirstLogin: boolean;
  streakDays?: number;
  maxStreakDays?: number;
  lastVisitDate?: string;
  firstLoginDate?: string;
  accessibleMonths?: string[];
  isTrial?: boolean;
  wasTrial?: boolean;
  convertedFromTrial?: boolean;
  trialConvertedAt?: string;
  trialExpiresAt?: string;
  trialUnlockedWebinarIds?: string[];
}

export interface TrialOfferFeature {
  id: string;
  title: string;
  description: string;
}

export interface TrialOfferSettings {
  courseMonth: string;
  headline: string;
  description: string;
  price: string;
  buttonText: string;
  buttonUrl: string;
  scheduleImageUrl?: string;
  features?: TrialOfferFeature[];
}

export interface TGNotification {
  id: string;
  title: string;
  text: string;
  time: string;
  isRead: boolean;
  type: 'check' | 'deadline' | 'webinar' | 'streak' | 'diary';
}

export interface DiaryEntry {
  id: string;
  studentName: string;
  studentId?: string;
  studentLogin?: string;
  date: string;
  section: string; // Раздел (например, "Грамматика", "Произношение")
  errorText: string; // Слово с ошибкой
  correctAnswer: string; // Верный ответ
  explanation: string; // Правило или формула
  counter: number; // Прогресс изучения от 1 до 5
  source: 'auto' | 'teacher' | 'student';
  lastReviewedAt?: string; // Время последнего повторения / тренировки
  taskPrompt?: string; // Условие задачи или контекст
}

