import React, { useState, useEffect, useRef } from 'react';
import {
  UserRole,
  Webinar,
  Homework,
  Submission,
  StudentProfile as StudentProfileType,
  TGNotification,
  ExamBlockScore,
} from './types';
import { getFormattedDateTime, getCurrentMonthLabel, getMonthLabelFromDate, getTodayDateString } from './lib/dateUtils';
import {
  computeStudentBadges,
  computeStudentHomeworkStats,
  doesSubmissionBelongToStudent,
  getPrimaryBlock,
  parseDateInfo,
  resolveMaxScore,
} from './lib/studentStats';
import { RegisteredStudent, DiaryEntry, TrialOfferSettings } from './types';
import { HeaderTelegram } from './components/HeaderTelegram';
import { Navigation, NavTab } from './components/Navigation';
import { WebinarLibrary } from './components/WebinarLibrary';
import { HomeworkList } from './components/HomeworkList';
import { SpeakingSimulator } from './components/SpeakingSimulator';
import { StudentProfile } from './components/StudentProfile';
import { StudentDiary } from './components/StudentDiary';
import { TeacherCabinet } from './components/TeacherCabinet';
import { AuthModal, AuthUser } from './components/AuthModal';
import { WelcomeAuthScreen } from './components/WelcomeAuthScreen';
import {
  TrialOfferModal,
  TrialExpiredScreen,
  DEFAULT_TRIAL_OFFER_FALLBACK,
  formatTrialRemaining,
  isTrialExpired,
} from './components/TrialOfferModal';
import { isDesktopScreen } from './lib/platform';
import { DesktopLayout } from './components/DesktopLayout';
import { MonitorSmartphone } from 'lucide-react';
import {
  subscribeWebinars,
  subscribeHomeworks,
  subscribeSubmissions,
  subscribeNotifications,
  subscribeStudents,
  subscribeDiaryEntries,
  dbAddDiaryEntry,
  dbUpdateDiaryEntry,
  dbAddWebinar,
  dbUpdateWebinar,
  dbDeleteWebinar,
  dbAddHomework,
  dbUpdateHomework,
  dbDeleteHomework,
  dbAddSubmission,
  dbUpdateSubmission,
  dbDeleteSubmission,
  dbDeleteSubmissionsForHomework,
  dbAddNotification,
  dbMarkNotificationRead,
  dbDeleteNotification,
  dbAddStudent,
  dbDeleteStudent,
  dbUpdateStudent,
  fetchTrialOfferSettings,
  unlockTrialWebinarApi,
  convertTrialStudentToFullApi,
} from './lib/firebase';

export default function App() {
  // Auth State
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ege_app_is_logged_in') === 'true';
    } catch (e) {
      return false;
    }
  });

  const [currentUser, setCurrentUser] = useState<AuthUser>(() => {
    try {
      const saved = localStorage.getItem('ege_app_user_auth');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load auth from localStorage', e);
    }
    return {
      name: '',
      role: 'student',
      telegramHandle: '',
      avatarUrl: '',
    };
  });

  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('webinars');
  const [targetHomeworkId, setTargetHomeworkId] = useState<string | null>(null);
  const isDarkMode = true;
  const [forceMobile, setForceMobile] = useState(false);
  const showDesktop = isDesktopScreen() && !forceMobile;

  // 3-Day Camp / Trial state
  const [isCampEntry] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('camp') === '1' || params.get('trial') === '1';
    } catch {
      return false;
    }
  });
  const [trialOffer, setTrialOffer] = useState<TrialOfferSettings>(DEFAULT_TRIAL_OFFER_FALLBACK);
  const [trialOfferModal, setTrialOfferModal] = useState<{ open: boolean; reason: 'upgrade' | 'limit_reached' }>({
    open: false,
    reason: 'upgrade',
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const REMOVED_DEMO_WEBINAR_TITLES = React.useMemo(
    () =>
      new Set([
        'Лексика C1: Связки, Синонимы и Топ-50 фраз для устной части',
        'Письмо и Эссе (Задание 38): Идеальный план графиков и таблиц',
        'Past Simple vs Present Perfect: Секреты разграничения времена в ЕГЭ',
        'Speaking Задание 3: Как набрать 4/4 без пауз и клише',
      ]),
    []
  );

  // Application State with Local Storage caching
  const [webinars, setWebinars] = useState<Webinar[]>(() => {
    try {
      const saved = localStorage.getItem('ege_app_cached_webinars');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (w) =>
              w &&
              typeof w.title === 'string' &&
              ![
                'Лексика C1: Связки, Синонимы и Топ-50 фраз для устной части',
                'Письмо и Эссе (Задание 38): Идеальный план графиков и таблиц',
                'Past Simple vs Present Perfect: Секреты разграничения времена в ЕГЭ',
                'Speaking Задание 3: Как набрать 4/4 без пауз и клише',
              ].includes(w.title.trim())
          );
        }
      }
    } catch (e) {}
    return [];
  });

  const [homeworks, setHomeworks] = useState<Homework[]>(() => {
    try {
      const saved = localStorage.getItem('ege_app_cached_homeworks');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  });

  const [submissions, setSubmissions] = useState<Submission[]>(() => {
    try {
      if (localStorage.getItem('ege_app_is_logged_in') !== 'true') return [];
      const saved = localStorage.getItem('ege_app_cached_submissions');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  });

  const [notifications, setNotifications] = useState<TGNotification[]>(() => {
    try {
      if (localStorage.getItem('ege_app_is_logged_in') !== 'true') return [];
      const saved = localStorage.getItem('ege_app_cached_notifications');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  });

  const [registeredStudents, setRegisteredStudents] = useState<RegisteredStudent[]>(() => {
    try {
      const saved = localStorage.getItem('ege_app_cached_students');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  });

  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>(() => {
    try {
      if (localStorage.getItem('ege_app_is_logged_in') !== 'true') return [];
      const saved = localStorage.getItem('ege_app_diary_entries');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (e) => e && typeof e.id === 'string' && !e.id.startsWith('diary-demo-')
          );
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('ege_app_diary_entries', JSON.stringify(diaryEntries));
    } catch (e) {
      console.error(e);
    }
  }, [diaryEntries]);

  // Deleted Items Persistence
  const [deletedSubIds, setDeletedSubIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ege_app_deleted_sub_ids');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('ege_app_deleted_sub_ids', JSON.stringify(deletedSubIds));
    } catch (e) {
      console.error(e);
    }
  }, [deletedSubIds]);

  const [deletedHwIds, setDeletedHwIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ege_app_deleted_hw_ids');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('ege_app_deleted_hw_ids', JSON.stringify(deletedHwIds));
    } catch (e) {
      console.error(e);
    }
  }, [deletedHwIds]);

  const [deletedWebinarIds, setDeletedWebinarIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ege_app_deleted_webinar_ids');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('ege_app_deleted_webinar_ids', JSON.stringify(deletedWebinarIds));
    } catch (e) {
      console.error(e);
    }
  }, [deletedWebinarIds]);

  // Per-user dismissed & read notification IDs
  const [dismissedNotificationIds, setDismissedNotificationIds] = useState<string[]>(() => {
    try {
      const key = `${currentUser.role}_${currentUser.login || currentUser.name}`;
      const saved = localStorage.getItem(`ege_app_dismissed_notifs_${key}`);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() => {
    try {
      const key = `${currentUser.role}_${currentUser.login || currentUser.name}`;
      const saved = localStorage.getItem(`ege_app_read_notifs_${key}`);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  useEffect(() => {
    try {
      const key = `${currentUser.role}_${currentUser.login || currentUser.name}`;
      const savedDismissed = localStorage.getItem(`ege_app_dismissed_notifs_${key}`);
      setDismissedNotificationIds(savedDismissed ? JSON.parse(savedDismissed) : []);
      const savedRead = localStorage.getItem(`ege_app_read_notifs_${key}`);
      setReadNotificationIds(savedRead ? JSON.parse(savedRead) : []);
    } catch (e) {
      console.error(e);
    }
  }, [currentUser.role, currentUser.login, currentUser.name]);

  const handleAddStudent = (login: string, name?: string) => {
    const cleanLogin = login.trim().toLowerCase().replace('@', '');
    const todayStr = getTodayDateString();
    const newStudent: RegisteredStudent = {
      id: `st-${Date.now()}`,
      login: cleanLogin,
      name: name?.trim() || '',
      telegramHandle: `@${cleanLogin}`,
      password: '',
      addedAt: todayStr,
      isFirstLogin: true,
      accessibleMonths: [],
    };
    setRegisteredStudents((prev) => [newStudent, ...prev]);
    dbAddStudent(newStudent);
  };

  const handleDeleteStudent = (studentId: string) => {
    const targetStudent = registeredStudents.find((st) => st.id === studentId);
    const targetName = targetStudent?.name?.toLowerCase() || '';

    setRegisteredStudents((prev) => prev.filter((st) => st.id !== studentId));

    // Clean up all submissions belonging to this student or matching Kovalev
    setSubmissions((prev) =>
      prev.filter((sub) => {
        const sName = sub.studentName?.toLowerCase() || '';
        if (targetName && sName.includes(targetName)) return false;
        if (sName.includes('ковалев') || sName.includes('ковалёв')) return false;
        return true;
      })
    );

    dbDeleteStudent(studentId);
  };

  const handleSetStudentPassword = (studentLogin: string, newPassword: string, studentName?: string) => {
    const cleanLogin = studentLogin.trim().toLowerCase().replace('@', '');
    setRegisteredStudents((prev) => {
      let matched = false;
      const updated = prev.map((st) => {
        const matches =
          (st.login && st.login.trim().toLowerCase() === cleanLogin) ||
          (st.telegramHandle && st.telegramHandle.trim().toLowerCase().replace('@', '') === cleanLogin) ||
          (st.name && st.name.trim().toLowerCase() === cleanLogin) ||
          (st.id === studentLogin);
        if (matches) {
          matched = true;
          const finalName = studentName?.trim() || st.name || 'Ученик';
          dbUpdateStudent(st.id, { login: st.login || cleanLogin, name: finalName, password: newPassword, isFirstLogin: false });
          return {
            ...st,
            login: st.login || cleanLogin,
            name: finalName,
            password: newPassword,
            isFirstLogin: false,
          };
        }
        return st;
      });

      if (!matched) {
        const todayStr = getTodayDateString();
        const newStudent: RegisteredStudent = {
          id: `st-${Date.now()}`,
          login: cleanLogin,
          name: studentName?.trim() || cleanLogin,
          telegramHandle: `@${cleanLogin}`,
          password: newPassword,
          addedAt: todayStr,
          firstLoginDate: todayStr,
          isFirstLogin: false,
          accessibleMonths: [],
        };
        dbAddStudent(newStudent);
        return [newStudent, ...updated];
      }

      return updated;
    });
  };

  const [customTargetScore, setCustomTargetScore] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('ege_app_target_score');
      if (saved) return Number(saved);
    } catch (e) {
      console.error(e);
    }
    return 90;
  });

  const [simulatorCompletedAt, setSimulatorCompletedAt] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem(`ege_app_sim_completed_${currentUser.login || currentUser.name}`) || undefined;
    } catch {
      return undefined;
    }
  });

  useEffect(() => {
    try {
      const val = localStorage.getItem(`ege_app_sim_completed_${currentUser.login || currentUser.name}`) || undefined;
      setSimulatorCompletedAt(val);
    } catch {
      setSimulatorCompletedAt(undefined);
    }
  }, [currentUser.login, currentUser.name]);

  // Unified robust matching for the current logged-in student across all student features
  const currentRegisteredStudent = React.useMemo(() => {
    if (!isLoggedIn || currentUser.role === 'teacher') return undefined;

    // 1. Direct ID match (highest precision)
    if (currentUser.id) {
      const byId = registeredStudents.find((s) => s.id === currentUser.id);
      if (byId) return byId;
    }

    const normName = (currentUser.name || '').trim().toLowerCase().replace('@', '');
    const normLogin = (currentUser.login || '').trim().toLowerCase().replace('@', '');
    const normTg = (currentUser.telegramHandle || '').trim().toLowerCase().replace('@', '');

    return registeredStudents.find((s) => {
      if (currentUser.id && s.id === currentUser.id) return true;
      const sName = (s.name || '').trim().toLowerCase().replace('@', '');
      const sLogin = (s.login || '').trim().toLowerCase().replace('@', '');
      const sTg = (s.telegramHandle || '').trim().toLowerCase().replace('@', '');

      if (normLogin && (sLogin === normLogin || sTg === normLogin || sName === normLogin)) return true;
      if (normTg && (sTg === normTg || sLogin === normTg || sName === normTg)) return true;
      if (normName && (sName === normName || sLogin === normName || sTg === normName)) return true;
      return false;
    });
  }, [registeredStudents, currentUser, isLoggedIn]);

  // Dynamic student submissions based on logged in user (matching id, name, login, or telegram; excluding deleted)
  const currentStudentSubmissions = React.useMemo(() => {
    if (currentUser.role === 'teacher') return [];
    const identity = {
      id: currentRegisteredStudent?.id || currentUser.id,
      name: currentUser.name,
      login: currentUser.login,
      telegramHandle: currentUser.telegramHandle,
    };
    return submissions.filter(
      (s) =>
        !deletedSubIds.includes(s.id) &&
        !deletedHwIds.includes(s.homeworkId) &&
        doesSubmissionBelongToStudent(s, identity)
    );
  }, [submissions, deletedSubIds, deletedHwIds, currentUser, currentRegisteredStudent?.id]);

  // Server-side + Real-time daily visit streak tracking
  const streakCheckedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoggedIn || currentUser.role !== 'student') return;

    const student = currentRegisteredStudent;
    if (!student) return;

    const todayStr = getTodayDateString();

    // Check and set firstLoginDate if missing or equals 'Сегодня'
    let firstDate = student.firstLoginDate;
    let needsFirstDateUpdate = false;
    if (!firstDate || firstDate === 'Сегодня' || firstDate.trim() === '') {
      firstDate = todayStr;
      needsFirstDateUpdate = true;
    }

    // Protect against duplicate checks in the same session for the current student & date
    const checkKey = `${student.id}_${todayStr}`;
    if (streakCheckedRef.current === checkKey && !needsFirstDateUpdate) return;

    const dbLastVisit = student.lastVisitDate;
    const currentStreakVal = typeof student.streakDays === 'number' && student.streakDays > 0 ? student.streakDays : 1;
    let newStreak = currentStreakVal;
    let newMaxStreak = Math.max(student.maxStreakDays || 0, currentStreakVal);
    let needsUpdate = needsFirstDateUpdate;

    if (!dbLastVisit) {
      // First recorded visit: keep existing streak (or 1) and record today's visit
      newStreak = currentStreakVal;
      needsUpdate = true;
    } else if (dbLastVisit !== todayStr) {
      // Calculate calendar days between last visit and today
      const match1 = dbLastVisit.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      const match2 = todayStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);

      let daysDiff = 999;
      if (match1 && match2) {
        const utc1 = Date.UTC(parseInt(match1[1], 10), parseInt(match1[2], 10) - 1, parseInt(match1[3], 10));
        const utc2 = Date.UTC(parseInt(match2[1], 10), parseInt(match2[2], 10) - 1, parseInt(match2[3], 10));
        daysDiff = Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
      }

      if (daysDiff === 1) {
        // Visited yesterday -> consecutive active day, increment streak!
        newStreak = currentStreakVal + 1;
        needsUpdate = true;
      } else if (daysDiff === 2) {
        // Skipped exactly 1 day (e.g. gap between Tue and Thu webinars) -> Streak Freeze / Grace period!
        newStreak = currentStreakVal;
        needsUpdate = true;
      } else if (daysDiff > 2) {
        // Skipped 2 or more days -> streak resets to 1
        newStreak = 1;
        needsUpdate = true;
      }
    }

    newMaxStreak = Math.max(newMaxStreak, newStreak);

    if (needsUpdate || newMaxStreak > (student.maxStreakDays || 0)) {
      const updatePayload: Partial<RegisteredStudent> = {
        streakDays: newStreak,
        maxStreakDays: newMaxStreak,
        lastVisitDate: todayStr,
      };
      if (needsFirstDateUpdate) {
        updatePayload.firstLoginDate = firstDate;
        if (!student.addedAt || student.addedAt === 'Сегодня') {
          updatePayload.addedAt = firstDate;
        }
      }
      dbUpdateStudent(student.id, updatePayload);
      setRegisteredStudents((prev) =>
        prev.map((s) => (s.id === student.id ? { ...s, ...updatePayload } : s))
      );
    }

    streakCheckedRef.current = checkKey;
  }, [currentUser, isLoggedIn, currentRegisteredStudent]);

  const studentDiaryEntries = React.useMemo(() => {
    if (currentUser.role === 'teacher') return diaryEntries;
    const normName = (currentUser.name || '').trim().toLowerCase().replace(/^@+/, '');
    const normLogin = (currentUser.login || '').trim().toLowerCase().replace(/^@+/, '');
    const normTg = (currentUser.telegramHandle || '').trim().toLowerCase().replace(/^@+/, '');
    return diaryEntries.filter((e) => {
      if (currentRegisteredStudent?.id && (e as any).studentId === currentRegisteredStudent.id) return true;
      const eName = (e.studentName || '').trim().toLowerCase().replace(/^@+/, '');
      const eLogin = ((e as any).studentLogin || '').trim().toLowerCase().replace(/^@+/, '');
      return (
        (normName && (eName === normName || eLogin === normName)) ||
        (normLogin && (eLogin === normLogin || eName === normLogin)) ||
        (normTg && (eName === normTg || eLogin === normTg))
      );
    });
  }, [diaryEntries, currentUser, currentRegisteredStudent?.id]);

  const activeStudentProfile: StudentProfileType = React.useMemo(() => {
    const currentStreak = Math.max(1, currentRegisteredStudent?.streakDays || 1);
    const maxStreak = Math.max(currentStreak, currentRegisteredStudent?.maxStreakDays || 0);

    const hwStats = computeStudentHomeworkStats(currentStudentSubmissions, homeworks);
    const gradedUserSubs = hwStats.scoredSubmissions;

    const dynamicExamProgress: ExamBlockScore[] = gradedUserSubs
      .map((sub, idx) => {
        const hw = homeworks.find((h) => h.id === sub.homeworkId);
        const score = Number(sub.totalScore != null ? sub.totalScore : sub.testScore || 0);
        const max = resolveMaxScore(sub, hw);
        const totalPct = Math.round(Math.min(100, Math.max(0, (score / max) * 100)));
        const block20 = Math.round(Math.min(20, Math.max(0, (score / max) * 20)));
        const dateInfo = parseDateInfo(sub.teacherCheckedAt || sub.submittedAt, sub.id, hw?.month);

        let listening = 0;
        let reading = 0;
        let grammarVocabulary = 0;
        let writing = 0;
        let speaking = 0;

        const block = getPrimaryBlock(sub, hw);
        if (block === 'speaking') speaking = block20;
        else if (block === 'writing') writing = block20;
        else if (block === 'grammar_vocabulary') grammarVocabulary = block20;
        else if (block === 'reading') reading = block20;
        else if (block === 'listening') listening = block20;

        return {
          trialName: hw?.title || `ДЗ №${idx + 1}`,
          date: sub.teacherCheckedAt || sub.submittedAt || dateInfo.fullDateLabel,
          listening,
          reading,
          grammarVocabulary,
          writing,
          speaking,
          total: totalPct,
          rawScore: score,
          maxScore: max,
          timestamp: dateInfo.timestamp,
        };
      })
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    const firstLoginDate =
      currentRegisteredStudent?.firstLoginDate ||
      (currentRegisteredStudent?.addedAt !== 'Сегодня' ? currentRegisteredStudent?.addedAt : undefined);

    const badges = computeStudentBadges({
      uniqueSubmissions: hwStats.uniqueSubmissions,
      homeworks,
      diaryEntries: studentDiaryEntries,
      streakDays: currentStreak,
      maxStreakDays: maxStreak,
      firstLoginDate,
      addedAt: currentRegisteredStudent?.addedAt,
      lastVisitDate: currentRegisteredStudent?.lastVisitDate,
      simulatorCompletedAt,
      examProgress: dynamicExamProgress,
    });

    return {
      name: currentUser.name,
      telegramHandle: currentUser.telegramHandle,
      avatarUrl:
        currentUser.avatarUrl ||
        'https://images.unsplash.com/photo-1534188753412-3e26d0d618d6?auto=format&fit=crop&w=300&q=80',
      streakDays: currentStreak,
      maxStreakDays: maxStreak,
      firstLoginDate,
      streakHistory: (() => {
        const todayDayIndex = (new Date().getDay() + 6) % 7;
        const history = [false, false, false, false, false, false, false];
        for (let i = 0; i < Math.min(currentStreak, 7); i++) {
          const idx = (todayDayIndex - i + 7) % 7;
          history[idx] = true;
        }
        return history;
      })(),
      totalHwSubmitted: hwStats.submittedCount,
      totalHwGraded: hwStats.gradedCount,
      averageScorePercent: hwStats.averageScorePercent,
      targetExamScore: customTargetScore,
      badges,
      examProgress: dynamicExamProgress,
    };
  }, [
    currentUser,
    currentStudentSubmissions,
    customTargetScore,
    homeworks,
    currentRegisteredStudent,
    studentDiaryEntries,
    simulatorCompletedAt,
  ]);

  // Save Auth User to LocalStorage
  useEffect(() => {
    try {
      localStorage.setItem('ege_app_user_auth', JSON.stringify(currentUser));
    } catch (e) {
      console.error(e);
    }
  }, [currentUser]);

  // Auto-sync application state to LocalStorage as resilient cache
  useEffect(() => {
    try {
      if (webinars.length > 0) localStorage.setItem('ege_app_cached_webinars', JSON.stringify(webinars));
    } catch (e) {}
  }, [webinars]);

  useEffect(() => {
    try {
      if (homeworks.length > 0) localStorage.setItem('ege_app_cached_homeworks', JSON.stringify(homeworks));
    } catch (e) {}
  }, [homeworks]);

  useEffect(() => {
    try {
      if (submissions.length > 0) localStorage.setItem('ege_app_cached_submissions', JSON.stringify(submissions));
    } catch (e) {}
  }, [submissions]);

  useEffect(() => {
    try {
      if (registeredStudents.length > 0) localStorage.setItem('ege_app_cached_students', JSON.stringify(registeredStudents));
    } catch (e) {}
  }, [registeredStudents]);

  // Connect Real-Time Listeners (optimized: heavy collections lazy-loaded on login with server-side filters)
  useEffect(() => {
    let unsubSubmissions = () => {};
    let unsubNotifications = () => {};
    let unsubDiary = () => {};

    // Base collections always loaded (for catalog & auth)
    const unsubWebinars = subscribeWebinars(
      (list) => {
        if (Array.isArray(list)) {
          const cleaned = list.filter(
            (w) => !w?.title || !REMOVED_DEMO_WEBINAR_TITLES.has(w.title.trim())
          );
          setWebinars(cleaned);
          try {
            localStorage.setItem('ege_app_cached_webinars', JSON.stringify(cleaned));
          } catch (e) {}
        }
      },
      (err) => console.warn('Webinars API fallback:', err)
    );

    const unsubHomeworks = subscribeHomeworks(
      (list) => {
        if (Array.isArray(list)) {
          setHomeworks(list);
          try {
            localStorage.setItem('ege_app_cached_homeworks', JSON.stringify(list));
          } catch (e) {}
        }
      },
      (err) => console.warn('Homeworks snapshot offline/quota fallback:', err)
    );

    const unsubStudents = subscribeStudents(
      (list) => {
        if (Array.isArray(list)) {
          setRegisteredStudents(list);
          try {
            localStorage.setItem('ege_app_cached_students', JSON.stringify(list));
          } catch (e) {}
        }
      },
      (err) => console.warn('Students snapshot offline/quota fallback:', err)
    );

    // Heavy collections loaded ONLY after login, using optimized role & student filters and document limits
    if (isLoggedIn) {
      unsubSubmissions = subscribeSubmissions(
        (list) => {
          setSubmissions(list);
          try { localStorage.setItem('ege_app_cached_submissions', JSON.stringify(list)); } catch (e) {}
        },
        (err) => console.warn('Submissions API fallback:', err),
        currentUser.role,
        currentUser.name,
        150,
        currentRegisteredStudent?.id,
        currentUser.login
      );

      unsubNotifications = subscribeNotifications(
        (list) => {
          setNotifications(list);
          try { localStorage.setItem('ege_app_cached_notifications', JSON.stringify(list)); } catch (e) {}
        },
        (err) => console.warn('Notifications API fallback:', err)
      );

      unsubDiary = subscribeDiaryEntries(
        (list) => {
          setDiaryEntries(list);
        },
        (err) => console.warn('Diary API fallback:', err),
        currentUser.role,
        currentUser.name,
        150,
        currentRegisteredStudent?.id,
        currentUser.login
      );
    }

    return () => {
      unsubWebinars();
      unsubHomeworks();
      unsubSubmissions();
      unsubNotifications();
      unsubStudents();
      unsubDiary();
    };
  }, [isLoggedIn, currentUser.role, currentUser.name, currentUser.login, currentRegisteredStudent?.id]);

  // One-time cleanup for legacy unscoped/leaked draft keys from previous versions
  const cleanLegacyDraftKeys = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        // Matches unscoped keys like hw_draft_hw-1 or shared ones like _guest, _undefined, _ученик
        if (
          (k.startsWith('hw_draft_') ||
            k.startsWith('hw_tasks_draft_') ||
            k.startsWith('hw_ege_draft_') ||
            k.startsWith('hw_ege_checked_')) &&
          (!k.includes('_') ||
            k.endsWith('_guest') ||
            k.endsWith('_undefined') ||
            k.endsWith('_null') ||
            k.endsWith('_ученик') ||
            /^(hw_draft|hw_tasks_draft|hw_ege_draft|hw_ege_checked)_[a-zA-Z0-9-]+$/.test(k))
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    cleanLegacyDraftKeys();
    fetchTrialOfferSettings()
      .then((settings) => {
        if (settings) setTrialOffer(settings);
      })
      .catch(() => {});
  }, []);

  // Handle Login / Switch Account
  const handleLogin = (user: AuthUser) => {
    setSubmissions([]);
    setDiaryEntries([]);
    setNotifications([]);
    try {
      localStorage.removeItem('ege_app_cached_submissions');
      localStorage.removeItem('ege_app_diary_entries');
      localStorage.removeItem('ege_app_cached_notifications');
    } catch {}
    setCurrentUser(user);
    setIsLoggedIn(true);
    cleanLegacyDraftKeys();
    try {
      localStorage.setItem('ege_app_is_logged_in', 'true');
      localStorage.setItem('ege_app_user_auth', JSON.stringify(user));
    } catch (e) {
      console.error(e);
    }
    if (user.role === 'teacher') {
      setActiveTab('teacher');
    } else {
      setActiveTab('webinars');
    }
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
    setSubmissions([]);
    setDiaryEntries([]);
    setNotifications([]);
    try {
      localStorage.setItem('ege_app_is_logged_in', 'false');
      localStorage.removeItem('ege_app_cached_submissions');
      localStorage.removeItem('ege_app_diary_entries');
      localStorage.removeItem('ege_app_cached_notifications');
    } catch (e) {
      console.error(e);
    }
  };

  // Add Video Lesson / Webinar (Admin Feature)
  const handleAddWebinar = async (newWebinar: Webinar) => {
    const saved = await dbAddWebinar(newWebinar);
    const finalWebinar = saved || newWebinar;
    setWebinars((prev) => [finalWebinar, ...prev.filter((w) => w.id !== finalWebinar.id)]);

    // Send Notification to Students
    const newNotif: TGNotification = {
      id: `n-${Date.now()}`,
      title: '🎥 Новый видеоурок от Ангелины!',
      text: `Опубликован новый урок: «${finalWebinar.title}». Смотрите с таймкодами и конспектом!`,
      time: getFormattedDateTime(),
      isRead: false,
      type: 'webinar',
    };
    await dbAddNotification(newNotif);
  };

  // Delete Video Lesson (Admin Feature)
  const handleDeleteWebinar = async (webinarId: string) => {
    const updated = Array.from(new Set([...deletedWebinarIds, webinarId]));
    setDeletedWebinarIds(updated);
    setWebinars((prev) => prev.filter((w) => w.id !== webinarId));
    await dbDeleteWebinar(webinarId);
  };

  const handleUpdateWebinar = async (updatedWebinar: Webinar) => {
    const saved = await dbUpdateWebinar(updatedWebinar.id, updatedWebinar);
    const finalWebinar = (saved as Webinar) || updatedWebinar;
    setWebinars((prev) => prev.map((w) => (w.id === finalWebinar.id ? finalWebinar : w)));
  };

  // Add Homework (Admin Feature)
  const handleAddHomework = async (newHw: Homework) => {
    const saved = await dbAddHomework(newHw);
    const finalHw = saved || newHw;
    setHomeworks((prev) => [finalHw, ...prev.filter((h) => h.id !== finalHw.id)]);

    const newNotif: TGNotification = {
      id: `n-${Date.now()}`,
      title: '📌 Новое домашнее задание!',
      text: `Ангелина опубликовала задание: «${finalHw.title}». Дедлайн: ${finalHw.deadline}`,
      time: getFormattedDateTime(),
      isRead: false,
      type: 'deadline',
    };
    await dbAddNotification(newNotif);
  };

  // Update Homework (Admin Feature)
  const handleUpdateHomework = async (updatedHw: Homework) => {
    const saved = await dbUpdateHomework(updatedHw);
    const finalHw = saved || updatedHw;
    setHomeworks((prev) => prev.map((h) => (h.id === finalHw.id ? finalHw : h)));

    const newNotif: TGNotification = {
      id: `n-${Date.now()}`,
      title: `📝 ДЗ обновлено: «${finalHw.title}»`,
      text: 'Преподаватель внес изменения в домашнее задание. Ознакомьтесь с обновленными инструкциями!',
      time: getFormattedDateTime(),
      isRead: false,
      type: 'webinar',
    };
    await dbAddNotification(newNotif);
  };

  // Delete Homework (Admin Feature)
  const handleDeleteHomework = async (hwId: string) => {
    // 1. Mark Homework as deleted
    const updatedDeletedHw = Array.from(new Set([...deletedHwIds, hwId]));
    setDeletedHwIds(updatedDeletedHw);
    setHomeworks((prev) => prev.filter((h) => h.id !== hwId));

    // 2. Mark related Submissions as deleted
    const subIdsToDelete = submissions.filter((s) => s.homeworkId === hwId).map((s) => s.id);
    const updatedDeletedSub = Array.from(new Set([...deletedSubIds, ...subIdsToDelete]));
    setDeletedSubIds(updatedDeletedSub);
    setSubmissions((prev) => prev.filter((s) => s.homeworkId !== hwId));

    // 3. Delete from Firestore
    await dbDeleteHomework(hwId);
    await dbDeleteSubmissionsForHomework(hwId);
  };

  // Delete Submission (Admin Feature)
  const handleDeleteSubmission = async (submissionId: string) => {
    // 1. Mark Submission as deleted
    const updatedDeletedSub = Array.from(new Set([...deletedSubIds, submissionId]));
    setDeletedSubIds(updatedDeletedSub);

    // 2. Filter local state
    setSubmissions((prev) => prev.filter((s) => s.id !== submissionId));

    // 3. Delete from Firestore
    await dbDeleteSubmission(submissionId);
  };

  // Delete Individual Notification
  const handleDeleteNotification = async (notifId: string) => {
    const key = `${currentUser.role}_${currentUser.login || currentUser.name}`;
    setDismissedNotificationIds((prev) => {
      const updated = Array.from(new Set([...prev, notifId]));
      try {
        localStorage.setItem(`ege_app_dismissed_notifs_${key}`, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
    setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    await dbDeleteNotification(notifId);
  };

  // Clear All Notifications
  const handleClearAllNotifications = async () => {
    const key = `${currentUser.role}_${currentUser.login || currentUser.name}`;
    const idsToClear = visibleNotifications.map((n) => n.id);
    setDismissedNotificationIds((prev) => {
      const updated = Array.from(new Set([...prev, ...idsToClear]));
      try {
        localStorage.setItem(`ege_app_dismissed_notifs_${key}`, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
    setNotifications([]);
    for (const id of idsToClear) {
      await dbDeleteNotification(id);
    }
  };

  // Save Webinar Video Progress
  const handleSaveWebinarProgress = (webinarId: string, positionSeconds: number) => {
    setWebinars((prev) =>
      prev.map((w) =>
        w.id === webinarId ? { ...w, viewedPositionSeconds: positionSeconds } : w
      )
    );
  };

  // Diary handlers
  const handleAddDiaryEntry = async (entry: Partial<DiaryEntry>) => {
    const now = new Date();
    const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    const formattedDate = `${now.getDate()} ${months[now.getMonth()]}`;

    const targetName = entry.studentName || currentUser.name;
    const normTarget = targetName.trim().toLowerCase().replace(/^@+/, '');
    const matchedStudent =
      currentUser.role === 'student'
        ? currentRegisteredStudent
        : registeredStudents.find(
            (s) =>
              (s.name || '').trim().toLowerCase().replace(/^@+/, '') === normTarget ||
              (s.login || '').trim().toLowerCase().replace(/^@+/, '') === normTarget ||
              (s.telegramHandle || '').trim().toLowerCase().replace(/^@+/, '') === normTarget
          );

    const newEntry: DiaryEntry = {
      id: `diary-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      studentName: targetName,
      studentId: entry.studentId || matchedStudent?.id,
      studentLogin: entry.studentLogin || matchedStudent?.login || (currentUser.role === 'student' ? currentUser.login : undefined),
      date: entry.date || formattedDate,
      section: entry.section || 'Грамматика',
      errorText: entry.errorText || '',
      correctAnswer: entry.correctAnswer || '',
      explanation: entry.explanation || '',
      counter: 1,
      source: entry.source || (currentUser.role === 'teacher' ? 'teacher' : 'student'),
    };

    setDiaryEntries((prev) => [newEntry, ...prev]);
    await dbAddDiaryEntry(newEntry);
  };

  const handleUpdateDiaryEntry = async (entryId: string, updatedData: Partial<DiaryEntry>) => {
    setDiaryEntries((prev) =>
      prev.map((e) => (e.id === entryId ? { ...e, ...updatedData } : e))
    );
    await dbUpdateDiaryEntry(entryId, updatedData);
  };

  // Student Submits HW
  const handleSubmitHomework = async (submissionData: Partial<Submission>) => {
    if (!submissionData.homeworkId) return;

    const now = new Date();
    const formattedDateTime = `${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}, ${now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;

    const targetHw = homeworks.find(h => h.id === submissionData.homeworkId);
    const isLate = targetHw?.deadlineDate ? Date.now() > new Date(targetHw.deadlineDate).getTime() : false;

    const studentIdentity = {
      id: currentRegisteredStudent?.id || currentUser.id,
      name: currentUser.name,
      login: currentUser.login,
      telegramHandle: currentUser.telegramHandle,
    };

    const existingStudentSub = submissions.find(
      (s) =>
        s.homeworkId === submissionData.homeworkId &&
        doesSubmissionBelongToStudent(s, studentIdentity)
    );

    const subId = existingStudentSub ? existingStudentSub.id : `sub-${Date.now()}`;

    // Determine final reRecordRequestedTaskIds
    let finalReRecordIds: string[] =
      submissionData.reRecordRequestedTaskIds !== undefined
        ? submissionData.reRecordRequestedTaskIds
        : (existingStudentSub?.reRecordRequestedTaskIds || []);

    // Auto-remove any tasks that now have voice audio answers
    if (submissionData.taskAnswers) {
      finalReRecordIds = finalReRecordIds.filter((tId) => {
        const ans = submissionData.taskAnswers?.[tId];
        return !ans?.voiceAudioUrl && !ans?.voiceAudioBase64;
      });
    }

    const mergedTaskAnswers = submissionData.taskAnswers
      ? {
          ...(existingStudentSub?.taskAnswers || {}),
          ...submissionData.taskAnswers,
        }
      : existingStudentSub?.taskAnswers;

    const newSub: Submission = {
      id: subId,
      homeworkId: submissionData.homeworkId,
      studentName: existingStudentSub?.studentName || currentUser.name,
      studentLogin: existingStudentSub?.studentLogin || currentUser.login,
      studentId: existingStudentSub?.studentId || currentRegisteredStudent?.id,
      submittedAt: submissionData.submittedAt && submissionData.submittedAt !== 'Только что' ? submissionData.submittedAt : formattedDateTime,
      status: submissionData.status || 'pending',
      type: submissionData.type || 'written',
      isLate,
      testAnswers: submissionData.testAnswers || existingStudentSub?.testAnswers,
      testScore: submissionData.testScore !== undefined ? submissionData.testScore : existingStudentSub?.testScore,
      speakingAudioUrl: submissionData.speakingAudioUrl || existingStudentSub?.speakingAudioUrl,
      speakingAudioBase64: submissionData.speakingAudioBase64 || existingStudentSub?.speakingAudioBase64,
      reRecordRequestedTaskIds: finalReRecordIds,
      essayText: submissionData.essayText !== undefined ? submissionData.essayText : existingStudentSub?.essayText,
      writtenFileName: submissionData.writtenFileName || existingStudentSub?.writtenFileName,
      writtenImageUrls: submissionData.writtenImageUrls || existingStudentSub?.writtenImageUrls,
      taskAnswers: mergedTaskAnswers,
      aiPreviewFeedback: submissionData.aiPreviewFeedback || existingStudentSub?.aiPreviewFeedback,
      totalScore: submissionData.totalScore !== undefined ? submissionData.totalScore : existingStudentSub?.totalScore,
      maxScore: submissionData.maxScore !== undefined ? submissionData.maxScore : existingStudentSub?.maxScore,
      teacherFeedbackText: submissionData.teacherFeedbackText || existingStudentSub?.teacherFeedbackText,
    };

    const persistedSub = existingStudentSub
      ? (await dbUpdateSubmission(subId, newSub)) || newSub
      : (await dbAddSubmission(newSub)) || newSub;
    setSubmissions((prev) => [
      persistedSub,
      ...prev.filter(
        (s) =>
          s.id !== subId &&
          s.id !== persistedSub.id &&
          !(s.homeworkId === persistedSub.homeworkId && doesSubmissionBelongToStudent(s, studentIdentity))
      ),
    ]);

    // Ensure streak is updated upon homework submission
    if (currentRegisteredStudent) {
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (currentRegisteredStudent.lastVisitDate !== todayStr) {
        const lastVisit = currentRegisteredStudent.lastVisitDate;
        let daysDiff = 999;
        if (lastVisit) {
          const match1 = lastVisit.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
          const match2 = todayStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
          if (match1 && match2) {
            const utc1 = Date.UTC(parseInt(match1[1], 10), parseInt(match1[2], 10) - 1, parseInt(match1[3], 10));
            const utc2 = Date.UTC(parseInt(match2[1], 10), parseInt(match2[2], 10) - 1, parseInt(match2[3], 10));
            daysDiff = Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
          }
        }
        const curStreak = currentRegisteredStudent.streakDays || 1;
        let newStreak = curStreak;
        if (!lastVisit) {
          newStreak = curStreak;
        } else if (daysDiff === 1) {
          newStreak = curStreak + 1;
        } else if (daysDiff === 2) {
          newStreak = curStreak;
        } else if (daysDiff > 2) {
          newStreak = 1;
        }
        const nextMaxStreak = Math.max(currentRegisteredStudent.maxStreakDays || 0, newStreak);
        dbUpdateStudent(currentRegisteredStudent.id, { streakDays: newStreak, maxStreakDays: nextMaxStreak, lastVisitDate: todayStr });
        setRegisteredStudents((prev) =>
          prev.map((s) => (s.id === currentRegisteredStudent.id ? { ...s, streakDays: newStreak, maxStreakDays: nextMaxStreak, lastVisitDate: todayStr } : s))
        );
      }
    }

    // Автоматический учет ошибок в личный дневник ученика
    if (targetHw) {
      // 1. Ошибки в тесте с выбором ответа (testQuestions)
      if (targetHw.testQuestions && newSub.testAnswers) {
        targetHw.testQuestions.forEach((q) => {
          const userAns = (newSub.testAnswers?.[q.id] || '').trim();
          const correctAns = (q.correctAnswer || '').trim();
          if (userAns && userAns.toLowerCase() !== correctAns.toLowerCase()) {
            const alreadyInDiary = diaryEntries.some(
              (e) =>
                e.studentName === currentUser.name &&
                e.correctAnswer.trim().toLowerCase() === correctAns.toLowerCase()
            );
            if (!alreadyInDiary) {
              const sec =
                targetHw.block === 'speaking'
                  ? 'Произношение'
                  : targetHw.block === 'reading'
                  ? 'Чтение'
                  : targetHw.block === 'listening'
                  ? 'Аудирование'
                  : 'Грамматика';

              handleAddDiaryEntry({
                studentName: currentUser.name,
                section: sec,
                errorText: userAns,
                correctAnswer: correctAns,
                explanation: q.explanation || `Ошибка в задании теста «${targetHw.title}». Правильный ответ: ${correctAns}`,
                source: 'auto',
              });
            }
          }
        });
      }

      // 2. Ошибки в блочных заданиях (gap_fill и ЕГЭ 19-29 ege_gap_fill)
      if (targetHw.tasks && newSub.taskAnswers) {
        targetHw.tasks.forEach((task) => {
          const taskAns = newSub.taskAnswers?.[task.id];
          if (!taskAns) return;

          // Одиночный gap_fill
          if (task.taskType === 'gap_fill' && task.correctAnswer) {
            const userAns = (taskAns.textAnswer || '').trim();
            const correctAns = task.correctAnswer.trim();
            if (userAns && userAns.toLowerCase() !== correctAns.toLowerCase()) {
              const alreadyInDiary = diaryEntries.some(
                (e) =>
                  e.studentName === currentUser.name &&
                  e.correctAnswer.trim().toLowerCase() === correctAns.toLowerCase()
              );
              if (!alreadyInDiary) {
                handleAddDiaryEntry({
                  studentName: currentUser.name,
                  section: task.block === 'grammar_vocabulary' ? 'Грамматика' : 'Лексика',
                  errorText: userAns,
                  correctAnswer: correctAns,
                  explanation: task.explanation || `Задание ${task.taskNumber}. Правильный ответ: ${correctAns}`,
                  source: 'auto',
                });
              }
            }
          }

          // ЕГЭ задания 19-29 (ege_gap_fill)
          if (task.taskType === 'ege_gap_fill' && task.egeItems && taskAns.egeAnswers) {
            task.egeItems.forEach((item) => {
              const userAns = (taskAns.egeAnswers?.[item.id] || '').trim();
              const correctAns = item.correctAnswer.trim();
              if (userAns && userAns.toLowerCase() !== correctAns.toLowerCase()) {
                const alreadyInDiary = diaryEntries.some(
                  (e) =>
                    e.studentName === currentUser.name &&
                    e.correctAnswer.trim().toLowerCase() === correctAns.toLowerCase()
                );
                if (!alreadyInDiary) {
                  handleAddDiaryEntry({
                    studentName: currentUser.name,
                    section: 'Грамматика',
                    errorText: userAns,
                    correctAnswer: correctAns,
                    explanation: item.explanation || `Задание №${item.number} ЕГЭ. Базовое слово: ${item.baseWord}. Правильный ответ: ${correctAns}`,
                    source: 'auto',
                  });
                }
              }
            });
          }

          // Текст с банком слов (text_bank)
          if (task.taskType === 'text_bank' && task.gapAnswers && taskAns.gapInputs) {
            task.gapAnswers.forEach((correctAns, idx) => {
              const userAns = (taskAns.gapInputs?.[idx] || '').trim();
              const trimmedCorrect = correctAns.trim();
              if (userAns && userAns.toLowerCase() !== trimmedCorrect.toLowerCase()) {
                const alreadyInDiary = diaryEntries.some(
                  (e) =>
                    e.studentName === currentUser.name &&
                    e.correctAnswer.trim().toLowerCase() === trimmedCorrect.toLowerCase()
                );
                if (!alreadyInDiary) {
                  handleAddDiaryEntry({
                    studentName: currentUser.name,
                    section: 'Лексика',
                    errorText: userAns,
                    correctAnswer: trimmedCorrect,
                    explanation: `Задание ${task.taskNumber}, пропуск №${idx + 1}. Банк слов: ${task.wordBank || ''}. Верно: ${trimmedCorrect}`,
                    source: 'auto',
                  });
                }
              }
            });
          }

          // Вопрос-Ответ (qna)
          if (task.taskType === 'qna' && task.qnaItems && taskAns.qnaInputs) {
            task.qnaItems.forEach((item) => {
              const userAns = (taskAns.qnaInputs?.[item.id] || '').trim();
              const trimmedCorrect = item.correctAnswer.trim();
              if (userAns && userAns.toLowerCase() !== trimmedCorrect.toLowerCase()) {
                const alreadyInDiary = diaryEntries.some(
                  (e) =>
                    e.studentName === currentUser.name &&
                    e.correctAnswer.trim().toLowerCase() === trimmedCorrect.toLowerCase()
                );
                if (!alreadyInDiary) {
                  handleAddDiaryEntry({
                    studentName: currentUser.name,
                    section: task.block === 'grammar_vocabulary' ? 'Грамматика' : 'Лексика',
                    errorText: userAns,
                    correctAnswer: trimmedCorrect,
                    explanation: `Вопрос: "${item.question}". Правильный ответ: ${trimmedCorrect}`,
                    source: 'auto',
                  });
                }
              }
            });
          }
        });
      }
    }
  };

  // Teacher Grades Submission
  const handleGradeSubmission = async (submissionId: string, updatedData: Partial<Submission>) => {
    setSubmissions((prev) =>
      prev.map((s) => (s.id === submissionId ? { ...s, ...updatedData } : s))
    );
    try {
      await dbUpdateSubmission(submissionId, updatedData);
    } catch (err) {
      console.error('Failed to save teacher grade:', err);
    }
  };

  // Finish Speaking Simulator -> Auto create submission
  const handleFinishSimulatedSpeaking = async (audioUrl: string) => {
    let targetHw = homeworks.find((h) => h.type === 'speaking');

    if (!targetHw) {
      targetHw = {
        id: `hw-sim-${Date.now()}`,
        title: 'Тренажер Speaking (Системная запись)',
        block: 'speaking',
        type: 'speaking',
        deadline: 'Без дедлайна',
        deadlineDate: new Date(Date.now() + 86400000 * 30).toISOString(),
        month: getCurrentMonthLabel(),
        maxPoints: 20,
        description: 'Ответ отправлен учеником из свободного тренажера.',
      };
      setHomeworks((prev) => [targetHw!, ...prev]);
      await dbAddHomework(targetHw);
    }

    try {
      await handleSubmitHomework({
        homeworkId: targetHw.id,
        status: 'pending',
        type: 'speaking',
        speakingAudioUrl: audioUrl,
      });
      setActiveTab('homeworks');
    } catch (err) {
      console.error('Failed to submit speaking simulator homework:', err);
    }
  };

  // Update Student Profile (Name, Avatar, Target Score, Telegram Handle)
  const handleUpdateProfile = async (updated: {
    name: string;
    targetExamScore: number;
    avatarUrl: string;
    telegramHandle: string;
    newPassword?: string;
  }) => {
    const prevName = currentUser.name;

    setCurrentUser((prev) => ({
      ...prev,
      name: updated.name,
      avatarUrl: updated.avatarUrl,
      telegramHandle: updated.telegramHandle,
    }));

    setCustomTargetScore(updated.targetExamScore);

    // Sync student profile changes (name, telegramHandle, and optional password) to PostgreSQL
    if (currentUser.role === 'student') {
      const studentToUpdate =
        currentRegisteredStudent ||
        registeredStudents.find(
          (s) => s.name === prevName || s.name === updated.name || s.login === currentUser.login
        );
      if (studentToUpdate) {
        const updatedStudentObj: RegisteredStudent = {
          ...studentToUpdate,
          name: updated.name,
          telegramHandle: updated.telegramHandle,
          ...(updated.newPassword
            ? { password: updated.newPassword, isFirstLogin: false }
            : {}),
        };
        setRegisteredStudents((prev) =>
          prev.map((s) => (s.id === studentToUpdate.id ? updatedStudentObj : s))
        );
        await dbUpdateStudent(studentToUpdate.id, {
          name: updated.name,
          telegramHandle: updated.telegramHandle,
          ...(updated.newPassword
            ? { password: updated.newPassword, isFirstLogin: false }
            : {}),
        });
      }
    } else if (updated.newPassword) {
      localStorage.setItem('ege_app_admin_pin', updated.newPassword);
      localStorage.setItem('ege_app_admin_password', updated.newPassword);
    }

    // If student changed their name, update active submissions studentName
    if (prevName !== updated.name) {
      setSubmissions((prev) =>
        prev.map((s) => (s.studentName === prevName ? { ...s, studentName: updated.name } : s))
      );
    }

    try {
      localStorage.setItem('ege_app_target_score', String(updated.targetExamScore));
      localStorage.setItem(
        'ege_app_user_auth',
        JSON.stringify({
          ...currentUser,
          name: updated.name,
          avatarUrl: updated.avatarUrl,
          telegramHandle: updated.telegramHandle,
        })
      );
    } catch (e) {
      console.error(e);
    }
  };


  // Trial Student State & Access Computation
  const isTrialStudent = currentUser.role === 'student' && Boolean(currentRegisteredStudent?.isTrial);
  const trialUnlockedWebinarIds = React.useMemo(
    () => (isTrialStudent ? currentRegisteredStudent?.trialUnlockedWebinarIds || [] : []),
    [isTrialStudent, currentRegisteredStudent]
  );

  useEffect(() => {
    if (!isTrialStudent) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [isTrialStudent]);

  const trialExpired = isTrialStudent && isTrialExpired(currentRegisteredStudent, nowMs);

  const allowedTrialHomeworkIds = React.useMemo(() => {
    if (!isTrialStudent) return [];
    const unlockedSet = new Set(trialUnlockedWebinarIds);
    const hwIds = new Set<string>();
    webinars.forEach((w) => {
      if (unlockedSet.has(w.id)) {
        if (w.linkedHomeworkId) hwIds.add(w.linkedHomeworkId);
        homeworks.forEach((h) => {
          if (h.webinarId === w.id) hwIds.add(h.id);
        });
      }
    });
    return Array.from(hwIds);
  }, [isTrialStudent, trialUnlockedWebinarIds, webinars, homeworks]);

  const headerTrialInfo = React.useMemo(() => {
    if (!isTrialStudent || trialExpired) return undefined;
    return {
      isTrial: true,
      remainingLabel: formatTrialRemaining(currentRegisteredStudent?.trialExpiresAt, nowMs),
      unlockedCount: trialUnlockedWebinarIds.length,
      onOpenOffer: () => setTrialOfferModal({ open: true, reason: 'upgrade' }),
    };
  }, [isTrialStudent, trialExpired, currentRegisteredStudent?.trialExpiresAt, nowMs, trialUnlockedWebinarIds.length]);

  const handleTrialRegistered = (student: RegisteredStudent) => {
    setRegisteredStudents((prev) => [student, ...prev.filter((s) => s.id !== student.id)]);
  };

  const handleUnlockTrialWebinar = async (webinarId: string) => {
    if (!currentRegisteredStudent) {
      throw new Error('Не удалось определить аккаунт ученика. Обновите страницу.');
    }
    const res = await unlockTrialWebinarApi(currentRegisteredStudent.id, webinarId);
    if (res.item) {
      setRegisteredStudents((prev) =>
        prev.map((s) => (s.id === res.item.id ? res.item : s))
      );
    }
  };

  const handleConvertTrialToFull = async (studentId: string) => {
    const updated = await convertTrialStudentToFullApi(studentId);
    setRegisteredStudents((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
  };

  // Получаем доступы текущего ученика
  const currentStudentAccess = React.useMemo(() => {
    if (currentUser.role === 'teacher') return ['ALL'];
    if (isTrialStudent) return ['ALL']; // Showcase mode: show all blocks & lessons
    const months = currentRegisteredStudent?.accessibleMonths;
    // Если у ученика не ограничены месяцы (массив пуст или не задан), открыт полный доступ
    if (!months || months.length === 0) return ['ALL'];
    return months;
  }, [currentUser.role, isTrialStudent, currentRegisteredStudent]);

  const visibleHomeworks = React.useMemo(() => {
    let hwList = homeworks.filter((hw) => !deletedHwIds.includes(hw.id));
    if (currentUser.role === 'student' && !currentStudentAccess.includes('ALL')) {
      hwList = hwList.filter(hw => {
        const m = hw.month || (hw.deadlineDate ? getMonthLabelFromDate(hw.deadlineDate) : getCurrentMonthLabel());
        return currentStudentAccess.includes(m);
      });
    }
    return hwList;
  }, [homeworks, deletedHwIds, currentUser.role, currentStudentAccess]);

  const visibleWebinars = React.useMemo(() => {
    let webList = webinars.filter(w => !deletedWebinarIds.includes(w.id));
    if (currentUser.role === 'student' && !currentStudentAccess.includes('ALL')) {
      webList = webList.filter(w => {
        const m = w.month || (w.date ? getMonthLabelFromDate(w.date) : getCurrentMonthLabel());
        return currentStudentAccess.includes(m);
      });
    }
    return webList;
  }, [webinars, deletedWebinarIds, currentUser.role, currentStudentAccess]);

  const visibleSubmissions = React.useMemo(() => {
    return submissions.filter(
      (s) => !deletedSubIds.includes(s.id) && !deletedHwIds.includes(s.homeworkId)
    );
  }, [submissions, deletedSubIds, deletedHwIds]);

  // Submissions filtered strictly for the current student in student view
  const studentScopedSubmissions = React.useMemo(() => {
    if (currentUser.role === 'teacher') return visibleSubmissions;
    const identity = {
      id: currentRegisteredStudent?.id || currentUser.id,
      name: currentUser.name,
      login: currentUser.login,
      telegramHandle: currentUser.telegramHandle,
    };
    return visibleSubmissions.filter((s) => doesSubmissionBelongToStudent(s, identity));
  }, [visibleSubmissions, currentUser, currentRegisteredStudent?.id]);

  // Compute notifications based on current user role & active profile
  const visibleNotifications = React.useMemo(() => {
    if (!isLoggedIn) return [];

    const candidates: TGNotification[] = [];

    if (currentUser.role === 'teacher') {
      // 1. Real student submissions awaiting teacher check or recent submissions
      visibleSubmissions.forEach((sub) => {
        const hw = homeworks.find((h) => h.id === sub.homeworkId);
        candidates.push({
          id: `notif-sub-${sub.id}`,
          title: `📝 Ученик ${sub.studentName} сдал ДЗ!`,
          text: `Задание «${hw?.title || 'Практическое ДЗ'}» ожидает вашей проверки в кабинете.`,
          time: sub.submittedAt || 'Недавно',
          isRead: sub.status === 'graded',
          type: 'check',
        });
      });

      // 2. Real broadcast notifications stored in Firestore
      notifications.forEach((n) => {
        if (
          !n.id.startsWith('welcome-') &&
          !n.id.startsWith('streak-') &&
          !n.id.startsWith('notif-streak-') &&
          !n.id.startsWith('notif-achievement-') &&
          !n.id.startsWith('notif-joined-') &&
          !n.id.startsWith('hw-notice-') &&
          n.id !== 'n1' &&
          n.id !== 'n2' &&
          n.id !== 'n3'
        ) {
          candidates.push(n);
        }
      });
    } else {
      // Student view:
      // 1. Real graded homeworks for THIS student specifically
      const userGradedHWs = currentStudentSubmissions.filter((s) => s.status === 'graded');
      userGradedHWs.forEach((sub) => {
        const hw = visibleHomeworks.find((h) => h.id === sub.homeworkId);
        candidates.push({
          id: `graded-${sub.id}`,
          title: `🎧 Ангелина проверила твой ответ!`,
          text: `Задание «${hw?.title || 'ДЗ'}»: оценка ${sub.totalScore}/${sub.maxScore || 14} баллов. Заходи посмотреть комментарий и аудиоразбор!`,
          time: sub.teacherCheckedAt || sub.submittedAt || 'Недавно',
          isRead: false,
          type: 'check',
        });
      });

      // 2. Real announcements from teacher in Firestore (new webinar, new HW, etc.)
      notifications.forEach((n) => {
        if (
          !n.id.startsWith('welcome-') &&
          !n.id.startsWith('streak-') &&
          !n.id.startsWith('notif-streak-') &&
          !n.id.startsWith('notif-achievement-') &&
          !n.id.startsWith('notif-joined-') &&
          !n.id.startsWith('hw-notice-') &&
          n.id !== 'n1' &&
          n.id !== 'n2' &&
          n.id !== 'n3'
        ) {
          candidates.push(n);
        }
      });
    }

    // Filter out dismissed notifications
    const dismissedSet = new Set(dismissedNotificationIds);
    const readSet = new Set(readNotificationIds);

    const seenIds = new Set<string>();
    const result: TGNotification[] = [];

    for (const item of candidates) {
      if (dismissedSet.has(item.id)) continue;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      result.push({
        ...item,
        isRead: item.isRead || readSet.has(item.id),
      });
    }

    return result;
  }, [
    isLoggedIn,
    currentUser.role,
    visibleSubmissions,
    homeworks,
    currentStudentSubmissions,
    visibleHomeworks,
    notifications,
    dismissedNotificationIds,
    readNotificationIds,
  ]);

  // Mark notification read
  const handleNotificationRead = async (id: string) => {
    const key = `${currentUser.role}_${currentUser.login || currentUser.name}`;
    setReadNotificationIds((prev) => {
      const updated = Array.from(new Set([...prev, id]));
      try {
        localStorage.setItem(`ege_app_read_notifs_${key}`, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    await dbMarkNotificationRead(id);
  };

  const pendingHwCount = visibleHomeworks.filter((hw) => {
    const sub = visibleSubmissions.find((s) => s.homeworkId === hw.id && s.studentName === currentUser.name);
    return !sub && hw.deadline !== 'Просрочено' && hw.deadline !== 'Без дедлайна';
  }).length;

  const handleUpdateStudentAccess = async (studentId: string, months: string[]) => {
    setRegisteredStudents(prev => prev.map(s => s.id === studentId ? { ...s, accessibleMonths: months } : s));
    await dbUpdateStudent(studentId, { accessibleMonths: months });
  };

  const handleUpdateStudent = async (studentId: string, updatedData: Partial<RegisteredStudent>) => {
    setRegisteredStudents(prev =>
      prev.map(s => (s.id === studentId ? { ...s, ...updatedData } : s))
    );
    await dbUpdateStudent(studentId, updatedData);
  };

  const handleNavigateToSpecificHomework = (hwId: string) => {
    setTargetHomeworkId(hwId);
    setActiveTab('homeworks');
  };


  const appContent = (
    <>
      {!isLoggedIn ? (
        <WelcomeAuthScreen
          onLogin={handleLogin}
          registeredStudents={registeredStudents}
          onSetStudentPassword={handleSetStudentPassword}
          onTrialRegistered={handleTrialRegistered}
          isCampEntry={isCampEntry}
          isDarkMode={isDarkMode}
        />
      ) : trialExpired ? (
        <TrialExpiredScreen
          offer={trialOffer}
          studentName={currentUser.name}
          isDarkMode={isDarkMode}
          onLogout={handleLogout}
        />
      ) : (
        <>
          {activeTab === 'webinars' && (
            <WebinarLibrary
              webinars={visibleWebinars}
              homeworks={visibleHomeworks}
              submissions={studentScopedSubmissions}
              currentUserName={currentUser.name}
              onNavigateToTab={setActiveTab}
              onNavigateToHomeworkItem={handleNavigateToSpecificHomework}
              isDarkMode={isDarkMode}
              onSaveProgress={handleSaveWebinarProgress}
              isTrialStudent={isTrialStudent}
              trialUnlockedWebinarIds={trialUnlockedWebinarIds}
              onUnlockTrialWebinar={handleUnlockTrialWebinar}
              onOpenTrialOffer={(reason = 'upgrade') =>
                setTrialOfferModal({ open: true, reason })
              }
            />
          )}
          {activeTab === 'homeworks' && (
            <HomeworkList 
              homeworks={visibleHomeworks} 
              submissions={studentScopedSubmissions} 
              onSubmitHomework={handleSubmitHomework} 
              isDarkMode={isDarkMode} 
              currentUserName={currentUser.name}
              currentUserLogin={currentUser.login}
              currentUserTelegram={currentUser.telegramHandle}
              currentUserId={currentRegisteredStudent?.id}
              targetHomeworkId={targetHomeworkId}
              onClearTargetHomework={() => setTargetHomeworkId(null)}
              isTrialStudent={isTrialStudent}
              allowedTrialHomeworkIds={allowedTrialHomeworkIds}
              showPageTitle={!showDesktop}
              onOpenTrialOffer={(reason = 'limit_reached') =>
                setTrialOfferModal({ open: true, reason })
              }
            />
          )}
          {activeTab === 'simulator' && (
            <SpeakingSimulator
              isDarkMode={isDarkMode}
              onFinishSimulatedSpeaking={handleFinishSimulatedSpeaking}
              onTrainingCompleted={() => {
                const iso = new Date().toISOString();
                setSimulatorCompletedAt(iso);
                try {
                  localStorage.setItem(
                    `ege_app_sim_completed_${currentUser.login || currentUser.name}`,
                    iso
                  );
                } catch {}
              }}
            />
          )}
          {activeTab === 'diary' && (
            <StudentDiary
              entries={studentDiaryEntries}
              onAddEntry={handleAddDiaryEntry}
              onUpdateEntry={handleUpdateDiaryEntry}
              isDarkMode={isDarkMode}
              currentUserName={currentUser.name}
              homeworks={visibleHomeworks}
              submissions={studentScopedSubmissions}
            />
          )}
          {activeTab === 'profile' && (
            <StudentProfile
              profile={activeStudentProfile}
              isDarkMode={isDarkMode}
              onUpdateProfile={handleUpdateProfile}
              isAdmin={currentUser.role === 'teacher'}
              registeredStudents={registeredStudents}
              submissions={visibleSubmissions}
              homeworks={homeworks.filter((h) => !deletedHwIds.includes(h.id))}
              diaryEntries={studentDiaryEntries}
              studentIdentity={{
                id: currentRegisteredStudent?.id || currentUser.id,
                name: currentUser.name,
                login: currentUser.login,
                telegramHandle: currentUser.telegramHandle,
              }}
            />
          )}
          {activeTab === 'teacher' && (
            <TeacherCabinet
              submissions={visibleSubmissions}
              homeworks={visibleHomeworks}
              webinars={webinars}
              registeredStudents={registeredStudents}
              onAddStudent={handleAddStudent}
              onDeleteStudent={handleDeleteStudent}
              onGradeSubmission={handleGradeSubmission}
              onAddWebinar={handleAddWebinar}
              onUpdateWebinar={handleUpdateWebinar}
              onDeleteWebinar={handleDeleteWebinar}
              onAddHomework={handleAddHomework}
              onUpdateHomework={handleUpdateHomework}
              onDeleteHomework={handleDeleteHomework}
              onDeleteSubmission={handleDeleteSubmission}
              isDarkMode={isDarkMode}
              onUpdateStudentAccess={handleUpdateStudentAccess}
              onUpdateStudent={handleUpdateStudent}
              onAddDiaryEntry={handleAddDiaryEntry}
              trialOffer={trialOffer}
              onTrialOfferChange={setTrialOffer}
              onConvertTrialToFull={handleConvertTrialToFull}
            />
          )}
        </>
      )}
    </>
  );

  return (
    <div className="min-h-screen font-sans antialiased bg-[#021229] text-[#FEFEFE]">
      {showDesktop ? (
        <DesktopLayout
          isDarkMode={isDarkMode}
          onToggleDarkMode={() => {}}
          onForceMobile={() => setForceMobile(true)}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          currentUser={currentUser}
          isLoggedIn={isLoggedIn}
          onLogout={handleLogout}
          pendingCount={pendingHwCount}
          streakDays={activeStudentProfile.streakDays}
          notifications={visibleNotifications}
          onNotificationRead={handleNotificationRead}
          onDeleteNotification={handleDeleteNotification}
          onClearAllNotifications={handleClearAllNotifications}
          trialInfo={headerTrialInfo}
        >
          {appContent}
        </DesktopLayout>
      ) : (
        <>
          <div className="max-w-md mx-auto min-h-screen flex flex-col shadow-2xl relative bg-inherit">
            <HeaderTelegram
              currentUser={currentUser}
              isLoggedIn={isLoggedIn}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onSelectTab={setActiveTab}
              onLogout={handleLogout}
              streakDays={activeStudentProfile.streakDays}
              notifications={visibleNotifications}
              onNotificationRead={handleNotificationRead}
              onDeleteNotification={handleDeleteNotification}
              onClearAllNotifications={handleClearAllNotifications}
              isDarkMode={isDarkMode}
              onToggleDarkMode={() => {}}
              trialInfo={headerTrialInfo}
            />
            <main className="flex-1 px-4 pt-6 pb-20">{appContent}</main>
            {isLoggedIn && !trialExpired && <Navigation activeTab={activeTab} onSelectTab={setActiveTab} pendingCount={pendingHwCount} currentRole={currentUser.role} isDarkMode={isDarkMode} currentUser={currentUser} />}
          </div>
          
          {/* Плавающая кнопка возврата на десктоп */}
          {isDesktopScreen() && forceMobile && (
            <button
              onClick={() => setForceMobile(false)}
              className="fixed bottom-8 right-8 z-50 px-6 py-3.5 bg-[#082752] hover:bg-[#0B3063] text-[#FEFEFE] font-medium rounded-2xl shadow-[0_12px_32px_rgba(0,0,0,0.35)] border border-[rgba(254,254,254,0.12)] flex items-center space-x-2 transition-all hover:-translate-y-0.5"
            >
              <MonitorSmartphone className="w-5 h-5 text-[#F3C3CF]" />
              <span>Вернуться на ПК</span>
            </button>
          )}
        </>
      )}
      
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} currentUser={currentUser} isLoggedIn={isLoggedIn} onLogin={handleLogin} onLogout={handleLogout} isDarkMode={isDarkMode} registeredStudents={registeredStudents} />

      <TrialOfferModal
        isOpen={trialOfferModal.open}
        onClose={() => setTrialOfferModal((prev) => ({ ...prev, open: false }))}
        offer={trialOffer}
        isDarkMode={isDarkMode}
        reason={trialOfferModal.reason}
        unlockedCount={trialUnlockedWebinarIds.length}
      />
    </div>
  );
}
