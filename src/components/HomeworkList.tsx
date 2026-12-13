import React, { useState } from 'react';
import { Homework, Submission, HomeworkStatus, BlockCategory } from '../types';
import { HomeworkSubmissionModal } from './HomeworkSubmissionModal';
import { getCurrentMonthLabel } from '../lib/dateUtils';
import { doesSubmissionBelongToStudent } from '../lib/studentStats';
import {
  Clock,
  CheckCircle2,
  Award,
  ChevronRight,
  Search,
  X,
  Lock,
} from 'lucide-react';

interface HomeworkListProps {
  homeworks: Homework[];
  submissions: Submission[];
  onSubmitHomework: (submissionData: Partial<Submission>) => void;
  isDarkMode: boolean;
  currentUserName?: string;
  currentUserLogin?: string;
  currentUserTelegram?: string;
  currentUserId?: string;
  targetHomeworkId?: string | null;
  onClearTargetHomework?: () => void;
  isTrialStudent?: boolean;
  allowedTrialHomeworkIds?: string[];
  showPageTitle?: boolean;
  onOpenTrialOffer?: (reason?: 'limit_reached' | 'upgrade') => void;
}

export const HomeworkList: React.FC<HomeworkListProps> = ({
  homeworks,
  submissions,
  onSubmitHomework,
  isDarkMode,
  currentUserName,
  currentUserLogin,
  currentUserTelegram,
  currentUserId,
  targetHomeworkId,
  onClearTargetHomework,
  isTrialStudent = false,
  allowedTrialHomeworkIds = [],
  showPageTitle = true,
  onOpenTrialOffer,
}) => {
  const [activeTab, setActiveTab] = useState<HomeworkStatus>('todo');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedBlock, setSelectedBlock] = useState<BlockCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHomework, setSelectedHomework] = useState<Homework | null>(null);

  const allowedSet = React.useMemo(() => new Set(allowedTrialHomeworkIds), [allowedTrialHomeworkIds]);
  const isHwLockedByTrial = React.useCallback(
    (hwId: string) => isTrialStudent && !allowedSet.has(hwId),
    [isTrialStudent, allowedSet]
  );

  React.useEffect(() => {
    if (targetHomeworkId) {
      const target = homeworks.find((h) => h.id === targetHomeworkId);
      if (target) {
        if (isHwLockedByTrial(target.id)) {
          if (onOpenTrialOffer) onOpenTrialOffer('limit_reached');
        } else {
          setSelectedHomework(target);
        }
      }
      if (onClearTargetHomework) {
        onClearTargetHomework();
      }
    }
  }, [targetHomeworkId, homeworks, onClearTargetHomework, isHwLockedByTrial, onOpenTrialOffer]);

  const categories: { id: BlockCategory | 'all'; label: string }[] = [
    { id: 'all', label: 'Все блоки' },
    { id: 'listening', label: '🎧 Аудирование' },
    { id: 'reading', label: '📖 Чтение' },
    { id: 'grammar_vocabulary', label: '📚 Грамматика и лексика' },
    { id: 'writing', label: '✍️ Письмо' },
    { id: 'speaking', label: '🗣 Говорение' },
  ];

  const getSubmissionForHomework = (hwId: string): Submission | undefined => {
    const identity = {
      id: currentUserId,
      name: currentUserName,
      login: currentUserLogin,
      telegramHandle: currentUserTelegram,
    };
    return submissions.find(
      (s) => s.homeworkId === hwId && doesSubmissionBelongToStudent(s, identity)
    );
  };

  const getHomeworkStatus = (hw: Homework): HomeworkStatus => {
    const sub = getSubmissionForHomework(hw.id);
    if (sub) return sub.status;

    if (hw.deadline === 'Без дедлайна') return 'archive';

    const isValidDate = hw.deadlineDate && hw.deadlineDate !== 'undefined' && !isNaN(new Date(hw.deadlineDate).getTime());

    if (isValidDate) {
      const deadlineTime = new Date(hw.deadlineDate!).getTime();

      if (currentUserId && currentUserId.startsWith('st-')) {
        const studentJoinTime = parseInt(currentUserId.replace('st-', ''), 10);
        if (studentJoinTime && deadlineTime < studentJoinTime) {
          return 'archive';
        }
      }

      if (Date.now() > deadlineTime) return 'overdue';
    } else if (hw.deadline === 'Просрочено') {
      return 'overdue';
    }

    return 'todo';
  };

  const tabs: {
    id: HomeworkStatus;
    label: string;
  }[] = [
    { id: 'todo', label: 'На выполнение' },
    { id: 'pending', label: 'На проверку' },
    { id: 'graded', label: 'Проверено' },
    { id: 'overdue', label: 'Просрочено' },
    { id: 'archive', label: 'Архив' },
  ];

  const baseFilteredHomeworks = homeworks.filter((hw) => {
    const matchesMonth = selectedMonth === 'all' || (hw.month || getCurrentMonthLabel()) === selectedMonth;
    const matchesBlock = selectedBlock === 'all' || hw.block === selectedBlock;
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch =
      query === '' ||
      hw.title.toLowerCase().includes(query) ||
      (hw.description && hw.description.toLowerCase().includes(query));

    return matchesMonth && matchesBlock && matchesSearch;
  });

  const filteredHomeworks = baseFilteredHomeworks.filter((hw) => {
    const status = getHomeworkStatus(hw);
    if (hw.deadline === 'Без дедлайна' && status === 'todo') return false;
    return status === activeTab;
  });

  const sortedHomeworks = [...filteredHomeworks].sort((a, b) => {
    const getTime = (item: any) => {
      if (item.createdAt) return new Date(item.createdAt).getTime();
      const match = item.id.match(/\d+/);
      return match ? parseInt(match[0], 10) : 0;
    };
    return getTime(b) - getTime(a);
  });

  const getBlockLabel = (block: BlockCategory) => {
    if (block === 'speaking') return '🗣 Speaking';
    if (block === 'writing') return '✍️ Writing';
    if (block === 'grammar_vocabulary') return '📚 Грамматика и лексика';
    if (block === 'listening') return '🎧 Listening';
    return '📖 Reading';
  };

  const getTypeLabel = (type: Homework['type']) => {
    if (type === 'test') return 'Тест';
    if (type === 'speaking') return 'Устный ответ';
    return 'Письменное ДЗ';
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header & Month Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          {showPageTitle && (
            <h2 className="font-display text-lg sm:text-xl tracking-tight text-[#FEFEFE] mb-1">
              Домашние задания
            </h2>
          )}
          <p className="text-xs sm:text-[13px] text-[#A9BAD4]">
            3 формата сдачи: Тесты, Устная часть (Speaking) и Письменные работы
          </p>
        </div>

        {/* Month Selector */}
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
          {[
            { id: 'all', label: 'Все' },
            { id: 'Январь 2026', label: 'Январь' },
            { id: 'Февраль 2026', label: 'Февраль' },
            { id: 'Март 2026', label: 'Март' },
            { id: 'Апрель 2026', label: 'Апрель' },
            { id: 'Май 2026', label: 'Май' },
            { id: 'Июнь 2026', label: 'Июнь' },
            { id: 'Июль 2026', label: 'Июль' },
            { id: 'Август 2026', label: 'Август' },
            { id: 'Сентябрь 2026', label: 'Сентябрь' },
            { id: 'Октябрь 2026', label: 'Октябрь' },
            { id: 'Ноябрь 2026', label: 'Ноябрь' },
            { id: 'Декабрь 2026', label: 'Декабрь' },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => setSelectedMonth(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap border ${
                selectedMonth === m.id
                  ? 'bg-[#F3C3CF] text-[#042045] border-[#F3C3CF]'
                  : 'bg-[rgba(254,254,254,0.05)] text-[#A9BAD4] hover:text-[#FEFEFE] hover:bg-[rgba(254,254,254,0.09)] border-[rgba(254,254,254,0.10)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {isTrialStudent && (
        <div className="p-4 sm:p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 text-xs bg-[linear-gradient(135deg,#082752_0%,rgba(243,195,207,0.06)_100%)] border-[rgba(243,195,207,0.35)] shadow-[0_12px_32px_rgba(0,0,0,0.30)] text-[#FEFEFE]">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-[rgba(243,195,207,0.14)] border border-[rgba(243,195,207,0.30)] text-[#F3C3CF] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <span>
              В бесплатном Кемпе открыты ДЗ к выбранным тобой урокам (<strong className="text-[#F3C3CF] font-semibold">до 2 уроков</strong>). Остальные откроются на полном курсе.
            </span>
          </div>
          {onOpenTrialOffer && (
            <button
              type="button"
              onClick={() => onOpenTrialOffer('upgrade')}
              className="px-4 py-2 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs shrink-0 transition-colors"
            >
              Открыть полный доступ
            </button>
          )}
        </div>
      )}

      {/* Search Bar & Category Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#A9BAD4] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по названию или описанию ДЗ..."
            className="w-full pl-10 pr-10 py-2.5 rounded-xl text-xs border outline-none transition-all bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/60 focus:border-[#F3C3CF]"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A9BAD4] hover:text-[#FEFEFE]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center space-x-2 overflow-x-auto no-scrollbar py-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedBlock(cat.id)}
              className={`whitespace-nowrap text-xs font-medium px-3.5 py-2 rounded-xl transition-all border ${
                selectedBlock === cat.id
                  ? 'bg-[#F3C3CF] text-[#042045] border-[#F3C3CF]'
                  : 'bg-[rgba(254,254,254,0.05)] border-[rgba(254,254,254,0.10)] text-[#A9BAD4] hover:bg-[rgba(254,254,254,0.09)] hover:text-[#FEFEFE]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status Filter Tabs (no truncation, wraps cleanly) */}
      <div className="flex flex-wrap gap-2 p-2 rounded-2xl border bg-[#041B3B] border-[rgba(254,254,254,0.08)]">
        {tabs.map((tab) => {
          const count = baseFilteredHomeworks.filter((hw) => {
            const status = getHomeworkStatus(hw);
            if (tab.id === 'todo' && hw.deadline === 'Без дедлайна') return false;
            return status === tab.id;
          }).length;
          if (tab.id === 'archive' && count === 0) return null;

          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap shrink-0 py-2 px-3.5 rounded-xl text-xs font-medium transition-all inline-flex items-center gap-2 border ${
                isActive
                  ? 'bg-[rgba(243,195,207,0.14)] border-[#F3C3CF] text-[#FEFEFE]'
                  : 'bg-[rgba(254,254,254,0.04)] text-[#A9BAD4] hover:text-[#FEFEFE] hover:bg-[rgba(254,254,254,0.08)] border-[rgba(254,254,254,0.08)]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                  isActive
                    ? 'bg-[#F3C3CF] text-[#042045]'
                    : 'bg-[rgba(254,254,254,0.08)] text-[#A9BAD4]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Homework List Items */}
      {sortedHomeworks.length === 0 ? (
        <div className="text-center py-12 px-6 rounded-2xl border bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.30)]">
          <CheckCircle2 className="w-10 h-10 text-[#F3C3CF]/60 mx-auto mb-2" />
          <p className="text-sm font-medium text-[#FEFEFE]">В этой категории нет ДЗ</p>
          <p className="text-xs text-[#A9BAD4] mt-1">Отличная работа! Все задания выполнены.</p>
          {(searchQuery || selectedBlock !== 'all' || selectedMonth !== 'all' || activeTab !== 'todo') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedBlock('all');
                setSelectedMonth('all');
                setActiveTab('todo');
              }}
              className="mt-4 px-4 py-2 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] text-xs font-medium rounded-xl transition-all"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedHomeworks.map((hw) => {
            const sub = getSubmissionForHomework(hw.id);
            const status = getHomeworkStatus(hw);
            const trialLocked = isHwLockedByTrial(hw.id);
            const cleanDesc = hw.description?.trim();

            return (
              <div
                key={hw.id}
                onClick={() => {
                  if (trialLocked) {
                    if (onOpenTrialOffer) onOpenTrialOffer('limit_reached');
                    return;
                  }
                  setSelectedHomework(hw);
                }}
                className={`p-6 rounded-2xl border transition-all cursor-pointer relative flex flex-col justify-between shadow-[0_12px_32px_rgba(0,0,0,0.30)] ${
                  trialLocked
                    ? 'bg-[#031633]/65 border-[rgba(254,254,254,0.06)] opacity-50 hover:opacity-80 hover:-translate-y-0.5 hover:border-[rgba(243,195,207,0.35)]'
                    : 'bg-[#082752] hover:bg-[#0B3063] border-[rgba(254,254,254,0.10)] hover:-translate-y-0.5 hover:border-[rgba(243,195,207,0.35)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-3 flex-1 min-w-0">
                    {/* Single Clean Block Badge + Quiet Metadata Line */}
                    <div className="space-y-2">
                      <span className="inline-block text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[rgba(243,195,207,0.12)] text-[#F3C3CF]">
                        {getBlockLabel(hw.block)}
                      </span>
                      <p className="text-[11px] text-[#A9BAD4] truncate">
                        {hw.month || getCurrentMonthLabel()} · {getTypeLabel(hw.type)} · До {hw.maxPoints} б.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-medium text-sm sm:text-[15px] leading-snug text-[#FEFEFE]">{hw.title}</h3>
                      {cleanDesc && (
                        <p className="text-xs line-clamp-2 leading-relaxed text-[#A9BAD4]">
                          {cleanDesc}
                        </p>
                      )}
                    </div>

                    {trialLocked && (
                      <div className="pt-1 flex items-center gap-1.5 text-[11px] font-medium text-[#F3C3CF]">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>Откроется при выборе урока или на полном курсе</span>
                      </div>
                    )}
                  </div>

                  {trialLocked ? (
                    <Lock className="w-5 h-5 text-[#F3C3CF] shrink-0 self-center" />
                  ) : (
                    <ChevronRight className="w-5 h-5 text-[#A9BAD4] shrink-0 self-center" />
                  )}
                </div>

                {/* Bottom Row */}
                <div className="mt-5 pt-3.5 border-t border-[rgba(254,254,254,0.08)] flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center space-x-1.5 text-[11px] min-w-0">
                    <Clock className="w-3.5 h-3.5 text-[#A9BAD4] shrink-0" />
                    <span className="text-[#A9BAD4]">Дедлайн:</span>
                    <span
                      className={`font-medium truncate ${
                        hw.deadline === 'Просрочено' ? 'text-rose-400' : 'text-[#FEFEFE]'
                      }`}
                    >
                      {hw.deadline}
                    </span>
                  </div>

                  <div className="shrink-0">
                    {trialLocked ? (
                      <span className="text-xs font-medium text-[#F3C3CF] flex items-center space-x-1">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Кемп</span>
                      </span>
                    ) : (
                      <>
                        {status === 'graded' && sub?.totalScore != null && (
                          <span className="text-[11px] font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <Award className="w-3.5 h-3.5" />
                            <span>
                              {sub.totalScore} / {hw.maxPoints}
                            </span>
                          </span>
                        )}

                        {status === 'graded' && sub?.totalScore == null && sub?.testScore == null && sub?.schoolGrade == null && (
                          <span className="text-[11px] font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Проверено</span>
                          </span>
                        )}

                        {status === 'graded' && sub?.totalScore == null && sub?.schoolGrade != null && (
                          <span className="text-[11px] font-medium text-[#F3C3CF] bg-[rgba(243,195,207,0.12)] border border-[rgba(243,195,207,0.25)] px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <Award className="w-3.5 h-3.5" />
                            <span>Оценка: {sub.schoolGrade}</span>
                          </span>
                        )}

                        {status === 'graded' && sub?.totalScore == null && sub?.testScore != null && sub?.schoolGrade == null && (
                          <span className="text-[11px] font-medium text-emerald-300 bg-emerald-500/15 border border-emerald-500/25 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <Award className="w-3.5 h-3.5" />
                            <span>{sub.testScore} / {sub.maxScore || hw.maxPoints}</span>
                          </span>
                        )}

                        {status === 'pending' && (
                          <span className="text-[11px] font-medium text-[#FEFEFE] bg-[rgba(254,254,254,0.08)] border border-[rgba(254,254,254,0.14)] px-2.5 py-0.5 rounded-full">
                            На проверке
                          </span>
                        )}

                        {status === 'todo' && (
                          <span className="text-xs font-medium text-[#F3C3CF] hover:underline">
                            Сдать ДЗ →
                          </span>
                        )}

                        {status === 'archive' && !sub && (
                          <span className="text-xs font-medium text-[#A9BAD4]">В архиве</span>
                        )}

                        {status === 'overdue' && !sub && (
                          <span className="text-xs font-medium text-rose-400">Просрочено</span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Submission Modal */}
      {selectedHomework && (() => {
        const sub = getSubmissionForHomework(selectedHomework.id);
        const status = getHomeworkStatus(selectedHomework);
        const isLocked = !sub && (status === 'archive' || status === 'overdue');
        return (
          <HomeworkSubmissionModal
            homework={selectedHomework}
            existingSubmission={sub}
            onClose={() => setSelectedHomework(null)}
            onSubmit={onSubmitHomework}
            isDarkMode={isDarkMode}
            currentUserName={currentUserName || ''}
            isSubmissionBlocked={isLocked}
            blockedReason={
              status === 'archive'
                ? 'Задание находится в архиве (дедлайн прошёл до момента регистрации). Сдача ответов закрыта.'
                : 'Дедлайн выполнения задания истёк. Приём ответов закрыт.'
            }
          />
        );
      })()}
    </div>
  );
};
