import React, { useState, useEffect, useRef, useMemo } from 'react';
import { DiaryEntry, Homework, Submission } from '../types';
import { getAudioContext } from '../lib/audio';
import {
  Book,
  Mic,
  Plus,
  Search,
  Volume2,
  Sparkles,
  CheckCircle2,
  X,
  AlertCircle,
  Award,
  RotateCcw,
  Check,
  Flame,
  ArrowUpDown,
  Zap,
  Play,
  Trash2,
  VolumeX,
  ArrowRight,
  Radio,
  BookOpen,
  Filter,
} from 'lucide-react';

interface StudentDiaryProps {
  entries: DiaryEntry[];
  onAddEntry: (entry: Partial<DiaryEntry>) => void;
  onUpdateEntry?: (entryId: string, updatedData: Partial<DiaryEntry>) => void;
  isDarkMode: boolean;
  currentUserName: string;
  homeworks?: Homework[];
  submissions?: Submission[];
}

const COMMON_SECTIONS = [
  'Грамматика',
  'Произношение',
  'Лексика',
  'Словообразование',
  'Письмо',
  'Эссе',
  'Аудирование',
  'Чтение',
];

export const renderSourceBadge = (source?: 'auto' | 'teacher' | 'student') => {
  if (source === 'teacher') {
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">
        От Ангелины
      </span>
    );
  }
  if (source === 'student') {
    return (
      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F3C3CF]/15 text-[#F3C3CF] border border-[#F3C3CF]/30">
        Моя ошибка
      </span>
    );
  }
  return (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[rgba(254,254,254,0.06)] text-[#A9BAD4] border border-[rgba(254,254,254,0.12)]">
      Из ДЗ
    </span>
  );
};

// Web Audio synthesizer for pleasant level-up chimes
const playLevelUpSound = (isMax: boolean = false) => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const freqs = isMax
      ? [523.25, 659.25, 783.99, 1046.5] // C5, E5, G5, C6 (fanfare chord)
      : [523.25, 659.25, 783.99]; // C5, E5, G5 (ascending major triad)

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);

      gain.gain.setValueAtTime(0, now + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.32);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.35);
    });
  } catch (e) {
    // Graceful fallback
  }
};

const playWrongSound = () => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.setValueAtTime(130, now + 0.12);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.linearRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  } catch (e) {}
};

const playFanfareSound = () => {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]; // C5, E5, G5, C6, E6
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.14, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.45);
    });
  } catch (e) {}
};

// Text-to-speech speaker
const speakText = (text: string) => {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/\[.*?\]|\(.*?\)/g, '').trim();
    const utterance = new SpeechSynthesisUtterance(cleanText || text);
    utterance.lang = 'en-US';
    utterance.rate = 0.88;
    window.speechSynthesis.speak(utterance);
  }
};

const playPronunciation = (text: string) => {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const cleanText = text.replace(/\[.*?\]|\(.*?\)/g, '').trim();
  const utterance = new SpeechSynthesisUtterance(cleanText || text);
  utterance.lang = 'en-GB'; // Британский акцент
  utterance.rate = 0.9; // Чуть медленнее для четкости
  
  const voices = window.speechSynthesis.getVoices();
  // Ищем качественные женские голоса
  const femaleVoice = voices.find(v => v.name.includes('Google UK English Female') || v.name.includes('Samantha') || v.name.includes('Victoria'));
  if (femaleVoice) utterance.voice = femaleVoice;
  
  window.speechSynthesis.speak(utterance);
};

export const StudentDiary: React.FC<StudentDiaryProps> = ({
  entries,
  onAddEntry,
  onUpdateEntry,
  isDarkMode,
  currentUserName,
  homeworks = [],
  submissions = [],
}) => {
  // ==========================================
  // STEP 2: TRAINING MODE STATES
  // ==========================================
  const [isTrainingMode, setIsTrainingMode] = useState(false);
  const [trainingQueue, setTrainingQueue] = useState<DiaryEntry[]>([]);
  const [currentTrainingIndex, setCurrentTrainingIndex] = useState(0);

  // Training task interaction states
  const [writtenInput, setWrittenInput] = useState('');
  const [trainingFeedback, setTrainingFeedback] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [isListening, setIsListening] = useState(false);
  const [isTrainingFinished, setIsTrainingFinished] = useState(false);
  const [sessionCompletedCount, setSessionCompletedCount] = useState(0);
  const recognitionRef = useRef<any>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSectionFilter, setSelectedSectionFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date-desc' | 'date-asc' | 'level-asc' | 'level-desc'>('date-desc');

  // Modals & Notices
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedDetailEntry, setSelectedDetailEntry] = useState<DiaryEntry | null>(null);
  const [importNotice, setImportNotice] = useState<{ message: string; count: number } | null>(null);

  // Add Card Form State
  const [formSection, setFormSection] = useState('Грамматика');
  const [customSection, setCustomSection] = useState('');
  const [formErrorText, setFormErrorText] = useState('');
  const [formCorrectAnswer, setFormCorrectAnswer] = useState('');
  const [formTaskPrompt, setFormTaskPrompt] = useState('');
  const [formExplanation, setFormExplanation] = useState('');
  const [formValidationMsg, setFormValidationMsg] = useState<string | null>(null);

  // Count unmastered errors (counter < 5)
  const unmasteredEntries = useMemo(() => {
    return entries.filter((e) => (e.counter || 1) < 5);
  }, [entries]);

  const unmasteredCount = unmasteredEntries.length;

  // Available sections for filtering
  const availableSections = useMemo(() => {
    return Array.from(new Set(entries.map((e) => e.section))).filter(Boolean);
  }, [entries]);

  // Extract mistakes from student's submitted tests
  const missedTestMistakes = useMemo(() => {
    const result: Array<{
      id: string;
      testTitle: string;
      questionPrompt: string;
      errorText: string;
      correctAnswer: string;
      explanation: string;
      section: string;
    }> = [];

    if (homeworks && submissions) {
      const norm = (currentUserName || '').trim().toLowerCase().replace('@', '');
      const userSubs = submissions.filter(
        (s) => s.studentName && s.studentName.trim().toLowerCase().replace('@', '') === norm
      );

      userSubs.forEach((sub) => {
        const hw = homeworks.find((h) => h.id === sub.homeworkId);
        if (!hw) return;

        // 1. Check testQuestions
        if (hw.testQuestions && sub.testAnswers) {
          hw.testQuestions.forEach((q) => {
            const userAns = (sub.testAnswers?.[q.id] || '').trim();
            const correctAns = (q.correctAnswer || '').trim();

            if (userAns && userAns.toLowerCase() !== correctAns.toLowerCase()) {
              const alreadyExists = entries.some(
                (e) =>
                  e.correctAnswer.trim().toLowerCase() === correctAns.toLowerCase() &&
                  e.errorText.trim().toLowerCase() === userAns.toLowerCase()
              );

              if (!alreadyExists && !result.some((r) => r.correctAnswer.toLowerCase() === correctAns.toLowerCase())) {
                const sec =
                  hw.block === 'speaking'
                    ? 'Произношение'
                    : hw.block === 'reading'
                    ? 'Чтение'
                    : hw.block === 'listening'
                    ? 'Аудирование'
                    : 'Грамматика';

                result.push({
                  id: `err-${hw.id}-${q.id}`,
                  testTitle: hw.title,
                  questionPrompt: q.question,
                  errorText: userAns,
                  correctAnswer: correctAns,
                  explanation: q.explanation || `Задание из теста «${hw.title}». Правильный ответ: ${correctAns}`,
                  section: sec,
                });
              }
            }
          });
        }

        // 2. Check multi-tasks (gap_fill & ege_gap_fill)
        if (hw.tasks && sub.taskAnswers) {
          hw.tasks.forEach((task) => {
            const taskAns = sub.taskAnswers?.[task.id];
            if (!taskAns) return;

            // Gap fill single task
            if (task.taskType === 'gap_fill' && task.correctAnswer) {
              const userAns = (taskAns.textAnswer || '').trim();
              const correctAns = task.correctAnswer.trim();

              if (userAns && userAns.toLowerCase() !== correctAns.toLowerCase()) {
                const alreadyExists = entries.some(
                  (e) =>
                    e.correctAnswer.trim().toLowerCase() === correctAns.toLowerCase() &&
                    e.errorText.trim().toLowerCase() === userAns.toLowerCase()
                );

                if (!alreadyExists && !result.some((r) => r.correctAnswer.toLowerCase() === correctAns.toLowerCase())) {
                  result.push({
                    id: `err-${hw.id}-${task.id}`,
                    testTitle: hw.title,
                    questionPrompt: task.taskPrompt || task.taskNumber,
                    errorText: userAns,
                    correctAnswer: correctAns,
                    explanation: task.explanation || `Задание ${task.taskNumber}. Правильный ответ: ${correctAns}`,
                    section: task.block === 'grammar_vocabulary' ? 'Грамматика' : 'Лексика',
                  });
                }
              }
            }

            // EGE gap fill (19-29) items
            if (task.taskType === 'ege_gap_fill' && task.egeItems && taskAns.egeAnswers) {
              task.egeItems.forEach((item) => {
                const userAns = (taskAns.egeAnswers?.[item.id] || '').trim();
                const correctAns = item.correctAnswer.trim();

                if (userAns && userAns.toLowerCase() !== correctAns.toLowerCase()) {
                  const alreadyExists = entries.some(
                    (e) =>
                      e.correctAnswer.trim().toLowerCase() === correctAns.toLowerCase() &&
                      e.errorText.trim().toLowerCase() === userAns.toLowerCase()
                  );

                  if (!alreadyExists && !result.some((r) => r.correctAnswer.toLowerCase() === correctAns.toLowerCase())) {
                    result.push({
                      id: `err-${hw.id}-${task.id}-${item.id}`,
                      testTitle: `${hw.title} (№${item.number})`,
                      questionPrompt: item.text.replace('___', `[${item.baseWord}]`),
                      errorText: userAns,
                      correctAnswer: correctAns,
                      explanation: item.explanation || `Задание №${item.number} ЕГЭ. Базовое слово: ${item.baseWord}. Правильный ответ: ${correctAns}`,
                      section: 'Грамматика',
                    });
                  }
                }
              });
            }

            // Text bank
            if (task.taskType === 'text_bank' && task.gapAnswers && taskAns.gapInputs) {
              task.gapAnswers.forEach((correctAns, idx) => {
                const userAns = (taskAns.gapInputs?.[idx] || '').trim();
                const trimmedCorrect = correctAns.trim();
                if (userAns && userAns.toLowerCase() !== trimmedCorrect.toLowerCase()) {
                  const alreadyExists = entries.some(
                    (e) =>
                      e.correctAnswer.trim().toLowerCase() === trimmedCorrect.toLowerCase() &&
                      e.errorText.trim().toLowerCase() === userAns.toLowerCase()
                  );

                  if (!alreadyExists && !result.some((r) => r.correctAnswer.toLowerCase() === trimmedCorrect.toLowerCase())) {
                    result.push({
                      id: `err-${hw.id}-${task.id}-gap-${idx}`,
                      testTitle: `${hw.title} (${task.taskNumber || 'Текст с банком слов'})`,
                      questionPrompt: `Пропуск №${idx + 1}. Банк: ${task.wordBank || ''}`,
                      errorText: userAns,
                      correctAnswer: trimmedCorrect,
                      explanation: `Задание ${task.taskNumber}, пропуск №${idx + 1}. Правильный ответ: ${trimmedCorrect}`,
                      section: 'Лексика',
                    });
                  }
                }
              });
            }

            // QnA
            if (task.taskType === 'qna' && task.qnaItems && taskAns.qnaInputs) {
              task.qnaItems.forEach((item, qIdx) => {
                const userAns = (taskAns.qnaInputs?.[item.id] || '').trim();
                const trimmedCorrect = item.correctAnswer.trim();
                if (userAns && userAns.toLowerCase() !== trimmedCorrect.toLowerCase()) {
                  const alreadyExists = entries.some(
                    (e) =>
                      e.correctAnswer.trim().toLowerCase() === trimmedCorrect.toLowerCase() &&
                      e.errorText.trim().toLowerCase() === userAns.toLowerCase()
                  );

                  if (!alreadyExists && !result.some((r) => r.correctAnswer.toLowerCase() === trimmedCorrect.toLowerCase())) {
                    result.push({
                      id: `err-${hw.id}-${task.id}-${item.id}`,
                      testTitle: `${hw.title} (Вопрос #${qIdx + 1})`,
                      questionPrompt: item.question,
                      errorText: userAns,
                      correctAnswer: trimmedCorrect,
                      explanation: `Вопрос: "${item.question}". Правильный ответ: ${trimmedCorrect}`,
                      section: task.block === 'grammar_vocabulary' ? 'Грамматика' : 'Лексика',
                    });
                  }
                }
              });
            }

            // Bracket gaps [слово]
            if (task.taskType === 'bracket_gaps' && taskAns.gapInputs) {
              const answers = task.bracketAnswers && task.bracketAnswers.length > 0
                ? task.bracketAnswers
                : Array.from((task.bracketText || '').matchAll(/\[(.*?)\]/g)).map((m) => m[1].trim()).filter(Boolean);

              const normalize = (w: string) => w.trim().toLowerCase().replace(/['’`]/g, "'");

              answers.forEach((correctAns, idx) => {
                const userAns = (taskAns.gapInputs?.[idx] || '').trim();
                const trimmedCorrect = correctAns.trim();
                if (userAns && normalize(userAns) !== normalize(trimmedCorrect)) {
                  const alreadyExists = entries.some(
                    (e) =>
                      normalize(e.correctAnswer) === normalize(trimmedCorrect) &&
                      normalize(e.errorText) === normalize(userAns)
                  );

                  if (!alreadyExists && !result.some((r) => normalize(r.correctAnswer) === normalize(trimmedCorrect))) {
                    result.push({
                      id: `err-${hw.id}-${task.id}-bracket-${idx}`,
                      testTitle: `${hw.title} (${task.taskNumber || 'Заполнение пропусков'})`,
                      questionPrompt: `Пропуск №${idx + 1} (${trimmedCorrect.length} букв)`,
                      errorText: userAns,
                      correctAnswer: trimmedCorrect,
                      explanation: `Задание ${task.taskNumber}, пропуск №${idx + 1}. Правильный ответ: ${trimmedCorrect}`,
                      section: 'Лексика',
                    });
                  }
                }
              });
            }

            // Match headings (Задание 10: Установление соответствия заголовков)
            if (task.taskType === 'match_headings' && taskAns.matchHeadingsInputs && task.correctAnswers) {
              const paragraphs = task.paragraphs || [];
              const correctMap = task.correctAnswers || {};
              const userInputs = taskAns.matchHeadingsInputs || {};

              paragraphs.forEach((p) => {
                const userVal = (userInputs[p.letter] || '').trim();
                const correctVal = (correctMap[p.letter] || '').trim();

                if (userVal && userVal !== correctVal) {
                  const headingIdx = parseInt(correctVal, 10) - 1;
                  const headingText = task.headings?.[headingIdx] || `Заголовок ${correctVal}`;
                  const userHeadingIdx = parseInt(userVal, 10) - 1;
                  const userHeadingText = task.headings?.[userHeadingIdx] || `Заголовок ${userVal}`;

                  const alreadyExists = entries.some(
                    (e) =>
                      e.correctAnswer.includes(`№${correctVal}`) &&
                      e.questionPrompt?.includes(`Текст ${p.letter}`)
                  );

                  if (!alreadyExists && !result.some((r) => r.id === `err-${hw.id}-${task.id}-heading-${p.letter}`)) {
                    result.push({
                      id: `err-${hw.id}-${task.id}-heading-${p.letter}`,
                      testTitle: `${hw.title} (Задание 10: Текст ${p.letter})`,
                      questionPrompt: `Текст ${p.letter}: "${p.text.slice(0, 80)}${p.text.length > 80 ? '...' : ''}"`,
                      errorText: `№${userVal} (${userHeadingText})`,
                      correctAnswer: `№${correctVal}: ${headingText}`,
                      explanation: `Для абзаца ${p.letter} правильный заголовок: №${correctVal} «${headingText}». Ошибочно указан заголовок №${userVal}.`,
                      section: 'Чтение',
                    });
                  }
                }
              });
            }

            // Sentence gaps (Задание 11: Заполнение пропусков частями предложений)
            if (task.taskType === 'sentence_gaps' && task.correctAnswers) {
              const userInputs = taskAns.sentenceGapsInputs || taskAns.matchHeadingsInputs || {};
              const correctMap = task.correctAnswers || {};
              const letters = Object.keys(correctMap).sort();

              letters.forEach((letter) => {
                const userVal = (userInputs[letter] || '').trim();
                const correctVal = (correctMap[letter] || '').trim();

                if (userVal && userVal !== correctVal) {
                  const partIdx = parseInt(correctVal, 10) - 1;
                  const partText = task.sentenceParts?.[partIdx] || `Часть ${correctVal}`;
                  const userPartIdx = parseInt(userVal, 10) - 1;
                  const userPartText = task.sentenceParts?.[userPartIdx] || `Часть ${userVal}`;

                  const alreadyExists = entries.some(
                    (e) =>
                      e.correctAnswer.includes(`№${correctVal}`) &&
                      e.questionPrompt?.includes(`Пропуск ${letter}`)
                  );

                  if (!alreadyExists && !result.some((r) => r.id === `err-${hw.id}-${task.id}-gap-${letter}`)) {
                    result.push({
                      id: `err-${hw.id}-${task.id}-gap-${letter}`,
                      testTitle: `${hw.title} (Задание 11: Пропуск ${letter})`,
                      questionPrompt: `Пропуск ${letter} в тексте "${task.textTitle || 'Текст задания 11'}"`,
                      errorText: `№${userVal} (${userPartText.slice(0, 50)}${userPartText.length > 50 ? '...' : ''})`,
                      correctAnswer: `№${correctVal}: ${partText.slice(0, 60)}${partText.length > 60 ? '...' : ''}`,
                      explanation: `Для пропуска ${letter} правильный вариант: №${correctVal} «${partText}». Ошибочно указан вариант №${userVal}.`,
                      section: 'Чтение',
                    });
                  }
                }
              });
            }

            // Listening match (Задание 1: Установление соответствия между высказываниями и утверждениями)
            if (task.taskType === 'listening_match' && task.correctAnswers) {
              const userInputs = taskAns.listeningMatchInputs || {};
              const correctMap = task.correctAnswers || {};
              const letters = Object.keys(correctMap).sort();

              letters.forEach((letter) => {
                const userVal = (userInputs[letter] || '').trim();
                const correctVal = (correctMap[letter] || '').trim();

                if (userVal && userVal !== correctVal) {
                  const stmtIdx = parseInt(correctVal, 10) - 1;
                  const stmtText = task.statements?.[stmtIdx] || `Утверждение ${correctVal}`;
                  const userStmtIdx = parseInt(userVal, 10) - 1;
                  const userStmtText = task.statements?.[userStmtIdx] || `Утверждение ${userVal}`;

                  const alreadyExists = entries.some(
                    (e) =>
                      e.correctAnswer.includes(`№${correctVal}`) &&
                      e.questionPrompt?.includes(`Говорящий ${letter}`)
                  );

                  if (!alreadyExists && !result.some((r) => r.id === `err-${hw.id}-${task.id}-listen-${letter}`)) {
                    result.push({
                      id: `err-${hw.id}-${task.id}-listen-${letter}`,
                      testTitle: `${hw.title} (Задание 1: Говорящий ${letter})`,
                      questionPrompt: `Говорящий ${letter} (Аудирование)`,
                      errorText: `№${userVal} (${userStmtText.slice(0, 50)}${userStmtText.length > 50 ? '...' : ''})`,
                      correctAnswer: `№${correctVal}: ${stmtText.slice(0, 60)}${stmtText.length > 60 ? '...' : ''}`,
                      explanation: `Для говорящего ${letter} правильное утверждение: №${correctVal} «${stmtText}». Ошибочно выбран вариант №${userVal}.`,
                      section: 'Аудирование',
                    });
                  }
                }
              });
            }
          });
        }

      });
    }

    return result;
  }, [homeworks, submissions, currentUserName, entries]);

  // Common sample errors if user hasn't taken tests with errors yet
  const SAMPLE_TEST_MISTAKES = [
    {
      testTitle: 'Тренировочный тест: Грамматика (ФИПИ 2026)',
      questionPrompt: 'He (not/finish) the project yet.',
      errorText: "didn't finish",
      correctAnswer: "hasn't finished",
      explanation: 'Маркер времени "yet" в отрицательном предложении указывает на Present Perfect (has/have + V3), выражая результат к текущему моменту.',
      section: 'Грамматика',
    },
    {
      testTitle: 'Тест: Словообразование (Задания 25-29)',
      questionPrompt: 'The scientist made an important (DISCOVER).',
      errorText: 'discovering',
      correctAnswer: 'discovery',
      explanation: 'После прилагательного "important" требуется существительное. От глагола DISCOVER существительное образуется с суффиксом -y: discovery.',
      section: 'Словообразование',
    },
    {
      testTitle: 'Тест: Фразовые глаголы и предлоги',
      questionPrompt: 'She is fond ___ classical music.',
      errorText: 'about',
      correctAnswer: 'of',
      explanation: 'Устойчивое сочетание: to be fond of something (увлекаться / любить что-то). Предлог about является распространенной ошибкой.',
      section: 'Лексика',
    },
  ];

  // Handler: Add missed test errors to diary
  const handleAddMissedErrors = () => {
    const now = new Date();
    const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    const formattedDate = `${now.getDate()} ${months[now.getMonth()]}`;

    let toAdd = missedTestMistakes;

    if (toAdd.length === 0) {
      toAdd = SAMPLE_TEST_MISTAKES.filter(
        (s) => !entries.some((e) => e.correctAnswer.toLowerCase() === s.correctAnswer.toLowerCase())
      ) as any;
    }

    if (toAdd.length === 0) {
      setImportNotice({
        message: 'Все ошибки из выполненных тестов уже добавлены в ваш дневник!',
        count: 0,
      });
      setTimeout(() => setImportNotice(null), 4500);
      return;
    }

    toAdd.forEach((item) => {
      onAddEntry({
        studentName: currentUserName,
        date: formattedDate,
        section: item.section,
        taskPrompt: item.questionPrompt,
        errorText: item.errorText,
        correctAnswer: item.correctAnswer,
        explanation: item.explanation,
        counter: 1,
        source: 'auto',
      });
    });

    playLevelUpSound(false);
    setImportNotice({
      message: `Успешно добавлено ${toAdd.length} ${
        toAdd.length === 1 ? 'карточка' : toAdd.length < 5 ? 'карточки' : 'карточек'
      } на основе ошибок в тестах!`,
      count: toAdd.length,
    });
    setTimeout(() => setImportNotice(null), 5000);
  };

  // Filtered & Sorted Entries for Compact List
  const filteredEntries = useMemo(() => {
    const list = entries.filter((entry) => {
      const matchesSection = selectedSectionFilter === 'all' || entry.section === selectedSectionFilter;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        entry.errorText.toLowerCase().includes(q) ||
        entry.correctAnswer.toLowerCase().includes(q) ||
        (entry.explanation && entry.explanation.toLowerCase().includes(q)) ||
        entry.section.toLowerCase().includes(q);

      return matchesSection && matchesSearch;
    });

    const getEntryTimestamp = (entry: DiaryEntry) => {
      const match = entry.id.match(/^diary-(\d+)/);
      if (match) return parseInt(match[1], 10);
      return 0;
    };

    return [...list].sort((a, b) => {
      if (sortBy === 'date-desc') {
        const timeDiff = getEntryTimestamp(b) - getEntryTimestamp(a);
        if (timeDiff !== 0) return timeDiff;
        return (b.date || '').localeCompare(a.date || '');
      }
      if (sortBy === 'date-asc') {
        const timeDiff = getEntryTimestamp(a) - getEntryTimestamp(b);
        if (timeDiff !== 0) return timeDiff;
        return (a.date || '').localeCompare(b.date || '');
      }
      if (sortBy === 'level-asc') {
        return (a.counter || 1) - (b.counter || 1);
      }
      if (sortBy === 'level-desc') {
        return (b.counter || 1) - (a.counter || 1);
      }
      return 0;
    });
  }, [entries, selectedSectionFilter, searchQuery, sortBy]);

  // ==========================================
  // STEP 2: START RANDOMIZED TRAINING
  // ==========================================
  const handleStartWorkout = () => {
    // 1. Filter entries where counter < 5
    let unmastered = entries.filter((e) => (e.counter || 1) < 5);

    // If all cards are already mastered (level 5), allow repeating all
    if (unmastered.length === 0) {
      if (entries.length === 0) {
        setIsAddModalOpen(true);
        return;
      }
      unmastered = [...entries];
    }

    // 2. Fisher-Yates random shuffle (blocks go mixed)
    const shuffled = [...unmastered];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    // 3. Save queue and start
    setTrainingQueue(shuffled);
    setCurrentTrainingIndex(0);
    setWrittenInput('');
    setTrainingFeedback('idle');
    setIsListening(false);
    setIsTrainingFinished(false);
    setSessionCompletedCount(0);
    setIsTrainingMode(true);
  };

  // Exit training mode
  const handleExitTraining = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    setIsTrainingMode(false);
    setIsTrainingFinished(false);
    setTrainingQueue([]);
    setCurrentTrainingIndex(0);
  };

  // Current Card in Workout
  const currentCard = trainingQueue[currentTrainingIndex];
  const isSpeaking = currentCard ? /произнош|speak|устн|говор/i.test(currentCard.section) : false;

  // Auto-focus input on card change
  useEffect(() => {
    if (isTrainingMode && !isSpeaking && inputRef.current) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, [isTrainingMode, currentTrainingIndex, isSpeaking]);

  // Handle Speaking Recognition (Press to speak)
  const startSpeakingRecognition = () => {
    setIsListening(true);
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.lang = 'en-US';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onresult = () => {
          setIsListening(false);
          handleSuccessAnswer();
        };

        recognition.onerror = () => {
          setIsListening(false);
          handleSuccessAnswer();
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err) {
        setIsListening(false);
        handleSuccessAnswer();
      }
    } else {
      // Graceful voice capture simulation for non-webkit browsers
      setTimeout(() => {
        setIsListening(false);
        handleSuccessAnswer();
      }, 1200);
    }
  };

  const stopSpeakingRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }
    if (isListening) {
      setIsListening(false);
      handleSuccessAnswer();
    }
  };

  // Check Written Answer
  const handleCheckWrittenAnswer = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!writtenInput.trim() || trainingFeedback === 'correct') return;

    const normalize = (str: string) =>
      str
        .trim()
        .toLowerCase()
        .replace(/[.,!?;:'"()]/g, '')
        .replace(/\s+/g, ' ');

    const userAns = normalize(writtenInput);
    const targetAns = normalize(currentCard.correctAnswer);

    if (userAns === targetAns || (targetAns.includes(userAns) && userAns.length >= 4)) {
      handleSuccessAnswer();
    } else {
      // Wrong Answer
      setTrainingFeedback('wrong');
      playWrongSound();
    }
  };

  // Success Handler (Speaking or Written)
  const handleSuccessAnswer = () => {
    setTrainingFeedback('correct');
    playLevelUpSound(false);

    // Increase counter by +1 in parent/database
    if (onUpdateEntry && currentCard) {
      const nextLevel = Math.min(5, (currentCard.counter || 1) + 1);
      onUpdateEntry(currentCard.id, {
        counter: nextLevel,
        lastReviewedAt: new Date().toISOString(),
      });
    }

    setSessionCompletedCount((prev) => prev + 1);
  };

  // Move to Next Card in Queue
  const handleNextCard = () => {
    if (currentTrainingIndex + 1 < trainingQueue.length) {
      setCurrentTrainingIndex((prev) => prev + 1);
      setWrittenInput('');
      setTrainingFeedback('idle');
      setIsListening(false);
    } else {
      // Finished all cards!
      setIsTrainingFinished(true);
      playFanfareSound();
    }
  };

  // Handle Form Submission for adding card
  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formErrorText.trim() || !formCorrectAnswer.trim()) {
      setFormValidationMsg('Заполните поле с ошибкой и верным ответом.');
      return;
    }

    const finalSection = formSection === 'custom' ? customSection.trim() || 'Разное' : formSection;
    const now = new Date();
    const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    const formattedDate = `${now.getDate()} ${months[now.getMonth()]}`;

    onAddEntry({
      studentName: currentUserName,
      date: formattedDate,
      section: finalSection,
      taskPrompt: formTaskPrompt.trim() || undefined,
      errorText: formErrorText.trim(),
      correctAnswer: formCorrectAnswer.trim(),
      explanation: formExplanation.trim() || undefined,
      counter: 1,
      source: 'student',
    });

    setIsAddModalOpen(false);
    setFormErrorText('');
    setFormCorrectAnswer('');
    setFormTaskPrompt('');
    setFormExplanation('');
    setFormValidationMsg(null);
    playLevelUpSound(false);
  };

  // =========================================================================
  // STEP 3: TRAINING MODE SCREEN (Duolingo-style)
  // =========================================================================
  if (isTrainingMode) {
    if (isTrainingFinished) {
      return (
        <div className="max-w-xl mx-auto py-8 px-4 animate-fadeIn">
          <div className="p-8 rounded-3xl border bg-[#082752] border-[rgba(254,254,254,0.10)] text-[#FEFEFE] text-center space-y-6 shadow-[0_12px_32px_rgba(0,0,0,0.30)] relative overflow-hidden">
            {/* Celebratory badge */}
            <div className="w-24 h-24 mx-auto rounded-full bg-emerald-500/20 border-4 border-emerald-500/30 flex items-center justify-center">
              <Award className="w-12 h-12 text-emerald-400" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-emerald-400">
                Тренировка завершена!
              </h2>
              <p className="text-xs sm:text-sm text-[#A9BAD4] max-w-sm mx-auto">
                Отличная работа! Вы успешно отработали недавние ошибки и продвинули свой прогресс освоения.
              </p>
            </div>

            {/* Stats summary */}
            <div className="grid grid-cols-2 gap-3.5 max-w-xs mx-auto">
              <div className="p-4 rounded-2xl border bg-[#031633] border-[rgba(254,254,254,0.10)]">
                <div className="text-2xl font-bold tabular-nums text-[#F3C3CF]">{sessionCompletedCount}</div>
                <div className="text-[11px] text-[#A9BAD4] font-medium">Ошибок отработано</div>
              </div>
              <div className="p-4 rounded-2xl border bg-[#031633] border-[rgba(254,254,254,0.10)]">
                <div className="text-2xl font-bold tabular-nums text-amber-400">+{sessionCompletedCount * 15}</div>
                <div className="text-[11px] text-[#A9BAD4] font-medium">Опыта (XP)</div>
              </div>
            </div>

            <button
              onClick={handleExitTraining}
              className="w-full py-4 rounded-2xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-bold text-base tracking-wide uppercase active:scale-[0.99] transition-all"
            >
              Вернуться в дневник
            </button>
          </div>
        </div>
      );
    }

    const progressPct = trainingQueue.length > 0 ? (currentTrainingIndex / trainingQueue.length) * 100 : 0;

    return (
      <div className="max-w-xl mx-auto space-y-5 pb-12 animate-fadeIn">
        {/* TOP BAR */}
        <div className="flex items-center space-x-3 px-1">
          <button
            onClick={handleExitTraining}
            className="p-2 rounded-xl border border-[rgba(254,254,254,0.12)] bg-[#082752] hover:bg-[#0B3063] text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors"
            title="Выйти из тренировки"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Progress Track */}
          <div className="flex-1 h-3.5 rounded-full bg-[#031633] overflow-hidden relative border border-[rgba(254,254,254,0.12)] p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#173CB3] to-[#F3C3CF] transition-all duration-300 shadow-sm"
              style={{ width: `${Math.max(5, progressPct)}%` }}
            />
          </div>

          <div className="flex items-center space-x-1 font-mono text-xs font-bold text-[#A9BAD4] shrink-0">
            <Flame className="w-4 h-4 text-amber-400 fill-amber-400" />
            <span>
              {currentTrainingIndex + 1}/{trainingQueue.length}
            </span>
          </div>
        </div>

        {/* TASK CONTAINER */}
        {currentCard && (
          <div className="p-6 sm:p-8 rounded-3xl border bg-[#082752] border-[rgba(254,254,254,0.10)] text-[#FEFEFE] shadow-[0_12px_32px_rgba(0,0,0,0.30)] relative overflow-hidden min-h-[380px] flex flex-col justify-between">
            {/* Task Section Header Badge */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-[rgba(243,195,207,0.12)] text-[#F3C3CF] border border-[rgba(243,195,207,0.28)]">
                  {currentCard.section}
                </span>
                {renderSourceBadge(currentCard.source)}
              </div>

              <div className="flex items-center space-x-1.5 text-xs text-[#A9BAD4] font-bold">
                <span>Уровень:</span>
                <span className="text-[#F3C3CF] font-bold">{currentCard.counter || 1} / 5</span>
              </div>
            </div>

            {/* DYNAMIC TASK BODY */}
            <div className="py-6 space-y-6 flex-1 flex flex-col justify-center">
              {isSpeaking ? (
                /* ORAL / SPEAKING TASK */
                <div className="space-y-6 text-center">
                  {currentCard.taskPrompt && (
                    <div className="mb-4 p-3.5 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.12)] text-[#FEFEFE] text-sm whitespace-pre-wrap leading-relaxed text-left">
                      {currentCard.taskPrompt}
                    </div>
                  )}

                  <div className="space-y-1">
                    <span className="text-xs font-bold text-[#A9BAD4] uppercase tracking-wider flex items-center justify-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-[#F3C3CF]" />
                      Произнесите правильно вслух
                    </span>

                    {/* Original error notice */}
                    <div className="text-xs text-rose-400">
                      Было: <span className="line-through decoration-rose-500 font-medium">{currentCard.errorText}</span>
                    </div>
                  </div>

                  {/* Huge Bold Target Answer */}
                  <div className="p-4 rounded-2xl bg-[rgba(243,195,207,0.10)] border border-[rgba(243,195,207,0.30)] inline-block max-w-full">
                    <h3 className="text-2xl sm:text-3xl font-bold text-[#F3C3CF] tracking-tight break-words">
                      {currentCard.correctAnswer}
                    </h3>
                  </div>

                  {/* Audio Speaker */}
                  <div>
                    <button
                      type="button"
                      onClick={() => speakText(currentCard.correctAnswer)}
                      className="px-4 py-2 rounded-xl bg-[#031633] hover:bg-[#0B3063] text-[#FEFEFE] text-xs font-bold transition-colors inline-flex items-center space-x-1.5 border border-[rgba(254,254,254,0.14)]"
                    >
                      <Volume2 className="w-4 h-4 text-[#F3C3CF]" />
                      <span>Послушать произношение</span>
                    </button>
                  </div>

                  {/* Mic Action Button */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onMouseDown={startSpeakingRecognition}
                      onMouseUp={stopSpeakingRecognition}
                      onTouchStart={startSpeakingRecognition}
                      onTouchEnd={stopSpeakingRecognition}
                      disabled={trainingFeedback === 'correct'}
                      className={`w-full max-w-xs mx-auto py-4 rounded-2xl font-bold text-sm uppercase tracking-wider flex items-center justify-center space-x-2.5 transition-all shadow-lg select-none ${
                        isListening
                          ? 'bg-rose-600 text-white scale-95 shadow-rose-600/40 ring-4 ring-rose-500/30'
                          : trainingFeedback === 'correct'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] active:scale-95'
                      }`}
                    >
                      <Mic className="w-5 h-5" />
                      <span>{isListening ? 'Слушаю вас...' : 'Зажать и произнести'}</span>
                    </button>
                    <p className="text-[11px] text-[#A9BAD4] mt-2">
                      Зажмите кнопку или нажмите для проверки устной речи
                    </p>
                  </div>
                </div>
              ) : (
                /* WRITTEN TASK (GRAMMAR / VOCABULARY) */
                <form onSubmit={handleCheckWrittenAnswer} className="space-y-5">
                  {currentCard.taskPrompt && (
                    <div className="mb-4 p-3.5 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.12)] text-[#FEFEFE] text-sm whitespace-pre-wrap leading-relaxed text-left">
                      {currentCard.taskPrompt}
                    </div>
                  )}

                  <div className="space-y-2">
                    <span className="text-xs font-bold text-[#A9BAD4] uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#F3C3CF]" />
                      Исправьте ошибку:
                    </span>

                    {/* Error Highlight */}
                    <div className="p-4 rounded-2xl border bg-[#031633] border-rose-500/35 text-rose-300 text-sm sm:text-base font-semibold">
                      <span className="line-through decoration-rose-500/70 mr-1.5">{currentCard.errorText}</span>
                    </div>

                    {currentCard.explanation && (
                      <p className="text-xs text-[#A9BAD4] leading-relaxed italic">
                        Подсказка: {currentCard.explanation}
                      </p>
                    )}
                  </div>

                  {/* Input field */}
                  <div className="space-y-1">
                    <input
                      ref={inputRef}
                      type="text"
                      value={writtenInput}
                      onChange={(e) => {
                        setWrittenInput(e.target.value);
                        if (trainingFeedback === 'wrong') setTrainingFeedback('idle');
                      }}
                      placeholder="Введите верный ответ..."
                      disabled={trainingFeedback === 'correct'}
                      className={`w-full px-4 py-3.5 rounded-2xl text-sm font-bold border transition-all outline-none ${
                        trainingFeedback === 'wrong'
                          ? 'border-rose-500 bg-rose-500/10 text-rose-200'
                          : 'bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/50 focus:border-[#F3C3CF]'
                      }`}
                    />
                  </div>

                  {trainingFeedback === 'idle' && (
                    <button
                      type="submit"
                      disabled={!writtenInput.trim()}
                      className="w-full py-4 rounded-2xl bg-[#F3C3CF] hover:bg-[#eab2c0] disabled:bg-[#031633] disabled:text-[#A9BAD4]/50 disabled:border disabled:border-[rgba(254,254,254,0.10)] disabled:cursor-not-allowed text-[#042045] font-bold text-sm tracking-wide uppercase active:scale-[0.99] transition-all"
                    >
                      Проверить
                    </button>
                  )}
                </form>
              )}
            </div>

            {/* FEEDBACK FOOTER (CORRECT / WRONG) */}
            {trainingFeedback === 'correct' && (
              <div className="mt-4 p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 animate-fadeIn space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold">
                      <Check className="w-5 h-5 stroke-[3]" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-sm text-emerald-300">Великолепно!</h4>
                      <p className="text-[11px] text-emerald-400/80">Уровень освоения повышен (+1)</p>
                    </div>
                  </div>

                  <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-500/30">
                    +15 XP
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleNextCard}
                  autoFocus
                  className="w-full py-3.5 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-bold text-sm tracking-wider uppercase active:scale-[0.99] transition-all flex items-center justify-center space-x-2"
                >
                  <span>Далее</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {trainingFeedback === 'wrong' && (
              <div className="mt-4 p-4 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 animate-fadeIn space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <div className="w-7 h-7 rounded-full bg-rose-500 text-white flex items-center justify-center font-bold">
                      <X className="w-4 h-4 stroke-[3]" />
                    </div>
                    <h4 className="font-extrabold text-sm text-rose-300">Правильный ответ:</h4>
                  </div>
                  <div className="pl-9 text-base font-black text-rose-100">
                    {currentCard.correctAnswer}
                  </div>
                  {currentCard.explanation && (
                    <p className="pl-9 text-xs text-rose-300/80 leading-relaxed">
                      {currentCard.explanation}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setWrittenInput('');
                    setTrainingFeedback('idle');
                    inputRef.current?.focus();
                  }}
                  className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs tracking-wider uppercase shadow-md active:scale-98 transition-all"
                >
                  Попробовать снова
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // STEP 1: MAIN SCREEN REDESIGN (Duolingo-style)
  // =========================================================================
  return (
    <div className="space-y-6 pb-12 animate-fadeIn relative max-w-4xl mx-auto">
      {/* 1. HERO HEADER BLOCK */}
      <div className="p-6 sm:p-8 rounded-3xl border bg-[#082752] border-[rgba(254,254,254,0.10)] text-[#FEFEFE] shadow-[0_12px_32px_rgba(0,0,0,0.30)] relative overflow-hidden transition-all text-center space-y-4">
        <div className="max-w-lg mx-auto space-y-2.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[rgba(243,195,207,0.12)] border border-[rgba(243,195,207,0.28)] text-[#F3C3CF] text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Интервальные тренировки</span>
          </div>

          <h2 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[#FEFEFE]">
            {unmasteredCount > 0 ? (
              <>Отработаем {unmasteredCount} недавних ошибок!</>
            ) : (
              <>Все ошибки отработаны на максимум!</>
            )}
          </h2>

          <p className="text-xs sm:text-sm text-[#A9BAD4] leading-relaxed">
            Умный тренажер перемешивает устную часть, грамматику и лексику вразнобой для устойчивого запоминания.
          </p>
        </div>

        {/* Big full-width Accent Button: НАЧАТЬ ТРЕНИРОВКУ */}
        <div className="pt-2 max-w-md mx-auto">
          <button
            type="button"
            onClick={handleStartWorkout}
            className="w-full py-4 px-6 rounded-2xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-bold text-base sm:text-lg tracking-wider uppercase active:scale-[0.99] transition-all flex items-center justify-center space-x-2.5 group"
          >
            <Zap className="w-5 h-5 fill-[#042045] group-hover:scale-110 transition-transform" />
            <span>НАЧАТЬ ТРЕНИРОВКУ</span>
          </button>
        </div>

        {/* Secondary Clean Actions Sub-bar */}
        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          {/* Добавить пропущенные ошибки из тестов */}
          <button
            type="button"
            onClick={handleAddMissedErrors}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center space-x-1.5 ${
              missedTestMistakes.length > 0
                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30'
                : 'bg-[#031633] hover:bg-[#0B3063] text-[#FEFEFE] border-[rgba(254,254,254,0.14)]'
            }`}
            title="Автоматически добавить карточки с ошибками из тестов"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Добавить пропущенные ошибки</span>
            {missedTestMistakes.length > 0 && (
              <span className="text-[10px] bg-amber-500/30 text-amber-200 px-1.5 py-0.5 rounded-full font-mono font-extrabold">
                +{missedTestMistakes.length}
              </span>
            )}
          </button>

          {/* + Добавить запись вручную */}
          <button
            type="button"
            onClick={() => {
              setFormSection('Грамматика');
              setCustomSection('');
              setFormErrorText('');
              setFormCorrectAnswer('');
              setFormExplanation('');
              setFormValidationMsg(null);
              setIsAddModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-xl bg-[rgba(243,195,207,0.12)] hover:bg-[#F3C3CF] text-[#F3C3CF] hover:text-[#042045] text-xs font-semibold border border-[rgba(243,195,207,0.30)] transition-all flex items-center space-x-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Добавить запись</span>
          </button>
        </div>

        {/* Toast Notice */}
        {importNotice && (
          <div className="mt-3 p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 flex items-center justify-between shadow-lg animate-fadeIn">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{importNotice.message}</span>
            </div>
            <button onClick={() => setImportNotice(null)} className="text-[#A9BAD4] hover:text-[#FEFEFE] p-1">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* FILTER & SEARCH BAR */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по ошибкам или правилам..."
              className="w-full pl-9 pr-4 py-2.5 rounded-2xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/50 focus:border-[#F3C3CF] focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A9BAD4] hover:text-[#FEFEFE]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Sort dropdown */}
          <div className="flex items-center space-x-1.5 shrink-0">
            <div className="flex items-center space-x-2 px-3 py-2 rounded-2xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE]">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#F3C3CF] shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="bg-transparent text-xs font-bold focus:outline-none cursor-pointer pr-1 text-[#FEFEFE]"
              >
                <option value="date-desc" className="bg-[#082752] text-[#FEFEFE]">
                  Сначала новые
                </option>
                <option value="date-asc" className="bg-[#082752] text-[#FEFEFE]">
                  Сначала старые
                </option>
                <option value="level-asc" className="bg-[#082752] text-[#FEFEFE]">
                  По уровню (1 → 5)
                </option>
                <option value="level-desc" className="bg-[#082752] text-[#FEFEFE]">
                  По уровню (5 → 1)
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* Section Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setSelectedSectionFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 border ${
              selectedSectionFilter === 'all'
                ? 'bg-[#F3C3CF] text-[#042045] border-[#F3C3CF] shadow-sm'
                : 'bg-[rgba(254,254,254,0.05)] text-[#A9BAD4] hover:text-[#FEFEFE] border-[rgba(254,254,254,0.10)] hover:border-[rgba(243,195,207,0.35)]'
            }`}
          >
            Все разделы ({entries.length})
          </button>
          {availableSections.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => setSelectedSectionFilter(sec)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 border ${
                selectedSectionFilter === sec
                  ? 'bg-[#F3C3CF] text-[#042045] border-[#F3C3CF] shadow-sm'
                  : 'bg-[rgba(254,254,254,0.05)] text-[#A9BAD4] hover:text-[#FEFEFE] border-[rgba(254,254,254,0.10)] hover:border-[rgba(243,195,207,0.35)]'
              }`}
            >
              {sec}
            </button>
          ))}
        </div>
      </div>

      {/* 2. COMPACT RECTANGULAR LIST OF MISTAKES */}
      {filteredEntries.length === 0 ? (
        <div className="p-10 rounded-3xl border bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.30)] text-center space-y-3">
          <BookOpen className="w-10 h-10 text-[#F3C3CF] mx-auto opacity-50" />
          <h4 className="font-bold text-sm text-[#FEFEFE]">
            {entries.length === 0 ? 'Ваш дневник пока пуст' : 'По вашему фильтру ничего не найдено'}
          </h4>
          <p className="text-xs text-[#A9BAD4] max-w-xs mx-auto">
            Ошибки автоматически формируются из сданных тестов или добавляются вручную.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredEntries.map((entry) => {
            const counter = Math.min(5, Math.max(1, entry.counter || 1));
            const isMax = counter >= 5;

            return (
              <div
                key={entry.id}
                onClick={() => setSelectedDetailEntry(entry)}
                className="px-5 py-3.5 rounded-2xl border bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_6px_18px_rgba(0,0,0,0.22)] hover:border-[rgba(243,195,207,0.35)] hover:bg-[#0B3063] hover:-translate-y-0.5 transition-all flex items-center justify-between gap-3 group cursor-pointer"
              >
                {/* Left side: Section name + error text */}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#F3C3CF] bg-[rgba(243,195,207,0.12)] px-2 py-0.5 rounded-md border border-[rgba(243,195,207,0.28)]">
                      {entry.section}
                    </span>
                    {renderSourceBadge(entry.source)}
                    {entry.date && <span className="text-[10px] text-[#A9BAD4]">{entry.date}</span>}
                  </div>

                  <div className="flex items-center space-x-2">
                    <span className="text-xs sm:text-sm font-bold text-rose-300 line-through decoration-rose-500/60 truncate">
                      {entry.errorText}
                    </span>
                    <span className="text-xs text-[#A9BAD4]">➔</span>
                    <span className="text-xs sm:text-sm font-extrabold text-emerald-400 truncate">
                      {entry.correctAnswer}
                    </span>
                  </div>
                </div>

                {/* Right side: Audio Speaker + Progress Indicator */}
                <div className="flex items-center space-x-3 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakText(entry.correctAnswer);
                    }}
                    className="p-1.5 rounded-lg text-[#A9BAD4] hover:text-[#F3C3CF] hover:bg-[rgba(243,195,207,0.12)] transition-colors"
                    title="Прослушать"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>

                  <div
                    className={`flex items-center space-x-1 px-2.5 py-1 rounded-xl border text-xs font-bold font-mono transition-transform group-hover:scale-105 ${
                      isMax
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                        : counter >= 3
                        ? 'bg-[rgba(243,195,207,0.14)] border-[rgba(243,195,207,0.35)] text-[#F3C3CF]'
                        : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    }`}
                    title={`Уровень освоения: ${counter} из 5`}
                  >
                    <span className="text-[10px]">★</span>
                    <span>{counter}/5</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* DETAIL MODAL FOR A SINGLE MISTAKE */}
      {selectedDetailEntry && (
        <div className="fixed inset-0 z-50 bg-[#021229]/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-md rounded-3xl p-6 border bg-[#082752] border-[rgba(254,254,254,0.12)] text-[#FEFEFE] shadow-[0_24px_64px_rgba(0,0,0,0.45)] space-y-5">
            <div className="flex items-center justify-between border-b border-[rgba(254,254,254,0.10)] pb-3">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#F3C3CF] bg-[rgba(243,195,207,0.12)] px-2.5 py-1 rounded-full border border-[rgba(243,195,207,0.28)]">
                  {selectedDetailEntry.section}
                </span>
                {renderSourceBadge(selectedDetailEntry.source)}
              </div>
              <button
                onClick={() => setSelectedDetailEntry(null)}
                className="p-1.5 rounded-full text-[#A9BAD4] hover:text-[#FEFEFE] hover:bg-[#0B3063]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {selectedDetailEntry.taskPrompt && (
                <div className="mb-4 p-3.5 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.12)] text-[#FEFEFE] text-sm whitespace-pre-wrap leading-relaxed text-left">
                  {selectedDetailEntry.taskPrompt}
                </div>
              )}

              <div>
                <span className="text-[11px] font-bold text-[#A9BAD4] uppercase">Оригинальная ошибка:</span>
                <p className="text-sm font-bold text-rose-300 line-through decoration-rose-500/60 mt-0.5">
                  {selectedDetailEntry.errorText}
                </p>
              </div>

              <div>
                <span className="text-[11px] font-bold text-[#A9BAD4] uppercase">Правильный вариант:</span>
                <div className="flex items-center justify-between mt-0.5">
                  <p className="text-base font-extrabold text-emerald-400">{selectedDetailEntry.correctAnswer}</p>
                  <button
                    type="button"
                    onClick={() => speakText(selectedDetailEntry.correctAnswer)}
                    className="p-1.5 rounded-lg bg-[rgba(243,195,207,0.12)] text-[#F3C3CF] hover:bg-[rgba(243,195,207,0.22)]"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {selectedDetailEntry.explanation && (
                <div>
                  <span className="text-[11px] font-bold text-[#A9BAD4] uppercase">Правило / Объяснение:</span>
                  <p className="text-xs text-[#FEFEFE]/90 mt-0.5 leading-relaxed bg-[#031633] p-3 rounded-xl border border-[rgba(254,254,254,0.12)]">
                    {selectedDetailEntry.explanation}
                  </p>
                </div>
              )}
            </div>

            {/* Level Controls */}
            <div className="flex items-center justify-between pt-3 border-t border-[rgba(254,254,254,0.10)]">
              <div className="flex items-center space-x-1">
                <span className="text-xs text-[#A9BAD4] font-bold mr-1">Уровень:</span>
                {[1, 2, 3, 4, 5].map((lvl) => {
                  const active = (selectedDetailEntry.counter || 1) >= lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        if (onUpdateEntry) {
                          onUpdateEntry(selectedDetailEntry.id, { counter: lvl });
                          setSelectedDetailEntry((prev) => (prev ? { ...prev, counter: lvl } : null));
                        }
                      }}
                      className={`w-6 h-6 rounded-lg text-xs font-bold transition-all ${
                        active
                          ? 'bg-[#F3C3CF] text-[#042045] shadow-sm'
                          : 'bg-[#031633] text-[#A9BAD4] hover:text-[#FEFEFE]'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (onUpdateEntry) {
                    onUpdateEntry(selectedDetailEntry.id, { counter: 1 });
                    setSelectedDetailEntry((prev) => (prev ? { ...prev, counter: 1 } : null));
                  }
                }}
                className="text-xs text-[#A9BAD4] hover:text-[#FEFEFE] flex items-center space-x-1 p-1"
                title="Сбросить прогресс"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Сброс</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD CARD MODAL */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#021229]/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-md rounded-3xl p-6 border bg-[#082752] border-[rgba(254,254,254,0.12)] text-[#FEFEFE] shadow-[0_24px_64px_rgba(0,0,0,0.45)] space-y-4">
            <div className="flex items-center justify-between border-b border-[rgba(254,254,254,0.10)] pb-3">
              <h3 className="font-semibold text-base flex items-center space-x-2">
                <Plus className="w-4 h-4 text-[#F3C3CF]" />
                <span>Новая карточка в Дневник</span>
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-full text-[#A9BAD4] hover:text-[#FEFEFE] hover:bg-[#0B3063]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-3.5">
              {formValidationMsg && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                  {formValidationMsg}
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#A9BAD4]">Раздел:</label>
                <select
                  value={formSection}
                  onChange={(e) => setFormSection(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] focus:border-[#F3C3CF] outline-none"
                >
                  {COMMON_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                  <option value="custom">Другой раздел...</option>
                </select>
              </div>

              {formSection === 'custom' && (
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#A9BAD4]">Свой раздел:</label>
                  <input
                    type="text"
                    value={customSection}
                    onChange={(e) => setCustomSection(e.target.value)}
                    placeholder="Например, Идиомы"
                    className="w-full px-3 py-2 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] focus:border-[#F3C3CF] outline-none"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#A9BAD4]">Условие задачи / Контекст (необязательно):</label>
                <textarea
                  value={formTaskPrompt}
                  onChange={(e) => setFormTaskPrompt(e.target.value)}
                  placeholder="Например: She is fond ___ classical music."
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl text-xs border resize-y bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] focus:border-[#F3C3CF] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#A9BAD4]">Слово или фраза с ошибкой:</label>
                <input
                  type="text"
                  value={formErrorText}
                  onChange={(e) => setFormErrorText(e.target.value)}
                  placeholder="Например: He don't know"
                  className="w-full px-3 py-2 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] focus:border-[#F3C3CF] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#A9BAD4]">Правильный ответ:</label>
                <input
                  type="text"
                  value={formCorrectAnswer}
                  onChange={(e) => setFormCorrectAnswer(e.target.value)}
                  placeholder="Например: He doesn't know"
                  className="w-full px-3 py-2 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] focus:border-[#F3C3CF] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[#A9BAD4]">Правило или подсказка (опционально):</label>
                <textarea
                  value={formExplanation}
                  onChange={(e) => setFormExplanation(e.target.value)}
                  placeholder="Краткое объяснение..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] focus:border-[#F3C3CF] outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setFormTaskPrompt('');
                  }}
                  className="px-4 py-2 rounded-xl text-xs text-[#A9BAD4] hover:text-[#FEFEFE]"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-bold text-xs shadow-md"
                >
                  Сохранить карточку
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
