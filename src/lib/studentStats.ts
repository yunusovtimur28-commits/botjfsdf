import { Badge, DiaryEntry, ExamBlockScore, Homework, Submission } from '../types';
import { formatRussianDate, getTodayDateString } from './dateUtils';

export interface StudentIdentity {
  id?: string;
  name?: string;
  login?: string;
  telegramHandle?: string;
}

const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const SHORT_MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];

const RUSSIAN_MONTH_KEYS: Record<string, number> = {
  янв: 0,
  фев: 1,
  мар: 2,
  апр: 3,
  май: 4,
  мая: 4,
  июн: 5,
  июл: 6,
  авг: 7,
  сен: 8,
  окт: 9,
  ноя: 10,
  дек: 11,
};

function normalizeHandleOrName(val?: string): string {
  return (val || '').trim().toLowerCase().replace(/^@+/, '');
}

export function isGradedStatus(status?: string): boolean {
  const s = (status || '').trim().toLowerCase();
  return s === 'graded' || s === 'reviewed' || s === 'проверено';
}

export function isSubmittedStatus(status?: string): boolean {
  const s = (status || '').trim().toLowerCase();
  return (
    s === 'pending' ||
    s === 'submitted' ||
    s === 'на проверке' ||
    s === 'сдано' ||
    isGradedStatus(s)
  );
}

export function doesSubmissionBelongToStudent(
  sub: Submission,
  identity: StudentIdentity
): boolean {
  if (!sub) return false;

  if (identity.id && sub.studentId && sub.studentId === identity.id) {
    return true;
  }

  const normTargets = new Set<string>();
  const nName = normalizeHandleOrName(identity.name);
  const nLogin = normalizeHandleOrName(identity.login);
  const nTg = normalizeHandleOrName(identity.telegramHandle);
  if (nName) normTargets.add(nName);
  if (nLogin) normTargets.add(nLogin);
  if (nTg) normTargets.add(nTg);

  if (normTargets.size === 0) return false;

  const subName = normalizeHandleOrName(sub.studentName);
  const subLogin = normalizeHandleOrName(sub.studentLogin);

  return (Boolean(subName) && normTargets.has(subName)) || (Boolean(subLogin) && normTargets.has(subLogin));
}

export function parseDateInfo(
  dateStr?: string,
  fallbackId?: string,
  fallbackMonthHint?: string
): {
  timestamp: number;
  month: string;
  monthSortKey: number;
  dateLabel: string;
  fullDateLabel: string;
} {
  const now = new Date();
  const currentYear = now.getFullYear();

  const extractYearFromHint = (hint?: string): number => {
    if (!hint) return currentYear;
    const m = hint.match(/\b(20\d{2})\b/);
    return m ? parseInt(m[1], 10) : currentYear;
  };

  const hintYear = extractYearFromHint(fallbackMonthHint);

  const buildResult = (d: Date) => {
    const year = d.getFullYear();
    const monthIdx = d.getMonth();
    const day = d.getDate();
    const month = `${MONTH_NAMES[monthIdx]} ${year}`;
    const shortMonth = SHORT_MONTHS[monthIdx];
    const dateLabel = `${day} ${shortMonth}`;
    const isoDay = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const fullDateLabel = formatRussianDate(isoDay) || dateLabel;
    return {
      timestamp: d.getTime(),
      month,
      monthSortKey: year * 12 + monthIdx,
      dateLabel,
      fullDateLabel,
    };
  };

  if (dateStr && dateStr.trim()) {
    const trimmed = dateStr.trim();
    const lower = trimmed.toLowerCase();

    if (lower.includes('сегодня') || lower.includes('только что') || lower.includes('старт')) {
      return buildResult(now);
    }

    if (lower.includes('вчера')) {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return buildResult(y);
    }

    // DD.MM.YYYY
    const dotMatch = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:.*?\b(\d{1,2}):(\d{2}))?/);
    if (dotMatch) {
      const day = parseInt(dotMatch[1], 10);
      const monthIdx = parseInt(dotMatch[2], 10) - 1;
      const year = parseInt(dotMatch[3], 10);
      const hour = dotMatch[4] ? parseInt(dotMatch[4], 10) : 12;
      const min = dotMatch[5] ? parseInt(dotMatch[5], 10) : 0;
      const parsed = new Date(year, monthIdx, day, hour, min);
      if (!isNaN(parsed.getTime())) return buildResult(parsed);
    }

    // ISO date YYYY-MM-DD...
    if (/^\d{4}-\d{1,2}-\d{1,2}/.test(trimmed)) {
      const iso = new Date(trimmed);
      if (!isNaN(iso.getTime())) return buildResult(iso);
    }

    // Russian short/full month e.g. "9 дек., 14:15" or "03 Авг 2026"
    for (const [key, monthIdx] of Object.entries(RUSSIAN_MONTH_KEYS)) {
      if (lower.includes(key)) {
        const dayMatch = trimmed.match(/(\d{1,2})\s+[А-Яа-яёЁ]+/);
        const yearMatch = trimmed.match(/\b(20\d{2})\b/);
        const timeMatch = trimmed.match(/\b(\d{1,2}):(\d{2})\b/);
        const day = dayMatch ? parseInt(dayMatch[1], 10) : 1;
        const year = yearMatch ? parseInt(yearMatch[1], 10) : hintYear;
        const hour = timeMatch ? parseInt(timeMatch[1], 10) : 12;
        const min = timeMatch ? parseInt(timeMatch[2], 10) : 0;
        const parsed = new Date(year, monthIdx, day, hour, min);
        if (!isNaN(parsed.getTime())) return buildResult(parsed);
      }
    }

    // Generic Date fallback
    const generic = new Date(trimmed);
    if (!isNaN(generic.getTime())) return buildResult(generic);
  }

  // Fallback to timestamp embedded in id like "sub-1733770000000"
  if (fallbackId) {
    const idMatch = fallbackId.match(/(\d{13})/);
    if (idMatch) {
      const ms = parseInt(idMatch[1], 10);
      if (!isNaN(ms) && ms > 1500000000000) {
        return buildResult(new Date(ms));
      }
    }
  }

  return buildResult(now);
}

export function getSubmissionTimestamp(sub: Submission, hw?: Homework): number {
  return parseDateInfo(sub.teacherCheckedAt || sub.submittedAt, sub.id, hw?.month).timestamp;
}

export function deduplicateStudentSubmissions(
  submissions: Submission[],
  homeworks: Homework[] = []
): Submission[] {
  const hwMap = new Map(homeworks.map((h) => [h.id, h]));
  const byHwKey = new Map<string, Submission>();

  submissions.forEach((sub) => {
    if (!isSubmittedStatus(sub.status)) return;
    const key = (sub.homeworkId && sub.homeworkId.trim()) ? sub.homeworkId.trim() : sub.id;
    const existing = byHwKey.get(key);
    if (!existing) {
      byHwKey.set(key, sub);
      return;
    }

    const existingGraded = isGradedStatus(existing.status);
    const currentGraded = isGradedStatus(sub.status);

    if (currentGraded && !existingGraded) {
      byHwKey.set(key, sub);
      return;
    }
    if (existingGraded && !currentGraded) {
      return;
    }

    const existingTs = getSubmissionTimestamp(existing, hwMap.get(existing.homeworkId));
    const currentTs = getSubmissionTimestamp(sub, hwMap.get(sub.homeworkId));
    if (currentTs >= existingTs) {
      byHwKey.set(key, sub);
    }
  });

  return Array.from(byHwKey.values());
}

export interface StudentHomeworkStats {
  uniqueSubmissions: Submission[];
  submittedCount: number;
  gradedUniqueSubmissions: Submission[];
  gradedCount: number;
  scoredSubmissions: Submission[];
  averageScorePercent: number;
}

export function computeStudentHomeworkStats(
  submissions: Submission[],
  homeworks: Homework[],
  identity?: StudentIdentity
): StudentHomeworkStats {
  const scoped = identity
    ? submissions.filter((s) => doesSubmissionBelongToStudent(s, identity))
    : submissions;

  const uniqueSubmissions = deduplicateStudentSubmissions(scoped, homeworks);
  const gradedUniqueSubmissions = uniqueSubmissions.filter((s) => isGradedStatus(s.status));
  const scoredSubmissions = gradedUniqueSubmissions.filter(
    (s) => s.totalScore != null || s.testScore != null
  );

  const hwMap = new Map(homeworks.map((h) => [h.id, h]));
  const averageScorePercent =
    scoredSubmissions.length > 0
      ? Math.round(
          scoredSubmissions.reduce((acc, sub) => {
            const hw = hwMap.get(sub.homeworkId);
            const score = Number(sub.totalScore != null ? sub.totalScore : sub.testScore || 0);
            const max = resolveMaxScore(sub, hw);
            return acc + Math.min(100, Math.max(0, (score / max) * 100));
          }, 0) / scoredSubmissions.length
        )
      : 0;

  return {
    uniqueSubmissions,
    submittedCount: uniqueSubmissions.length,
    gradedUniqueSubmissions,
    gradedCount: gradedUniqueSubmissions.length,
    scoredSubmissions,
    averageScorePercent,
  };
}

export function resolveMaxScore(sub: Submission, hw?: Homework): number {
  if (sub.maxScore && sub.maxScore > 0) return sub.maxScore;
  if (hw?.maxPoints && hw.maxPoints > 0) return hw.maxPoints;
  const rawScore = Number(sub.totalScore != null ? sub.totalScore : sub.testScore || 0);
  if (rawScore > 20) return 100;
  return 14;
}

export function resolveSubmissionBlocks(sub: Submission, hw?: Homework): Set<string> {
  const blocks = new Set<string>();

  const normalizeBlock = (b?: string) => {
    const val = (b || '').trim().toLowerCase();
    if (val === 'grammar' || val === 'vocabulary' || val === 'grammar_vocabulary') {
      return 'grammar_vocabulary';
    }
    if (val === 'speaking' || val === 'говорение') return 'speaking';
    if (val === 'writing' || val === 'written' || val === 'письмо') return 'writing';
    if (val === 'listening' || val === 'аудирование') return 'listening';
    if (val === 'reading' || val === 'чтение') return 'reading';
    return val;
  };

  if (hw?.block) {
    blocks.add(normalizeBlock(hw.block));
  }

  if (hw?.tasks && hw.tasks.length > 0) {
    hw.tasks.forEach((t) => {
      if (t.block) blocks.add(normalizeBlock(t.block));
      if (t.taskType === 'speaking') blocks.add('speaking');
      if (t.taskType === 'written') blocks.add('writing');
      if (t.taskType === 'listening_match') blocks.add('listening');
      if (t.taskType === 'match_headings' || t.taskType === 'sentence_gaps') blocks.add('reading');
      if (
        t.taskType === 'test' ||
        t.taskType === 'gap_fill' ||
        t.taskType === 'ege_gap_fill' ||
        t.taskType === 'text_bank' ||
        t.taskType === 'bracket_gaps'
      ) {
        blocks.add('grammar_vocabulary');
      }
    });
  }

  // Content-level detection
  const hasVoiceAnswer =
    Boolean(sub.speakingAudioUrl?.trim() || sub.speakingAudioBase64?.trim()) ||
    Boolean(
      sub.taskAnswers &&
        Object.values(sub.taskAnswers).some((ans) =>
          Boolean(ans?.voiceAudioUrl?.trim() || ans?.voiceAudioBase64?.trim())
        )
    );
  if (hasVoiceAnswer || sub.type === 'speaking') {
    blocks.add('speaking');
  }

  const hasWritingContent = Boolean(
    sub.essayText?.trim() ||
      sub.writtenFileUrl?.trim() ||
      (sub.writtenImageUrls && sub.writtenImageUrls.length > 0)
  );
  if (hasWritingContent || (!hw && sub.type === 'written')) {
    blocks.add('writing');
  }

  if (sub.type === 'test' || Boolean(sub.testAnswers && Object.keys(sub.testAnswers).length > 0)) {
    blocks.add('grammar_vocabulary');
  }

  if (blocks.size === 0) {
    if (sub.type === 'speaking') blocks.add('speaking');
    else if (sub.type === 'written') blocks.add('writing');
    else blocks.add('grammar_vocabulary');
  }

  return blocks;
}

export function getPrimaryBlock(sub: Submission, hw?: Homework): string {
  if (hw?.block) {
    const b = hw.block.toLowerCase();
    if (b === 'grammar' || b === 'vocabulary') return 'grammar_vocabulary';
    return b;
  }
  if (sub.type === 'speaking') return 'speaking';
  if (sub.type === 'written') return 'writing';
  return 'grammar_vocabulary';
}

export interface ComputeBadgesParams {
  uniqueSubmissions: Submission[];
  homeworks: Homework[];
  diaryEntries?: DiaryEntry[];
  streakDays: number;
  maxStreakDays?: number;
  firstLoginDate?: string;
  addedAt?: string;
  lastVisitDate?: string;
  simulatorCompletedAt?: string;
  examProgress?: ExamBlockScore[];
}

export function computeStudentBadges({
  uniqueSubmissions,
  homeworks,
  diaryEntries = [],
  streakDays,
  maxStreakDays = 0,
  firstLoginDate,
  addedAt,
  lastVisitDate,
  simulatorCompletedAt,
  examProgress = [],
}: ComputeBadgesParams): Badge[] {
  const hwMap = new Map(homeworks.map((h) => [h.id, h]));

  const sortedSubs = [...uniqueSubmissions].sort(
    (a, b) => getSubmissionTimestamp(a, hwMap.get(a.homeworkId)) - getSubmissionTimestamp(b, hwMap.get(b.homeworkId))
  );

  const formatSubDate = (sub?: Submission): string | undefined => {
    if (!sub) return undefined;
    const hw = hwMap.get(sub.homeworkId);
    const info = parseDateInfo(sub.teacherCheckedAt || sub.submittedAt, sub.id, hw?.month);
    return info.fullDateLabel;
  };

  // 1. Старт обучения
  const cleanAddedAt = addedAt && addedAt !== 'Сегодня' ? addedAt : undefined;
  const earliestSub = sortedSubs[0];
  const earliestDiary = [...diaryEntries].sort(
    (a, b) => parseDateInfo(a.date, a.id).timestamp - parseDateInfo(b.date, b.id).timestamp
  )[0];

  const startFormatted =
    formatRussianDate(firstLoginDate) ||
    formatRussianDate(cleanAddedAt) ||
    formatSubDate(earliestSub) ||
    (earliestDiary ? parseDateInfo(earliestDiary.date, earliestDiary.id).fullDateLabel : undefined) ||
    formatRussianDate(getTodayDateString());

  // 2. Спринтер 7 Дней
  const effectiveStreak = Math.max(1, streakDays || 1, maxStreakDays || 0);
  const isSprinterUnlocked = effectiveStreak >= 7;
  const sprinterDate = isSprinterUnlocked
    ? formatRussianDate(lastVisitDate) || formatSubDate(sortedSubs[sortedSubs.length - 1]) || formatRussianDate(getTodayDateString())
    : undefined;

  // Helper to find earliest submission matching a block
  const findFirstByBlock = (targetBlock: string): Submission | undefined => {
    return sortedSubs.find((sub) => resolveSubmissionBlocks(sub, hwMap.get(sub.homeworkId)).has(targetBlock));
  };

  // 3. Король Speaking
  const firstSpeakingSub = findFirstByBlock('speaking');
  const isSpeakingUnlocked = Boolean(firstSpeakingSub);

  // 4. Мастер Эссе
  const firstWritingSub = findFirstByBlock('writing');
  const isWritingUnlocked = Boolean(firstWritingSub);

  // 5. Грамматический ниндзя (Grammar & Vocabulary / Tests / Training in Diary or Simulator)
  const firstGrammarSub = findFirstByBlock('grammar_vocabulary');
  const trainedDiaryEntry = diaryEntries.find(
    (e) => Boolean(e.lastReviewedAt) || (typeof e.counter === 'number' && e.counter > 1)
  );
  const isNinjaUnlocked = Boolean(firstGrammarSub || trainedDiaryEntry || simulatorCompletedAt);
  const ninjaDate =
    formatSubDate(firstGrammarSub) ||
    (trainedDiaryEntry
      ? parseDateInfo(trainedDiaryEntry.lastReviewedAt || trainedDiaryEntry.date, trainedDiaryEntry.id).fullDateLabel
      : undefined) ||
    (simulatorCompletedAt ? parseDateInfo(simulatorCompletedAt).fullDateLabel : undefined);

  // 6. Мастер Аудирования
  const firstListeningSub = findFirstByBlock('listening');
  const isListeningUnlocked = Boolean(firstListeningSub);

  // 7. Мастер Чтения
  const firstReadingSub = findFirstByBlock('reading');
  const isReadingUnlocked = Boolean(firstReadingSub);

  // 8. Активист курса (5 сданных ДЗ)
  const submittedCount = sortedSubs.length;
  const fifthSub = sortedSubs[4];
  const isFiveHwsUnlocked = submittedCount >= 5;

  // 9. Высокий балл (85%+)
  let bestPct = 0;
  let highScoreDate: string | undefined;

  sortedSubs.forEach((sub) => {
    if (!isGradedStatus(sub.status)) return;
    if (sub.totalScore == null && sub.testScore == null) return;
    const hw = hwMap.get(sub.homeworkId);
    const score = Number(sub.totalScore != null ? sub.totalScore : sub.testScore || 0);
    const max = resolveMaxScore(sub, hw);
    const pct = Math.round(Math.min(100, Math.max(0, (score / max) * 100)));
    if (pct > bestPct) bestPct = pct;
    if (pct >= 85 && !highScoreDate) {
      highScoreDate = formatSubDate(sub);
    }
  });

  examProgress.forEach((ep) => {
    const pct = Math.round(Math.min(100, Math.max(0, ep.total)));
    if (pct > bestPct) bestPct = pct;
    if (pct >= 85 && !highScoreDate) {
      highScoreDate = parseDateInfo(ep.date).fullDateLabel;
    }
  });

  const isHighScoreUnlocked = bestPct >= 85;

  return [
    {
      id: 'b-welcome',
      title: 'Старт обучения',
      description: 'Первый вход и начало подготовки на платформе «Делай и Точка»',
      iconName: 'Rocket',
      unlocked: true,
      unlockedAt: startFormatted,
    },
    {
      id: 'b1',
      title: 'Спринтер 7 Дней',
      description: 'Занимайся на платформе 7 дней подряд без пропусков',
      iconName: 'Flame',
      unlocked: isSprinterUnlocked,
      unlockedAt: sprinterDate,
      progressCurrent: Math.min(effectiveStreak, 7),
      progressTarget: 7,
      progressLabel: `Выполнено: ${Math.min(effectiveStreak, 7)} из 7 дн.`,
    },
    {
      id: 'b2',
      title: 'Король Speaking',
      description: 'Сдай хотя бы 1 устное задание или голосовой ответ',
      iconName: 'Crown',
      unlocked: isSpeakingUnlocked,
      unlockedAt: formatSubDate(firstSpeakingSub),
    },
    {
      id: 'b4',
      title: 'Мастер Эссе',
      description: 'Сдай хотя бы 1 письменную работу из блока Writing',
      iconName: 'Feather',
      unlocked: isWritingUnlocked,
      unlockedAt: formatSubDate(firstWritingSub),
    },
    {
      id: 'b3',
      title: 'Грамматический ниндзя',
      description: 'Сдай ДЗ по грамматике и лексике, тест или тренировку',
      iconName: 'Zap',
      unlocked: isNinjaUnlocked,
      unlockedAt: ninjaDate,
    },
    {
      id: 'b5',
      title: 'Мастер Аудирования',
      description: 'Сдай хотя бы 1 задание из блока «Аудирование»',
      iconName: 'Headphones',
      unlocked: isListeningUnlocked,
      unlockedAt: formatSubDate(firstListeningSub),
    },
    {
      id: 'b6',
      title: 'Мастер Чтения',
      description: 'Сдай хотя бы 1 задание из блока «Чтение»',
      iconName: 'BookOpen',
      unlocked: isReadingUnlocked,
      unlockedAt: formatSubDate(firstReadingSub),
    },
    {
      id: 'b7',
      title: 'Марафонец ДЗ',
      description: 'Сдай 5 уникальных домашних заданий на проверку',
      iconName: 'Target',
      unlocked: isFiveHwsUnlocked,
      unlockedAt: isFiveHwsUnlocked ? formatSubDate(fifthSub) : undefined,
      progressCurrent: Math.min(submittedCount, 5),
      progressTarget: 5,
      progressLabel: `Выполнено: ${Math.min(submittedCount, 5)} из 5 ДЗ`,
    },
    {
      id: 'b8',
      title: 'Высокий балл (85%+)',
      description: 'Набери 85% или выше за проверенное ДЗ или пробник',
      iconName: 'Trophy',
      unlocked: isHighScoreUnlocked,
      unlockedAt: isHighScoreUnlocked ? highScoreDate : undefined,
      progressCurrent: Math.min(bestPct, 85),
      progressTarget: 85,
      progressLabel: `Лучший результат: ${bestPct}% из 85%`,
    },
  ];
}
