import React, { useEffect, useMemo, useState } from 'react';
import { RegisteredStudent, Submission, Webinar } from '../types';
import { formatRussianDate } from '../lib/dateUtils';
import { formatTrialRemaining, isTrialExpired } from './TrialOfferModal';
import {
  Users,
  Clock,
  BookOpen,
  FileCheck2,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  Trash2,
  BarChart3,
} from 'lucide-react';

export type CampParticipantStatus = 'active' | 'expired' | 'converted';

interface CampAnalyticsPanelProps {
  students: RegisteredStudent[];
  submissions: Submission[];
  webinars: Webinar[];
  isDarkMode: boolean;
  convertingStudentId: string | null;
  onConvertTrialStudent: (studentId: string) => void;
  onDeleteStudent: (studentId: string, studentName: string) => void;
}

function normalizeHandle(value?: string): string {
  return (value || '').trim().toLowerCase().replace(/^@+/, '');
}

export const CampAnalyticsPanel: React.FC<CampAnalyticsPanelProps> = ({
  students,
  submissions,
  webinars,
  isDarkMode,
  convertingStudentId,
  onConvertTrialStudent,
  onDeleteStudent,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | CampParticipantStatus>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const webinarById = useMemo(() => {
    const map = new Map<string, Webinar>();
    webinars.forEach((w) => {
      if (w?.id) map.set(w.id, w);
    });
    return map;
  }, [webinars]);

  const participants = useMemo(() => {
    return students
      .filter((st) => Boolean(st.isTrial || st.wasTrial || st.convertedFromTrial))
      .map((st) => {
        const isConverted = !st.isTrial && Boolean(st.convertedFromTrial || st.wasTrial);
        const expired = !isConverted && isTrialExpired(st, nowMs);
        const status: CampParticipantStatus = isConverted
          ? 'converted'
          : expired
          ? 'expired'
          : 'active';

        const unlockedIds = Array.isArray(st.trialUnlockedWebinarIds)
          ? st.trialUnlockedWebinarIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          : [];

        const unlockedLessons = unlockedIds.map((id) => ({
          id,
          title: webinarById.get(id)?.title || 'Удалённый урок',
        }));

        const normName = normalizeHandle(st.name);
        const normLogin = normalizeHandle(st.login);
        const normTg = normalizeHandle(st.telegramHandle);

        const stSubs = submissions.filter((sub) => {
          if (sub.studentId && sub.studentId === st.id) return true;
          const subName = normalizeHandle(sub.studentName);
          if (!subName) return false;
          return (
            (normName && subName === normName) ||
            (normLogin && subName === normLogin) ||
            (normTg && subName === normTg)
          );
        });

        const rawRegDate = st.addedAt || st.firstLoginDate || '';
        const formattedDate = rawRegDate
          ? formatRussianDate(rawRegDate) || rawRegDate
          : '—';

        return {
          student: st,
          status,
          unlockedIds,
          unlockedLessons,
          hwCount: stSubs.length,
          registeredDateLabel: formattedDate,
        };
      });
  }, [students, submissions, webinarById, nowMs]);

  const summary = useMemo(() => {
    const total = participants.length;
    const active = participants.filter((p) => p.status === 'active').length;
    const expired = participants.filter((p) => p.status === 'expired').length;
    const converted = participants.filter((p) => p.status === 'converted').length;
    const openedOne = participants.filter((p) => p.unlockedIds.length === 1).length;
    const openedTwo = participants.filter((p) => p.unlockedIds.length >= 2).length;
    const openedAny = participants.filter((p) => p.unlockedIds.length >= 1).length;
    const submittedAny = participants.filter((p) => p.hwCount > 0).length;

    const conversionPct = total > 0 ? Math.round((converted / total) * 100) : 0;
    const hwPct = total > 0 ? Math.round((submittedAny / total) * 100) : 0;

    return {
      total,
      active,
      expired,
      converted,
      openedOne,
      openedTwo,
      openedAny,
      submittedAny,
      conversionPct,
      hwPct,
    };
  }, [participants]);

  const topPopularLessons = useMemo(() => {
    const counts = new Map<string, number>();
    participants.forEach((p) => {
      const uniqueIds = new Set<string>(p.unlockedIds);
      uniqueIds.forEach((wid) => {
        counts.set(wid, (counts.get(wid) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .map(([webinarId, count]) => ({
        webinarId,
        title: webinarById.get(webinarId)?.title || 'Удалённый урок',
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [participants, webinarById]);

  const maxLessonCount = topPopularLessons[0]?.count || 1;

  const filteredParticipants = useMemo(() => {
    if (statusFilter === 'all') return participants;
    return participants.filter((p) => p.status === statusFilter);
  }, [participants, statusFilter]);

  const cardSurface = isDarkMode
    ? 'bg-[#1e2c3a] border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';

  const subCardSurface = isDarkMode
    ? 'bg-[#17212b] border-slate-800'
    : 'bg-slate-50 border-slate-200';

  const mutedText = isDarkMode ? 'text-slate-400' : 'text-slate-600';

  return (
    <div className={`p-5 rounded-2xl border space-y-5 ${cardSurface}`}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/40 pb-3.5">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/25 shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm">Статистика Кемпа</h3>
            <p className={`text-xs ${mutedText}`}>
              Воронка триальных участников, активность по урокам, ДЗ и конверсия в полный курс
            </p>
          </div>
        </div>
      </div>

      {/* 1. Карточки сводной аналитики (воронка) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className={`p-3.5 rounded-xl border ${subCardSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-medium ${mutedText}`}>Всего в Кемпе</span>
            <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums mt-1.5">{summary.total}</p>
          <p className={`text-[11px] mt-1 tabular-nums ${mutedText}`}>
            Триал и переведённые
          </p>
        </div>

        <div className={`p-3.5 rounded-xl border ${subCardSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-medium ${mutedText}`}>Активных / Истёк</span>
            <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums mt-1.5">
            <span>{summary.active}</span>
            <span className={`text-base font-semibold mx-1 ${mutedText}`}>/</span>
            <span className={mutedText}>{summary.expired}</span>
          </p>
          <p className={`text-[11px] mt-1 tabular-nums ${mutedText}`}>
            72 ч. активны · завершили
          </p>
        </div>

        <div className={`p-3.5 rounded-xl border ${subCardSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-medium ${mutedText}`}>Открыли уроки</span>
            <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums mt-1.5">{summary.openedAny}</p>
          <p className={`text-[11px] mt-1 tabular-nums ${mutedText}`}>
            1 урок: {summary.openedOne} · 2/2: {summary.openedTwo}
          </p>
        </div>

        <div className={`p-3.5 rounded-xl border ${subCardSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-medium ${mutedText}`}>Сдали ≥ 1 ДЗ</span>
            <FileCheck2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </div>
          <p className="text-2xl font-extrabold tabular-nums mt-1.5">{summary.submittedAny}</p>
          <p className={`text-[11px] mt-1 tabular-nums ${mutedText}`}>
            {summary.hwPct}% от участников
          </p>
        </div>

        <div className={`p-3.5 rounded-xl border col-span-2 sm:col-span-1 ${subCardSurface}`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`text-[11px] font-medium ${mutedText}`}>Полный доступ</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </div>
          <div className="flex items-baseline gap-2 mt-1.5">
            <p className="text-2xl font-extrabold tabular-nums text-emerald-400">
              {summary.converted}
            </p>
            <span className="text-xs font-bold tabular-nums text-emerald-400">
              ({summary.conversionPct}%)
            </span>
          </div>
          <p className={`text-[11px] mt-1 ${mutedText}`}>Конверсия Кемпа</p>
        </div>
      </div>

      {/* 2. Мини-блок «Самые популярные уроки в Кемпе» */}
      <div className={`p-4 rounded-xl border space-y-3 ${subCardSurface}`}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-xs">Самые популярные уроки в Кемпе (Топ-5)</h4>
          <span className={`text-[11px] tabular-nums ${mutedText}`}>
            По числу открытий учениками
          </span>
        </div>

        {topPopularLessons.length === 0 ? (
          <p className={`text-xs ${mutedText}`}>
            Пока ни один участник Кемпа не открыл урок. Как только ученики начнут выбирать уроки, здесь появится топ-5.
          </p>
        ) : (
          <div className="space-y-2.5">
            {topPopularLessons.map((lesson, idx) => {
              const barPct = Math.max(8, Math.round((lesson.count / maxLessonCount) * 100));
              return (
                <div key={lesson.webinarId} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-md text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 ${
                          isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-medium truncate">{lesson.title}</span>
                    </div>
                    <span className="text-xs font-bold tabular-nums text-sky-400 whitespace-nowrap shrink-0">
                      {lesson.count} выб.
                    </span>
                  </div>
                  <div
                    className={`w-full h-1.5 rounded-full overflow-hidden ${
                      isDarkMode ? 'bg-slate-800' : 'bg-slate-200'
                    }`}
                  >
                    <div
                      className="h-full bg-sky-500 rounded-full transition-all duration-300"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Таблица участников Кемпа */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-xs">Участники Кемпа ({filteredParticipants.length})</h4>

          <div
            className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border text-[11px] font-semibold ${
              isDarkMode ? 'bg-[#17212b] border-slate-800' : 'bg-slate-100 border-slate-200'
            }`}
          >
            {(
              [
                { key: 'all', label: `Все (${summary.total})` },
                { key: 'active', label: `Активные (${summary.active})` },
                { key: 'expired', label: `Истёк срок (${summary.expired})` },
                { key: 'converted', label: `Переведены на полный (${summary.converted})` },
              ] as const
            ).map((tab) => {
              const isSelected = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-sky-500 text-slate-950 font-bold'
                      : isDarkMode
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {filteredParticipants.length === 0 ? (
          <div className={`p-6 rounded-xl border text-center text-xs ${subCardSurface} ${mutedText}`}>
            {participants.length === 0
              ? 'Пока нет участников, зарегистрировавшихся по ссылке Кемпа.'
              : 'Нет участников с выбранным статусом.'}
          </div>
        ) : (
          <div className={`rounded-xl border overflow-x-auto ${subCardSurface}`}>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  className={`border-b text-[11px] font-semibold ${
                    isDarkMode
                      ? 'border-slate-800 text-slate-400 bg-[#131c27]'
                      : 'border-slate-200 text-slate-600 bg-slate-100/80'
                  }`}
                >
                  <th className="py-2.5 px-3.5 whitespace-nowrap">Имя ученика</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Дата регистрации</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Остаток времени / Статус</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Открытые уроки</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Сдано ДЗ</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {filteredParticipants.map(
                  ({ student, status, unlockedLessons, hwCount, registeredDateLabel }) => (
                    <tr
                      key={student.id}
                      className={`transition-colors ${
                        isDarkMode ? 'hover:bg-white/[0.02]' : 'hover:bg-slate-100/70'
                      }`}
                    >
                      <td className="py-3 px-3.5 align-top">
                        <div className="font-bold text-xs">
                          {student.name || student.login || 'Без имени'}
                        </div>
                        <div className={`text-[11px] font-mono mt-0.5 ${mutedText}`}>
                          {student.telegramHandle || `@${student.login}`}
                        </div>
                      </td>

                      <td className={`py-3 px-3 align-top tabular-nums whitespace-nowrap ${mutedText}`}>
                        {registeredDateLabel}
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        {status === 'converted' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 font-semibold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Полный доступ</span>
                          </span>
                        ) : status === 'expired' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/25 font-semibold text-[11px]">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Истёк</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/25 font-semibold text-[11px] tabular-nums">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>{formatTrialRemaining(student.trialExpiresAt, nowMs)}</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top">
                        <div className="flex items-start gap-2">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[11px] tabular-nums shrink-0 ${
                              unlockedLessons.length >= 2
                                ? 'bg-sky-500/15 text-sky-400'
                                : isDarkMode
                                ? 'bg-slate-800 text-slate-300'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {unlockedLessons.length}/2
                          </span>
                          {unlockedLessons.length === 0 ? (
                            <span className={`text-[11px] ${mutedText}`}>Не открывал</span>
                          ) : (
                            <ul className="space-y-0.5 text-[11px] leading-snug">
                              {unlockedLessons.map((lesson, lIdx) => (
                                <li key={`${lesson.id}_${lIdx}`} className="line-clamp-1">
                                  · {lesson.title}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-bold tabular-nums whitespace-nowrap">
                        {hwCount}
                      </td>

                      <td className="py-3 px-3.5 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {status !== 'converted' && (
                            <button
                              type="button"
                              disabled={convertingStudentId === student.id}
                              onClick={() => onConvertTrialStudent(student.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-[11px] transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              title="Перевести ученика на полный доступ"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {convertingStudentId === student.id
                                  ? 'Перевод...'
                                  : 'Перевести на полный доступ'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteStudent(
                                student.id,
                                student.name || student.login || 'ученика Кемпа'
                              )
                            }
                            aria-label={`Удалить ${student.name || student.login}`}
                            title="Удалить ученика"
                            className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                              isDarkMode
                                ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                                : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                            }`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
