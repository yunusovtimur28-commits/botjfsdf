import React, { useState, useMemo } from 'react';
import { Webinar, BlockCategory, Homework, Submission } from '../types';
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
  submissions?: Submission[];
  currentUserName?: string;
  onNavigateToTab?: (tab: any) => void;
  onNavigateToHomeworkItem?: (hwId: string) => void;
  isDarkMode: boolean;
  onSaveProgress?: (webinarId: string, positionSeconds: number) => void;
  isTrialStudent?: boolean;
  trialUnlockedWebinarIds?: string[];
  onUnlockTrialWebinar?: (webinarId: string) => Promise<void>;
  onOpenTrialOffer?: (reason?: 'limit_reached' | 'upgrade') => void;
}

const getBlockPlainLabel = (block: BlockCategory): string => {
  switch (block) {
    case 'speaking':
      return 'Устная часть';
    case 'writing':
      return 'Письмо';
    case 'grammar_vocabulary':
      return 'Грамматика и лексика';
    case 'listening':
      return 'Аудирование';
    case 'free_webinars':
      return 'Бесплатный вебинар';
    case 'reading':
    default:
      return 'Чтение';
  }
};

export const WebinarLibrary: React.FC<WebinarLibraryProps> = ({
  webinars,
  homeworks = [],
  submissions = [],
  currentUserName = '',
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

  const lastWebinarStorageKey = `ege_last_opened_webinar_${(currentUserName || 'student').trim().toLowerCase()}`;
  const [lastOpenedWebinarId, setLastOpenedWebinarId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(lastWebinarStorageKey);
    } catch {
      return null;
    }
  });

  const openWebinarModal = (webinar: Webinar) => {
    setSelectedWebinar(webinar);
    setLastOpenedWebinarId(webinar.id);
    try {
      localStorage.setItem(lastWebinarStorageKey, webinar.id);
    } catch {
      // ignore
    }
  };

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
      openWebinarModal(webinar);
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
      openWebinarModal(opened);
    } catch (err: any) {
      setUnlockError(err?.message || 'Не удалось открыть урок. Попробуй ещё раз.');
    } finally {
      setIsUnlocking(false);
    }
  };

  const categories: { id: BlockCategory | 'all'; label: string }[] = [
    { id: 'all', label: 'Все блоки' },
    { id: 'listening', label: 'Аудирование' },
    { id: 'reading', label: 'Чтение' },
    { id: 'grammar_vocabulary', label: 'Грамматика и лексика' },
    { id: 'writing', label: 'Письмо' },
    { id: 'speaking', label: 'Устная часть' },
    { id: 'free_webinars', label: 'Бесплатные вебинары' },
  ];

  const allSortedWebinars = useMemo(() => {
    return [...webinars].sort((a, b) => {
      const getTime = (item: any) => {
        if (item.createdAt) return new Date(item.createdAt).getTime();
        const match = item.id.match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
      };
      return getTime(b) - getTime(a);
    });
  }, [webinars]);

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

  const sortedWebinars = [...filteredWebinars].sort((a, b) => {
    const getTime = (item: any) => {
      if (item.createdAt) return new Date(item.createdAt).getTime();
      const match = item.id.match(/\d+/);
      return match ? parseInt(match[0], 10) : 0;
    };
    return getTime(b) - getTime(a);
  });

  // Focus Banner data for regular students: last opened lesson or nearest HW deadline
  const { focusWebinar, isLastOpened, nearestPendingHw } = useMemo(() => {
    const byLastOpened = lastOpenedWebinarId
      ? webinars.find((w) => w.id === lastOpenedWebinarId)
      : undefined;
    const byProgress = webinars.find(
      (w) =>
        w.viewedPositionSeconds &&
        w.viewedPositionSeconds > 0 &&
        (!w.durationSeconds || w.viewedPositionSeconds < w.durationSeconds * 0.95)
    );
    const chosenWebinar = byLastOpened || byProgress || allSortedWebinars[0];

    const normName = currentUserName.trim().toLowerCase();
    const submittedHwIds = new Set(
      submissions
        .filter((s) => !normName || (s.studentName || '').trim().toLowerCase() === normName)
        .map((s) => s.homeworkId)
    );

    const upcomingHws = homeworks
      .filter((hw) => {
        if (submittedHwIds.has(hw.id)) return false;
        if (hw.deadline === 'Без дедлайна' || hw.deadline === 'Просрочено') return false;
        if (hw.deadlineDate && !isNaN(new Date(hw.deadlineDate).getTime())) {
          return new Date(hw.deadlineDate).getTime() > Date.now();
        }
        return true;
      })
      .sort((a, b) => {
        const tA = a.deadlineDate ? new Date(a.deadlineDate).getTime() : Number.MAX_SAFE_INTEGER;
        const tB = b.deadlineDate ? new Date(b.deadlineDate).getTime() : Number.MAX_SAFE_INTEGER;
        return tA - tB;
      });

    return {
      focusWebinar: chosenWebinar,
      isLastOpened: Boolean(byLastOpened || byProgress),
      nearestPendingHw: upcomingHws[0],
    };
  }, [lastOpenedWebinarId, webinars, allSortedWebinars, homeworks, submissions, currentUserName]);

  return (
    <div className="space-y-6 pb-20">
      {/* Header & Month Filter */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-1">
        <div className="min-w-0 shrink-0">
          <h2 className="font-display text-base sm:text-lg leading-normal tracking-tight text-[#FEFEFE]">
            Видеотека и база знаний
          </h2>
          <p className="text-xs sm:text-[13px] mt-1.5 leading-relaxed text-[#A9BAD4]">
            Записи вебинаров с ускорением 1.25x – 2.0x, таймкодами и конспектами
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
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 border ${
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

      {/* Focus Block: Trial ("Мои открытые уроки") OR Regular Student ("Продолжить обучение") */}
      {isTrialStudent ? (
        <section className="p-6 rounded-2xl border space-y-4 bg-[linear-gradient(135deg,#082752_0%,rgba(243,195,207,0.07)_100%)] border-[rgba(243,195,207,0.38)] shadow-[0_12px_32px_rgba(0,0,0,0.30)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-[rgba(243,195,207,0.16)] text-[#F3C3CF] flex items-center justify-center shrink-0 border border-[rgba(243,195,207,0.35)]">
                <Unlock className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-medium text-sm text-[#FEFEFE]">
                    Мои открытые уроки
                  </h3>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F3C3CF] text-[#042045] tabular-nums shadow-sm">
                    {unlockedCount} из 2
                  </span>
                </div>
                <p className="text-xs text-[#A9BAD4] mt-1">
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
                className="px-4 py-2 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs shadow-sm transition-all"
              >
                Открыть полный доступ
              </button>
            )}
          </div>

          {unlockedWebinars.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {unlockedWebinars.map((w) => {
                const linkedHw = getLinkedHomework(w);
                return (
                  <div
                    key={w.id}
                    className="p-4 rounded-xl border flex flex-col justify-between gap-3 bg-[#031633] border-[rgba(254,254,254,0.10)] text-[#FEFEFE]"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-[#F3C3CF]">
                          {getBlockPlainLabel(w.block)}
                        </span>
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                            linkedHw
                              ? 'bg-[rgba(243,195,207,0.14)] text-[#F3C3CF] border border-[rgba(243,195,207,0.25)]'
                              : 'bg-[rgba(254,254,254,0.06)] text-[#A9BAD4]'
                          }`}
                        >
                          {linkedHw ? 'Есть ДЗ' : 'Без ДЗ'}
                        </span>
                      </div>
                      <h4 className="font-medium text-xs sm:text-sm leading-snug line-clamp-2">
                        {w.title}
                      </h4>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openWebinarModal(w)}
                        className="flex-1 py-2 px-3 rounded-lg bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs flex items-center justify-center space-x-1.5 transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-[#042045]" />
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
                          className="flex-1 py-2 px-3 rounded-lg bg-[rgba(254,254,254,0.08)] hover:bg-[rgba(254,254,254,0.14)] text-[#FEFEFE] border border-[rgba(254,254,254,0.14)] font-medium text-xs flex items-center justify-center space-x-1.5 transition-colors"
                        >
                          <FileCheck2 className="w-3.5 h-3.5 text-[#F3C3CF]" />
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
      ) : (focusWebinar || nearestPendingHw) ? (
        <section className="rounded-2xl p-5 sm:p-6 bg-[linear-gradient(135deg,#082752_0%,#0E336B_100%)] border border-[rgba(243,195,207,0.22)] shadow-[0_12px_32px_rgba(0,0,0,0.30)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start space-x-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl backdrop-blur-md bg-[rgba(243,195,207,0.14)] border border-[rgba(243,195,207,0.28)] text-[#F3C3CF] flex items-center justify-center shrink-0 mt-0.5">
              {focusWebinar ? (
                <Play className="w-4 h-4 fill-[#F3C3CF] ml-0.5" />
              ) : (
                <FileCheck2 className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-[#F3C3CF]">
                <span>Продолжить обучение</span>
                <span className="text-[#A9BAD4]" aria-hidden="true">·</span>
                <span className="text-[#A9BAD4]">
                  {focusWebinar
                    ? isLastOpened
                      ? 'Последний открытый урок'
                      : 'Актуальный урок курса'
                    : 'Ближайший дедлайн ДЗ'}
                </span>
              </div>

              <h3 className="text-sm sm:text-[15px] font-medium text-[#FEFEFE] leading-snug line-clamp-1">
                {focusWebinar ? focusWebinar.title : nearestPendingHw?.title}
              </h3>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A9BAD4]">
                {focusWebinar && (
                  <>
                    <span>{getBlockPlainLabel(focusWebinar.block)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{focusWebinar.duration}</span>
                  </>
                )}
                {nearestPendingHw && (
                  <>
                    {focusWebinar && <span aria-hidden="true">·</span>}
                    <span className="text-[#F3C3CF]/90">
                      Ближайшее ДЗ: «{nearestPendingHw.title}» (до {nearestPendingHw.deadline})
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            {nearestPendingHw && focusWebinar && (
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToHomeworkItem) {
                    onNavigateToHomeworkItem(nearestPendingHw.id);
                  } else if (onNavigateToTab) {
                    onNavigateToTab('homeworks');
                  }
                }}
                className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[#FEFEFE] text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-[#F3C3CF]" />
                <span>Открыть ДЗ</span>
              </button>
            )}

            {focusWebinar ? (
              <button
                type="button"
                onClick={() => openWebinarModal(focusWebinar)}
                className="px-4 py-2.5 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Play className="w-3.5 h-3.5 fill-[#042045]" />
                <span>Смотреть урок</span>
              </button>
            ) : nearestPendingHw ? (
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToHomeworkItem) {
                    onNavigateToHomeworkItem(nearestPendingHw.id);
                  } else if (onNavigateToTab) {
                    onNavigateToTab('homeworks');
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm transition-all"
              >
                <span>Перейти к ДЗ</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Search & Categories */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#A9BAD4] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск уроков («Задание 3», «Past Simple»)..."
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
              className={`whitespace-nowrap shrink-0 text-xs font-medium px-3.5 py-2 rounded-xl transition-all border ${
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

      {/* Webinars Cards Grid */}
      {sortedWebinars.length === 0 ? (
        <div className="text-center py-12 px-6 rounded-2xl border bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.30)]">
          <BookOpen className="w-10 h-10 text-[#A9BAD4] mx-auto mb-2 opacity-50" />
          <p className="text-sm font-medium text-[#FEFEFE]">Уроки не найдены</p>
          <p className="text-xs text-[#A9BAD4] mt-1">Попробуй изменить поисковый запрос или фильтр</p>
          {(searchQuery || selectedBlock !== 'all' || selectedMonth !== 'all') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedBlock('all');
                setSelectedMonth('all');
              }}
              className="mt-4 px-4 py-2 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] text-xs font-medium rounded-xl transition-all"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {sortedWebinars.map((webinar) => {
            const watchedPercent =
              webinar.viewedPositionSeconds && webinar.durationSeconds
                ? Math.min(100, Math.floor((webinar.viewedPositionSeconds / webinar.durationSeconds) * 100))
                : 0;
            const linkedHw = getLinkedHomework(webinar);
            const isUnlocked = !isTrialStudent || unlockedSet.has(webinar.id);
            const isLockedByLimit = isTrialStudent && !isUnlocked && isTrialLimitReached;
            const rawDesc = (webinar.description || '').trim();
            const hasDescription = rawDesc.length > 0 && rawDesc !== 'Описание не указано';
            const hasTimecodes = Array.isArray(webinar.timecodes) && webinar.timecodes.length > 0;
            const blockLabel = getBlockPlainLabel(webinar.block);

            return (
              <div
                key={webinar.id}
                onClick={() => handleCardClick(webinar)}
                className={`group rounded-2xl border overflow-hidden transition-all cursor-pointer flex flex-col shadow-[0_12px_32px_rgba(0,0,0,0.30)] ${
                  isLockedByLimit
                    ? 'bg-[#031633]/65 border-[rgba(254,254,254,0.06)] opacity-45 hover:opacity-75 hover:-translate-y-0.5 hover:border-[rgba(243,195,207,0.35)]'
                    : !isUnlocked
                    ? 'bg-[#082752]/90 hover:bg-[#0B3063] border-[rgba(254,254,254,0.09)] hover:-translate-y-0.5 hover:border-[rgba(243,195,207,0.35)]'
                    : 'bg-[#082752] hover:bg-[#0B3063] border-[rgba(254,254,254,0.10)] hover:-translate-y-0.5 hover:border-[rgba(243,195,207,0.35)]'
                }`}
              >
                {/* Thumbnail & Branded Dark-Navy Overlay */}
                <div className="relative aspect-video w-full bg-[#031633] overflow-hidden">
                  <img
                    src={webinar.thumbnailUrl}
                    alt={webinar.title}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover transition-transform duration-300 ${
                      isLockedByLimit
                        ? 'grayscale brightness-50 contrast-90'
                        : !isUnlocked
                        ? 'grayscale-[30%] brightness-75 group-hover:scale-105'
                        : 'group-hover:scale-105'
                    }`}
                  />
                  {/* Brand dark-navy gradient overlay so white slides never clash */}
                  <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(180deg,rgba(4,32,69,0.18)_0%,rgba(4,32,69,0.72)_100%)]" />

                  {/* Glassmorphic Play or Lock Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    {isUnlocked ? (
                      <div className="w-12 h-12 rounded-full backdrop-blur-md bg-[#F3C3CF]/90 text-[#042045] flex items-center justify-center shadow-[0_8px_24px_rgba(2,18,41,0.45)] border border-white/25 group-hover:scale-110 transition-transform duration-200">
                        <Play className="w-5 h-5 ml-0.5 fill-[#042045] text-[#042045]" />
                      </div>
                    ) : isLockedByLimit ? (
                      <div className="px-3.5 py-2 rounded-xl backdrop-blur-md bg-[#021229]/85 text-[#F3C3CF] border border-[#F3C3CF]/40 flex items-center space-x-1.5 text-xs font-medium shadow-lg">
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>Лимит 2/2 исчерпан</span>
                      </div>
                    ) : (
                      <div className="px-3.5 py-2 rounded-xl backdrop-blur-md bg-[#021229]/80 text-[#FEFEFE] border border-[rgba(254,254,254,0.22)] flex items-center space-x-1.5 text-xs font-medium shadow-lg group-hover:bg-[#F3C3CF] group-hover:text-[#042045] transition-colors">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>Открыть урок</span>
                      </div>
                    )}
                  </div>

                  {/* Unlocked badge for Trial */}
                  {isTrialStudent && unlockedSet.has(webinar.id) && (
                    <div className="absolute top-3 right-3">
                      <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full backdrop-blur-md bg-[#F3C3CF]/90 text-[#042045] shadow-sm">
                        Открыт
                      </span>
                    </div>
                  )}

                  {/* Duration */}
                  <div className="absolute bottom-3 right-3 backdrop-blur-md bg-[#021229]/75 border border-white/10 px-2 py-0.5 rounded-md text-[10px] font-mono tabular-nums text-[#FEFEFE] flex items-center space-x-1">
                    <Clock className="w-3 h-3 text-[#F3C3CF]" />
                    <span>{webinar.duration}</span>
                  </div>

                  {/* Progress Bar */}
                  {watchedPercent > 0 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                      <div
                        className="h-full bg-[#F3C3CF] transition-all"
                        style={{ width: `${watchedPercent}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Card Info */}
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <h3
                      className={`font-medium text-sm sm:text-[15px] leading-snug line-clamp-2 transition-colors ${
                        isLockedByLimit
                          ? 'text-[#A9BAD4]/85 group-hover:text-[#F3C3CF]'
                          : 'text-[#FEFEFE] group-hover:text-[#F3C3CF]'
                      }`}
                    >
                      {webinar.title}
                    </h3>

                    {hasDescription && (
                      <p className="text-xs line-clamp-2 leading-relaxed text-[#A9BAD4]">
                        {rawDesc}
                      </p>
                    )}

                    {isLockedByLimit && (
                      <div className="p-2.5 rounded-xl bg-[rgba(243,195,207,0.10)] border border-[rgba(243,195,207,0.28)] text-[11px] font-medium text-[#F3C3CF] flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>Лимит 2 бесплатных уроков исчерпан — оформи полный доступ</span>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-white/10 pt-3 mt-4 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0 text-[#A9BAD4] truncate">
                      <span className="truncate">{blockLabel}</span>
                      {hasTimecodes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0 tabular-nums">{webinar.timecodes.length} таймкодов</span>
                        </>
                      )}
                      {watchedPercent === 100 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#F3C3CF] font-medium shrink-0">Просмотрено</span>
                        </>
                      )}
                    </div>

                    {linkedHw ? (
                      <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full shrink-0 bg-[rgba(243,195,207,0.12)] text-[#F3C3CF] border border-[rgba(243,195,207,0.25)]">
                        Есть ДЗ
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#A9BAD4]/70 shrink-0">
                        Без ДЗ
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
          <div className="fixed inset-0 z-[70] bg-[#021229]/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-md rounded-3xl p-6 shadow-[0_12px_32px_rgba(0,0,0,0.40)] border space-y-4 bg-[#082752] border-[rgba(254,254,254,0.10)] text-[#FEFEFE]">
              <div className="flex items-start space-x-3">
                <div className="w-11 h-11 rounded-2xl bg-[rgba(243,195,207,0.12)] text-[#F3C3CF] flex items-center justify-center shrink-0 border border-[rgba(243,195,207,0.25)]">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-medium text-base leading-snug">
                    Открыть урок «{confirmUnlockWebinar.title}»?
                  </h3>
                  <p className="text-xs text-[#A9BAD4]">
                    У тебя останется <strong>{remainingAfter} из 2</strong> бесплатных уроков.
                  </p>
                </div>
              </div>

              <div
                className={`p-3.5 rounded-xl border text-xs leading-relaxed flex items-start space-x-2 ${
                  linkedHw
                    ? 'bg-[#031633] border-[rgba(254,254,254,0.10)] text-[#FEFEFE]'
                    : 'bg-[#031633] border-[rgba(243,195,207,0.30)] text-[#F3C3CF]'
                }`}
              >
                {linkedHw ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#F3C3CF] shrink-0 mt-0.5" />
                    <span>
                      К этому уроку привязано ДЗ («{linkedHw.title}») — оно тоже откроется сразу после выбора.
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-[#F3C3CF] shrink-0 mt-0.5" />
                    <span>Внимание: к этому уроку нет ДЗ.</span>
                  </>
                )}
              </div>

              {unlockError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
                  {unlockError}
                </div>
              )}

              <div className="flex items-center space-x-2.5 pt-1">
                <button
                  type="button"
                  disabled={isUnlocking}
                  onClick={() => setConfirmUnlockWebinar(null)}
                  className="flex-1 py-2.5 px-4 rounded-xl font-medium text-xs transition-colors bg-[#031633] hover:bg-[#0B3063] text-[#A9BAD4] hover:text-[#FEFEFE] border border-[rgba(254,254,254,0.10)]"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  disabled={isUnlocking}
                  onClick={handleConfirmUnlock}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] disabled:opacity-60 text-[#042045] font-medium text-xs shadow-lg flex items-center justify-center space-x-1.5 transition-all"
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
