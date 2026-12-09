import React, { useState } from 'react';
import { Webinar, BlockCategory, Homework } from '../types';
import { getCurrentMonthLabel } from '../lib/dateUtils';
import { WebinarModal } from './WebinarModal';
import {
  Search,
  Play,
  Clock,
  BookOpen,
  X,
  Sparkles,
  CheckCircle2,
  Lock,
  Unlock,
  FileCheck2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';

interface WebinarLibraryProps {
  webinars: Webinar[];
  homeworks?: Homework[];
  onNavigateToTab?: (tab: any) => void;
  onNavigateToHomeworkItem?: (hwId: string) => void;
  isDarkMode: boolean;
  onSaveProgress?: (webinarId: string, positionSeconds: number) => void;
  isTrialStudent?: boolean;
  trialUnlockedWebinarIds?: string[];
  onUnlockTrialWebinar?: (webinarId: string) => Promise<void>;
  onOpenTrialOffer?: (reason?: 'limit_reached' | 'upgrade') => void;
}

export const WebinarLibrary: React.FC<WebinarLibraryProps> = ({
  webinars,
  homeworks = [],
  onNavigateToTab,
  onNavigateToHomeworkItem,
  isDarkMode,
  onSaveProgress,
  isTrialStudent = false,
  trialUnlockedWebinarIds = [],
  onUnlockTrialWebinar,
  onOpenTrialOffer,
}) => {
  const [selectedBlock, setSelectedBlock] = useState<BlockCategory | 'all'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWebinar, setSelectedWebinar] = useState<Webinar | null>(null);
  const [confirmUnlockWebinar, setConfirmUnlockWebinar] = useState<Webinar | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const getLinkedHomework = (webinar: Webinar): Homework | undefined => {
    if (webinar.linkedHomeworkId) {
      const byLinked = homeworks.find((h) => h.id === webinar.linkedHomeworkId);
      if (byLinked) return byLinked;
    }
    return homeworks.find((h) => h.webinarId === webinar.id);
  };

  const unlockedSet = new Set(trialUnlockedWebinarIds);
  const unlockedWebinars = trialUnlockedWebinarIds
    .map((id) => webinars.find((w) => w.id === id))
    .filter((w): w is Webinar => Boolean(w));
  const unlockedCount = unlockedWebinars.length;
  const isTrialLimitReached = isTrialStudent && unlockedCount >= 2;

  const handleCardClick = (webinar: Webinar) => {
    if (!isTrialStudent || unlockedSet.has(webinar.id)) {
      setSelectedWebinar(webinar);
      return;
    }
    if (isTrialLimitReached) {
      if (onOpenTrialOffer) {
        onOpenTrialOffer('limit_reached');
      }
      return;
    }
    setUnlockError(null);
    setConfirmUnlockWebinar(webinar);
  };

  const handleConfirmUnlock = async () => {
    if (!confirmUnlockWebinar || !onUnlockTrialWebinar) return;
    setIsUnlocking(true);
    setUnlockError(null);
    try {
      await onUnlockTrialWebinar(confirmUnlockWebinar.id);
      const opened = confirmUnlockWebinar;
      setConfirmUnlockWebinar(null);
      setSelectedWebinar(opened);
    } catch (err: any) {
      setUnlockError(err?.message || 'Не удалось открыть урок. Попробуйте ещё раз.');
    } finally {
      setIsUnlocking(false);
    }
  };

  const categories: { id: BlockCategory | 'all'; label: string }[] = [
    { id: 'all', label: 'Все блоки' },
    { id: 'listening', label: '🎧 Аудирование' },
    { id: 'reading', label: '📖 Чтение' },
    { id: 'grammar_vocabulary', label: '📚 Грамматика и лексика' },
    { id: 'writing', label: '✍️ Письмо' },
    { id: 'speaking', label: '🗣 Устная часть' },
    { id: 'free_webinars', label: '🎁 Бесплатные вебинары' },
  ];

  const filteredWebinars = webinars.filter((webinar) => {
    const matchesMonth = selectedMonth === 'all' || (webinar.month || getCurrentMonthLabel()) === selectedMonth;
    const matchesBlock = selectedBlock === 'all' || webinar.block === selectedBlock;
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch =
      query === '' ||
      webinar.title.toLowerCase().includes(query) ||
      (webinar.description && webinar.description.toLowerCase().includes(query)) ||
      webinar.timecodes.some((tc) => tc.label.toLowerCase().includes(query));

    return matchesMonth && matchesBlock && matchesSearch;
  });

  // Умная сортировка от новых к старым (по дате публикации или ID)
  const sortedWebinars = [...filteredWebinars].sort((a, b) => {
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight">📚 Видеотека и База знаний</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Записи вебинаров с ускорением 1.25x - 2.0x, таймкодами и конспектами
          </p>
        </div>
        
        {/* Month Selector */}
        <div className="flex items-center space-x-1 overflow-x-auto pb-1 max-w-full no-scrollbar">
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
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'bg-black/10 dark:bg-[#1e2c3a] text-slate-400 hover:text-white border border-slate-700/50'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pinned Block for Trial Student: Мои открытые уроки (X из 2) */}
      {isTrialStudent && (
        <section
          className={`p-4 rounded-2xl border space-y-3 ${
            isDarkMode
              ? 'bg-[#17212b] border-slate-700/80'
              : 'bg-sky-50/70 border-sky-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                <Unlock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm">
                  Мои открытые уроки ({unlockedCount} из 2)
                </h3>
                <p className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  {unlockedCount === 0
                    ? 'Выбери любые 2 урока из блоков ниже — они и привязанные к ним ДЗ будут открыты все 3 дня.'
                    : isTrialLimitReached
                    ? 'Лимит 2 бесплатных уроков исчерпан — оформи полный доступ, чтобы открыть остальные уроки.'
                    : `Можно открыть ещё ${2 - unlockedCount} бесплатный урок из любого блока.`}
                </p>
              </div>
            </div>

            {isTrialLimitReached && onOpenTrialOffer && (
              <button
                type="button"
                onClick={() => onOpenTrialOffer('limit_reached')}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-bold text-xs shadow-sm transition-all"
              >
                Открыть полный доступ
              </button>
            )}
          </div>

          {unlockedWebinars.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {unlockedWebinars.map((w) => {
                const linkedHw = getLinkedHomework(w);
                return (
                  <div
                    key={w.id}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${
                      isDarkMode
                        ? 'bg-[#1e2c3a] border-slate-700 text-white'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-sky-500 dark:text-sky-400">
                          {w.block === 'speaking'
                            ? '🗣 Устная часть'
                            : w.block === 'writing'
                            ? '✍️ Письмо'
                            : w.block === 'grammar_vocabulary'
                            ? '📚 Грамматика и лексика'
                            : w.block === 'listening'
                            ? '🎧 Аудирование'
                            : w.block === 'free_webinars'
                            ? '🎁 Бесплатный вебинар'
                            : '📖 Чтение'}
                        </span>
                        <span className={`font-semibold ${linkedHw ? 'text-emerald-500' : 'text-slate-400'}`}>
                          {linkedHw ? 'Есть ДЗ' : 'Без ДЗ'}
                        </span>
                      </div>
                      <h4 className="font-bold text-xs sm:text-sm leading-snug line-clamp-2">
                        {w.title}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedWebinar(w)}
                        className="flex-1 py-2 px-3 rounded-lg bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Смотреть урок</span>
                      </button>

                      {linkedHw && (
                        <button
                          type="button"
                          onClick={() => {
                            if (onNavigateToHomeworkItem) {
                              onNavigateToHomeworkItem(linkedHw.id);
                            } else if (onNavigateToTab) {
                              onNavigateToTab('homeworks');
                            }
                          }}
                          className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>Перейти к ДЗ</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Search & Header Section */}
      <div className="space-y-3">
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск уроков («Задание 3», «Past Simple»)..."
            className={`w-full pl-9 pr-9 py-2.5 rounded-xl text-xs border transition-all ${
              isDarkMode
                ? 'bg-[#1e2c3a] border-slate-700 text-white placeholder-slate-400 focus:border-sky-500'
                : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400 focus:border-sky-500'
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
                  ? 'bg-sky-500 text-white border-sky-500 shadow-md shadow-sky-500/20'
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

      {/* Webinars Cards Grid */}
      {sortedWebinars.length === 0 ? (
        <div className={`text-center py-12 rounded-2xl border ${
          isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
        }`}>
          <BookOpen className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-50" />
          <p className="text-sm font-semibold">Уроки не найдены</p>
          <p className="text-xs text-slate-500 mt-1">Попробуйте изменить поисковый запрос или фильтр</p>
          {(searchQuery || selectedBlock !== 'all' || selectedMonth !== 'all') && (
            <button 
              onClick={() => { setSearchQuery(''); setSelectedBlock('all'); setSelectedMonth('all'); }}
              className="mt-4 px-4 py-2 bg-sky-500 hover:bg-sky-600 text-white text-xs font-bold rounded-xl transition-all"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedWebinars.map((webinar) => {
            const watchedPercent =
              webinar.viewedPositionSeconds && webinar.durationSeconds
                ? Math.min(100, Math.floor((webinar.viewedPositionSeconds / webinar.durationSeconds) * 100))
                : 0;
            const linkedHw = getLinkedHomework(webinar);
            const isUnlocked = !isTrialStudent || unlockedSet.has(webinar.id);
            const isLockedByLimit = isTrialStudent && !isUnlocked && isTrialLimitReached;

            return (
              <div
                key={webinar.id}
                onClick={() => handleCardClick(webinar)}
                className={`group rounded-2xl border overflow-hidden transition-all cursor-pointer hover:shadow-lg ${
                  isLockedByLimit
                    ? isDarkMode
                      ? 'bg-[#1a2430] border-slate-800 opacity-85 hover:border-amber-500/40'
                      : 'bg-slate-50 border-slate-200 opacity-90 hover:border-amber-400'
                    : isDarkMode
                    ? 'bg-[#1e2c3a] border-slate-800 hover:border-slate-700'
                    : 'bg-white border-slate-200 hover:border-sky-200'
                }`}
              >
                {/* Thumbnail & Video Banner */}
                <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                  <img
                    src={webinar.thumbnailUrl}
                    alt={webinar.title}
                    className={`w-full h-full object-cover transition-transform duration-300 ${
                      isLockedByLimit ? 'grayscale-[45%] brightness-75' : 'group-hover:scale-105'
                    }`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

                  {/* Play or Lock Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    {isUnlocked ? (
                      <div className="w-12 h-12 rounded-full bg-sky-500/90 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                        <Play className="w-6 h-6 ml-1 fill-white" />
                      </div>
                    ) : isLockedByLimit ? (
                      <div className="px-3 py-2 rounded-xl bg-black/80 text-amber-300 border border-amber-400/40 flex items-center space-x-1.5 text-xs font-bold shadow-lg">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>Лимит 2/2 исчерпан</span>
                      </div>
                    ) : (
                      <div className="px-3 py-2 rounded-xl bg-black/75 text-white border border-white/25 flex items-center space-x-1.5 text-xs font-bold shadow-lg group-hover:bg-sky-600/90 group-hover:border-sky-400 transition-colors">
                        <Lock className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                        <span>Открыть урок</span>
                      </div>
                    )}
                  </div>

                  {/* Category Label */}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-sky-300 border border-sky-400/30">
                      {webinar.block === 'speaking'
                        ? '🗣 Speaking'
                        : webinar.block === 'writing'
                        ? '✍️ Письмо'
                        : webinar.block === 'grammar_vocabulary'
                        ? '📚 Грам. и лексика'
                        : webinar.block === 'listening'
                        ? '🎧 Аудирование'
                        : webinar.block === 'free_webinars'
                        ? '🎁 Вебинар'
                        : '📖 Чтение'}
                    </span>
                  </div>

                  {/* Unlocked check or HW presence badge */}
                  <div className="absolute top-3 right-3">
                    {isTrialStudent && unlockedSet.has(webinar.id) ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600/90 text-white">
                        Открыт
                      </span>
                    ) : null}
                  </div>

                  {/* Duration Badge */}
                  <div className="absolute bottom-3 right-3 bg-black/80 px-2 py-0.5 rounded text-[10px] font-mono text-white flex items-center space-x-1">
                    <Clock className="w-3 h-3 text-sky-400" />
                    <span>{webinar.duration}</span>
                  </div>

                  {/* Progress Bar if watched */}
                  {watchedPercent > 0 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                      <div
                        className="h-full bg-sky-500 transition-all"
                        style={{ width: `${watchedPercent}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Card Info */}
                <div className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-xs leading-snug line-clamp-2 group-hover:text-sky-500 transition-colors">
                      {webinar.title}
                    </h3>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {webinar.description}
                  </p>

                  {isLockedByLimit && (
                    <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] font-semibold text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Лимит 2 бесплатных уроков исчерпан — оформи полный доступ</span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="flex items-center space-x-1 text-slate-500 dark:text-slate-400">
                      <Clock className="w-3 h-3 text-sky-500" />
                      <span>{webinar.timecodes.length} таймкодов</span>
                    </span>

                    <span
                      className={`font-bold ${
                        linkedHw
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {linkedHw ? 'Есть ДЗ' : 'Без ДЗ'}
                    </span>

                    {watchedPercent === 100 && (
                      <span className="flex items-center space-x-1 text-emerald-500 font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Просмотрено</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal before unlocking a trial lesson */}
      {confirmUnlockWebinar && (() => {
        const linkedHw = getLinkedHomework(confirmUnlockWebinar);
        const remainingAfter = Math.max(0, 2 - (unlockedCount + 1));
        return (
          <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div
              className={`w-full max-w-md rounded-3xl p-6 shadow-2xl border space-y-4 ${
                isDarkMode
                  ? 'bg-[#1e2c3a] border-slate-700 text-white'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="flex items-start space-x-3">
                <div className="w-11 h-11 rounded-2xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-extrabold text-base leading-snug">
                    Открыть урок «{confirmUnlockWebinar.title}»?
                  </h3>
                  <p className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                    У тебя останется <strong>{remainingAfter} из 2</strong> бесплатных уроков.
                  </p>
                </div>
              </div>

              <div
                className={`p-3 rounded-xl border text-xs leading-relaxed flex items-start space-x-2 ${
                  linkedHw
                    ? isDarkMode
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : isDarkMode
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {linkedHw ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>
                      К этому уроку привязано ДЗ («{linkedHw.title}») — оно тоже откроется сразу после выбора.
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <span>Внимание: к этому уроку нет ДЗ.</span>
                  </>
                )}
              </div>

              {unlockError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold">
                  {unlockError}
                </div>
              )}

              <div className="flex items-center space-x-2.5 pt-1">
                <button
                  type="button"
                  disabled={isUnlocking}
                  onClick={() => setConfirmUnlockWebinar(null)}
                  className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs transition-colors ${
                    isDarkMode
                      ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  Отмена
                </button>
                <button
                  type="button"
                  disabled={isUnlocking}
                  onClick={handleConfirmUnlock}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 disabled:opacity-60 text-white font-bold text-xs shadow-lg flex items-center justify-center space-x-1.5 transition-all"
                >
                  <span>{isUnlocking ? 'Открываем...' : 'Открыть урок'}</span>
                  {!isUnlocking && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal Video Player */}
      {selectedWebinar && (
        <WebinarModal
          webinar={selectedWebinar}
          onClose={() => setSelectedWebinar(null)}
          isDarkMode={isDarkMode}
          onSaveProgress={onSaveProgress}
          linkedHomework={getLinkedHomework(selectedWebinar)}
          onNavigateToHomework={() => {
            const linked = getLinkedHomework(selectedWebinar);
            setSelectedWebinar(null);
            if (onNavigateToHomeworkItem && linked) {
              onNavigateToHomeworkItem(linked.id);
            } else if (onNavigateToTab) {
              onNavigateToTab('homeworks');
            }
          }}
        />
      )}
    </div>
  );
};
