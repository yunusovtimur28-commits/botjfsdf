import React, { useEffect, useState } from 'react';
import { RegisteredStudent, TrialOfferFeature, TrialOfferSettings } from '../types';
import {
  Clock,
  ExternalLink,
  X,
  Lock,
  Check,
  LogOut,
  Calendar,
  ZoomIn,
  Image as ImageIcon,
} from 'lucide-react';

export const DEFAULT_TRIAL_OFFER_FEATURES: TrialOfferFeature[] = [
  {
    id: 'feat_mini_groups',
    title: 'Мини-группы 5–6 человек',
    description: 'Живые вебинары с Ангелиной, разбор каждого вопроса и персональное внимание на уроке',
  },
  {
    id: 'feat_fipi_check',
    title: 'Проверка ДЗ по критериям ФИПИ',
    description: 'Детальная проверка письменных и устных заданий с персональными аудиоразборами',
  },
  {
    id: 'feat_error_diary',
    title: 'Личный дневник ошибок',
    description: 'Умный словарь повторяющихся пробелов с тренировкой до уверенного запоминания',
  },
  {
    id: 'feat_materials',
    title: 'Конспекты, чек-листы и таймкоды',
    description: 'Готовые PDF-материалы, шаблоны эссе и удобная навигация по каждому вебинару',
  },
  {
    id: 'feat_support_chat',
    title: 'Закрытый чат и поддержка',
    description: 'Оперативные ответы на любые вопросы по заданиям и стратегии подготовки к экзамену',
  },
];

export const DEFAULT_TRIAL_OFFER_FALLBACK: TrialOfferSettings = {
  courseMonth: 'Полный поток месяца',
  headline: 'Твой 3-дневный бесплатный доступ к Кемпу завершён',
  description:
    'Ты уже попробовал формат платформы «Делай и Точка». Присоединяйся к полному курсу, чтобы открыть все вебинары, все ДЗ с проверкой от Ангелины и личный словарь ошибок.',
  price: '3 490 ₽ / мес',
  buttonText: 'Открыть полный доступ',
  buttonUrl: 'https://t.me/angelina_ege',
  scheduleImageUrl: '',
  features: DEFAULT_TRIAL_OFFER_FEATURES,
};

export function getSafeExternalHref(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'tg:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed URL
  }
  return 'https://t.me/angelina_ege';
}

export function getSafeMediaUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/uploads/') &&
    !trimmed.includes('..') &&
    !trimmed.includes('\\') &&
    !trimmed.includes('\0')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore malformed URL
  }
  return '';
}

export function resolveOfferFeatures(offer?: TrialOfferSettings): TrialOfferFeature[] {
  if (!offer || !Array.isArray(offer.features)) {
    return DEFAULT_TRIAL_OFFER_FEATURES;
  }
  const clean = offer.features
    .map((item, idx) => ({
      id: item?.id || `feat_${idx}`,
      title: (item?.title || '').trim(),
      description: (item?.description || '').trim(),
    }))
    .filter((item) => item.title.length > 0 || item.description.length > 0);
  if (clean.length === 0 && !getSafeMediaUrl(offer.scheduleImageUrl)) {
    return DEFAULT_TRIAL_OFFER_FEATURES;
  }
  return clean;
}

export function isTrialExpired(student?: RegisteredStudent, nowMs: number = Date.now()): boolean {
  if (!student?.isTrial || !student.trialExpiresAt) return false;
  const expiresMs = new Date(student.trialExpiresAt).getTime();
  if (Number.isNaN(expiresMs)) return false;
  return nowMs >= expiresMs;
}

export function formatTrialRemaining(expiresAt?: string, nowMs: number = Date.now()): string {
  if (!expiresAt) return '72 ч.';
  const expiresMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expiresMs)) return '72 ч.';
  const diffMs = Math.max(0, expiresMs - nowMs);
  if (diffMs <= 0) return '0 мин.';

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days} дн. ${hours} ч.`;
  }
  if (hours > 0) {
    return `${hours} ч. ${minutes} мин.`;
  }
  return `${Math.max(1, minutes)} мин.`;
}

interface TrialOfferShowcaseBodyProps {
  offer: TrialOfferSettings;
  isDarkMode: boolean;
  headingText: string;
  subtitleMeta?: string;
  noticeText?: string;
  noticeTone?: 'amber' | 'neutral';
  secondaryAction: React.ReactNode;
}

const TrialOfferShowcaseBody: React.FC<TrialOfferShowcaseBodyProps> = ({
  offer,
  isDarkMode,
  headingText,
  subtitleMeta,
  noticeText,
  noticeTone = 'amber',
  secondaryAction,
}) => {
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isScheduleImageBroken, setIsScheduleImageBroken] = useState(false);

  const safeHref = getSafeExternalHref(offer.buttonUrl);
  const safeScheduleUrl = getSafeMediaUrl(offer.scheduleImageUrl);
  const features = resolveOfferFeatures(offer);
  const hasSchedule = Boolean(safeScheduleUrl);
  const hasFeatures = features.length > 0;

  useEffect(() => {
    setIsScheduleImageBroken(false);
  }, [safeScheduleUrl]);

  useEffect(() => {
    if (!isLightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLightboxOpen]);

  const cardSurfaceClass = 'bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.30)] text-[#FEFEFE]';
  const mutedTextClass = 'text-[#A9BAD4]';

  return (
    <>
      <div className="space-y-6">
        {/* Header section */}
        <div className="space-y-2 pr-8">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#F3C3CF]">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>{offer.courseMonth || DEFAULT_TRIAL_OFFER_FALLBACK.courseMonth}</span>
            {subtitleMeta && (
              <>
                <span aria-hidden="true" className={mutedTextClass}>
                  ·
                </span>
                <span className={mutedTextClass}>{subtitleMeta}</span>
              </>
            )}
          </div>

          <h2 className="font-display text-lg sm:text-xl tracking-tight leading-snug [text-wrap:balance] text-[#FEFEFE]">
            {headingText}
          </h2>
        </div>

        {/* Status notice */}
        {noticeText && (
          <div
            className={`px-4 py-3.5 rounded-xl border text-xs sm:text-sm leading-relaxed flex items-start gap-2.5 ${
              noticeTone === 'amber'
                ? 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                : cardSurfaceClass
            }`}
          >
            <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <span>{noticeText}</span>
          </div>
        )}

        {/* Adaptive 2-Card Grid: Features + Optional Schedule */}
        {(hasFeatures || hasSchedule) && (
          <div
            className={`grid grid-cols-1 ${
              hasFeatures && hasSchedule ? 'lg:grid-cols-12' : ''
            } gap-6 items-stretch`}
          >
            {hasFeatures && (
              <section
                aria-label="Что внутри курса"
                className={`rounded-2xl border p-6 flex flex-col justify-between ${cardSurfaceClass} ${
                  hasSchedule ? 'lg:col-span-7' : ''
                }`}
              >
                <div>
                  <h3 className="text-sm sm:text-base font-bold tracking-tight mb-4 text-[#FEFEFE]">
                    Что внутри курса
                  </h3>
                  <ul className="space-y-3.5">
                    {features.map((feat) => (
                      <li key={feat.id} className="flex items-start gap-3">
                        <span
                          aria-hidden="true"
                          className="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 bg-[#F3C3CF]/15 border-[#F3C3CF]/30 text-[#F3C3CF]"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </span>
                        <div className="min-w-0">
                          {feat.title && (
                            <p className="text-sm font-semibold leading-snug text-[#FEFEFE]">
                              {feat.title}
                            </p>
                          )}
                          {feat.description && (
                            <p className="text-xs leading-relaxed mt-0.5 text-[#A9BAD4]">
                              {feat.description}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {hasSchedule && (
              <section
                aria-label="Расписание курса"
                className={`rounded-2xl border p-6 flex flex-col justify-between ${cardSurfaceClass} ${
                  hasFeatures ? 'lg:col-span-5' : ''
                }`}
              >
                <div className="space-y-3 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-medium tracking-tight text-[#FEFEFE]">
                      Расписание на {offer.courseMonth || 'месяц'}
                    </h3>
                  </div>

                  {!isScheduleImageBroken ? (
                    <button
                      type="button"
                      onClick={() => setIsLightboxOpen(true)}
                      className="group relative flex-1 w-full rounded-xl border overflow-hidden transition-colors flex items-center justify-center p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C3CF] bg-[#031633] border-[rgba(254,254,254,0.14)] hover:border-[rgba(243,195,207,0.45)]"
                    >
                      <img
                        src={safeScheduleUrl}
                        alt={`Расписание на ${offer.courseMonth || 'будущий месяц'}`}
                        referrerPolicy="no-referrer"
                        onError={() => setIsScheduleImageBroken(true)}
                        className="w-full max-h-72 object-contain rounded-lg transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                      <span className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-lg flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity bg-[#041B3B]/90 text-[#FEFEFE] border border-[rgba(254,254,254,0.18)]">
                        <ZoomIn className="w-4 h-4" />
                      </span>
                    </button>
                  ) : (
                    <div className="flex-1 min-h-44 rounded-xl border flex flex-col items-center justify-center gap-2 p-4 text-center bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#A9BAD4]">
                      <ImageIcon className="w-6 h-6 opacity-70" />
                      <span className="text-xs">Изображение расписания недоступно</span>
                    </div>
                  )}
                </div>

                {!isScheduleImageBroken && (
                  <button
                    type="button"
                    onClick={() => setIsLightboxOpen(true)}
                    className="mt-3 w-full py-1.5 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors text-[#A9BAD4] hover:text-[#F3C3CF]"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Нажмите на расписание, чтобы увеличить</span>
                  </button>
                )}
              </section>
            )}
          </div>
        )}

        {/* Pricing, Offer Summary & CTA Block */}
        <section
          aria-label="Условия и оплата"
          className={`rounded-2xl border p-6 space-y-4 ${cardSurfaceClass}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="shrink-0">
              <p className={`text-xs font-medium ${mutedTextClass}`}>Стоимость участия</p>
              <p className="font-bold text-2xl sm:text-3xl tracking-tight tabular-nums mt-0.5 text-[#F3C3CF]">
                {offer.price || DEFAULT_TRIAL_OFFER_FALLBACK.price}
              </p>
            </div>

            {offer.description && (
              <p className="text-xs sm:text-sm leading-relaxed sm:max-w-lg text-[#A9BAD4]">
                {offer.description}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-6 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C3CF] bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] shadow-lg"
            >
              <span>{offer.buttonText || DEFAULT_TRIAL_OFFER_FALLBACK.buttonText}</span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
            {secondaryAction}
          </div>
        </section>
      </div>

      {/* Fullscreen Lightbox for Schedule */}
      {isLightboxOpen && safeScheduleUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр расписания"
          onClick={() => setIsLightboxOpen(false)}
          className="fixed inset-0 z-[120] bg-[#021229]/95 backdrop-blur-md flex items-center justify-center p-4 sm:p-8 animate-in fade-in duration-150"
        >
          <button
            type="button"
            onClick={() => setIsLightboxOpen(false)}
            aria-label="Закрыть расписание"
            className="fixed top-4 right-4 z-[125] w-11 h-11 rounded-full bg-[#082752] hover:bg-[#0B3063] text-[#FEFEFE] border border-[rgba(254,254,254,0.14)] flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C3CF]"
          >
            <X className="w-5 h-5" />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl max-h-[88vh] w-full flex flex-col items-center justify-center"
          >
            <img
              src={safeScheduleUrl}
              alt={`Расписание на ${offer.courseMonth || 'будущий месяц'}`}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[82vh] w-auto h-auto object-contain rounded-2xl border border-[rgba(254,254,254,0.14)] shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
            />
            <p className="mt-3 text-xs text-[#A9BAD4] text-center">
              Расписание · {offer.courseMonth || 'Основной курс'} — нажмите Esc или в любое место для закрытия
            </p>
          </div>
        </div>
      )}
    </>
  );
};

interface TrialOfferModalProps {
  isOpen: boolean;
  onClose: () => void;
  offer: TrialOfferSettings;
  isDarkMode: boolean;
  reason?: 'limit_reached' | 'upgrade';
  unlockedCount?: number;
}

export const TrialOfferModal: React.FC<TrialOfferModalProps> = ({
  isOpen,
  onClose,
  offer,
  isDarkMode,
  reason = 'upgrade',
  unlockedCount = 0,
}) => {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[80] bg-[#021229]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl p-6 sm:p-7 shadow-[0_12px_32px_rgba(0,0,0,0.45)] border relative my-auto bg-[#041B3B] border-[rgba(254,254,254,0.10)] text-[#FEFEFE]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C3CF] bg-[#082752] hover:bg-[#0B3063] text-[#A9BAD4] hover:text-[#FEFEFE] border border-[rgba(254,254,254,0.10)]"
        >
          <X className="w-4 h-4" />
        </button>

        <TrialOfferShowcaseBody
          offer={offer}
          isDarkMode={isDarkMode}
          headingText={
            reason === 'limit_reached'
              ? `Открыто ${unlockedCount} из 2 бесплатных уроков`
              : offer.headline || DEFAULT_TRIAL_OFFER_FALLBACK.headline
          }
          noticeText={
            reason === 'limit_reached'
              ? 'Лимит пробного доступа (2 урока и 2 ДЗ) уже использован. Присоединяйся к основному потоку, чтобы открыть все вебинары, проверки от Ангелины и словарь ошибок.'
              : undefined
          }
          noticeTone="amber"
          secondaryAction={
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-medium transition-colors bg-[#082752] hover:bg-[#0B3063] text-[#A9BAD4] hover:text-[#FEFEFE] border border-[rgba(254,254,254,0.10)]"
            >
              Вернуться к моим открытым урокам
            </button>
          }
        />
      </div>
    </div>
  );
};

interface TrialExpiredScreenProps {
  offer: TrialOfferSettings;
  studentName: string;
  isDarkMode: boolean;
  onLogout: () => void;
}

export const TrialExpiredScreen: React.FC<TrialExpiredScreenProps> = ({
  offer,
  studentName,
  isDarkMode,
  onLogout,
}) => {
  return (
    <div className="min-h-[75vh] flex items-center justify-center px-3 sm:px-5 py-6 sm:py-10">
      <div className="w-full max-w-4xl rounded-3xl p-6 sm:p-8 shadow-[0_12px_32px_rgba(0,0,0,0.45)] border bg-[#041B3B] border-[rgba(254,254,254,0.10)] text-[#FEFEFE]">
        <div className="flex items-center gap-2 text-xs font-medium text-[#F3C3CF] mb-3">
          <Clock className="w-4 h-4 shrink-0" />
          <span>72-часовой пробный доступ завершён</span>
        </div>

        <TrialOfferShowcaseBody
          offer={offer}
          isDarkMode={isDarkMode}
          headingText={offer.headline || DEFAULT_TRIAL_OFFER_FALLBACK.headline}
          subtitleMeta={studentName}
          noticeText="Срок действия бесплатного Кемпа истёк — уроки и домашние задания временно заблокированы. После оплаты полного доступа весь прогресс и сохранённые записи останутся на месте."
          noticeTone="amber"
          secondaryAction={
            <button
              type="button"
              onClick={onLogout}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors bg-[#082752] hover:bg-[#0B3063] text-[#A9BAD4] hover:text-[#FEFEFE] border border-[rgba(254,254,254,0.10)]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Выйти или войти под другим логином</span>
            </button>
          }
        />
      </div>
    </div>
  );
};
