import React, { useState } from 'react';
import { NavTab } from './Navigation';
import { AuthUser } from './AuthModal';
import { BrandLogo } from './BrandLogo';
import { TGNotification } from '../types';
import { getFormattedDateTime } from '../lib/dateUtils';
import {
  BookOpen, FileCheck2, Timer, User, GraduationCap, Book,
  LogOut, MonitorSmartphone,
  Flame, Bell, Send, X, Trash2, CheckCircle, Clock, Sparkles
} from 'lucide-react';

interface DesktopLayoutProps {
  children: React.ReactNode;
  isDarkMode: boolean;
  onToggleDarkMode?: () => void;
  onForceMobile: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  currentUser: AuthUser;
  isLoggedIn: boolean;
  onLogout: () => void;
  pendingCount: number;
  streakDays: number;
  notifications: TGNotification[];
  onNotificationRead: (id: string) => void;
  onDeleteNotification?: (id: string) => void;
  onClearAllNotifications?: () => void;
  trialInfo?: {
    isTrial: boolean;
    remainingLabel: string;
    unlockedCount: number;
    onOpenOffer: () => void;
  };
}

export const DesktopLayout: React.FC<DesktopLayoutProps> = ({
  children, onForceMobile,
  activeTab, onSelectTab, currentUser, isLoggedIn, onLogout, pendingCount,
  streakDays, notifications, onNotificationRead, onDeleteNotification, onClearAllNotifications,
  trialInfo,
}) => {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const navItems = currentUser.role === 'teacher' ? [
    { id: 'teacher' as NavTab, label: 'Кабинет учителя', icon: GraduationCap, badge: null },
    { id: 'profile' as NavTab, label: 'Профиль', icon: User, badge: null },
  ] : [
    { id: 'webinars' as NavTab, label: 'База знаний', icon: BookOpen, badge: null },
    { id: 'homeworks' as NavTab, label: 'Домашние задания', icon: FileCheck2, badge: pendingCount > 0 ? pendingCount : null },
    { id: 'simulator' as NavTab, label: 'Тренажер ЕГЭ', icon: Timer, badge: null },
    { id: 'diary' as NavTab, label: 'Мой дневник', icon: Book, badge: null },
    { id: 'profile' as NavTab, label: 'Профиль', icon: User, badge: null },
  ];

  return (
    <div className="flex h-screen overflow-hidden bg-[#021229] text-[#FEFEFE]">
      {/* Левый Сайдбар */}
      {isLoggedIn && (
        <aside className="w-72 flex flex-col bg-[#041B3B] border-r border-[rgba(254,254,254,0.08)] shadow-xl z-20">
          <div className="px-6 py-6 border-b border-[rgba(254,254,254,0.08)] flex items-center justify-start">
            <BrandLogo
              size="md"
              onClick={() => onSelectTab(currentUser.role === 'teacher' ? 'teacher' : 'webinars')}
            />
          </div>

          <nav className="flex-1 px-4 py-5 space-y-1.5 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl transition-all text-sm font-medium ${
                    isActive
                      ? 'bg-[rgba(243,195,207,0.10)] border-l-[3px] border-[#F3C3CF] text-[#FEFEFE]'
                      : 'text-[#A9BAD4] hover:bg-[rgba(254,254,254,0.05)] hover:text-[#FEFEFE] border-l-[3px] border-transparent'
                  }`}
                >
                  <div className="flex items-center space-x-3">
                    <Icon className={`w-5 h-5 ${isActive ? 'text-[#F3C3CF]' : ''}`} />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="bg-[#F3C3CF] text-[#042045] text-[10px] font-bold px-2 py-0.5 rounded-full">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-[rgba(254,254,254,0.08)]">
            <div className="p-3.5 rounded-2xl flex items-center justify-between border bg-[#031633] border-[rgba(254,254,254,0.10)]">
              <div className="flex items-center space-x-3 overflow-hidden">
                <div className="relative shrink-0">
                  <img src={currentUser.avatarUrl} alt="Avatar" className="w-10 h-10 rounded-full object-cover border-2 border-[#F3C3CF]/60" />
                </div>
                <div className="truncate text-left">
                  <p className="text-sm font-medium truncate leading-tight text-[#FEFEFE]">{currentUser.name}</p>
                  <p className="text-[11px] truncate mt-0.5 text-[#A9BAD4]">
                    {currentUser.role === 'teacher' ? 'Преподаватель' : 'Ученик'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowLogoutConfirm(true)}
                className="p-2 transition-colors text-[#A9BAD4] hover:text-[#F3C3CF]"
                title="Выйти"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Основная контентная область */}
      <main className="flex-1 h-screen overflow-y-auto relative bg-[#021229]">
        {isLoggedIn && (
          <header className="px-8 py-4 border-b flex items-center justify-between sticky top-0 z-30 backdrop-blur-md bg-[#021229]/80 border-[rgba(254,254,254,0.08)]">
            <h1 className="font-display text-xl sm:text-2xl leading-tight tracking-tight text-[#FEFEFE] truncate pr-4">
              {navItems.find(i => i.id === activeTab)?.label || 'Платформа'}
            </h1>
            <div className="flex items-center space-x-3 shrink-0">
              {/* Колокольчик */}
              <button
                onClick={() => {
                  setShowNotifications(true);
                  notifications.filter((n) => !n.isRead).forEach((n) => onNotificationRead(n.id));
                }}
                className="p-2.5 rounded-xl transition-colors relative border shrink-0 bg-[#082752] hover:bg-[#0B3063] border-[rgba(254,254,254,0.10)] text-[#FEFEFE]"
                aria-label="Уведомления"
              >
                <Bell className="w-5 h-5 text-[#F3C3CF]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-[#F3C3CF] text-[#042045] text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {/* Стрик */}
              {currentUser.role === 'student' && (
                <button
                  onClick={() => onSelectTab('profile')}
                  className="flex items-center space-x-1.5 px-3.5 py-2.5 rounded-xl bg-[#082752] border border-[rgba(254,254,254,0.10)] text-[#F3C3CF] hover:bg-[#0B3063] hover:border-[rgba(243,195,207,0.35)] font-medium text-sm transition-all shrink-0 cursor-pointer"
                >
                  <Flame className="w-4 h-4 fill-[#F3C3CF]" />
                  <span className="tabular-nums">{streakDays}</span>
                </button>
              )}

              {/* Режим телефона (только для преподавателя на ПК) */}
              {currentUser.role === 'teacher' && (
                <button
                  onClick={onForceMobile}
                  className="px-4 py-2.5 rounded-xl text-xs font-medium transition-colors flex items-center space-x-2 border shrink-0 bg-[#082752] hover:bg-[#0B3063] hover:border-[rgba(243,195,207,0.35)] text-[#FEFEFE] border-[rgba(254,254,254,0.10)]"
                >
                  <MonitorSmartphone className="w-4 h-4 shrink-0 text-[#F3C3CF]" />
                  <span className="hidden sm:inline">Режим телефона</span>
                </button>
              )}
            </div>
          </header>
        )}

        {/* 72h Camp Countdown Banner */}
        {isLoggedIn && trialInfo?.isTrial && (
          <div className="px-8 py-2.5 border-b flex flex-wrap items-center justify-between gap-3 text-xs bg-[rgba(243,195,207,0.08)] border-[rgba(243,195,207,0.18)] text-[#FEFEFE]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Clock className="w-4 h-4 text-[#F3C3CF] shrink-0" />
                <span>
                  Пробный доступ: осталось{' '}
                  <strong className="text-[#F3C3CF] font-medium">
                    {trialInfo.remainingLabel}
                  </strong>
                </span>
              </span>
              <span className="text-[#A9BAD4]">·</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[rgba(243,195,207,0.14)] border border-[rgba(243,195,207,0.35)] text-[#FEFEFE] font-medium">
                <span>Открыто уроков:</span>
                <strong className="text-[#F3C3CF] font-semibold tabular-nums">
                  {trialInfo.unlockedCount} из 2
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={trialInfo.onOpenOffer}
              className="px-4 py-1.5 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs shadow-sm transition-all"
            >
              Открыть полный доступ
            </button>
          </div>
        )}

        <div className="px-4 sm:px-8 pt-6 sm:pt-8 pb-12">
          <div className="max-w-6xl mx-auto">
            {children}
          </div>
        </div>

        {/* Notifications Drawer */}
        {showNotifications && (
          <div className="fixed inset-0 z-50 bg-[#021229]/80 backdrop-blur-sm flex justify-center items-start pt-20 p-4 animate-in fade-in duration-200">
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
                    <button onClick={onClearAllNotifications} className="text-[11px] font-medium text-rose-300 hover:text-rose-200 px-2.5 py-1 bg-rose-500/15 rounded-lg border border-rose-500/25">
                      <Trash2 className="w-3 h-3 inline mr-1" /> Очистить
                    </button>
                  )}
                  <button onClick={() => setShowNotifications(false)} className="p-1.5 rounded-full hover:bg-[rgba(254,254,254,0.08)] text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="mt-4 space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                {notifications.length === 0 ? (
                  <div className="text-center py-8">
                    <Bell className="w-8 h-8 text-[#A9BAD4] mx-auto opacity-40 mb-2" />
                    <p className="text-xs text-[#A9BAD4]">Новых уведомлений нет</p>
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
                      className={`p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        !item.isRead
                          ? 'bg-[rgba(243,195,207,0.08)] border-[rgba(243,195,207,0.30)]'
                          : 'bg-[#031633] border-[rgba(254,254,254,0.08)] hover:border-[rgba(254,254,254,0.16)]'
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
                          <span className="text-[10px] text-[#A9BAD4]">{item.time && item.time !== 'Вчера' ? item.time : getFormattedDateTime()}</span>
                          {onDeleteNotification && (
                            <button onClick={(e) => { e.stopPropagation(); onDeleteNotification(item.id); }} className="p-1 rounded text-[#A9BAD4] hover:text-rose-400 transition-colors">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs mt-1.5 leading-relaxed pl-6 text-[#A9BAD4]">{item.text}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Модальное окно подтверждения выхода */}
        {showLogoutConfirm && (
          <div className="fixed inset-0 z-[70] bg-[#021229]/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="w-full max-w-sm p-6 rounded-3xl shadow-[0_12px_32px_rgba(0,0,0,0.40)] border text-center bg-[#082752] border-[rgba(254,254,254,0.10)]">
              <div className="w-14 h-14 rounded-full bg-rose-500/15 flex items-center justify-center mx-auto mb-4">
                <LogOut className="w-7 h-7 text-rose-400" />
              </div>
              <h3 className="text-lg font-medium mb-2 text-[#FEFEFE]">Выйти из аккаунта?</h3>
              <p className="text-xs text-[#A9BAD4] mb-6">Тебе придётся заново ввести логин и пароль для входа на платформу.</p>
              <div className="flex items-center space-x-3">
                <button onClick={() => setShowLogoutConfirm(false)} className="flex-1 py-3 rounded-xl font-medium text-xs transition-all bg-[#031633] hover:bg-[#0B3063] text-[#FEFEFE] border border-[rgba(254,254,254,0.10)]">Отмена</button>
                <button onClick={() => { setShowLogoutConfirm(false); onLogout(); }} className="flex-1 py-3 rounded-xl font-medium text-xs bg-rose-500 hover:bg-rose-600 text-white shadow-lg transition-all active:scale-95">Выйти</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
