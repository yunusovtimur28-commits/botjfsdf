import React, { useState } from 'react';
import { StudentProfile as StudentProfileType, RegisteredStudent, Submission, Homework } from '../types';
import { formatRussianDate } from '../lib/dateUtils';
import {
  Flame,
  Crown,
  Zap,
  Award,
  TrendingUp,
  Target,
  CheckCircle,
  Calendar,
  Sparkles,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  BarChart3,
  Feather,
  Edit3,
  X,
  Camera,
  Upload,
  User,
  Send,
  Users,
  GraduationCap,
  Lock,
} from 'lucide-react';

export interface UpdatedProfileData {
  name: string;
  targetExamScore: number;
  avatarUrl: string;
  telegramHandle: string;
  newPassword?: string;
}

interface StudentProfileProps {
  profile: StudentProfileType;
  isDarkMode: boolean;
  onUpdateProfile?: (updated: UpdatedProfileData) => void;
  isAdmin?: boolean;
  registeredStudents?: RegisteredStudent[];
  submissions?: Submission[];
  homeworks?: Homework[];
}

const PRESET_AVATARS = [
  'https://images.unsplash.com/photo-1516934024742-b461fba47600?auto=format&fit=crop&w=300&q=80', // Лиса
  'https://images.unsplash.com/photo-1543549790-8b5f4a028cfb?auto=format&fit=crop&w=300&q=80', // Сова
  'https://images.unsplash.com/photo-1527118732049-c88155f2107c?auto=format&fit=crop&w=300&q=80', // Панда
  'https://images.unsplash.com/photo-1543466835-00a7907e9de1?auto=format&fit=crop&w=300&q=80', // Пёсик
  'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?auto=format&fit=crop&w=300&q=80', // Котик
  'https://images.unsplash.com/photo-1551972251-12070d63502a?auto=format&fit=crop&w=300&q=80', // Пингвин
];

const ALL_MONTHS = [
  'Январь 2026', 'Февраль 2026', 'Март 2026', 'Апрель 2026', 
  'Май 2026', 'Июнь 2026', 'Июль 2026', 'Август 2026', 
  'Сентябрь 2026', 'Октябрь 2026', 'Ноябрь 2026', 'Декабрь 2026'
];

// Helper to extract Russian month name and formatted date label (e.g. "3 Авг") from timestamps
function parseMonthAndLabel(dateStr?: string): { month: string; dateLabel: string } {
  if (!dateStr) {
    const now = new Date();
    const currentMonth = ALL_MONTHS[now.getMonth()];
    const day = now.getDate();
    const shortMonth = currentMonth.slice(0, 3);
    return { month: currentMonth, dateLabel: `${day} ${shortMonth}` };
  }

  const monthMap: Record<string, string> = {
    'янв': 'Январь 2026', 'фев': 'Февраль 2026', 'мар': 'Март 2026', 'апр': 'Апрель 2026',
    'май': 'Май 2026', 'мая': 'Май 2026', 'июн': 'Июнь 2026', 'июл': 'Июль 2026',
    'авг': 'Август 2026', 'сен': 'Сентябрь 2026', 'окт': 'Октябрь 2026', 'ноя': 'Ноябрь 2026', 'дек': 'Декабрь 2026'
  };

  const lower = dateStr.toLowerCase();

  if (lower.includes('сегодня') || lower.includes('вчера') || lower.includes('только что') || lower.includes('старт')) {
    const now = new Date();
    if (lower.includes('вчера')) {
      now.setDate(now.getDate() - 1);
    }
    const currentMonth = ALL_MONTHS[now.getMonth()];
    const day = now.getDate();
    const shortMonth = currentMonth.slice(0, 3);
    return { month: currentMonth, dateLabel: `${day} ${shortMonth}` };
  }

  for (const [key, fullMonth] of Object.entries(monthMap)) {
    if (lower.includes(key)) {
      const matchDay = dateStr.match(/(\d{1,2})\s+[А-Яа-я]+/);
      const dayStr = matchDay ? matchDay[1] : '';
      const shortMonth = fullMonth.slice(0, 3);
      const dateLabel = dayStr ? `${dayStr} ${shortMonth}` : dateStr;
      return { month: fullMonth, dateLabel };
    }
  }

  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    const fullMonth = ALL_MONTHS[d.getMonth()];
    const day = d.getDate();
    const shortMonth = fullMonth.slice(0, 3);
    return { month: fullMonth, dateLabel: `${day} ${shortMonth}` };
  }

  const now = new Date();
  const currentMonth = ALL_MONTHS[now.getMonth()];
  return { month: currentMonth, dateLabel: dateStr };
}

export const StudentProfile: React.FC<StudentProfileProps> = ({
  profile,
  isDarkMode,
  onUpdateProfile,
  isAdmin = false,
  registeredStudents = [],
  submissions = [],
  homeworks = [],
}) => {
  const [selectedBlock, setSelectedBlock] = useState<'total' | 'speaking' | 'writing' | 'grammar'>('total');
  const [selectedMonth, setSelectedMonth] = useState<string>('Сентябрь 2026');
  const [hoveredPointIndex, setHoveredPointIndex] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [expandedBadgeId, setExpandedBadgeId] = useState<string | null>(null);

  // Form states for editing profile
  const [editName, setEditName] = useState(profile.name);
  const [editTg, setEditTg] = useState(profile.telegramHandle);
  const [editTargetScore, setEditTargetScore] = useState(profile.targetExamScore || 90);
  const [editAvatarUrl, setEditAvatarUrl] = useState(profile.avatarUrl);
  const [editPassword, setEditPassword] = useState('');
  const [editPasswordConfirm, setEditPasswordConfirm] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Вычисляем прогресс по ачивкам
  const sprinterLevels = [7, 15, 30, 50, 100];
  const unlockedSprinterLevels = sprinterLevels.filter(days => profile.streakDays >= days).length;
  
  const otherBadges = profile.badges.filter(b => b.id !== 'b1');
  const unlockedOtherBadges = otherBadges.filter(b => b.unlocked).length;
  
  const totalUnlockedAchievements = unlockedOtherBadges + unlockedSprinterLevels;
  const totalPossibleAchievements = otherBadges.length + sprinterLevels.length;
  const achievementProgressPct = Math.round((totalUnlockedAchievements / totalPossibleAchievements) * 100);

  const daysOfWeek = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

  // Dynamically highlight streak days ending on TODAY's actual day of week
  const realStreakHistory = React.useMemo(() => {
    const todayDayIndex = (new Date().getDay() + 6) % 7; // 0 = Mon, 1 = Tue, 2 = Wed, ..., 6 = Sun
    const history = [false, false, false, false, false, false, false];
    const streakCount = Math.max(1, profile.streakDays || 1);

    for (let i = 0; i < Math.min(streakCount, 7); i++) {
      const idx = (todayDayIndex - i + 7) % 7;
      history[idx] = true;
    }
    return history;
  }, [profile.streakDays]);

  // 1. Extract student's all submissions and graded submissions
  const studentAllSubmissions = React.useMemo(() => {
    return submissions.filter((s) => s.studentName === profile.name);
  }, [submissions, profile.name]);

  const gradedUserSubs = React.useMemo(() => {
    return studentAllSubmissions.filter(
      (s) => s.status === 'graded' && (s.totalScore != null || s.testScore != null)
    );
  }, [studentAllSubmissions]);

  const studentSubmissions = gradedUserSubs;

  // Count completed/submitted homeworks per block strictly
  const blockCounts = React.useMemo(() => {
    const counts = {
      listening: 0,
      reading: 0,
      grammarVocabulary: 0,
      writing: 0,
      speaking: 0,
    };

    studentAllSubmissions.forEach((sub) => {
      const hw = homeworks.find((h) => h.id === sub.homeworkId);
      const block = hw?.block || (sub.type === 'speaking' ? 'speaking' : sub.type === 'written' ? 'writing' : 'grammar_vocabulary');

      if (block === 'speaking') {
        counts.speaking += 1;
      } else if (block === 'writing') {
        counts.writing += 1;
      } else if (block === 'grammar_vocabulary') {
        counts.grammarVocabulary += 1;
      } else if (block === 'reading') {
        counts.reading += 1;
      } else if (block === 'listening') {
        counts.listening += 1;
      }
    });

    return counts;
  }, [studentAllSubmissions, homeworks]);

  // 2. Build unified chronological timeline items
  const allTimelineItems = React.useMemo(() => {
    const items: Array<{
      dateLabel: string;
      month: string;
      total: number;
      listening: number;
      reading: number;
      grammarVocabulary: number;
      writing: number;
      speaking: number;
      trialName?: string;
    }> = [];

    // Add stored exam trials from profile.examProgress if present
    if (profile.examProgress && profile.examProgress.length > 0) {
      profile.examProgress.forEach((p) => {
        const parsed = parseMonthAndLabel(p.date);
        items.push({
          dateLabel: parsed.dateLabel,
          month: parsed.month,
          total: Math.min(100, Math.max(0, p.total)),
          listening: Math.min(20, Math.max(0, p.listening)),
          reading: Math.min(20, Math.max(0, p.reading)),
          grammarVocabulary: Math.min(20, Math.max(0, p.grammarVocabulary)),
          writing: Math.min(20, Math.max(0, p.writing)),
          speaking: Math.min(20, Math.max(0, p.speaking)),
          trialName: p.trialName,
        });
      });
    }

    // Add graded student submissions
    studentSubmissions.forEach((sub) => {
      if (sub.totalScore == null && sub.testScore == null) return;
      const hw = homeworks.find((h) => h.id === sub.homeworkId);
      const parsed = parseMonthAndLabel(sub.teacherCheckedAt || sub.submittedAt);
      const score = sub.totalScore != null ? sub.totalScore : (sub.testScore || 0);
      const max = sub.maxScore || hw?.maxPoints || 14;
      const totalPct = Math.round(Math.min(100, Math.max(0, (score / max) * 100)));
      const block20 = Math.round(Math.min(20, Math.max(0, (score / max) * 20)));

      let listening = 0;
      let reading = 0;
      let grammarVocabulary = 0;
      let writing = 0;
      let speaking = 0;

      const block = hw?.block || (sub.type === 'speaking' ? 'speaking' : sub.type === 'written' ? 'writing' : 'grammar_vocabulary');
      if (block === 'speaking') speaking = block20;
      else if (block === 'writing') writing = block20;
      else if (block === 'grammar_vocabulary') grammarVocabulary = block20;
      else if (block === 'reading') reading = block20;
      else if (block === 'listening') listening = block20;

      items.push({
        dateLabel: parsed.dateLabel,
        month: parsed.month,
        total: totalPct,
        listening,
        reading,
        grammarVocabulary,
        writing,
        speaking,
        trialName: hw?.title || `ДЗ от ${parsed.dateLabel}`,
      });
    });

    return items;
  }, [profile.examProgress, studentSubmissions, homeworks]);

  // 3. Filter timeline items based on selected period
  const periodFilteredItems = React.useMemo(() => {
    if (selectedMonth === 'all') {
      return allTimelineItems;
    }
    return allTimelineItems.filter((it) => it.month === selectedMonth);
  }, [allTimelineItems, selectedMonth]);

  // N = number of actual completed/graded works in selected period
  const N = periodFilteredItems.length;

  // Average Total Score = Sum(TotalScore_k) / N (strictly dividing by N)
  const averageTotalScore = React.useMemo(() => {
    if (N === 0) return 0;
    const sum = periodFilteredItems.reduce((acc, item) => acc + item.total, 0);
    return Math.round(sum / N);
  }, [periodFilteredItems, N]);

  // Dynamic Block Averages for "Разбивка по блокам" cards (X/20 format)
  const blockAverages = React.useMemo(() => {
    const sums = { listening: 0, reading: 0, grammarVocabulary: 0, writing: 0, speaking: 0 };
    const counts = { listening: 0, reading: 0, grammarVocabulary: 0, writing: 0, speaking: 0 };

    studentSubmissions.forEach((sub) => {
      if (sub.totalScore == null && sub.testScore == null) return;
      const hw = homeworks.find((h) => h.id === sub.homeworkId);
      const block = hw?.block || (sub.type === 'speaking' ? 'speaking' : sub.type === 'written' ? 'writing' : 'grammar_vocabulary');
      const score = sub.totalScore != null ? sub.totalScore : (sub.testScore || 0);
      const max = sub.maxScore || hw?.maxPoints || 14;
      const scoreOutof20 = Math.round(Math.min(20, Math.max(0, (score / max) * 20)));

      if (block === 'speaking') {
        sums.speaking += scoreOutof20;
        counts.speaking += 1;
      } else if (block === 'writing') {
        sums.writing += scoreOutof20;
        counts.writing += 1;
      } else if (block === 'grammar_vocabulary') {
        sums.grammarVocabulary += scoreOutof20;
        counts.grammarVocabulary += 1;
      } else if (block === 'reading') {
        sums.reading += scoreOutof20;
        counts.reading += 1;
      } else if (block === 'listening') {
        sums.listening += scoreOutof20;
        counts.listening += 1;
      }
    });

    return {
      listening: counts.listening > 0 ? Math.round(sums.listening / counts.listening) : 0,
      reading: counts.reading > 0 ? Math.round(sums.reading / counts.reading) : 0,
      grammarVocabulary: counts.grammarVocabulary > 0 ? Math.round(sums.grammarVocabulary / counts.grammarVocabulary) : 0,
      writing: counts.writing > 0 ? Math.round(sums.writing / counts.writing) : 0,
      speaking: counts.speaking > 0 ? Math.round(sums.speaking / counts.speaking) : 0,
    };
  }, [studentSubmissions, homeworks]);

  // SVG Chart Geometry
  const svgWidth = 500;
  const svgHeight = 160;
  const paddingX = 45;
  const paddingY = 25;

  const chartPoints = React.useMemo(() => {
    if (N === 0) return [];
    if (N === 1) {
      const d = periodFilteredItems[0];
      const y = svgHeight - paddingY - (d.total / 100) * (svgHeight - 2 * paddingY);
      return [{ x: svgWidth / 2, y, data: d }];
    }
    return periodFilteredItems.map((d, i) => {
      const x = paddingX + (i / (N - 1)) * (svgWidth - 2 * paddingX);
      const y = svgHeight - paddingY - (Math.min(100, Math.max(0, d.total)) / 100) * (svgHeight - 2 * paddingY);
      return { x, y, data: d };
    });
  }, [periodFilteredItems, N]);

  // Cubic Bezier curve path string for smooth chart
  const curvePath = React.useMemo(() => {
    if (chartPoints.length === 0) return '';
    if (chartPoints.length === 1) return `M ${chartPoints[0].x} ${chartPoints[0].y}`;

    let path = `M ${chartPoints[0].x} ${chartPoints[0].y}`;
    for (let i = 0; i < chartPoints.length - 1; i++) {
      const p0 = chartPoints[i === 0 ? 0 : i - 1];
      const p1 = chartPoints[i];
      const p2 = chartPoints[i + 1];
      const p3 = chartPoints[i + 2 < chartPoints.length ? i + 2 : i + 1];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return path;
  }, [chartPoints]);

  // Semi-transparent area fill under curve down to Y-axis
  const areaPath = React.useMemo(() => {
    if (!curvePath || chartPoints.length === 0) return '';
    const lastX = chartPoints[chartPoints.length - 1].x;
    const firstX = chartPoints[0].x;
    const yZero = svgHeight - paddingY;
    if (chartPoints.length === 1) {
      return `M ${firstX - 25} ${chartPoints[0].y} L ${firstX + 25} ${chartPoints[0].y} L ${firstX + 25} ${yZero} L ${firstX - 25} ${yZero} Z`;
    }
    return `${curvePath} L ${lastX} ${yZero} L ${firstX} ${yZero} Z`;
  }, [curvePath, chartPoints]);

  const handleStartEdit = () => {
    setEditName(profile.name);
    setEditTg(profile.telegramHandle);
    setEditTargetScore(profile.targetExamScore || 90);
    setEditAvatarUrl(profile.avatarUrl);
    setSavedSuccess(false);
    setIsEditing(true);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          setEditAvatarUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');

    if (editPassword) {
      if (editPassword !== editPasswordConfirm) {
        setPasswordError('Введенные пароли не совпадают!');
        return;
      }
      if (editPassword.length < 3) {
        setPasswordError('Пароль должен содержать не менее 3 символов');
        return;
      }
    }

    const formattedName = editName.trim() || profile.name;
    const formattedTg = editTg.trim()
      ? editTg.trim().startsWith('@')
        ? editTg.trim()
        : `@${editTg.trim()}`
      : profile.telegramHandle;

    if (onUpdateProfile) {
      onUpdateProfile({
        name: formattedName,
        targetExamScore: Number(editTargetScore) || 90,
        avatarUrl: editAvatarUrl || profile.avatarUrl,
        telegramHandle: formattedTg,
        newPassword: editPassword ? editPassword : undefined,
      });
    }

    setEditPassword('');
    setEditPasswordConfirm('');
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      setIsEditing(false);
    }, 600);
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header Profile Card */}
      <div className="p-6 rounded-2xl border bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.30)] text-[#FEFEFE] relative overflow-hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center space-x-3.5">
            <div className="relative group shrink-0">
              <img
                src={profile.avatarUrl}
                alt={profile.name}
                className="w-14 h-14 rounded-full object-cover border-2 border-[#F3C3CF] shadow-md"
              />
              <span className="absolute -bottom-1 -right-1 bg-[#F3C3CF] text-[#042045] p-0.5 rounded-full text-[10px] font-bold">
                <Flame className="w-3.5 h-3.5 fill-[#042045]" />
              </span>
            </div>

            <div>
              <h2 className="font-display font-bold text-base sm:text-lg leading-tight flex items-center gap-2 text-[#FEFEFE]">
                <span>{profile.name}</span>
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#A9BAD4]">
                <span>Цель: <strong className="text-[#F3C3CF]">{profile.targetExamScore}+ баллов</strong></span>
                <span>•</span>
                <span>Сдано ДЗ: <strong className="text-[#FEFEFE]">{profile.totalHwSubmitted}</strong></span>
                {profile.firstLoginDate && formatRussianDate(profile.firstLoginDate) && (
                  <>
                    <span>•</span>
                    <span>На платформе с: <strong className="text-[#F3C3CF]">{formatRussianDate(profile.firstLoginDate)}</strong></span>
                  </>
                )}
              </div>
              <div className="mt-2.5 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-[#F3C3CF] flex items-center space-x-1">
                    <Award className="w-3 h-3" />
                    <span>Ачивки: {totalUnlockedAchievements} из {totalPossibleAchievements}</span>
                  </span>
                  <span className="text-[#A9BAD4]">{achievementProgressPct}%</span>
                </div>
                <div className="w-full h-1.5 bg-[#031633] rounded-full overflow-hidden border border-[rgba(254,254,254,0.10)]">
                  <div
                    className="h-full bg-gradient-to-r from-[#173CB3] to-[#F3C3CF] rounded-full transition-all duration-700 ease-out"
                    style={{ width: `${achievementProgressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <button
            onClick={handleStartEdit}
            className="px-3.5 py-2 rounded-xl bg-[rgba(254,254,254,0.06)] hover:bg-[rgba(243,195,207,0.14)] text-[#FEFEFE] text-xs font-medium flex items-center space-x-1.5 border border-[rgba(254,254,254,0.12)] hover:border-[rgba(243,195,207,0.35)] transition-all shrink-0"
            title="Редактировать профиль"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Изменить</span>
          </button>
        </div>

        {/* STREAK SECTION */}
        <div className="mt-4 pt-3.5 border-t border-[rgba(254,254,254,0.10)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center space-x-1.5">
              <Flame className="w-5 h-5 text-amber-400 fill-amber-400" />
              <span className="font-bold text-xs text-[#FEFEFE]">Серия активности (Стрик):</span>
              <span className="text-xs font-bold text-amber-300 bg-amber-400/15 border border-amber-400/30 px-2.5 py-0.5 rounded-full">
                {profile.streakDays % 10 === 1 && profile.streakDays % 100 !== 11
                  ? `${profile.streakDays} ДЕНЬ`
                  : profile.streakDays % 10 >= 2 && profile.streakDays % 10 <= 4 && (profile.streakDays % 100 < 10 || profile.streakDays % 100 >= 20)
                  ? `${profile.streakDays} ДНЯ`
                  : `${profile.streakDays} ДНЕЙ`} ПОДРЯД
              </span>
            </div>
            {profile.firstLoginDate && formatRussianDate(profile.firstLoginDate) && (
              <span className="text-[11px] text-[#A9BAD4]">
                Первый вход: <strong className="text-[#F3C3CF] font-semibold">{formatRussianDate(profile.firstLoginDate)}</strong>
              </span>
            )}
          </div>

          {/* 7-Day Visual Tracker */}
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {realStreakHistory.map((active, idx) => (
              <div key={idx} className="space-y-1">
                <div
                  className={`py-2 rounded-xl flex items-center justify-center transition-all border ${
                    active
                      ? 'bg-[#F3C3CF] border-[#F3C3CF] text-[#042045] shadow-sm font-bold'
                      : 'bg-[#031633] border-[rgba(254,254,254,0.08)] text-[#A9BAD4]/50'
                  }`}
                >
                  <Flame className={`w-4 h-4 ${active ? 'fill-[#042045]' : 'opacity-40'}`} />
                </div>
                <span className="text-[10px] text-[#A9BAD4] font-medium">{daysOfWeek[idx]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* BADGES & ACHIEVEMENTS SECTION */}
      <div className="space-y-3">
        <h3 className="font-semibold text-sm flex items-center space-x-1.5 text-[#FEFEFE]">
          <Crown className="w-4 h-4 text-[#F3C3CF]" />
          <span>Достижения и Медали ученика</span>
        </h3>

        <div className="grid grid-cols-2 gap-3.5">
          {profile.badges.map((badge) => {
            const isSprinter = badge.id === 'b1';
            const isExpanded = expandedBadgeId === badge.id;

            return (
              <div
                key={badge.id}
                className={`p-4 rounded-2xl border transition-all flex flex-col ${
                  isSprinter ? 'cursor-pointer hover:-translate-y-0.5 hover:bg-[#0B3063] hover:border-[rgba(243,195,207,0.35)]' : ''
                } ${isExpanded ? 'col-span-2' : ''} ${
                  badge.unlocked
                    ? 'bg-[#082752] border-[rgba(243,195,207,0.35)] shadow-[0_12px_32px_rgba(0,0,0,0.22)] text-[#FEFEFE]'
                    : 'bg-[#031633] border-[rgba(254,254,254,0.08)] text-[#A9BAD4] opacity-75'
                }`}
                onClick={() => {
                  if (isSprinter) {
                    setExpandedBadgeId(isExpanded ? null : badge.id);
                  }
                }}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start space-x-2.5">
                    <div
                      className={`p-2 rounded-xl shrink-0 ${
                        badge.unlocked ? 'bg-[#F3C3CF] text-[#042045]' : 'bg-[#082752] text-[#A9BAD4]'
                      }`}
                    >
                      {badge.iconName === 'Flame' && <Flame className="w-4 h-4 fill-slate-900" />}
                      {badge.iconName === 'Crown' && <Crown className="w-4 h-4" />}
                      {badge.iconName === 'Zap' && <Zap className="w-4 h-4" />}
                      {badge.iconName === 'Feather' && <Feather className="w-4 h-4" />}
                    </div>
                    <div className="space-y-0.5">
                      <h4 className="font-bold text-xs leading-snug text-[#FEFEFE]">{badge.title}</h4>
                      <p className="text-[10px] text-[#A9BAD4] leading-tight">
                        {badge.description}
                      </p>
                      {isSprinter && (
                        <p className="text-[10px] text-[#F3C3CF] font-bold pt-0.5">
                          Выполнено: {unlockedSprinterLevels} из 5
                        </p>
                      )}
                      {badge.unlocked && badge.unlockedAt && (
                        <span className="text-[9px] text-emerald-400 font-semibold block pt-0.5">
                            {badge.unlockedAt}
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Иконка раскрытия для Спринтера */}
                  {isSprinter && (
                    <div className="shrink-0 text-[#A9BAD4] mt-1">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  )}
                </div>

                {/* Раскрывающийся блок уровней Спринтера */}
                {isSprinter && isExpanded && (
                  <div className="mt-3 pt-3 border-t border-[rgba(254,254,254,0.10)] animate-in fade-in slide-in-from-top-2">
                    <p className="text-[10px] text-[#F3C3CF] font-bold uppercase tracking-wider mb-2">
                      Уровни Спринтера:
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {[7, 15, 30, 50, 100].map((days) => {
                        const unlocked = profile.streakDays >= days;
                        return (
                          <div
                            key={days}
                            className={`flex items-center space-x-2 p-2 rounded-lg border transition-all ${
                              unlocked
                                ? 'bg-[#F3C3CF]/15 border-[#F3C3CF]/40 shadow-sm'
                                : 'bg-[#031633] border-[rgba(254,254,254,0.08)]'
                            }`}
                          >
                            <Flame
                              className={`w-3.5 h-3.5 shrink-0 ${
                                unlocked ? 'text-[#F3C3CF] fill-[#F3C3CF]' : 'text-[#A9BAD4]/40'
                              }`}
                            />
                            <span
                              className={`text-[10px] font-bold ${
                                unlocked ? 'text-[#FEFEFE]' : 'text-[#A9BAD4]/60'
                              }`}
                            >
                              {days} дней
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* EXAM PROGRESS GRAPH & ANALYTICS */}
      <div className="p-6 rounded-2xl border bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.30)] text-[#FEFEFE] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <TrendingUp className="w-4 h-4 text-[#F3C3CF]" />
            <h3 className="font-semibold text-sm sm:text-base text-[#FEFEFE]">Динамика баллов по пробникам</h3>
          </div>
          {isAdmin ? (
            <span className="text-xs font-semibold text-[#F3C3CF] bg-[rgba(243,195,207,0.12)] px-3 py-1 rounded-full border border-[rgba(243,195,207,0.28)] w-fit">
              Средний балл по пробникам учеников: {averageTotalScore > 0 ? `${averageTotalScore} б.` : '—'}
            </span>
          ) : N > 0 ? (
            <span className="text-xs font-bold text-emerald-300 bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30 w-fit">
              Средний балл: {averageTotalScore} б. (сдано работ: {N})
            </span>
          ) : (
            <span className="text-xs font-semibold text-[#A9BAD4] bg-[#031633] px-3 py-1 rounded-full border border-[rgba(254,254,254,0.10)] w-fit">
              Нет сданных работ за {selectedMonth === 'all' ? 'период' : selectedMonth}
            </span>
          )}
        </div>

        {/* Period Filter Selector Pills */}
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <label className="text-[10px] font-semibold text-[#A9BAD4] uppercase tracking-wider block">
              Фильтр по месяцам:
            </label>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
              {ALL_MONTHS.map((m) => {
                const isSelected = selectedMonth === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSelectedMonth(m)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all border ${
                      isSelected
                        ? 'bg-[#F3C3CF] text-[#042045] border-[#F3C3CF] font-semibold shadow-sm'
                        : 'bg-[rgba(254,254,254,0.05)] text-[#A9BAD4] border-[rgba(254,254,254,0.10)] hover:text-[#FEFEFE] hover:border-[rgba(243,195,207,0.35)]'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Separate All-Time Button */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setSelectedMonth('all')}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-semibold transition-all border flex items-center justify-center space-x-2 ${
                selectedMonth === 'all'
                  ? 'bg-[#F3C3CF] text-[#042045] border-[#F3C3CF] shadow-sm'
                  : 'bg-[#031633] text-[#F3C3CF] border-[rgba(243,195,207,0.30)] hover:border-[#F3C3CF]'
              }`}
            >
              <span>Данные за весь период обучения</span>
            </button>
          </div>
        </div>

        {/* Custom SVG Smooth Curved Line Chart */}
        <div className="pt-1">
          <div className="w-full bg-[#031633] rounded-2xl p-3.5 border border-[rgba(254,254,254,0.10)] relative overflow-hidden">
            {/* SVG Canvas */}
            <div className="w-full overflow-x-auto">
              <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-44 drop-shadow-md overflow-visible">
                <defs>
                  <linearGradient id="scoreCurveGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F3C3CF" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#173CB3" stopOpacity="0.0" />
                  </linearGradient>

                  <linearGradient id="strokeGradient" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#173CB3" />
                    <stop offset="50%" stopColor="#8AA8FF" />
                    <stop offset="100%" stopColor="#F3C3CF" />
                  </linearGradient>

                  <filter id="glowEffect" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3" result="blur" />
                    <feComposite in="SourceGraphic" in2="blur" operator="over" />
                  </filter>
                </defs>

                {/* Horizontal Guide Lines */}
                {[0, 25, 50, 75, 100].map((val) => {
                  const y = svgHeight - paddingY - (val / 100) * (svgHeight - 2 * paddingY);
                  return (
                    <g key={val}>
                      <line
                        x1={paddingX - 10}
                        y1={y}
                        x2={svgWidth - paddingX + 10}
                        y2={y}
                        stroke="#173CB3"
                        strokeDasharray="4 4"
                        strokeWidth="1"
                        opacity="0.35"
                      />
                      <text
                        x={paddingX - 16}
                        y={y + 3}
                        fill="#A9BAD4"
                        fontSize="9"
                        textAnchor="end"
                        fontWeight="bold"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Empty State or Data Curve */}
                {N === 0 ? (
                  <g>
                    <text
                      x={svgWidth / 2}
                      y={svgHeight / 2}
                      fill="#A9BAD4"
                      fontSize="11"
                      fontWeight="500"
                      textAnchor="middle"
                    >
                      В выбранном периоде ({selectedMonth === 'all' ? 'весь период' : selectedMonth}) нет сданных работ
                    </text>
                  </g>
                ) : (
                  <>
                    {/* Area Fill Under Curve */}
                    {areaPath && <path d={areaPath} fill="url(#scoreCurveGradient)" />}

                    {/* Smooth Curved Line */}
                    {curvePath && (
                      <path
                        d={curvePath}
                        fill="none"
                        stroke="url(#strokeGradient)"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        filter="url(#glowEffect)"
                      />
                    )}

                    {/* Data Nodes on Curve */}
                    {chartPoints.map((pt, idx) => {
                      const isHovered = hoveredPointIndex === idx;
                      return (
                        <g key={idx} className="cursor-pointer group" onMouseEnter={() => setHoveredPointIndex(idx)} onMouseLeave={() => setHoveredPointIndex(null)}>
                          {/* Outer ring */}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isHovered ? "9" : "6"}
                            fill="#F3C3CF"
                            fillOpacity="0.3"
                            className="transition-all duration-200"
                          />
                          {/* Core point */}
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={isHovered ? "6" : "4"}
                            fill="#FEFEFE"
                            stroke="#F3C3CF"
                            strokeWidth="2.5"
                            className="transition-all duration-200"
                          />

                          {/* Score Label Tooltip */}
                          <g transform={`translate(${pt.x}, ${pt.y - 12})`}>
                            <rect
                              x="-22"
                              y="-16"
                              width="44"
                              height="18"
                              rx="6"
                              fill="#082752"
                              stroke="#F3C3CF"
                              strokeWidth="1"
                            />
                            <text
                              x="0"
                              y="-3"
                              fill="#F3C3CF"
                              fontSize="10"
                              fontWeight="extrabold"
                              textAnchor="middle"
                            >
                              {pt.data.total} б.
                            </text>
                          </g>

                          {/* Dynamic Date Axis Label */}
                          <text
                            x={pt.x}
                            y={svgHeight - 6}
                            fill="#A9BAD4"
                            fontSize="9"
                            fontWeight="600"
                            textAnchor="middle"
                          >
                            {pt.data.dateLabel}
                          </text>
                        </g>
                      );
                    })}
                  </>
                )}
              </svg>
            </div>
          </div>
        </div>

        {/* Detailed Breakdown per block (Only for student view) */}
        {!isAdmin ? (
          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold text-[#FEFEFE]">
                Разбивка по блокам ({selectedMonth === 'all' ? 'весь период' : selectedMonth}):
              </h4>
              {N === 0 && (
                <span className="text-[10px] text-[#F3C3CF] font-medium">
                  (Пройдите первый урок/ДЗ для накопления баллов)
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center text-[10px]">
              <div className="p-3 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.10)] space-y-0.5">
                <span className="text-[#A9BAD4] block font-semibold">Listening</span>
                <strong className={blockCounts.listening === 0 ? "text-[#A9BAD4]/60 text-sm font-bold tabular-nums" : "text-[#F3C3CF] text-sm font-bold tabular-nums"}>
                  {blockCounts.listening > 0 ? `${blockAverages.listening}/20` : '—'}
                </strong>
                <span className={`text-[9px] block font-medium ${blockCounts.listening > 0 ? 'text-emerald-400 font-bold' : 'text-[#A9BAD4]/60'}`}>
                  {blockCounts.listening > 0 ? `${blockCounts.listening} пройдено` : '0 пройдено'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.10)] space-y-0.5">
                <span className="text-[#A9BAD4] block font-semibold">Reading</span>
                <strong className={blockCounts.reading === 0 ? "text-[#A9BAD4]/60 text-sm font-bold tabular-nums" : "text-[#F3C3CF] text-sm font-bold tabular-nums"}>
                  {blockCounts.reading > 0 ? `${blockAverages.reading}/20` : '—'}
                </strong>
                <span className={`text-[9px] block font-medium ${blockCounts.reading > 0 ? 'text-emerald-400 font-bold' : 'text-[#A9BAD4]/60'}`}>
                  {blockCounts.reading > 0 ? `${blockCounts.reading} пройдено` : '0 пройдено'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.10)] space-y-0.5">
                <span className="text-[#A9BAD4] block font-semibold">Use of Eng</span>
                <strong className={blockCounts.grammarVocabulary === 0 ? "text-[#A9BAD4]/60 text-sm font-bold tabular-nums" : "text-[#F3C3CF] text-sm font-bold tabular-nums"}>
                  {blockCounts.grammarVocabulary > 0 ? `${blockAverages.grammarVocabulary}/20` : '—'}
                </strong>
                <span className={`text-[9px] block font-medium ${blockCounts.grammarVocabulary > 0 ? 'text-emerald-400 font-bold' : 'text-[#A9BAD4]/60'}`}>
                  {blockCounts.grammarVocabulary > 0 ? `${blockCounts.grammarVocabulary} пройдено` : '0 пройдено'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.10)] space-y-0.5">
                <span className="text-[#A9BAD4] block font-semibold">Writing</span>
                <strong className={blockCounts.writing === 0 ? "text-[#A9BAD4]/60 text-sm font-bold tabular-nums" : "text-emerald-400 text-sm font-bold tabular-nums"}>
                  {blockCounts.writing > 0 ? `${blockAverages.writing}/20` : '—'}
                </strong>
                <span className={`text-[9px] block font-medium ${blockCounts.writing > 0 ? 'text-emerald-400 font-bold' : 'text-[#A9BAD4]/60'}`}>
                  {blockCounts.writing > 0 ? `${blockCounts.writing} пройдено` : '0 пройдено'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.10)] space-y-0.5 col-span-2 sm:col-span-1">
                <span className="text-[#A9BAD4] block font-semibold">Speaking</span>
                <strong className={blockCounts.speaking === 0 ? "text-[#A9BAD4]/60 text-sm font-bold tabular-nums" : "text-emerald-400 text-sm font-bold tabular-nums"}>
                  {blockCounts.speaking > 0 ? `${blockAverages.speaking}/20` : '—'}
                </strong>
                <span className={`text-[9px] block font-medium ${blockCounts.speaking > 0 ? 'text-emerald-400 font-bold' : 'text-[#A9BAD4]/60'}`}>
                  {blockCounts.speaking > 0 ? `${blockCounts.speaking} пройдено` : '0 пройдено'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="pt-2 space-y-2.5">
            <h4 className="text-xs font-bold text-[#F3C3CF] uppercase tracking-wider flex items-center space-x-1.5">
              <Users className="w-4 h-4" />
              <span>Баллы и результаты учеников ({registeredStudents.length}):</span>
            </h4>
            <div className="space-y-2.5">
              {registeredStudents.length === 0 ? (
                <p className="text-xs text-[#A9BAD4] italic">Ученики еще не зарегистрированы.</p>
              ) : (
                registeredStudents.map((st) => {
                  const stSubs = submissions.filter(
                    (s) => s.studentName === st.name && s.status === 'graded' && (s.totalScore !== undefined || s.testScore !== undefined)
                  );
                  let avgScoreDisplay = '—';
                  if (stSubs.length > 0) {
                    const totalPct = stSubs.reduce((acc, sub) => {
                      const max = sub.maxScore || 10;
                      const score = sub.totalScore !== undefined ? sub.totalScore : (sub.testScore || 0);
                      return acc + Math.min(100, (score / max) * 100);
                    }, 0);
                    const avg = Math.round(totalPct / stSubs.length);
                    avgScoreDisplay = `${avg}%`;
                  }

                  return (
                    <div
                      key={st.id}
                      className="p-3.5 rounded-xl border bg-[#031633] border-[rgba(254,254,254,0.10)] flex items-center justify-between text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-sm text-[#FEFEFE]">{st.name}</span>
                          <span className="text-[10px] text-[#F3C3CF] font-mono bg-[rgba(243,195,207,0.12)] px-1.5 py-0.5 rounded">
                            {st.telegramHandle}
                          </span>
                        </div>
                        <p className="text-[10px] text-[#A9BAD4]">Проверено работ: {stSubs.length}</p>
                      </div>
                      <div className="text-right">
                        <span className={`text-sm font-bold tabular-nums ${stSubs.length > 0 ? 'text-emerald-400' : 'text-[#A9BAD4]/60'}`}>
                          {avgScoreDisplay}
                        </span>
                        <p className="text-[10px] text-[#A9BAD4]">
                          {stSubs.length > 0 ? 'Средний балл' : 'Нет проверенных ДЗ'}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* EDIT PROFILE MODAL */}
      {isEditing && (
        <div className="fixed inset-0 z-50 bg-[#021229]/85 backdrop-blur-sm flex items-center justify-center p-3 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl p-6 shadow-[0_24px_64px_rgba(0,0,0,0.45)] border bg-[#082752] border-[rgba(254,254,254,0.12)] text-[#FEFEFE] space-y-5 relative max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-[rgba(254,254,254,0.10)]">
              <div className="flex items-center space-x-2">
                <div className="p-2 rounded-xl bg-[rgba(243,195,207,0.12)] text-[#F3C3CF]">
                  <Edit3 className="w-4 h-4" />
                </div>
                <h3 className="font-semibold text-base">Редактирование профиля</h3>
              </div>
              <button
                onClick={() => setIsEditing(false)}
                className="p-1.5 rounded-lg hover:bg-[#0B3063] text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Avatar Section */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#A9BAD4] block">
                  Ваша фотография / Аватарка
                </label>
                <div className="flex items-center space-x-3">
                  <img
                    src={editAvatarUrl}
                    alt="Preview"
                    className="w-14 h-14 rounded-full object-cover border-2 border-[#F3C3CF] shrink-0 shadow-md"
                  />
                  <div className="flex-1 space-y-1.5">
                    <label className="cursor-pointer inline-flex items-center space-x-1.5 text-xs font-medium px-3 py-1.5 rounded-xl bg-[rgba(243,195,207,0.14)] text-[#F3C3CF] border border-[rgba(243,195,207,0.30)] hover:bg-[#F3C3CF] hover:text-[#042045] transition-all">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Загрузить фото с устройства</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[10px] text-[#A9BAD4]">Выберите готовый аватар ниже или загрузите свой</p>
                  </div>
                </div>

                {/* Preset Avatars Grid */}
                <div className="grid grid-cols-6 gap-2 pt-1">
                  {PRESET_AVATARS.map((url, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setEditAvatarUrl(url)}
                      className={`relative rounded-full overflow-hidden border-2 transition-all aspect-square ${
                        editAvatarUrl === url
                          ? 'border-[#F3C3CF] scale-105 shadow-md'
                          : 'border-transparent opacity-60 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={url}
                        alt={`Avatar ${idx + 1}`}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = `https://api.dicebear.com/7.x/bottts/svg?seed=animal-${idx}`;
                        }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {/* Name Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#A9BAD4] block">
                  Ваше имя и фамилия
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3 top-3 text-[#A9BAD4]" />
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Иван Иванов"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/50 outline-none transition-colors focus:border-[#F3C3CF]"
                  />
                </div>
              </div>

              {/* Target Exam Score */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#A9BAD4] block">
                    Цель по ЕГЭ (в баллах)
                  </label>
                  <span className="text-xs font-bold text-[#042045] bg-[#F3C3CF] px-2.5 py-0.5 rounded-full">
                    {editTargetScore} баллов
                  </span>
                </div>
                <input
                  type="range"
                  min="60"
                  max="100"
                  step="1"
                  value={editTargetScore}
                  onChange={(e) => setEditTargetScore(Number(e.target.value))}
                  className="w-full accent-[#F3C3CF] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-[#A9BAD4] font-medium">
                  <button type="button" onClick={() => setEditTargetScore(80)} className="hover:text-[#F3C3CF]">80 б.</button>
                  <button type="button" onClick={() => setEditTargetScore(85)} className="hover:text-[#F3C3CF]">85 б.</button>
                  <button type="button" onClick={() => setEditTargetScore(90)} className="hover:text-[#F3C3CF]">90 б.</button>
                  <button type="button" onClick={() => setEditTargetScore(95)} className="hover:text-[#F3C3CF]">95 б.</button>
                  <button type="button" onClick={() => setEditTargetScore(100)} className="hover:text-[#F3C3CF]">100 б.</button>
                </div>
              </div>

              {/* Change Password Section */}
              <div className="pt-2 border-t border-[rgba(254,254,254,0.10)] space-y-2">
                <label className="text-xs font-semibold text-[#FEFEFE] block">
                  Смена пароля (оставьте пустым, если не хотите менять):
                </label>
                {passwordError && (
                  <p className="text-xs text-rose-400 font-semibold">{passwordError}</p>
                )}
                <div className="space-y-2">
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-3 text-[#A9BAD4]" />
                    <input
                      type="password"
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder="Новый пароль"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/50 outline-none transition-colors focus:border-[#F3C3CF]"
                    />
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-3 text-[#A9BAD4]" />
                    <input
                      type="password"
                      value={editPasswordConfirm}
                      onChange={(e) => setEditPasswordConfirm(e.target.value)}
                      placeholder="Повторите новый пароль"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/50 outline-none transition-colors focus:border-[#F3C3CF]"
                    />
                  </div>
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savedSuccess}
                  className={`w-full py-3 px-4 rounded-xl font-bold text-xs shadow-lg transition-all flex items-center justify-center space-x-2 ${
                    savedSuccess
                      ? 'bg-emerald-500 text-white'
                      : 'bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] active:scale-[0.99]'
                  }`}
                >
                  {savedSuccess ? (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      <span>Профиль обновлен!</span>
                    </>
                  ) : (
                    <span>Сохранить изменения</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
