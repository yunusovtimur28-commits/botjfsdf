import React, { useState } from 'react';
import { UserRole, RegisteredStudent } from '../types';
import { BrandLogo } from './BrandLogo';
import {
  Lock,
  User,
  GraduationCap,
  Sparkles,
  KeyRound,
  CheckCircle2,
  X,
  LogOut,
  Send,
  UserCheck,
  AlertCircle,
} from 'lucide-react';

export interface AuthUser {
  id?: string;
  name: string;
  role: UserRole;
  login?: string;
  telegramHandle: string;
  avatarUrl: string;
}

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AuthUser;
  isLoggedIn: boolean;
  onLogin: (user: AuthUser) => void;
  onLogout?: () => void;
  isDarkMode: boolean;
  registeredStudents?: RegisteredStudent[];
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  isLoggedIn,
  onLogin,
  onLogout,
  isDarkMode,
  registeredStudents = [],
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>(currentUser.role);
  const [studentName, setStudentName] = useState(currentUser.role === 'student' ? currentUser.name : '');
  const [studentTg, setStudentTg] = useState(currentUser.telegramHandle || '@');
  const [studentError, setStudentError] = useState<string | null>(null);

  const [pinCode, setPinCode] = useState('');
  const [pinError, setPinError] = useState(false);
  const [pinSuccess, setPinSuccess] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleTgInputChange = (val: string) => {
    setStudentError(null);
    if (!val) {
      setStudentTg('@');
      return;
    }
    const raw = val.replace(/@/g, '');
    setStudentTg(`@${raw}`);
  };

  if (!isOpen) return null;

  const handleTeacherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwd = pinCode.trim();
    if (!pwd) return;

    setIsLoading(true);
    setPinError(false);

    try {
      const res = await fetch('/api/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pwd }),
      });
      const data = await res.json();
      if (data.success) {
        setPinSuccess(true);
        setTimeout(() => {
          onLogin({
            name: 'Ангелина (Преподаватель)',
            role: 'teacher',
            telegramHandle: '@angelina_ege',
            avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
          });
          setPinSuccess(false);
          setPinCode('');
          setIsLoading(false);
          onClose();
        }, 600);
      } else {
        setPinError(true);
        setIsLoading(false);
      }
    } catch (err) {
      console.error(err);
      setPinError(true);
      setIsLoading(false);
    }
  };

  const handleStudentLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setStudentError(null);

    const cleanLogin = studentTg.trim().toLowerCase().replace('@', '');

    if (!cleanLogin) {
      setStudentError('Пожалуйста, введи свой логин!');
      return;
    }

    const found = registeredStudents.find(
      (s) =>
        (s.login && s.login.toLowerCase() === cleanLogin) ||
        (s.telegramHandle && s.telegramHandle.toLowerCase().replace('@', '') === cleanLogin) ||
        (s.name && s.name.toLowerCase() === cleanLogin)
    );

    if (!found) {
      setStudentError(`Логин «${studentTg.trim()}» не найден. Попроси преподавателя Ангелину создать аккаунт.`);
      return;
    }

    onLogin({
      id: found.id,
      name: found.name || studentName.trim() || 'Ученик',
      role: 'student',
      login: found.login || cleanLogin,
      telegramHandle: `@${found.login || cleanLogin}`,
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
    });
    onClose();
  };

  const modalClass = 'bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.45)] text-[#FEFEFE]';
  const inputClass = 'bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/55 focus:border-[#F3C3CF] outline-none';

  return (
    <div className="fixed inset-0 z-50 bg-[#021229]/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className={`w-full max-w-sm rounded-3xl p-6 border relative overflow-hidden transition-all ${modalClass}`}>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-[rgba(254,254,254,0.08)] text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="text-center space-y-2 mb-5">
          <BrandLogo align="center" size="sm" showTagline={false} />
          <h3 className="font-medium text-base tracking-tight pt-1 text-[#FEFEFE]">
            {isLoggedIn ? 'Твой аккаунт' : 'Вход на платформу'}
          </h3>
          <p className="text-xs text-[#A9BAD4]">
            {isLoggedIn
              ? 'Активная сессия на платформе «Делай и точка»'
              : 'Вход для учеников и преподавателя'}
          </p>
        </div>

        {isLoggedIn ? (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl border flex items-center space-x-3.5 bg-[#031633] border-[rgba(254,254,254,0.10)]">
              <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-[#F3C3CF]/60 shrink-0">
                <img src={currentUser.avatarUrl} alt={currentUser.name} className="w-full h-full object-cover" />
              </div>
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-center space-x-1.5">
                  <h4 className="font-medium text-sm truncate">{currentUser.name}</h4>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 bg-[rgba(243,195,207,0.14)] text-[#F3C3CF]">
                    {currentUser.role === 'teacher' ? 'Учитель' : 'Ученик'}
                  </span>
                </div>
                <p className="text-xs text-[#A9BAD4] font-mono truncate">{currentUser.telegramHandle}</p>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs rounded-xl transition-all flex items-center justify-center space-x-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Остаться в аккаунте</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onLogout) onLogout();
                  onClose();
                }}
                className="w-full py-3 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-medium text-xs rounded-xl border border-rose-500/30 transition-all flex items-center justify-center space-x-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Выйти из аккаунта</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.10)] mb-5">
              <button
                type="button"
                onClick={() => {
                  setSelectedRole('student');
                  setPinError(false);
                }}
                className={`py-2 rounded-lg text-xs font-medium transition-all flex items-center justify-center space-x-1.5 ${
                  selectedRole === 'student'
                    ? 'bg-[#F3C3CF] text-[#042045] shadow-md'
                    : 'text-[#A9BAD4] hover:text-[#FEFEFE]'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Ученик</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedRole('teacher');
                  setPinError(false);
                }}
                className={`py-2 rounded-lg text-xs font-medium transition-all flex items-center justify-center space-x-1.5 ${
                  selectedRole === 'teacher'
                    ? 'bg-[#F3C3CF] text-[#042045] shadow-md'
                    : 'text-[#A9BAD4] hover:text-[#FEFEFE]'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Учитель</span>
              </button>
            </div>

            {selectedRole === 'student' && (
              <form onSubmit={handleStudentLogin} className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#A9BAD4]">ФИО ученика</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#A9BAD4] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Имя и фамилия"
                      className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border ${inputClass}`}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#A9BAD4]">Логин ученика</label>
                  <div className="relative">
                    <Send className="w-4 h-4 text-[#A9BAD4] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={studentTg}
                      onFocus={() => {
                        if (!studentTg) setStudentTg('@');
                      }}
                      onChange={(e) => handleTgInputChange(e.target.value)}
                      placeholder="Логин"
                      className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border ${inputClass}`}
                    />
                  </div>
                </div>

                {studentError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200 flex items-start space-x-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span className="leading-tight">{studentError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full mt-2 py-3 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs rounded-xl shadow-lg transition-all flex items-center justify-center space-x-2"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Войти на платформу</span>
                </button>
              </form>
            )}

            {selectedRole === 'teacher' && (
              <form onSubmit={handleTeacherLogin} className="space-y-3">
                <div className="p-3 rounded-xl bg-[#031633] border border-[rgba(243,195,207,0.25)] text-xs text-[#FEFEFE] space-y-1">
                  <p className="font-medium flex items-center space-x-1 text-[#F3C3CF]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Кабинет преподавателя Ангелины</span>
                  </p>
                  <p className="text-[11px] text-[#A9BAD4]">
                    Введи PIN-код администратора для управления уроками и проверки работ.
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[#A9BAD4]">Пароль администратора</label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#A9BAD4] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={pinCode}
                      onChange={(e) => {
                        setPinCode(e.target.value);
                        setPinError(false);
                      }}
                      placeholder="Пароль администратора"
                      className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border tracking-widest font-mono ${
                        pinError ? 'border-rose-500 bg-rose-500/10 text-rose-200' : inputClass
                      }`}
                    />
                  </div>
                  {pinError && <p className="text-[10px] text-rose-400 font-medium">Неверный PIN-код доступа</p>}
                </div>

                <button
                  type="submit"
                  disabled={pinSuccess || isLoading}
                  className={`w-full mt-2 py-3 font-medium text-xs rounded-xl shadow-lg transition-all flex items-center justify-center space-x-2 ${
                    pinSuccess
                      ? 'bg-emerald-500 text-white'
                      : isLoading
                      ? 'bg-[#173CB3] text-[#FEFEFE] cursor-not-allowed opacity-80'
                      : 'bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045]'
                  }`}
                >
                  {pinSuccess ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>PIN принят! Входим...</span>
                    </>
                  ) : isLoading ? (
                    <span>Проверка PIN...</span>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Войти в кабинет</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
};
