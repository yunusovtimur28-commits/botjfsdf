import React, { useState } from 'react';
import { Homework, Submission, HomeworkStatus, BlockCategory } from '../types';
import { HomeworkSubmissionModal } from './HomeworkSubmissionModal';
import { getCurrentMonthLabel } from '../lib/dateUtils';
import {
  FileCheck2,
  Clock,
  CheckCircle2,
  AlertCircle,
  Award,
  Mic,
  FileText,
  Zap,
  ChevronRight,
  Sparkles,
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

  // Map homework ID strictly to the submission belonging to the current student
  const getSubmissionForHomework = (hwId: string): Submission | undefined => {
    if (!currentUserName) return undefined;
    const normName = currentUserName.trim().toLowerCase();
    return submissions.find(
      (s) => s.homeworkId === hwId && s.studentName && s.studentName.trim().toLowerCase() === normName
    );
  };

  // Determine effective status for each homework
  const getHomeworkStatus = (hw: Homework): HomeworkStatus => {
    const sub = getSubmissionForHomework(hw.id);
    if (sub) return sub.status;
    
    // 1. Ручной архив (домашки без дедлайна)
    if (hw.deadline === 'Без дедлайна') return 'archive';

    const isValidDate = hw.deadlineDate && hw.deadlineDate !== 'undefined' && !isNaN(new Date(hw.deadlineDate).getTime());

    if (isValidDate) {
      const deadlineTime = new Date(hw.deadlineDate!).getTime();
      
      // 2. Автоматическая амнистия для новеньких
      // Вытаскиваем timestamp регистрации ученика из его ID (формат st-1712345678)
      if (currentUserId && currentUserId.startsWith('st-')) {
        const studentJoinTime = parseInt(currentUserId.replace('st-', ''), 10);
        // Если дедлайн прошел ДО того, как ученик зарегистрировался -> в архив
        if (studentJoinTime && deadlineTime < studentJoinTime) {
          return 'archive';
        }
      }

      // 3. Обычная проверка на просрочку
      if (Date.now() > deadlineTime) return 'overdue';
    } else if (hw.deadline === 'Просрочено') {
      return 'overdue';
    }
    
    return 'todo';
  };

  const tabs: {
    id: HomeworkStatus;
    label: string;
    activeClass: string;
    badgeClass: string;
  }[] = [
    {
      id: 'todo',
      label: '🟡 на выполнение',
      activeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-lg shadow-amber-950/40',
      badgeClass: 'bg-amber-500/30 text-amber-200 border-amber-500/40',
    },
    {
      id: 'pending',
      label: '🔵 на проверку',
      activeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/50 shadow-lg shadow-sky-950/40',
      badgeClass: 'bg-sky-500/30 text-sky-200 border-sky-500/40',
    },
    {
      id: 'graded',
      label: '🟢 проверенно учителем',
      activeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-lg shadow-emerald-950/40',
      badgeClass: 'bg-emerald-500/30 text-emerald-200 border-emerald-500/40',
    },
    {
      id: 'overdue',
      label: '🔴 просроченно по времени',
      activeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/50 shadow-lg shadow-rose-950/40',
      badgeClass: 'bg-rose-500/30 text-rose-200 border-rose-500/40',
    },
    {
      id: 'archive',
      label: 'Архив 📚',
      activeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/50 shadow-lg shadow-purple-950/40',
      badgeClass: 'bg-purple-500/30 text-purple-200 border-purple-500/40',
    },
  ];

  // 1. Базовая фильтрация (по месяцу, блоку и поиску)
  const baseFilteredHomeworks = homeworks.filter((hw) => {
    const matchesMonth = selectedMonth === 'all' || (hw.month || getCurrentMonthLabel()) === selectedMonth;
    const matchesBlock = selectedBlock === 'all' || hw.block === selectedBlock;
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch = query === '' || hw.title.toLowerCase().includes(query) || (hw.description && hw.description.toLowerCase().includes(query));
    
    return matchesMonth && matchesBlock && matchesSearch;
  });

  // 2. Фильтрация по статусу (вкладки)
  const filteredHomeworks = baseFilteredHomeworks.filter((hw) => {
    const status = getHomeworkStatus(hw);
    if (hw.deadline === 'Без дедлайна' && status === 'todo') return false;
    return status === activeTab;
  });

  // 3. Умная сортировка от новых к старым
  const sortedHomeworks = [...filteredHomeworks].sort((a, b) => {
    const getTime = (item: any) => {
      if (item.createdAt) return new Date(item.createdAt).getTime();
      const match = item.id.match(/\d+/);
      return match ? parseInt(match[0], 10) : 0;
    };
    return getTime(b) - getTime(a);
  });

  return (
    <div className="space-y-4 pb-20">
      {/* Header & Month Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold tracking-tight">📝 Домашние задания</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            3 формата сдачи: Тесты, Устная часть (Speaking) и Письменные работы
          </p>
        </div>

        {/* Month Selector */}
        <div className="flex items-center space-x-1 overflow-x-auto pb-1 max-w-full">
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
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                selectedMonth === m.id
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-black/10 dark:bg-[#1e2c3a] text-slate-400 hover:text-white border border-slate-700/50'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {isTrialStudent && (
        <div
          className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
            isDarkMode
              ? 'bg-[#17212b] border-slate-700 text-slate-200'
              : 'bg-sky-50 border-sky-200 text-slate-800'
          }`}
        >
          <div className="flex items-center space-x-2">
            <Lock className="w-4 h-4 text-sky-500 shrink-0" />
            <span>
              В бесплатном Кемпе открыты ДЗ к выбранным тобой урокам (до 2 уроков). Остальные ДЗ откроются на полном курсе.
            </span>
          </div>
          {onOpenTrialOffer && (
            <button
              type="button"
              onClick={() => onOpenTrialOffer('upgrade')}
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-bold text-[11px] shrink-0 transition-colors"
            >
              Открыть полный доступ
            </button>
          )}
        </div>
      )}

      {/* Search Bar & Category Filter */}
      <div className="space-y-2.5">
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по названию или описанию ДЗ..."
            className={`w-full pl-9 pr-9 py-2.5 rounded-xl text-xs border transition-all ${
              isDarkMode
                ? 'bg-[#1e2c3a] border-slate-700 text-white placeholder-slate-400 focus:border-purple-500'
                : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400 focus:border-purple-500'
            }`}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Categories Horizontal Scroll */}
        <div className="flex items-center space-x-2 overflow-x-auto no-scrollbar py-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedBlock(cat.id)}
              className={`whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-xl transition-all border ${
                selectedBlock === cat.id
                  ? 'bg-purple-600 text-white border-purple-600 shadow-md shadow-purple-600/20'
                  : isDarkMode
                  ? 'bg-[#17212b] border-slate-800 text-slate-300 hover:border-slate-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2.5 sm:gap-3 p-2 rounded-2xl bg-black/20 dark:bg-[#17212b] border border-slate-700/50">
        {tabs.map((tab) => {
          const count = baseFilteredHomeworks.filter((hw) => {
            const status = getHomeworkStatus(hw);
            // Архивные домашки не учитываются в счетчике "Сделать"
            if (tab.id === 'todo' && hw.deadline === 'Без дедлайна') return false;
            return status === tab.id;
          }).length;
          // Скрываем вкладку Архива, если там пусто, чтобы не отвлекать
          if (tab.id === 'archive' && count === 0) return null;
          
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex-1 min-w-[140px] py-3 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-between border ${
                isActive
                  ? tab.activeClass
                  : 'bg-slate-800/40 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80 border-slate-700/40'
              }`}
            >
              <span className="truncate tracking-tight font-extrabold">{tab.label}</span>
              <span
                className={`ml-1.5 text-[11px] font-black px-2 py-0.5 rounded-full border shrink-0 ${
                  isActive ? tab.badgeClass : 'bg-slate-800 text-slate-300 border-slate-700'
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
        <div
          className={`text-center py-12 rounded-2xl border ${
            isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <CheckCircle2 className="w-10 h-10 text-emerald-500/50 mx-auto mb-2" />
          <p className="text-sm font-semibold">В этой категории нет ДЗ</p>
          <p className="text-xs text-slate-500 mt-1">Отличная работа! Все задания выполнены.</p>
          {(searchQuery || selectedBlock !== 'all' || selectedMonth !== 'all' || activeTab !== 'todo') && (
            <button 
              onClick={() => { setSearchQuery(''); setSelectedBlock('all'); setSelectedMonth('all'); setActiveTab('todo'); }}
              className="mt-4 px-4 py-2 bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold rounded-xl transition-all"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedHomeworks.map((hw) => {
            const sub = getSubmissionForHomework(hw.id);
            const status = getHomeworkStatus(hw);
            const trialLocked = isHwLockedByTrial(hw.id);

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
                className={`p-4 rounded-2xl border transition-all cursor-pointer hover:shadow-md relative ${
                  trialLocked
                    ? isDarkMode
                      ? 'bg-[#17212b] border-slate-800 opacity-85 hover:border-amber-500/40'
                      : 'bg-slate-50 border-slate-200 opacity-90 hover:border-amber-400'
                    : isDarkMode
                    ? 'bg-[#1e2c3a] border-slate-800 hover:border-slate-700'
                    : 'bg-white border-slate-200 hover:border-sky-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 flex-1">
                    {/* Badges - Line 1: Block & Month */}
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {hw.block === 'speaking'
                          ? '🗣 Раздел: Speaking'
                          : hw.block === 'writing'
                          ? '✍️ Раздел: Writing'
                          : hw.block === 'grammar_vocabulary'
                          ? '📚 Раздел: Грамматика и лексика'
                          : hw.block === 'listening'
                          ? '🎧 Раздел: Listening'
                          : '📖 Раздел: Reading'}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                        📅 {hw.month || getCurrentMonthLabel()}
                      </span>
                    </div>

                    {/* Badges - Line 2: Format & Max Score */}
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1 pt-0.5">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          hw.type === 'test'
                            ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                            : hw.type === 'speaking'
                            ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                            : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {hw.type === 'test'
                          ? 'Формат: ⚡ Тест с автопроверкой'
                          : hw.type === 'speaking'
                          ? 'Формат: 🗣 Запись устного ответа'
                          : 'Формат: ✍️ Эссе / Ручной ввод'}
                      </span>

                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        🏆 До {hw.maxPoints} баллов
                      </span>
                    </div>

                    <h3 className="font-bold text-xs sm:text-sm leading-snug">{hw.title}</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {hw.description}
                    </p>

                    {trialLocked && (
                      <div className="pt-1 flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>Доступно после выбора привязанного урока или на полном курсе</span>
                      </div>
                    )}
                  </div>

                  {trialLocked ? (
                    <Lock className="w-5 h-5 text-amber-400 shrink-0 self-center" />
                  ) : (
                    <ChevronRight className="w-5 h-5 text-slate-400 shrink-0 self-center" />
                  )}
                </div>

                {/* Bottom Row */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
                  {/* Deadline Indicator */}
                  <div className="flex items-center space-x-1.5 text-[11px]">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-slate-400">Дедлайн:</span>
                    <span
                      className={`font-semibold ${
                        hw.deadline === 'Просрочено' ? 'text-rose-400' : 'text-amber-300'
                      }`}
                    >
                      {hw.deadline}
                    </span>
                  </div>

                  {/* Status outcome */}
                  <div>
                    {trialLocked ? (
                      <span className="text-xs font-bold text-amber-500 dark:text-amber-300 flex items-center space-x-1">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Закрыто (Кемп)</span>
                      </span>
                    ) : (
                      <>
                        {status === 'graded' && sub?.totalScore != null && (
                          <span className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <Award className="w-3.5 h-3.5" />
                            <span>
                              {sub.totalScore} / {hw.maxPoints} баллов
                            </span>
                          </span>
                        )}

                        {status === 'graded' && sub?.totalScore == null && sub?.testScore == null && sub?.schoolGrade == null && (
                          <span className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <CheckCircle2 className="w-3.5 h-3.5"/>
                            <span>Проверено</span>
                          </span>
                        )}

                        {status === 'graded' && sub?.totalScore == null && sub?.schoolGrade != null && (
                          <span className="text-xs font-bold text-indigo-400 bg-indigo-500/20 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <Award className="w-3.5 h-3.5" />
                            <span>Оценка: {sub.schoolGrade}</span>
                          </span>
                        )}

                        {status === 'graded' && sub?.totalScore == null && sub?.testScore != null && sub?.schoolGrade == null && (
                          <span className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                            <Award className="w-3.5 h-3.5" />
                            <span>{sub.testScore} / {sub.maxScore || hw.maxPoints} баллов</span>
                          </span>
                        )}

                        {status === 'pending' && (
                          <span className="text-xs font-semibold text-sky-400 bg-sky-500/20 px-2.5 py-0.5 rounded-full">
                            На проверке у Ангелины
                          </span>
                        )}

                        {status === 'todo' && (
                          <span className="text-xs font-bold text-sky-500 hover:underline">
                            Сдать ДЗ →
                          </span>
                        )}

                        {status === 'archive' && !sub && (
                          <span className="text-xs font-semibold text-purple-400">
                            В архиве 📚
                          </span>
                        )}

                        {status === 'overdue' && !sub && (
                          <span className="text-xs font-semibold text-rose-400">
                            Просрочено ⏳
                          </span>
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
                ? 'Задание находится в архиве (дедлайн прошёл до момента вашей регистрации). Сдача ответов закрыта.'
                : 'Дедлайн выполнения задания истёк. Приём ответов закрыт.'
            }
          />
        );
      })()}
    </div>
  );
};
