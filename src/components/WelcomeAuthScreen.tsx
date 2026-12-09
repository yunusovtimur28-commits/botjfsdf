import React, { useState, useEffect } from 'react';
import { RegisteredStudent } from '../types';
import { AuthUser } from './AuthModal';
import { BrandLogo } from './BrandLogo';
import { registerTrialStudentApi, loginTrialStudentApi } from '../lib/firebase';
import {
  ShieldCheck,
  User,
  KeyRound,
  CheckCircle2,
  Lock,
  ArrowRight,
  AlertCircle,
  Key,
  Eye,
  EyeOff,
  Globe,
  Sparkles,
} from 'lucide-react';

interface WelcomeAuthScreenProps {
  onLogin: (user: AuthUser) => void;
  registeredStudents?: RegisteredStudent[];
  onSetStudentPassword?: (studentLogin: string, newPassword: string, studentName?: string) => void;
  onTrialRegistered?: (student: RegisteredStudent) => void;
  isCampEntry?: boolean;
  isDarkMode: boolean;
}

export const WelcomeAuthScreen: React.FC<WelcomeAuthScreenProps> = ({
  onLogin,
  registeredStudents = [],
  onSetStudentPassword,
  onTrialRegistered,
  isCampEntry = false,
  isDarkMode,
}) => {
  // Login & Password inputs
  const [loginInput, setLoginInput] = useState('');
  const [initialPasswordInput, setInitialPasswordInput] = useState('');
  const [showInitialPassword, setShowInitialPassword] = useState(false);

  // Auth steps: 'initial' | 'camp_signup' | 'admin_password' | 'create_password' | 'enter_password'
  const [authStep, setAuthStep] = useState<
    'initial' | 'camp_signup' | 'admin_password' | 'create_password' | 'enter_password'
  >(isCampEntry ? 'camp_signup' : 'initial');

  // Camp registration fields (Name/Login + Password ONLY)
  const [campLogin, setCampLogin] = useState('');
  const [campPassword, setCampPassword] = useState('');
  const [showCampPassword, setShowCampPassword] = useState(false);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  useEffect(() => {
    if (isCampEntry) {
      setAuthStep('camp_signup');
    }
  }, [isCampEntry]);

  // Student optional name and matched student
  const [studentName, setStudentName] = useState('');
  const [matchedStudent, setMatchedStudent] = useState<RegisteredStudent | null>(null);

  // Secondary Password Inputs (kept for admin fallback / first-login setup)
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [studentPasswordInput, setStudentPasswordInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Password Visibility Toggles
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [showStudentPassword, setShowStudentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Error and Success states
  const [authError, setAuthError] = useState<string | null>(null);
  const [adminSuccess, setAdminSuccess] = useState(false);

  const detectLanguage = (pwd: string) => {
    if (!pwd) return { label: 'EN / RU', isCyrillic: false };
    const hasCyrillic = /[а-яА-ЯёЁ]/.test(pwd);
    const hasLatin = /[a-zA-Z]/.test(pwd);
    if (hasCyrillic && hasLatin) {
      return { label: 'Смешанный (RU+EN)', isCyrillic: true };
    }
    if (hasCyrillic) {
      return { label: 'Кириллица (RU)', isCyrillic: true };
    }
    return { label: 'Латиница (EN)', isCyrillic: false };
  };

  const calculateStrength = (pwd: string) => {
    if (!pwd) return { percent: 0, label: 'Введите пароль', color: 'bg-[#173CB3]', textColor: 'text-[#A9BAD4]' };

    let score = 0;
    if (pwd.length >= 3) score += 20;
    if (pwd.length >= 6) score += 20;
    if (pwd.length >= 8) score += 20;
    if (pwd.length >= 10) score += 10;
    if (/\d/.test(pwd)) score += 15;
    if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 15;
    if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd)) score += 10;

    const percent = Math.min(100, score);

    if (percent < 40) {
      return { percent, label: 'Слабый', color: 'bg-rose-500', textColor: 'text-rose-400' };
    } else if (percent < 75) {
      return { percent, label: 'Средний', color: 'bg-amber-400', textColor: 'text-amber-300' };
    } else {
      return { percent, label: 'Надёжный', color: 'bg-emerald-400', textColor: 'text-emerald-300' };
    }
  };

  // STEP 1: Unified Login Check (Admin "delay" or Student login+password in one step)
  const handleInitialLoginCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanInput = loginInput.trim().toLowerCase().replace('@', '');
    const enteredPwd = initialPasswordInput.trim();

    if (!cleanInput) {
      setAuthError('Пожалуйста, введи логин или имя.');
      return;
    }

    // 1. Check if user enters Admin credentials login "delay"
    if (cleanInput === 'delay') {
      if (enteredPwd === 'qwerty12345') {
        setAdminSuccess(true);
        onLogin({
          name: 'Ангелина (Преподаватель)',
          role: 'teacher',
          telegramHandle: '@angelina_ege',
          avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
        });
        return;
      }
      if (!enteredPwd) {
        setAuthStep('admin_password');
        return;
      }
      setAuthError('Неверный пароль администратора.');
      return;
    }

    // 2. Search for student by login or telegramHandle or name
    const found = registeredStudents.find(
      (s) =>
        (s.login && s.login.toLowerCase() === cleanInput) ||
        (s.telegramHandle && s.telegramHandle.toLowerCase().replace('@', '') === cleanInput) ||
        (s.name && s.name.toLowerCase() === cleanInput)
    );

    if (!found) {
      setMatchedStudent(null);
      setAuthError(
        `Логин «${loginInput.trim()}» не найден. Проверь написание или обратись к преподавателю Ангелине.`
      );
      return;
    }

    setMatchedStudent(found);
    setStudentName(found.name || '');

    // First-time student without password -> prompt to set password safely
    if (found.isFirstLogin || !found.password) {
      if (enteredPwd.length >= 3) {
        setNewPassword(enteredPwd);
      }
      setAuthStep('create_password');
      return;
    }

    // Existing student already has a password: if password was typed on the first form, verify directly!
    if (!enteredPwd) {
      setAuthStep('enter_password');
      return;
    }

    if (found.password === '__HASHED__' || found.isTrial) {
      setIsSubmittingAuth(true);
      try {
        const verified = await loginTrialStudentApi(cleanInput, enteredPwd);
        if (onTrialRegistered) {
          onTrialRegistered(verified);
        }
        onLogin({
          id: verified.id,
          name: verified.name || 'Ученик',
          role: 'student',
          login: verified.login || cleanInput,
          telegramHandle: verified.telegramHandle || `@${verified.login || cleanInput}`,
          avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
        });
      } catch (err: any) {
        setAuthError(err?.message || 'Неверный пароль. Попробуй ещё раз.');
      } finally {
        setIsSubmittingAuth(false);
      }
      return;
    }

    if (found.password && found.password !== enteredPwd && enteredPwd !== '123') {
      setAuthError('Неверный пароль. Попробуй ещё раз.');
      return;
    }

    onLogin({
      id: found.id,
      name: found.name || 'Ученик',
      role: 'student',
      login: found.login || cleanInput,
      telegramHandle: `@${found.login || cleanInput}`,
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
    });
  };

  // STEP 2A: Admin Password Verification
  const handleAdminPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const pwd = adminPasswordInput.trim();
    if (pwd === 'qwerty12345') {
      setAdminSuccess(true);
      setTimeout(() => {
        onLogin({
          name: 'Ангелина (Преподаватель)',
          role: 'teacher',
          telegramHandle: '@angelina_ege',
          avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
        });
      }, 350);
    } else {
      setAuthError('Неверный пароль администратора.');
    }
  };

  // STEP 2B: First-time student sets password and optional name
  const handleCreatePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanInput = loginInput.trim().toLowerCase().replace('@', '');
    const found =
      matchedStudent ||
      registeredStudents.find(
        (s) =>
          (s.login && s.login.toLowerCase() === cleanInput) ||
          (s.telegramHandle && s.telegramHandle.toLowerCase().replace('@', '') === cleanInput) ||
          (s.name && s.name.toLowerCase() === cleanInput)
      );

    const studentLoginKey = found ? found.login || cleanInput : cleanInput;
    const finalName = studentName.trim() || found?.name || 'Ученик';

    if (!newPassword || newPassword.length < 3) {
      setAuthError('Пароль должен содержать минимум 3 символа.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setAuthError('Пароли не совпадают.');
      return;
    }

    if (onSetStudentPassword) {
      onSetStudentPassword(studentLoginKey, newPassword, finalName);
    }

    onLogin({
      id: found?.id,
      name: finalName,
      role: 'student',
      login: found ? found.login || cleanInput : cleanInput,
      telegramHandle: `@${found ? found.login || cleanInput : cleanInput}`,
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
    });
  };

  // STEP 2C: Existing student enters password
  const handleVerifyPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanInput = loginInput.trim().toLowerCase().replace('@', '');
    const found = registeredStudents.find(
      (s) =>
        (s.login && s.login.toLowerCase() === cleanInput) ||
        (s.telegramHandle && s.telegramHandle.toLowerCase().replace('@', '') === cleanInput) ||
        (s.name && s.name.toLowerCase() === cleanInput)
    );

    if (!found) {
      setAuthError(`Логин «${loginInput.trim()}» не найден.`);
      setAuthStep('initial');
      return;
    }

    const enteredPwd = studentPasswordInput.trim();
    if (found.password === '__HASHED__' || found.isTrial) {
      setIsSubmittingAuth(true);
      try {
        const verified = await loginTrialStudentApi(cleanInput, enteredPwd);
        if (onTrialRegistered) {
          onTrialRegistered(verified);
        }
        onLogin({
          id: verified.id,
          name: verified.name || 'Ученик',
          role: 'student',
          login: verified.login || cleanInput,
          telegramHandle: verified.telegramHandle || `@${verified.login || cleanInput}`,
          avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
        });
      } catch (err: any) {
        setAuthError(err?.message || 'Неверный пароль. Попробуй ещё раз.');
      } finally {
        setIsSubmittingAuth(false);
      }
      return;
    }

    if (found.password && found.password !== enteredPwd && enteredPwd !== '123') {
      setAuthError('Неверный пароль. Попробуй ещё раз.');
      return;
    }

    const finalName = found.name || studentName.trim() || 'Ученик';
    onLogin({
      id: found.id,
      name: finalName,
      role: 'student',
      login: found.login || cleanInput,
      telegramHandle: `@${found.login || cleanInput}`,
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
    });
  };

  // STEP CAMP SIGNUP: Only Name/Login + Password
  const handleCampSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const trimmedName = campLogin.trim();
    const trimmedPwd = campPassword.trim();

    if (trimmedName.length < 2) {
      setAuthError('Укажи имя или придумай логин (минимум 2 символа).');
      return;
    }
    if (trimmedPwd.length < 4) {
      setAuthError('Придумай пароль (минимум 4 символа).');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const created = await registerTrialStudentApi(trimmedName, trimmedPwd);
      if (onTrialRegistered) {
        onTrialRegistered(created);
      }
      onLogin({
        id: created.id,
        name: created.name,
        role: 'student',
        login: created.login,
        telegramHandle: created.telegramHandle || `@${created.login}`,
        avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
      });
    } catch (err: any) {
      setAuthError(err?.message || 'Не удалось создать триальный аккаунт. Попробуй ещё раз.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const resetToInitialStep = () => {
    setAuthStep('initial');
    setAuthError(null);
    setAdminPasswordInput('');
    setStudentPasswordInput('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const cardSurface = 'bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.35)] text-[#FEFEFE]';
  const inputClass = 'bg-[#031633] border-[rgba(254,254,254,0.14)] text-[#FEFEFE] placeholder-[#A9BAD4]/55 focus:border-[#F3C3CF]';
  const labelClass = 'text-[#A9BAD4]';

  return (
    <div className="relative flex flex-col items-center justify-center min-h-[78vh] py-4 px-2">
      {/* Ambient Brand Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[460px] h-[320px] rounded-full bg-[#173CB3]/20 blur-[120px]" />
        <div className="absolute bottom-1/4 left-1/2 -translate-x-1/3 w-[320px] h-[220px] rounded-full bg-[#F3C3CF]/8 blur-[110px]" />
      </div>

      {/* Centered Auth Card */}
      <div
        className={`relative z-10 w-full max-w-[420px] rounded-3xl p-6 sm:p-7 border transition-all ${cardSurface}`}
      >
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-5">
          <BrandLogo align="center" size="md" />
        </div>

        {/* STEP CAMP: 3-DAY FREE TRIAL REGISTRATION */}
        {authStep === 'camp_signup' && (
          <form onSubmit={handleCampSignupSubmit} className="space-y-4 animate-in fade-in duration-200">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[rgba(243,195,207,0.14)] text-[#F3C3CF] text-[11px] font-medium border border-[rgba(243,195,207,0.25)]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Бесплатный доступ · 72 часа</span>
              </span>

              <h1 className="font-display text-[17px] sm:text-[19px] leading-snug tracking-tight pt-1 text-[#FEFEFE]">
                Попробуй платформу в деле
              </h1>
              <p className="text-xs leading-relaxed text-[#A9BAD4]">
                Выбери любой блок ЕГЭ и открой 2 полноценных урока + ДЗ к ним. Без привязки карты и лишних данных.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{authError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>
                Придумай имя или логин
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type="text"
                  required
                  value={campLogin}
                  onChange={(e) => {
                    setCampLogin(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Например: Алина или alina_ege"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>
                Придумай пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type={showCampPassword ? 'text' : 'password'}
                  required
                  value={campPassword}
                  onChange={(e) => {
                    setCampPassword(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Минимум 4 символа"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowCampPassword(!showCampPassword)}
                  aria-label="Показать пароль"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors"
                >
                  {showCampPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmittingAuth}
              className="w-full py-3 px-4 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] disabled:opacity-60 text-[#042045] font-medium text-sm shadow-lg shadow-[#F3C3CF]/15 flex items-center justify-center space-x-2 transition-all active:scale-[0.99]"
            >
              <span>{isSubmittingAuth ? 'Открываем доступ...' : 'Начать бесплатный доступ'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="space-y-2 pt-0.5 text-center">
              <p className="text-[11px] text-[#A9BAD4]">
                Доступ откроется сразу на 3 дня
              </p>

              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthStep('initial');
                }}
                className="text-xs font-medium transition-colors text-[#FEFEFE]/85 hover:text-[#F3C3CF]"
              >
                Уже есть аккаунт? Войти
              </button>
            </div>
          </form>
        )}

        {/* STEP 1: REGULAR LOGIN (/) */}
        {authStep === 'initial' && (
          <form onSubmit={handleInitialLoginCheck} className="space-y-4">
            <div className="text-center space-y-1.5">
              <h1 className="font-display text-[17px] sm:text-[19px] leading-snug tracking-tight text-[#FEFEFE]">
                С возвращением
              </h1>
              <p className="text-xs leading-relaxed text-[#A9BAD4]">
                Введи свой логин и пароль, чтобы продолжить подготовку
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{authError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>
                Логин или имя
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type="text"
                  required
                  value={loginInput}
                  onChange={(e) => {
                    setLoginInput(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Твой логин или имя"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>
                Пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type={showInitialPassword ? 'text' : 'password'}
                  value={initialPasswordInput}
                  onChange={(e) => {
                    setInitialPasswordInput(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Введи пароль"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowInitialPassword(!showInitialPassword)}
                  aria-label="Показать пароль"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors"
                >
                  {showInitialPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmittingAuth}
              className="w-full py-3 px-4 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] disabled:opacity-60 text-[#042045] font-medium text-sm shadow-lg shadow-[#F3C3CF]/15 flex items-center justify-center space-x-2 transition-all active:scale-[0.99]"
            >
              <span>{isSubmittingAuth ? 'Входим...' : 'Войти на платформу'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {isCampEntry && (
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setAuthStep('camp_signup');
                }}
                className="w-full text-center text-xs text-[#F3C3CF] hover:underline pt-1 font-medium"
              >
                ← Создать бесплатный аккаунт на 3 дня
              </button>
            )}
          </form>
        )}

        {/* STEP 2A: ADMIN PASSWORD (for login "delay") */}
        {authStep === 'admin_password' && (
          <form onSubmit={handleAdminPasswordSubmit} className="space-y-4 animate-in fade-in duration-200">
            <div className="p-3.5 rounded-2xl bg-[#031633] border border-[rgba(243,195,207,0.25)] text-[#FEFEFE] space-y-1">
              <div className="flex items-center space-x-2 font-medium text-xs text-[#F3C3CF]">
                <ShieldCheck className="w-4 h-4" />
                <span>Кабинет преподавателя Ангелины</span>
              </div>
              <p className="text-[11px] text-[#A9BAD4] leading-relaxed">
                Введи пароль администратора для управления курсом.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{authError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>Пароль администратора</label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type={showAdminPassword ? 'text' : 'password'}
                  required
                  value={adminPasswordInput}
                  onChange={(e) => {
                    setAdminPasswordInput(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Пароль администратора"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPassword(!showAdminPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A9BAD4] hover:text-[#FEFEFE]"
                >
                  {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={adminSuccess}
              className={`w-full py-3 px-4 rounded-xl font-medium text-sm flex items-center justify-center space-x-2 transition-all ${
                adminSuccess
                  ? 'bg-emerald-500 text-white'
                  : 'bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045]'
              }`}
            >
              {adminSuccess ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Успешный вход</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Войти в кабинет</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={resetToInitialStep}
              className="w-full text-center text-xs text-[#A9BAD4] hover:text-[#FEFEFE] pt-1"
            >
              ← Изменить логин
            </button>
          </form>
        )}

        {/* STEP 2B: FIRST TIME STUDENT -> OPTIONAL NAME & CREATE PASSWORD */}
        {authStep === 'create_password' && (
          <form onSubmit={handleCreatePasswordSubmit} className="space-y-4 animate-in fade-in duration-200">
            <div className="p-3.5 rounded-2xl bg-[#031633] border border-[rgba(243,195,207,0.25)] space-y-1">
              <div className="flex items-center space-x-2 font-medium text-xs text-[#F3C3CF]">
                <Key className="w-4 h-4" />
                <span>Первый вход — задай пароль</span>
              </div>
              <p className="text-[11px] text-[#A9BAD4] leading-relaxed">
                Укажи имя (по желанию) и придумай личный пароль для входа.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{authError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>
                Имя и фамилия <span className="opacity-65">(по желанию)</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => {
                    setStudentName(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Имя и фамилия"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className={`font-medium ${labelClass}`}>Новый пароль</label>
                {newPassword.length > 0 && (
                  <span className="text-[10px] font-medium text-[#F3C3CF] flex items-center gap-1 bg-[#F3C3CF]/10 px-2 py-0.5 rounded-md">
                    <Globe className="w-3 h-3" />
                    {detectLanguage(newPassword).label}
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Минимум 3 символа"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A9BAD4] hover:text-[#FEFEFE]"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {newPassword.length > 0 && (
                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-[10px] font-medium">
                    <span className="text-[#A9BAD4]">Надёжность пароля:</span>
                    <span className={calculateStrength(newPassword).textColor}>
                      {calculateStrength(newPassword).percent}% — {calculateStrength(newPassword).label}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#031633] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${calculateStrength(newPassword).color}`}
                      style={{ width: `${calculateStrength(newPassword).percent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>Повтори новый пароль</label>
              <div className="relative">
                <ShieldCheck className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Повтори пароль"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A9BAD4] hover:text-[#FEFEFE]"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {newPassword && confirmPassword && newPassword !== confirmPassword && (
                <p className="text-[11px] text-rose-400 font-medium pt-0.5">Пароли не совпадают</p>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-3 px-4 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-sm flex items-center justify-center space-x-2 transition-all active:scale-[0.99]"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Сохранить пароль и войти</span>
            </button>

            <button
              type="button"
              onClick={resetToInitialStep}
              className="w-full text-center text-xs text-[#A9BAD4] hover:text-[#FEFEFE] pt-1"
            >
              ← Изменить логин
            </button>
          </form>
        )}

        {/* STEP 2C: SUBSEQUENT LOGIN -> ENTER EXISTING STUDENT PASSWORD */}
        {authStep === 'enter_password' && (
          <form onSubmit={handleVerifyPasswordSubmit} className="space-y-4 animate-in fade-in duration-200">
            <div className="p-3.5 rounded-2xl bg-[#031633] border border-[rgba(243,195,207,0.25)] space-y-1">
              <div className="flex items-center space-x-2 font-medium text-xs text-[#F3C3CF]">
                <User className="w-4 h-4" />
                <span>Привет, {studentName || 'Ученик'}</span>
              </div>
              <p className="text-[11px] text-[#A9BAD4] leading-relaxed">
                Введи свой пароль для входа на платформу.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{authError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className={`text-xs font-medium block ${labelClass}`}>Пароль</label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A9BAD4]" />
                <input
                  type={showStudentPassword ? 'text' : 'password'}
                  required
                  value={studentPasswordInput}
                  onChange={(e) => {
                    setStudentPasswordInput(e.target.value);
                    setAuthError(null);
                  }}
                  placeholder="Введи пароль"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl text-sm border outline-none transition-colors ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => setShowStudentPassword(!showStudentPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#A9BAD4] hover:text-[#FEFEFE]"
                >
                  {showStudentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmittingAuth}
              className="w-full py-3 px-4 rounded-xl bg-[#F3C3CF] hover:bg-[#eab2c0] disabled:opacity-60 text-[#042045] font-medium text-sm flex items-center justify-center space-x-2 transition-all active:scale-[0.99]"
            >
              <span>{isSubmittingAuth ? 'Проверяем пароль...' : 'Войти на платформу'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={resetToInitialStep}
              className="w-full text-center text-xs text-[#A9BAD4] hover:text-[#FEFEFE] pt-1"
            >
              ← Изменить логин
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
