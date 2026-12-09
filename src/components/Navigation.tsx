import React from 'react';
import { UserRole } from '../types';
import { AuthUser } from './AuthModal';
import {
  BookOpen,
  FileCheck2,
  Timer,
  User,
  GraduationCap,
  Book,
} from 'lucide-react';

export type NavTab = 'webinars' | 'homeworks' | 'simulator' | 'profile' | 'teacher' | 'diary';

interface NavigationProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  pendingCount: number;
  currentRole: UserRole;
  isDarkMode: boolean;
  currentUser: AuthUser;
}

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
  pendingCount,
  currentRole,
}) => {
  const navItems = currentRole === 'teacher' ? [
    {
      id: 'teacher' as NavTab,
      label: 'Кабинет',
      icon: GraduationCap,
      badge: null,
    },
    {
      id: 'profile' as NavTab,
      label: 'Профиль',
      icon: User,
      badge: null,
    },
  ] : [
    {
      id: 'webinars' as NavTab,
      label: 'База знаний',
      icon: BookOpen,
      badge: null,
    },
    {
      id: 'homeworks' as NavTab,
      label: 'ДЗ',
      icon: FileCheck2,
      badge: pendingCount > 0 ? pendingCount : null,
    },
    {
      id: 'simulator' as NavTab,
      label: 'Тренажёр',
      icon: Timer,
      badge: null,
    },
    {
      id: 'diary' as NavTab,
      label: 'Дневник',
      icon: Book,
      badge: null,
    },
    {
      id: 'profile' as NavTab,
      label: 'Профиль',
      icon: User,
      badge: null,
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-lg bg-[#041B3B]/95 border-[rgba(254,254,254,0.08)] text-[#A9BAD4]">
      <div className="max-w-md mx-auto px-2 py-1.5 flex items-center justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all ${
                isActive
                  ? 'text-[#F3C3CF] font-medium'
                  : 'hover:text-[#FEFEFE] font-normal text-xs'
              }`}
            >
              <div className="relative">
                <Icon className={`w-5 h-5 transition-transform ${isActive ? 'scale-110' : ''}`} />
                {item.badge !== null && (
                  <span className="absolute -top-1.5 -right-2 bg-[#F3C3CF] text-[#042045] text-[10px] font-bold px-1.5 py-0.2 rounded-full border border-[#041B3B]">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] mt-1 tracking-tight leading-none">{item.label}</span>
              {isActive && (
                <span className="absolute -bottom-1 w-5 h-0.5 rounded-full bg-[#F3C3CF]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
