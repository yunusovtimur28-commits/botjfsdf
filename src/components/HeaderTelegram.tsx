import React, { useState } from 'react';
import { TGNotification } from '../types';
import { AuthUser } from './AuthModal';
import { NavTab } from './Navigation';
import { getFormattedDateTime } from '../lib/dateUtils';
import {
  Bell,
  Sparkles,
  Flame,
  UserCheck,
  X,
  CheckCircle,
  Clock,
  Send,
  Shield,
  KeyRound,
  User,
  Trash2,
  Book,
} from 'lucide-react';

interface HeaderTelegramProps {
  currentUser: AuthUser;
  isLoggedIn: boolean;
  onOpenAuthModal: () => void;
  onSelectTab?: (tab: NavTab) => void;
  onLogout?: () => void;
  streakDays: number;
  notifications: TGNotification[];
  onNotificationRead: (id: string) => void;
  onDeleteNotification?: (id: string) => void;
  onClearAllNotifications?: () => void;
  isDarkMode: boolean;
  onToggleDarkMode?: () => void;
  trialInfo?: {
    isTrial: boolean;
    remainingLabel: string;
    unlockedCount: number;
    onOpenOffer: () => void;
  };
}

export const HeaderTelegram: React.FC<HeaderTelegramProps> = ({
  currentUser,
  isLoggedIn,
  onOpenAuthModal,
  onSelectTab,
  streakDays,
  notifications,
  onNotificationRead,
  onDeleteNotification,
  onClearAllNotifications,
  trialInfo,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleAvatarClick = () => {
    if (isLoggedIn) {
      if (currentUser.role === 'student' && onSelectTab) {
        onSelectTab('profile');
      } else if (currentUser.role === 'teacher' && onSelectTab) {
        onSelectTab('teacher');
      }
    } else {
      onOpenAuthModal();
    }
  };

  return (
    <header className="sticky top-0 z-40 backdrop-blur-md border-b bg-[#021229]/80 border-[rgba(254,254,254,0.08)] text-[#FEFEFE]">
      {/* Top Mobile Header Bar */}
      <div className="max-w-md mx-auto px-4 py-2.5 flex items-center justify-between">
        <button
          onClick={handleAvatarClick}
          className="flex items-center space-x-2.5 text-left group hover:opacity-90 transition-opacity min-w-0"
        >
          {isLoggedIn ? (
            <>
              <div className="relative shrink-0">
                <div className="w-9 h-9 rounded-full overflow-hidden border-2 border-[#F3C3CF]/60 bg-[#031633] flex items-center justify-center">
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 bg-emerald-400 w-3 h-3 rounded-full border-2 border-[#041B3B]" />
              </div>

              <div className="min-w-0">
                <h1 className="font-medium text-xs sm:text-sm tracking-tight leading-tight truncate text-[#FEFEFE]">
                  {currentUser.name}
                </h1>
                <div className="text-[10px] text-[#A9BAD4] flex items-center space-x-1.5 mt-0.5">
                  <span className="font-medium text-[#F3C3CF] flex items-center gap-0.5">
                    <Flame className="w-3 h-3 text-[#F3C3CF] fill-[#F3C3CF]" />
                    {streakDays} дн
                  </span>
                  <span>·</span>
                  <span className="truncate">делай &amp; точка</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="w-9 h-9 rounded-full border border-[rgba(254,254,254,0.16)] bg-[#031633] flex items-center justify-center text-[#F3C3CF] shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center space-x-1.5">
                  <h1 className="font-display text-xs tracking-tight leading-tight text-[#FEFEFE]">
                    делай <span className="text-[#F3C3CF]">&amp;</span> точка<span className="text-[#F3C3CF]">.</span>
                  </h1>
                </div>
                <div className="text-[10px] text-[#A9BAD4] mt-0.5">
                  онлайн-школа подготовки к ЕГЭ
                </div>
              </div>
            </>
          )}
        </button>

        {/* Action icons */}
        <div className="flex items-center space-x-1.5 shrink-0">
          <button
            onClick={onOpenAuthModal}
            title={isLoggedIn ? 'Сменить аккаунт' : 'Войти'}
            className="p-1.5 px-2.5 rounded-lg bg-[#082752] hover:bg-[#0B3063] transition-all text-[11px] font-medium flex items-center space-x-1 border border-[rgba(254,254,254,0.10)]"
          >
            {!isLoggedIn ? (
              <>
                <KeyRound className="w-3.5 h-3.5 text-[#F3C3CF]" />
                <span className="hidden sm:inline">Войти</span>
              </>
            ) : currentUser.role === 'teacher' ? (
              <>
                <Shield className="w-3.5 h-3.5 text-[#F3C3CF]" />
                <span className="hidden sm:inline">Учитель</span>
              </>
            ) : (
              <>
                <UserCheck className="w-3.5 h-3.5 text-[#F3C3CF]" />
                <span className="hidden sm:inline">Ученик</span>
              </>
            )}
          </button>

          {isLoggedIn && (
            <button
              onClick={() => {
                setShowNotifications(true);
                notifications.filter((n) => !n.isRead).forEach((n) => onNotificationRead(n.id));
              }}
              className="p-2 rounded-full hover:bg-[rgba(254,254,254,0.08)] transition-colors relative"
              aria-label="Уведомления"
            >
              <Bell className="w-4 h-4 text-[#FEFEFE]" />
              {unreadCount > 0 && (
                <span className="absolute top-0.5 right-0.5 bg-[#F3C3CF] text-[#042045] text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* 72-Hour Trial Countdown Banner */}
      {isLoggedIn && trialInfo?.isTrial && (
        <div className="border-t border-[rgba(243,195,207,0.18)] bg-[rgba(243,195,207,0.08)] px-4 py-1.5 flex items-center justify-between gap-2 text-[11px] text-[#FEFEFE]">
          <div className="flex items-center space-x-2 min-w-0 truncate">
            <Clock className="w-3.5 h-3.5 text-[#F3C3CF] shrink-0" />
            <span className="truncate font-medium">
              Кемп: <strong className="text-[#F3C3CF] font-medium">{trialInfo.remainingLabel}</strong> · Уроки:{' '}
              <strong className="text-[#F3C3CF] font-semibold tabular-nums">{trialInfo.unlockedCount}/2</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={trialInfo.onOpenOffer}
            className="px-2.5 py-1 rounded-lg bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-[10px] shrink-0 transition-colors"
          >
            Открыть полный доступ
          </button>
        </div>
      )}

      {/* Notifications Drawer */}
      {showNotifications && (
        <div className="fixed inset-0 z-50 bg-[#021229]/80 backdrop-blur-sm flex justify-center items-start pt-12 p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl shadow-[0_12px_32px_rgba(0,0,0,0.40)] p-6 border transition-all bg-[#082752] text-[#FEFEFE] border-[rgba(254,254,254,0.10)]">
            <div className="flex items-center justify-between pb-3.5 border-b border-[rgba(254,254,254,0.10)]">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-full bg-[rgba(243,195,207,0.14)] text-[#F3C3CF] flex items-center justify-center border border-[rgba(243,195,207,0.25)]">
                  <Send className="w-4 h-4" />
                </div>
                <h3 className="font-medium text-sm">
                  {currentUser.role === 'teacher' ? 'Уведомления' : 'Сообщения от Ангелины'}
                </h3>
              </div>
              <div className="flex items-center space-x-2">
                {notifications.length > 0 && onClearAllNotifications && (
                  <button
                    onClick={onClearAllNotifications}
                    className="text-[11px] font-medium text-rose-300 hover:text-rose-200 transition-colors flex items-center space-x-1 px-2.5 py-1 bg-rose-500/15 rounded-lg border border-rose-500/25"
                    title="Очистить все"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Очистить</span>
                  </button>
                )}
                <button
                  onClick={() => setShowNotifications(false)}
                  className="p-1.5 rounded-full hover:bg-[rgba(254,254,254,0.08)] text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {notifications.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <Bell className="w-8 h-8 text-[#A9BAD4] mx-auto opacity-40" />
                  <p className="text-xs text-[#A9BAD4]">Уведомлений пока нет</p>
                </div>
              ) : (
                notifications.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => {
                      onNotificationRead(item.id);
                      if (item.type === 'diary' && onSelectTab) {
                        onSelectTab('diary');
                        setShowNotifications(false);
                      }
                    }}
                    className={`p-3.5 rounded-xl transition-all border cursor-pointer ${
                      !item.isRead
                        ? 'bg-[rgba(243,195,207,0.08)] border-[rgba(243,195,207,0.30)]'
                        : 'bg-[#031633] border-[rgba(254,254,254,0.08)]'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center space-x-2 pr-6">
                        {item.type === 'check' && <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />}
                        {item.type === 'deadline' && <Clock className="w-4 h-4 text-amber-400 shrink-0" />}
                        {item.type === 'streak' && <Flame className="w-4 h-4 text-[#F3C3CF] shrink-0" />}
                        {item.type === 'webinar' && <Sparkles className="w-4 h-4 text-[#F3C3CF] shrink-0" />}
                        {item.type === 'diary' && <Book className="w-4 h-4 text-[#F3C3CF] shrink-0" />}
                        <h4 className="font-medium text-xs leading-tight">{item.title}</h4>
                      </div>

                      <div className="flex items-center space-x-2 shrink-0 ml-2">
                        <span className="text-[10px] text-[#A9BAD4]">
                          {item.time && item.time !== 'Только что' && item.time !== 'Недавно' && item.time !== 'Сегодня'
                            ? item.time
                            : getFormattedDateTime()}
                        </span>
                        {onDeleteNotification && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteNotification(item.id);
                            }}
                            className="p-1 rounded text-[#A9BAD4] hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                            title="Удалить уведомление"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs mt-1.5 leading-relaxed pl-6 text-[#A9BAD4]">
                      {item.text}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-[rgba(254,254,254,0.10)] text-center">
              <button
                onClick={() => setShowNotifications(false)}
                className="text-xs font-medium text-[#F3C3CF] hover:underline"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
