import React, { useState, useRef, useEffect } from 'react';
import { Submission, Homework, Webinar, FipiCriteriaScores, BlockCategory, MaterialFile, Timecode, RegisteredStudent, DiaryEntry, EgeGapFillItem, TrialOfferSettings, TrialOfferFeature } from '../types';
import { getCurrentMonthLabel, getFormattedDateTime, formatRussianDate, getTodayDateString } from '../lib/dateUtils';
import {
  dbUpdateStudent,
  triggerFirebaseMigration,
  fetchDbStatus,
  DbStatusResponse,
  MigrationReport,
  saveTrialOfferSettingsApi,
  convertTrialStudentToFullApi,
} from '../lib/api';
import { DEFAULT_TRIAL_OFFER_FALLBACK, DEFAULT_TRIAL_OFFER_FEATURES, formatTrialRemaining, isTrialExpired } from './TrialOfferModal';
import { CampAnalyticsPanel } from './CampAnalyticsPanel';
import { uploadFileToServer, uploadBase64ToServer, uploadBlobWithBase64, uploadImageToServer } from '../lib/fileUpload';
import { TaskVoiceAudioPlayer } from './TaskVoiceAudioPlayer';
import {
  GraduationCap,
  Mic,
  Square,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  CheckCircle,
  FileText,
  Clock,
  Volume2,
  Award,
  Sliders,
  X,
  Plus,
  Video,
  UploadCloud,
  ListVideo,
  PlusCircle,
  Trash2,
  BookOpen,
  Users,
  BarChart3,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Flame,
  KeyRound,
  Lock,
  UserPlus,
  ShieldAlert,
  Paperclip,
  Image as ImageIcon,
  Download,
  Search,
  Edit2,
  BookPlus,
  Copy,
  Link2,
} from 'lucide-react';

interface TeacherCabinetProps {
  submissions: Submission[];
  homeworks: Homework[];
  webinars: Webinar[];
  registeredStudents?: RegisteredStudent[];
  onAddStudent?: (name: string, telegramHandle: string) => void;
  onDeleteStudent?: (studentId: string) => void;
  onGradeSubmission: (submissionId: string, updatedData: Partial<Submission>) => void;
  onAddWebinar: (newWebinar: Webinar) => void;
  onUpdateWebinar?: (webinar: Webinar) => void;
  onDeleteWebinar?: (webinarId: string) => void;
  onAddHomework?: (newHw: Homework) => void;
  onUpdateHomework?: (updatedHw: Homework) => void;
  onDeleteHomework?: (hwId: string) => void;
  onDeleteSubmission?: (submissionId: string) => void;
  onUpdateStudentAccess?: (studentId: string, months: string[]) => void;
  onUpdateStudent?: (studentId: string, updatedData: Partial<RegisteredStudent>) => void;
  onAddDiaryEntry?: (entry: Partial<DiaryEntry>) => void;
  trialOffer?: TrialOfferSettings;
  onTrialOfferChange?: (offer: TrialOfferSettings) => void;
  onConvertTrialToFull?: (studentId: string) => Promise<void>;
  isDarkMode: boolean;
}

type AdminTab = 'upload_video' | 'review_hw' | 'archive_graded' | 'create_hw' | 'analytics' | 'camp_settings' | 'settings';

export const TeacherCabinet: React.FC<TeacherCabinetProps> = ({
  submissions,
  homeworks,
  webinars,
  registeredStudents = [],
  onAddStudent,
  onDeleteStudent,
  onGradeSubmission,
  onAddWebinar,
  onUpdateWebinar,
  onDeleteWebinar,
  onAddHomework,
  onUpdateHomework,
  onDeleteHomework,
  onDeleteSubmission,
  onUpdateStudentAccess,
  onUpdateStudent,
  onAddDiaryEntry,
  trialOffer,
  onTrialOfferChange,
  onConvertTrialToFull,
  isDarkMode,
}) => {
  const [adminTab, setAdminTab] = useState<AdminTab>('upload_video');
  const [accessModalStudent, setAccessModalStudent] = useState<RegisteredStudent | null>(null);
  const [selectedAccessMonths, setSelectedAccessMonths] = useState<string[]>([]);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editStudentLoginVal, setEditStudentLoginVal] = useState('');
  const [editStudentNameVal, setEditStudentNameVal] = useState('');
  const [editStudentStreakVal, setEditStudentStreakVal] = useState<number>(1);
  const [studentTypeFilter, setStudentTypeFilter] = useState<'all' | 'regular' | 'trial'>('all');
  const [convertingStudentId, setConvertingStudentId] = useState<string | null>(null);

  // Teacher Diary Error Modal State
  const [diaryModalStudent, setDiaryModalStudent] = useState<RegisteredStudent | null>(null);
  const [diarySection, setDiarySection] = useState('Грамматика');
  const [diaryTaskPrompt, setDiaryTaskPrompt] = useState('');
  const [diaryErrorText, setDiaryErrorText] = useState('');
  const [diaryCorrectAnswer, setDiaryCorrectAnswer] = useState('');
  const [diaryExplanation, setDiaryExplanation] = useState('');
  const [diarySuccessToast, setDiarySuccessToast] = useState<string | null>(null);

  const handleTeacherAddDiary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!diaryModalStudent || !diaryErrorText.trim() || !diaryCorrectAnswer.trim()) return;

    if (onAddDiaryEntry) {
      onAddDiaryEntry({
        studentName: diaryModalStudent.name,
        section: diarySection,
        taskPrompt: diaryTaskPrompt.trim() || undefined,
        errorText: diaryErrorText.trim(),
        correctAnswer: diaryCorrectAnswer.trim(),
        explanation: diaryExplanation.trim(),
        counter: 1,
        source: 'teacher',
      });
    }

    setDiarySuccessToast(`Ошибка сохранена в дневник ученика ${diaryModalStudent.name}!`);
    setTimeout(() => {
      setDiarySuccessToast(null);
      setDiaryModalStudent(null);
      setDiaryTaskPrompt('');
      setDiaryErrorText('');
      setDiaryCorrectAnswer('');
      setDiaryExplanation('');
    }, 1500);
  };

  const ALL_COURSE_MONTHS = [
    'Январь 2026', 'Февраль 2026', 'Март 2026', 'Апрель 2026', 
    'Май 2026', 'Июнь 2026', 'Июль 2026', 'Август 2026', 
    'Сентябрь 2026', 'Октябрь 2026', 'Ноябрь 2026', 'Декабрь 2026'
  ];

  // State for Archive of Graded HWs ("База проверенных ДЗ")
  const [archiveSelectedStudent, setArchiveSelectedStudent] = useState<string>('all');
  const [archiveSelectedMonth, setArchiveSelectedMonth] = useState<string>('all');
  const [archiveSelectedBlock, setArchiveSelectedBlock] = useState<string>('all');
  const [archiveSearchQuery, setArchiveSearchQuery] = useState<string>('');

  // SOFT DELETION & 5s UNDO TIMER STATE
  const [softDeletedStudentIds, setSoftDeletedStudentIds] = useState<string[]>([]);
  const [softDeletedWebinarIds, setSoftDeletedWebinarIds] = useState<string[]>([]);
  const [softDeletedHwIds, setSoftDeletedHwIds] = useState<string[]>([]);
  const [softDeletedSubmissionIds, setSoftDeletedSubmissionIds] = useState<string[]>([]);

  // Active items excluding soft-deleted
  const activeRegisteredStudents = React.useMemo(() => {
    return registeredStudents.filter((st) => !softDeletedStudentIds.includes(st.id));
  }, [registeredStudents, softDeletedStudentIds]);

  const activeWebinars = React.useMemo(() => {
    return [...webinars]
      .filter((web) => !softDeletedWebinarIds.includes(web.id))
      .reverse();
  }, [webinars, softDeletedWebinarIds]);

  const activeHomeworks = React.useMemo(() => {
    return [...homeworks]
      .filter((hw) => !softDeletedHwIds.includes(hw.id))
      .reverse();
  }, [homeworks, softDeletedHwIds]);

  const activeSubmissions = React.useMemo(() => {
    return submissions.filter(
      (sub) => !softDeletedSubmissionIds.includes(sub.id) && !softDeletedHwIds.includes(sub.homeworkId)
    );
  }, [submissions, softDeletedSubmissionIds, softDeletedHwIds]);

  // Dynamic list of student names for archive filters (all registered students + any in submissions)
  const archiveStudentOptions = React.useMemo(() => {
    const set = new Set<string>();
    registeredStudents.forEach((s) => {
      if (!softDeletedStudentIds.includes(s.id)) set.add(s.name);
    });
    submissions.forEach((s) => {
      if (s.studentName) set.add(s.studentName);
    });
    return Array.from(set);
  }, [registeredStudents, softDeletedStudentIds, submissions]);

  const gradedArchiveSubmissions = React.useMemo(() => {
    return activeSubmissions.filter((sub) => {
      if (sub.status !== 'graded') return false;

      const hw = homeworks.find((h) => h.id === sub.homeworkId);
      const hwMonth = hw?.month || getCurrentMonthLabel();
      const hwBlock = hw?.block || 'writing';

      if (archiveSelectedStudent !== 'all' && sub.studentName !== archiveSelectedStudent) {
        return false;
      }
      if (archiveSelectedMonth !== 'all' && hwMonth !== archiveSelectedMonth) {
        return false;
      }
      if (archiveSelectedBlock !== 'all' && hwBlock !== archiveSelectedBlock) {
        return false;
      }
      if (archiveSearchQuery.trim()) {
        const q = archiveSearchQuery.toLowerCase();
        const matchName = sub.studentName?.toLowerCase().includes(q);
        const matchTitle = hw?.title.toLowerCase().includes(q);
        const matchFeedback = sub.teacherFeedbackText?.toLowerCase().includes(q);
        if (!matchName && !matchTitle && !matchFeedback) return false;
      }
      return true;
    });
  }, [
    activeSubmissions,
    homeworks,
    archiveSelectedStudent,
    archiveSelectedMonth,
    archiveSelectedBlock,
    archiveSearchQuery,
  ]);

  const handleExportGradedArchive = () => {
    if (gradedArchiveSubmissions.length === 0) {
      alert('Нет проверенных работ для выгрузки по текущим фильтрам.');
      return;
    }

    let report = `========================================================\n`;
    report += `ОТЧЕТ ПО ПРОВЕРЕННЫМ ДОМАШНИМ ЗАДАНИЯМ (Курс ЕГЭ Английский)\n`;
    report += `Сформирован: ${new Date().toLocaleString('ru-RU')}\n`;
    report += `Всего работ в выборке: ${gradedArchiveSubmissions.length}\n`;
    report += `========================================================\n\n`;

    gradedArchiveSubmissions.forEach((sub, i) => {
      const hw = homeworks.find((h) => h.id === sub.homeworkId);
      report += `${i + 1}. Ученик: ${sub.studentName}\n`;
      report += `   Задание: ${hw?.title || 'Домашнее задание'} (${hw?.month || 'Май 2026'})\n`;
      report += `   Формат: ${hw?.type || sub.type} | Блок: ${hw?.block || 'writing'}\n`;
      report += `   Итоговый балл: ${sub.totalScore !== undefined ? `${sub.totalScore} / ${sub.maxScore ?? 14}` : 'Зачет (без баллов)'}\n`;
      if (sub.criteriaScores) {
        report += `   Критерии ФИПИ: К1=${sub.criteriaScores.k1_taskSolution}, К2=${sub.criteriaScores.k2_organization}, К3=${sub.criteriaScores.k3_vocabulary}, К4=${sub.criteriaScores.k4_grammar}\n`;
      }
      report += `   Дата сдачи: ${sub.submittedAt || 'Н/Д'}\n`;
      report += `   Проверено учителем: ${sub.teacherCheckedAt || 'Да'}\n`;
      if (sub.teacherFeedbackText) {
        report += `   Комментарий Ангелины: ${sub.teacherFeedbackText}\n`;
      }
      report += `--------------------------------------------------------\n\n`;
    });

    const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Проверенные_ДЗ_${archiveSelectedStudent === 'all' ? 'Все_ученики' : archiveSelectedStudent}_${archiveSelectedMonth === 'all' ? 'Все_месяцы' : archiveSelectedMonth}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const [deleteConfirm, setDeleteConfirm] = useState<{ title: string; onConfirm: () => void } | null>(null);

  const handleTriggerDeleteStudent = (studentId: string, studentName: string) => {
    setDeleteConfirm({
      title: `Вы уверены, что хотите безвозвратно удалить ученика: "${studentName}"?`,
      onConfirm: () => {
        setSoftDeletedStudentIds((prev) => [...prev, studentId]);
        if (onDeleteStudent) onDeleteStudent(studentId);
        setDeleteConfirm(null);
      },
    });
  };

  const handleTriggerDeleteWebinar = (webinarId: string, webinarTitle: string) => {
    setDeleteConfirm({
      title: `Вы уверены, что хотите безвозвратно удалить вебинар: "${webinarTitle}"?`,
      onConfirm: () => {
        setSoftDeletedWebinarIds((prev) => [...prev, webinarId]);
        if (onDeleteWebinar) onDeleteWebinar(webinarId);
        setDeleteConfirm(null);
      },
    });
  };

  const handleTriggerDeleteHomework = (hwId: string, hwTitle: string) => {
    setDeleteConfirm({
      title: `Вы уверены, что хотите безвозвратно удалить ДЗ: "${hwTitle}"?`,
      onConfirm: () => {
        setSoftDeletedHwIds((prev) => [...prev, hwId]);
        if (onDeleteHomework) onDeleteHomework(hwId);
        setDeleteConfirm(null);
      },
    });
  };

  const handleTriggerDeleteSubmission = (submissionId: string, studentName: string) => {
    setDeleteConfirm({
      title: `Вы уверены, что хотите безвозвратно удалить работу ученика ${studentName || ''}?`,
      onConfirm: () => {
        setSoftDeletedSubmissionIds((prev) => [...prev, submissionId]);
        if (onDeleteSubmission) onDeleteSubmission(submissionId);
        setDeleteConfirm(null);
      },
    });
  };

  // Dynamic calculations strictly from active students & submissions
  const averageScorePercent = React.useMemo(() => {
    const graded = activeSubmissions.filter(
      (s) => s.status === 'graded' && (s.totalScore !== undefined || s.testScore !== undefined)
    );
    if (graded.length === 0) return null;
    const sum = graded.reduce((acc, sub) => {
      const hw = homeworks.find((h) => h.id === sub.homeworkId);
      const max = sub.maxScore || hw?.maxPoints || 14;
      const score = sub.totalScore !== undefined ? sub.totalScore : (sub.testScore || 0);
      return acc + Math.min(100, Math.max(0, (score / max) * 100));
    }, 0);
    return Math.round(sum / graded.length);
  }, [activeSubmissions, homeworks]);

  const averageStreakDays = React.useMemo(() => {
    if (activeRegisteredStudents.length === 0) return 0;
    let totalStreak = 0;
    activeRegisteredStudents.forEach((st) => {
      totalStreak += st.streakDays || 0;
    });
    return Math.round(totalStreak / activeRegisteredStudents.length);
  }, [activeRegisteredStudents]);

  // MANUALLY ADD STUDENT STATE
  const [addStudentLogin, setAddStudentLogin] = useState('');
  const [addStudentName, setAddStudentName] = useState('');
  const [addStudentToast, setAddStudentToast] = useState<string | null>(null);

  const handleCreateStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLogin = addStudentLogin.trim().toLowerCase().replace('@', '');
    if (!cleanLogin) return;

    if (onAddStudent) {
      onAddStudent(cleanLogin, addStudentName.trim());
    }

    setAddStudentToast(`Аккаунт создан! Передайте ученику логин для входа: "${cleanLogin}"`);
    setAddStudentLogin('');
    setAddStudentName('');
    setTimeout(() => {
      setAddStudentToast(null);
    }, 5000);
  };

  // Submissions state for grading
  const [reviewSubTab, setReviewSubTab] = useState<'pending' | 'graded'>('pending');
  const [reviewFilter, setReviewFilter] = useState<'all' | 'hw' | 'simulator'>('all');
  const [reviewArchiveMode, setReviewArchiveMode] = useState(false);

  const filteredReviewSubmissions = React.useMemo(() => {
    return activeSubmissions.filter((sub) => {
      const hw = activeHomeworks.find(h => h.id === sub.homeworkId);
      const isArchive = hw?.deadline === 'Без дедлайна';
      
      // Фильтр по режиму архивных/свежих
      if (reviewArchiveMode && !isArchive) return false;
      if (!reviewArchiveMode && isArchive) return false;

      if (reviewFilter === 'hw') {
        return !sub.homeworkId.startsWith('hw-sim-');
      }
      if (reviewFilter === 'simulator') {
        return sub.homeworkId.startsWith('hw-sim-');
      }
      return true;
    });
  }, [activeSubmissions, activeHomeworks, reviewFilter, reviewArchiveMode]);
  const [gradeSuccessToast, setGradeSuccessToast] = useState<{
    studentName: string;
    scoreStr: string;
  } | null>(null);
  const [selectedSubmission, setSelectedSubmission] = useState<Submission | null>(
    submissions.find((s) => s.status === 'pending') || submissions[0] || null
  );

  // Keep selectedSubmission always in sync with submissions prop from Firestore / App
  useEffect(() => {
    if (selectedSubmission) {
      const fresh = submissions.find((s) => s.id === selectedSubmission.id);
      if (fresh && fresh !== selectedSubmission) {
        setSelectedSubmission(fresh);
      }
    } else if (submissions.length > 0) {
      const firstPending = submissions.find((s) => s.status === 'pending') || submissions[0];
      setSelectedSubmission(firstPending);
    }
  }, [submissions]);

  // Teacher grade/re-record handler that updates both local state and parent state
  const handleTeacherGradeSubmission = (submissionId: string, updatedData: Partial<Submission>) => {
    setSelectedSubmission((prev) => (prev && prev.id === submissionId ? { ...prev, ...updatedData } : prev));
    onGradeSubmission(submissionId, updatedData);
  };

  // Grading form state
  const [criteria, setCriteria] = useState<FipiCriteriaScores>({
    k1_taskSolution: selectedSubmission?.criteriaScores?.k1_taskSolution ?? 3,
    k2_organization: selectedSubmission?.criteriaScores?.k2_organization ?? 3,
    k3_vocabulary: selectedSubmission?.criteriaScores?.k3_vocabulary ?? 3,
    k4_grammar: selectedSubmission?.criteriaScores?.k4_grammar ?? 3,
  });

  const [feedbackText, setFeedbackText] = useState(
    selectedSubmission?.teacherFeedbackText || ''
  );

  // Per-task feedbacks (score and comment per individual task)
  const [taskFeedbacks, setTaskFeedbacks] = useState<Record<string, { comment?: string; score?: number | null }>>(
    selectedSubmission?.taskFeedbacks || {}
  );

  // Alternative school grade (1-5)
  const [schoolGrade, setSchoolGrade] = useState<number | null>(
    selectedSubmission?.schoolGrade != null ? selectedSubmission.schoolGrade : null
  );

  // Manual totalScore input (if empty string / null, saved as null for "Без баллов / Зачет")
  const [manualTotalScore, setManualTotalScore] = useState<number | string | null>(
    selectedSubmission?.totalScore != null ? selectedSubmission.totalScore : ''
  );

  // Keep grading state synchronized when selectedSubmission changes
  useEffect(() => {
    if (selectedSubmission) {
      setTaskFeedbacks(selectedSubmission.taskFeedbacks || {});
      setSchoolGrade(selectedSubmission.schoolGrade != null ? selectedSubmission.schoolGrade : null);
      setFeedbackText(selectedSubmission.teacherFeedbackText || '');
      setTeacherVoiceUrl(selectedSubmission.teacherVoiceAudioUrl || null);
      setManualTotalScore(selectedSubmission.totalScore != null ? selectedSubmission.totalScore : '');
      if (selectedSubmission.criteriaScores) {
        setCriteria(selectedSubmission.criteriaScores);
      }
    } else {
      setTaskFeedbacks({});
      setSchoolGrade(null);
      setFeedbackText('');
      setTeacherVoiceUrl(null);
      setManualTotalScore('');
    }
  }, [selectedSubmission]);

  // Voice recording by Angelina (Teacher)
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingVoiceSeconds, setRecordingVoiceSeconds] = useState(0);
  const [teacherVoiceUrl, setTeacherVoiceUrl] = useState<string | null>(
    selectedSubmission?.teacherVoiceAudioUrl || null
  );
  const teacherMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const teacherAudioChunksRef = useRef<Blob[]>([]);
  const voiceTimerRef = useRef<any>(null);
  const [teacherVoiceError, setTeacherVoiceError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      if (teacherMediaRecorderRef.current && teacherMediaRecorderRef.current.state !== 'inactive') {
        teacherMediaRecorderRef.current.stream?.getTracks().forEach((track) => track.stop());
        teacherMediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startTeacherVoiceRecording = async () => {
    setTeacherVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      teacherMediaRecorderRef.current = mediaRecorder;
      teacherAudioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          teacherAudioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(teacherAudioChunksRef.current, { type: 'audio/mp3' });
        const voiceUrl = URL.createObjectURL(audioBlob);
        setTeacherVoiceUrl(voiceUrl);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecordingVoice(true);
      setRecordingVoiceSeconds(0);
      voiceTimerRef.current = setInterval(() => {
        setRecordingVoiceSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Microphone permission error', err);
      setIsRecordingVoice(false);
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
      setTeacherVoiceError('Доступ к микрофону запрещен или не поддерживается.');
    }
  };

  const stopTeacherVoiceRecording = () => {
    if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    setIsRecordingVoice(false);

    if (teacherMediaRecorderRef.current && teacherMediaRecorderRef.current.state !== 'inactive') {
      teacherMediaRecorderRef.current.stop();
    }
  };

  const toggleTeacherVoiceRecording = () => {
    if (isRecordingVoice) {
      stopTeacherVoiceRecording();
    } else if (teacherVoiceUrl) {
      setTeacherVoiceUrl(null);
      startTeacherVoiceRecording();
    } else {
      startTeacherVoiceRecording();
    }
  };
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const studentAudioRef = useRef<HTMLAudioElement | null>(null);
  const [aiDraftLoading, setAiDraftLoading] = useState(false);

  // VIDEO UPLOAD FORM STATE
  const [editingWebinarId, setEditingWebinarId] = useState<string | null>(null);
  const [linkedHomeworkId, setLinkedHomeworkId] = useState<string>('none');
  const [videoTitle, setVideoTitle] = useState('');
  const [videoBlock, setVideoBlock] = useState<BlockCategory>('speaking');
  const [videoMonth, setVideoMonth] = useState<string>(getCurrentMonthLabel());
  const [videoUrl, setVideoUrl] = useState('');
  const [videoUrl2, setVideoUrl2] = useState('');
  const [presetVideoSelect, setPresetVideoSelect] = useState('custom');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [videoDuration, setVideoDuration] = useState('45:00');
  const [videoDescription, setVideoDescription] = useState('');
  const [isGeneratingTimecodes, setIsGeneratingTimecodes] = useState(false);

  // Timecodes state
  const [timecodes, setTimecodes] = useState<{ timeInSeconds: number; timeStr: string; label: string }[]>([
    { timeInSeconds: 0, timeStr: '00:00', label: 'Введение и структура ФИПИ' },
    { timeInSeconds: 300, timeStr: '05:00', label: 'Разбор типичных ошибок' },
  ]);
  const [newTcTime, setNewTcTime] = useState('10:00');
  const [newTcLabel, setNewTcLabel] = useState('');

  // Materials state
  const [materials, setMaterials] = useState<MaterialFile[]>([
    {
      id: 'm-1',
      name: 'Конспект_урока_Ангелины.pdf',
      type: 'pdf',
      size: '2.5 МБ',
      url: '#',
    },
  ]);
  const [newMatName, setNewMatName] = useState('');
  const [newMatLink, setNewMatLink] = useState('');
  const [isUploadingMaterial, setIsUploadingMaterial] = useState(false);
  const [uploadSuccessToast, setUploadSuccessToast] = useState<string | null>(null);

  // CREATE / EDIT HOMEWORK FORM STATE
  const [editingHomeworkId, setEditingHomeworkId] = useState<string | null>(null);
  const [hwTitle, setHwTitle] = useState('');
  const [hwBlock, setHwBlock] = useState<BlockCategory>('speaking');
  const [hwType, setHwType] = useState<'test' | 'speaking' | 'written'>('speaking');
  const [hwDeadlineIso, setHwDeadlineIso] = useState('');
  const [hasNoDeadline, setHasNoDeadline] = useState(false);
  const [hwCreatedAtIso, setHwCreatedAtIso] = useState('');
  const [hwDescription, setHwDescription] = useState('');
  const [hwSuccessToast, setHwSuccessToast] = useState<string | null>(null);

  // Multi-Task HW builder state
  const [recordingTaskIdx, setRecordingTaskIdx] = useState<number | null>(null);
  const [teacherMediaRecorder, setTeacherMediaRecorder] = useState<MediaRecorder | null>(null);
  const [teacherRecordingSeconds, setTeacherRecordingSeconds] = useState<number>(0);
  const [selectedPublishedMonth, setSelectedPublishedMonth] = useState<string>('all');

  const [hwTasks, setHwTasks] = useState<
    {
      id: string;
      block: BlockCategory;
      taskType: 'test' | 'written' | 'speaking' | 'gap_fill' | 'ege_gap_fill' | 'text_bank' | 'qna' | 'bracket_gaps' | 'match_headings' | 'sentence_gaps' | 'listening_match';
      taskNumber: string;
      instruction: string;
      taskPrompt: string;
      taskImageUrl?: string;
      taskImageUrls?: string[];
      taskFileLink?: string;
      taskFileName?: string;
      taskAudioUrl?: string;
      taskVideoUrl?: string;
      options?: string[];
      correctOptionIndex?: number;
      correctAnswer?: string;
      explanation?: string;
      baseWord?: string;
      egeItems?: EgeGapFillItem[];
      wordBank?: string;
      textWithGaps?: string;
      gapAnswers?: string[];
      qnaItems?: { id: string; question: string; correctAnswer: string }[];
      bracketText?: string;
      bracketAnswers?: string[];
      headings?: string[];
      paragraphs?: { letter: string; text: string }[];
      correctAnswers?: Record<string, string>;
      textTitle?: string;
      sentenceParts?: string[];
      audioUrl?: string;
      audioUrls?: Record<string, string>;
      statements?: string[];
    }[]
  >([
    {
      id: 'task-1',
      block: 'speaking',
      taskType: 'speaking',
      taskNumber: 'Задание №1',
      instruction: 'Прочитайте текст вслух. У вас есть 1.5 минуты на подготовку и 1.5 минуты на чтение.',
      taskPrompt: 'Text prompt for speaking task...',
      options: ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'],
      correctOptionIndex: 0,
    },
  ]);

  React.useEffect(() => {
    let interval: any;
    if (recordingTaskIdx !== null) {
      interval = setInterval(() => {
        setTeacherRecordingSeconds((s) => s + 1);
      }, 1000);
    } else {
      setTeacherRecordingSeconds(0);
    }
    return () => clearInterval(interval);
  }, [recordingTaskIdx]);

  const startTeacherRecording = async (idx: number) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        stream.getTracks().forEach((track) => track.stop());
        setRecordingTaskIdx(null);
        try {
          const res = await uploadBlobWithBase64(blob, `teacher_voice_task_${idx + 1}_${Date.now()}.webm`);
          if (res.url) {
            setHwTasks((prev) =>
              prev.map((t, i) => (i === idx ? { ...t, taskAudioUrl: res.url } : t))
            );
          }
        } catch (uploadErr) {
          console.error('Failed to upload teacher voice recording:', uploadErr);
        }
      };
      recorder.start();
      setTeacherMediaRecorder(recorder);
      setRecordingTaskIdx(idx);
      setTeacherRecordingSeconds(0);
    } catch (err) {
      alert('Не удалось получить доступ к микрофону. Разрешите доступ к микрофону в браузере.');
    }
  };

  const stopTeacherRecording = () => {
    if (teacherMediaRecorder && teacherMediaRecorder.state !== 'inactive') {
      teacherMediaRecorder.stop();
    }
  };

  const getTaskNumberOptions = (block: BlockCategory): string[] => {
    const defaultOpt = 'Без номера';
    switch (block) {
      case 'listening':
        return [defaultOpt, ...Array.from({ length: 9 }, (_, i) => `Задание №${i + 1}`)];
      case 'reading':
        return [defaultOpt, ...Array.from({ length: 9 }, (_, i) => `Задание №${i + 10}`)];
      case 'grammar_vocabulary':
        return [defaultOpt, ...Array.from({ length: 18 }, (_, i) => `Задание №${i + 19}`)];
      case 'writing':
        return [defaultOpt, 'Задание №37 (Письмо)', 'Задание №38 (Эссе)'];
      case 'speaking':
        return [defaultOpt, 'Задание №1', 'Задание №2', 'Задание №3', 'Задание №4'];
      default:
        return [defaultOpt, 'Задание №1'];
    }
  };

  const handleAddTask = () => {
    const defaultBlock: BlockCategory = hwBlock || 'speaking';
    const options = getTaskNumberOptions(defaultBlock);
    const isSp = defaultBlock === 'speaking';
    setHwTasks((prev) => [
      ...prev,
      {
        id: `task-${Date.now()}-${prev.length + 1}`,
        block: defaultBlock,
        taskType: isSp ? 'speaking' : 'test',
        instruction: isSp
          ? 'Запишите голосовой ответ на задание.'
          : 'Инструкция к выполнению задания...',
        taskPrompt: isSp ? 'Голосовое задание' : 'Задание / Условие...',
        taskAudioUrl: undefined,
      },
    ]);
  };

  const handleRemoveTask = (index: number) => {
    if (hwTasks.length <= 1) return;
    setHwTasks((prev) => prev.filter((_, i) => i !== index));
  };

  // ADMIN PIN MANAGEMENT STATE
  const [newPinInput, setNewPinInput] = useState('');
  const [pinChangeToast, setPinChangeToast] = useState<string | null>(null);

  // HIDDEN / SERVICE FIREBASE -> POSTGRESQL MIGRATION STATE
  const [showDbTools, setShowDbTools] = useState(false);
  const [dbStatus, setDbStatus] = useState<DbStatusResponse | null>(null);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationReport, setMigrationReport] = useState<MigrationReport | null>(null);
  const [migrationError, setMigrationError] = useState<string | null>(null);

  const handleLoadDbStatus = async () => {
    try {
      const status = await fetchDbStatus();
      setDbStatus(status);
    } catch {
      // ignore if unavailable
    }
  };

  const handleManualMigration = async () => {
    if (isMigrating) return;
    setIsMigrating(true);
    setMigrationError(null);
    setMigrationReport(null);
    try {
      const report = await triggerFirebaseMigration();
      setMigrationReport(report);
      await handleLoadDbStatus();
    } catch (err: any) {
      setMigrationError(err?.message || 'Не удалось выполнить перенос данных');
    } finally {
      setIsMigrating(false);
    }
  };

  // CAMP / TRIAL SETTINGS STATE
  const buildOfferDraft = (source?: TrialOfferSettings): TrialOfferSettings => {
    const base = source || DEFAULT_TRIAL_OFFER_FALLBACK;
    return {
      ...DEFAULT_TRIAL_OFFER_FALLBACK,
      ...base,
      scheduleImageUrl: base.scheduleImageUrl || '',
      features: Array.isArray(base.features)
        ? base.features.map((f) => ({ ...f }))
        : DEFAULT_TRIAL_OFFER_FEATURES.map((f) => ({ ...f })),
    };
  };

  const [campOfferDraft, setCampOfferDraft] = useState<TrialOfferSettings>(() =>
    buildOfferDraft(trialOffer)
  );
  const [campSaveState, setCampSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [campSaveError, setCampSaveError] = useState<string | null>(null);
  const [campLinkCopied, setCampLinkCopied] = useState(false);
  const [scheduleUploadState, setScheduleUploadState] = useState<'idle' | 'uploading' | 'error'>('idle');
  const [scheduleUploadError, setScheduleUploadError] = useState<string | null>(null);
  const scheduleFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (trialOffer) {
      setCampOfferDraft(buildOfferDraft(trialOffer));
    }
  }, [trialOffer]);

  const campInviteUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?camp=1` : '/?camp=1';

  const handleCopyCampLink = async () => {
    try {
      await navigator.clipboard.writeText(campInviteUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = campInviteUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCampLinkCopied(true);
    setTimeout(() => setCampLinkCopied(false), 2500);
  };

  const handleScheduleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScheduleUploadState('uploading');
    setScheduleUploadError(null);
    try {
      const uploaded = await uploadImageToServer(file);
      setCampOfferDraft((prev) => ({ ...prev, scheduleImageUrl: uploaded.url }));
      setScheduleUploadState('idle');
    } catch (err: any) {
      setScheduleUploadState('error');
      setScheduleUploadError(err?.message || 'Не удалось загрузить изображение расписания.');
    }
  };

  const handleRemoveScheduleImage = () => {
    setScheduleUploadError(null);
    setScheduleUploadState('idle');
    setCampOfferDraft((prev) => ({ ...prev, scheduleImageUrl: '' }));
  };

  const handleAddCampFeature = () => {
    const newItem: TrialOfferFeature = {
      id: `feat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: '',
      description: '',
    };
    setCampOfferDraft((prev) => ({
      ...prev,
      features: [...(prev.features || []), newItem],
    }));
  };

  const handleUpdateCampFeature = (id: string, field: 'title' | 'description', value: string) => {
    setCampOfferDraft((prev) => ({
      ...prev,
      features: (prev.features || []).map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    }));
  };

  const handleDeleteCampFeature = (id: string) => {
    setCampOfferDraft((prev) => ({
      ...prev,
      features: (prev.features || []).filter((item) => item.id !== id),
    }));
  };

  const handleResetDefaultCampFeatures = () => {
    setCampOfferDraft((prev) => ({
      ...prev,
      features: DEFAULT_TRIAL_OFFER_FEATURES.map((f) => ({ ...f })),
    }));
  };

  const handleSaveCampOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scheduleUploadState === 'uploading') return;
    setCampSaveState('saving');
    setCampSaveError(null);
    try {
      const cleanedFeatures = (campOfferDraft.features || [])
        .map((item) => ({
          id: item.id,
          title: item.title.trim(),
          description: item.description.trim(),
        }))
        .filter((item) => item.title.length > 0 || item.description.length > 0);

      const payload: TrialOfferSettings = {
        ...campOfferDraft,
        scheduleImageUrl: (campOfferDraft.scheduleImageUrl || '').trim(),
        features: cleanedFeatures,
      };

      const saved = await saveTrialOfferSettingsApi(payload);
      setCampOfferDraft(buildOfferDraft(saved));
      if (onTrialOfferChange) {
        onTrialOfferChange(saved);
      }
      setCampSaveState('saved');
      setTimeout(() => setCampSaveState('idle'), 3500);
    } catch (err: any) {
      setCampSaveState('error');
      setCampSaveError(err?.message || 'Не удалось сохранить настройки оффера.');
    }
  };

  const handleConvertTrialStudent = async (studentId: string) => {
    if (convertingStudentId) return;
    setConvertingStudentId(studentId);
    try {
      if (onConvertTrialToFull) {
        await onConvertTrialToFull(studentId);
      } else {
        const updated = await convertTrialStudentToFullApi(studentId);
        if (onUpdateStudent) {
          onUpdateStudent(studentId, updated);
        }
      }
    } catch (err) {
      console.error('Failed to convert trial student:', err);
    } finally {
      setConvertingStudentId(null);
    }
  };

  const handleSaveNewPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPinInput.trim()) return;
    const cleanPin = newPinInput.trim();
    localStorage.setItem('ege_app_admin_pin', cleanPin);
    setPinChangeToast(cleanPin);
    setNewPinInput('');
    setTimeout(() => {
      setPinChangeToast(null);
    }, 6000);
  };

  // Защита от случайного закрытия или обновления страницы
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const hasUnsavedVideo = adminTab === 'upload_video' && videoTitle.trim() !== '';
      const hasUnsavedHw = adminTab === 'create_hw' && hwTitle.trim() !== '';
      
      if (hasUnsavedVideo || hasUnsavedHw) {
        e.preventDefault();
        e.returnValue = ''; // Требование стандарта для вызова системного окна
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [adminTab, videoTitle, hwTitle]);

  const handleTabChange = (newTab: AdminTab) => {
    if (adminTab === newTab) return;

    const hasUnsavedVideo = adminTab === 'upload_video' && videoTitle.trim() !== '';
    const hasUnsavedHw = adminTab === 'create_hw' && hwTitle.trim() !== '';

    if (hasUnsavedVideo) {
      if (!window.confirm('У вас есть заполненные данные урока. Вы уверены, что хотите уйти? Несохраненные изменения будут потеряны.')) return;
    }
    if (hasUnsavedHw) {
      if (!window.confirm('У вас есть несохраненное домашнее задание. Вы уверены, что хотите уйти? Несохраненные изменения будут потеряны.')) return;
    }

    setAdminTab(newTab);
  };

  // Preset videos for fast testing
  const sampleVideos = [
    {
      label: '🗣 Speaking: Разбор Задания 3 устной части (MP4)',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      thumb: 'https://images.unsplash.com/photo-1571260899304-425eee4c7efc?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: '📝 Грамматика: Ловушки в Паст Симпл и Презент Перфект (MP4)',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
      thumb: 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: '✍️ Эссе 38: Анализ таблиц и диаграмм ФИПИ (MP4)',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      thumb: 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=800&q=80',
    },
    {
      label: '📚 Лексика: Продвинутые фреймы и фразовые глаголы (MP4)',
      url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      thumb: 'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=800&q=80',
    },
  ];

  const handleSelectPresetVideo = (indexStr: string) => {
    setPresetVideoSelect(indexStr);
    if (indexStr === 'custom') return;
    const idx = parseInt(indexStr, 10);
    const video = sampleVideos[idx];
    if (video) {
      setVideoUrl(video.url);
      setThumbnailUrl(video.thumb);
    }
  };

  const parseTimeToSeconds = (str: string): number => {
    const parts = str.split(':').map((p) => parseInt(p, 10) || 0);
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    } else if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    return 0;
  };

  const handleAddTimecode = () => {
    if (!newTcLabel.trim()) return;
    const sec = parseTimeToSeconds(newTcTime);
    setTimecodes((prev) => [...prev, { timeInSeconds: sec, timeStr: newTcTime, label: newTcLabel.trim() }]);
    setNewTcLabel('');
  };

  const handleRemoveTimecode = (index: number) => {
    setTimecodes((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMaterialFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingMaterial(true);
    try {
      const uploaded = await uploadFileToServer(file);
      setMaterials((prev) => [
        ...prev,
        {
          id: `mat-${Date.now()}`,
          name: file.name,
          type: file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'doc',
          size: uploaded.size,
          url: uploaded.url,
        },
      ]);
      setNewMatName('');
      setNewMatLink('');
    } catch (err) {
      console.error('Error uploading material file:', err);
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setMaterials((prev) => [
            ...prev,
            {
              id: `mat-${Date.now()}`,
              name: file.name,
              type: file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'doc',
              size: (file.size / (1024 * 1024)).toFixed(1) + ' МБ',
              url: event.target.result as string,
            },
          ]);
          setNewMatName('');
          setNewMatLink('');
        }
      };
      reader.readAsDataURL(file);
    } finally {
      setIsUploadingMaterial(false);
      e.target.value = '';
    }
  };

  const handleAddMaterialClick = async () => {
    if (!newMatName.trim() || !newMatLink.trim()) return;
    let finalUrl = newMatLink.trim();
    if (finalUrl.startsWith('data:')) {
      finalUrl = await uploadBase64ToServer(finalUrl, newMatName.trim());
    }
    setMaterials((prev) => [
      ...prev,
      {
        id: `mat-${Date.now()}`,
        name: newMatName.trim().endsWith('.pdf') || newMatName.trim().endsWith('.doc') || newMatName.trim().endsWith('.docx') ? newMatName.trim() : `${newMatName.trim()}.pdf`,
        type: newMatName.toLowerCase().includes('.doc') ? 'doc' : 'pdf',
        size: finalUrl.startsWith('data:') ? ((finalUrl.length * 0.75) / (1024 * 1024)).toFixed(1) + ' МБ' : 'Файл материала',
        url: finalUrl,
      },
    ]);
    setNewMatName('');
    setNewMatLink('');
  };

  const handleRemoveMaterial = (id: string) => {
    setMaterials((prev) => prev.filter((m) => m.id !== id));
  };

  const handleVideoUrlInputChange = async (url: string) => {
    setVideoUrl(url);
    if (!url.trim()) return;

    const cleanUrl = url.trim();

    // YouTube Auto-Detection
    const ytMatch = cleanUrl.match(
      /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/i
    );
    if (ytMatch && ytMatch[1]) {
      const ytId = ytMatch[1];
      const autoThumb = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
      if (!thumbnailUrl || thumbnailUrl.includes('unsplash')) {
        setThumbnailUrl(autoThumb);
      }
      fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`)
        .then((res) => res.json())
        .then((data) => {
          if (data) {
            if (data.title && (!videoTitle || videoTitle.startsWith('Задание') || videoTitle === '')) {
              setVideoTitle(data.title);
            }
            if (data.thumbnail_url) {
              setThumbnailUrl(data.thumbnail_url);
            }
          }
        })
        .catch(() => {});

      try {
        const res = await fetch('/api/yt-info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleanUrl }),
        });
        const data = await res.json();
        if (data && data.success && data.duration) {
          setVideoDuration(data.duration);
        }
      } catch (err) {
        console.error('yt-info error:', err);
      }
    } else if (cleanUrl.includes('rutube.ru')) {
      fetch(`https://rutube.ru/api/oembed/?url=${encodeURIComponent(cleanUrl)}&format=json`)
        .then((res) => res.json())
        .then((data) => {
          if (data) {
            if (data.title && (!videoTitle || videoTitle === '')) {
              setVideoTitle(data.title);
            }
            if (data.thumbnail_url) {
              setThumbnailUrl(data.thumbnail_url);
            }
          }
        })
        .catch(() => {});
    }
  };

  // PUBLISH VIDEO LESSON / WEBINAR
  const handlePublishWebinar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoTitle.trim()) {
      alert('Пожалуйста, укажите название ролика');
      return;
    }

    // Автоматический перехват материалов, если забыли нажать "Прикрепить"
    const finalMaterials = [...materials];
    if (newMatName.trim() && newMatLink.trim()) {
      let finalLink = newMatLink.trim();
      if (finalLink.startsWith('data:')) {
        finalLink = await uploadBase64ToServer(finalLink, newMatName.trim());
      }
      finalMaterials.push({
        id: `mat-${Date.now()}`,
        name: newMatName.trim().endsWith('.pdf') || newMatName.trim().endsWith('.doc') || newMatName.trim().endsWith('.docx') ? newMatName.trim() : `${newMatName.trim()}.pdf`,
        type: newMatName.toLowerCase().includes('.doc') ? 'doc' : 'pdf',
        size: finalLink.startsWith('data:') ? ((finalLink.length * 0.75) / (1024 * 1024)).toFixed(1) + ' МБ' : 'Файл материала',
        url: finalLink,
      });
    }

    const finalVideoUrl =
      videoUrl.trim() ||
      'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';
    
    // Auto cover detection if not specified
    let finalThumbUrl = thumbnailUrl.trim();
    if (!finalThumbUrl) {
      const ytMatch = finalVideoUrl.match(
        /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/i
      );
      if (ytMatch && ytMatch[1]) {
        finalThumbUrl = `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`;
      } else {
        finalThumbUrl =
          'https://images.unsplash.com/photo-1571260899304-425eee4c7efc?auto=format&fit=crop&w=800&q=80';
      }
    }

    const durSec = parseTimeToSeconds(videoDuration) || 2700;

    const newWebinar: Webinar = {
      id: editingWebinarId || `web-${Date.now()}`,
      title: videoTitle.trim(),
      block: videoBlock,
      month: videoMonth,
      description: videoDescription.trim() || 'Описание не указано',
      videoUrl: finalVideoUrl,
      videoUrlPart2: videoUrl2.trim() || undefined,
      thumbnailUrl: finalThumbUrl,
      duration: videoDuration || '45:00',
      durationSeconds: durSec,
      date: getFormattedDateTime(),
      timecodes: timecodes.map((tc) => ({
        timeInSeconds: tc.timeInSeconds,
        label: tc.label.includes(' ') ? tc.label : `${tc.timeStr || '00:00'} - ${tc.label}`,
      })),
      materials: finalMaterials,
      linkedHomeworkId: linkedHomeworkId !== 'none' ? linkedHomeworkId : undefined,
    };

    if (editingWebinarId && onUpdateWebinar) {
      onUpdateWebinar(newWebinar);
      setUploadSuccessToast("Урок успешно обновлен!");
    } else {
      onAddWebinar(newWebinar);
      setUploadSuccessToast(videoTitle.trim());
    }

    setEditingWebinarId(null);
    setVideoTitle('');
    setVideoDescription('');
    setVideoUrl('');
    setVideoUrl2('');
    setThumbnailUrl('');
    setLinkedHomeworkId('none');
    setMaterials([]);
    setNewMatName('');
    setNewMatLink('');
    setTimeout(() => setUploadSuccessToast(null), 5000);
  };

  const handleGenerateAiTimecodes = async () => {
    if (!videoTitle.trim()) {
      alert('Укажите название видео перед генерацией таймкодов.');
      return;
    }

    setIsGeneratingTimecodes(true);
    try {
      const response = await fetch('/api/ai-timecodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: videoTitle.trim(),
          description: videoDescription.trim(),
          duration: videoDuration || '45:00',
          videoUrl: videoUrl.trim(),
        }),
      });

      const data = await response.json();
      
      // Автоматически подставляем точный хронометраж, если бэкенд его нашел
      if (data.exactDuration) {
        setVideoDuration(data.exactDuration);
      }

      const rawList = Array.isArray(data)
        ? data
        : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data?.timecodes)
        ? data.timecodes
        : [];

      if (rawList.length > 0) {
        const processedData = rawList.map((item: any) => ({
          timeStr: item.timeStr || '00:00',
          label: item.label || 'Раздел урока',
          timeInSeconds: parseTimeToSeconds(item.timeStr || '00:00'),
        }));
        setTimecodes(processedData);
      }
    } catch (err) {
      console.error('Ошибка генерации ИИ-таймкодов:', err);
    } finally {
      setIsGeneratingTimecodes(false);
    }
  };

  const handleStartEditHomework = (hw: Homework) => {
    setEditingHomeworkId(hw.id);
    setHwTitle(hw.title);
    setHasNoDeadline(hw.deadline === 'Без дедлайна');
    setHwDeadlineIso(hw.deadlineDate ? hw.deadlineDate.slice(0, 16) : '');
    setHwCreatedAtIso(hw.createdAt ? new Date(hw.createdAt).toISOString().slice(0, 16) : '');
    setHwDescription(hw.description || '');
    setHwBlock(hw.block);
    if (hw.tasks && hw.tasks.length > 0) {
      setHwTasks(
        hw.tasks.map((t) => ({
          id: t.id,
          block: t.block,
          taskType: t.taskType || (t.block === 'speaking' ? 'speaking' : t.block === 'writing' ? 'written' : 'test'),
          taskNumber: t.taskNumber,
          instruction: t.instruction || '',
          taskPrompt: t.taskPrompt,
          taskImageUrl: t.taskImageUrl,
          taskImageUrls: t.taskImageUrls,
          taskFileLink: t.taskFileLink,
          taskFileName: t.taskFileName,
          taskAudioUrl: t.taskAudioUrl,
          taskVideoUrl: t.taskVideoUrl,
          options: t.options || ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'],
          correctOptionIndex: t.correctOptionIndex ?? 0,
          correctAnswer: t.correctAnswer,
          explanation: t.explanation,
          baseWord: t.baseWord,
          egeItems: t.egeItems,
          wordBank: t.wordBank,
          textWithGaps: t.textWithGaps,
          gapAnswers: t.gapAnswers,
          qnaItems: t.qnaItems,
          bracketText: t.bracketText,
          bracketAnswers: t.bracketAnswers,
          headings: t.headings,
          paragraphs: t.paragraphs,
          correctAnswers: t.correctAnswers,
          textTitle: t.textTitle,
          sentenceParts: t.sentenceParts,
          audioUrl: t.audioUrl,
          audioUrls: t.audioUrls,
          statements: t.statements,
        }))
      );
    } else {
      setHwTasks([
        {
          id: 'task-1',
          block: hw.block,
          taskType: hw.type || 'test',
          taskNumber: 'Задание №1',
          instruction: 'Инструкция к заданию...',
          taskPrompt: hw.description || 'Условие задания...',
          options: ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'],
          correctOptionIndex: 0,
        },
      ]);
    }
    setAdminTab('create_hw');
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 50);
  };

  const handleCancelEditHomework = () => {
    setEditingHomeworkId(null);
    setHwTitle('');
    setHwDescription('');
    setHwDeadlineIso('');
    setHasNoDeadline(false);
    setHwCreatedAtIso('');
    setHwTasks([
      {
        id: 'task-1',
        block: 'speaking',
        taskType: 'speaking',
        taskNumber: 'Задание №1',
        instruction: 'Прочитайте текст вслух. У вас есть 1.5 минуты на подготовку и 1.5 минуты на чтение.',
        taskPrompt: 'Text prompt for speaking task...',
        options: ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'],
        correctOptionIndex: 0,
      },
    ]);
  };

  // POST OR EDIT HOMEWORK
  const handlePublishHomework = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwTitle.trim()) return;

    const formattedTasks = hwTasks.map((t, idx) => ({
      id: t.id || `task-${idx + 1}`,
      block: t.block,
      taskType: t.taskType || 'test',
      taskNumber: t.taskNumber,
      instruction: t.instruction,
      taskPrompt: t.taskPrompt,
      taskImageUrl: t.taskImageUrl,
      taskImageUrls: t.taskImageUrls,
      taskFileLink: t.taskFileLink,
      taskFileName: t.taskFileName,
      taskAudioUrl: t.taskAudioUrl && t.taskAudioUrl.trim() ? t.taskAudioUrl.trim() : undefined,
      taskVideoUrl: t.taskVideoUrl,
      options: (t.taskType === 'gap_fill' || t.taskType === 'ege_gap_fill' || t.taskType === 'text_bank' || t.taskType === 'qna' || t.taskType === 'bracket_gaps' || t.taskType === 'match_headings' || t.taskType === 'sentence_gaps' || t.taskType === 'listening_match') ? undefined : (t.options || ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D']),
      correctOptionIndex: (t.taskType === 'gap_fill' || t.taskType === 'ege_gap_fill' || t.taskType === 'text_bank' || t.taskType === 'qna' || t.taskType === 'bracket_gaps' || t.taskType === 'match_headings' || t.taskType === 'sentence_gaps' || t.taskType === 'listening_match') ? undefined : (t.correctOptionIndex ?? 0),
      correctAnswer: t.taskType === 'gap_fill' ? t.correctAnswer?.trim() : (t.options ? t.options[t.correctOptionIndex ?? 0] : undefined),
      explanation: t.explanation?.trim() || undefined,
      baseWord: t.taskType === 'gap_fill' ? t.baseWord?.trim() : undefined,
      egeItems: t.taskType === 'ege_gap_fill' ? t.egeItems : undefined,
      wordBank: t.taskType === 'text_bank' ? t.wordBank?.trim() : undefined,
      textWithGaps: (t.taskType === 'text_bank' || t.taskType === 'sentence_gaps') ? t.textWithGaps?.trim() : undefined,
      gapAnswers: t.taskType === 'text_bank' ? (t.gapAnswers || []).map((a) => a.trim()) : undefined,
      qnaItems: t.taskType === 'qna' ? (t.qnaItems || []).map((q) => ({ id: q.id, question: q.question.trim(), correctAnswer: q.correctAnswer.trim() })) : undefined,
      bracketText: t.taskType === 'bracket_gaps' ? t.bracketText?.trim() : undefined,
      bracketAnswers: t.taskType === 'bracket_gaps' ? (
        t.bracketText ? Array.from(t.bracketText.matchAll(/\[(.*?)\]/g)).map((m) => m[1].trim()).filter(Boolean) : []
      ) : undefined,
      headings: t.taskType === 'match_headings' ? (t.headings || []).map((h) => h.trim()).filter(Boolean) : undefined,
      paragraphs: t.taskType === 'match_headings' ? (t.paragraphs || []).map((p) => ({ letter: p.letter.trim().toUpperCase(), text: p.text.trim() })).filter((p) => p.letter && p.text) : undefined,
      textTitle: t.taskType === 'sentence_gaps' ? t.textTitle?.trim() : undefined,
      sentenceParts: t.taskType === 'sentence_gaps' ? (t.sentenceParts || []).map((s) => s.trim()).filter(Boolean) : undefined,
      audioUrl: t.taskType === 'listening_match' && t.audioUrl?.trim() ? t.audioUrl.trim() : undefined,
      audioUrls: t.taskType === 'listening_match' && t.audioUrls
        ? Object.fromEntries(
            (Object.entries(t.audioUrls) as [string, string][])
              .filter(([, u]) => typeof u === 'string' && Boolean(u.trim()))
              .map(([k, u]) => [k, u.trim()])
          )
        : undefined,
      statements: t.taskType === 'listening_match' ? (t.statements || []).map((s) => s.trim()).filter(Boolean) : undefined,
      correctAnswers: (t.taskType === 'match_headings' || t.taskType === 'sentence_gaps' || t.taskType === 'listening_match') ? t.correctAnswers : undefined,
    }));

    const primaryBlock = formattedTasks[0]?.block || hwBlock;
    const primaryType = (formattedTasks[0]?.taskType === 'gap_fill' || formattedTasks[0]?.taskType === 'ege_gap_fill' || formattedTasks[0]?.taskType === 'text_bank' || formattedTasks[0]?.taskType === 'qna' || formattedTasks[0]?.taskType === 'bracket_gaps' || formattedTasks[0]?.taskType === 'match_headings' || formattedTasks[0]?.taskType === 'sentence_gaps' || formattedTasks[0]?.taskType === 'listening_match') ? 'test' : (formattedTasks[0]?.taskType || 'test');
    const isEditing = Boolean(editingHomeworkId);
    const targetHwId = editingHomeworkId || `hw-${Date.now()}`;

    let formattedDeadline = 'Без дедлайна';
    let finalDeadlineDate = '';

    if (!hasNoDeadline && hwDeadlineIso) {
      const d = new Date(hwDeadlineIso);
      const months = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
      formattedDeadline = `${d.getDate()} ${months[d.getMonth()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      finalDeadlineDate = d.toISOString();
    }

    const pubDate = hwCreatedAtIso ? new Date(hwCreatedAtIso) : new Date();
    const monthsRu = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    const hwMonthLabel = `${monthsRu[pubDate.getMonth()]} ${pubDate.getFullYear()}`;

    const hwData: Homework = {
      id: targetHwId,
      title: hwTitle.trim(),
      block: primaryBlock,
      type: primaryType as any,
      deadline: formattedDeadline,
      deadlineDate: finalDeadlineDate || undefined,
      month: hwMonthLabel,
      createdAt: pubDate.toISOString(),
      maxPoints: formattedTasks.length * 5,
      description: hwDescription.trim() || `Домашнее задание от Ангелины из ${formattedTasks.length} заданий.`,
      tasks: formattedTasks,
    };

    if (isEditing && onUpdateHomework) {
      onUpdateHomework(hwData);
      setHwSuccessToast(`Изменения в ДЗ «${hwTitle.trim()}» успешно сохранены!`);
    } else if (onAddHomework) {
      onAddHomework(hwData);
      setHwSuccessToast(`ДЗ «${hwTitle.trim()}» успешно отправлено ученикам!`);
    }

    setEditingHomeworkId(null);
    setHwTitle('');
    setHwDescription('');
    setHwDeadlineIso('');
    setHasNoDeadline(false);
    setHwCreatedAtIso('');
    setHwTasks([
      {
        id: 'task-1',
        block: 'speaking',
        taskType: 'speaking',
        taskNumber: 'Задание №1',
        instruction: 'Прочитайте текст вслух. У вас есть 1.5 минуты на подготовку и 1.5 минуты на чтение.',
        taskPrompt: 'Text prompt for speaking task...',
        options: ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'],
        correctOptionIndex: 0,
      },
    ]);

    setTimeout(() => {
      setHwSuccessToast(null);
    }, 6000);
  };

  // Review & Grading Submission Handlers
  const getHomeworkForSubmission = (hwId: string): Homework | undefined => {
    return homeworks.find((h) => h.id === hwId);
  };

  const handleSelectSubmission = (sub: Submission) => {
    setSelectedSubmission(sub);
    setCriteria(
      sub.criteriaScores || {
        k1_taskSolution: 3,
        k2_organization: 3,
        k3_vocabulary: 3,
        k4_grammar: 3,
      }
    );
    setFeedbackText(sub.teacherFeedbackText || '');
    setTeacherVoiceUrl(sub.teacherVoiceAudioUrl || null);
    setTaskFeedbacks(sub.taskFeedbacks || {});
    setSchoolGrade(sub.schoolGrade);
  };

  const handleGenerateAiAssistantDraft = async () => {
    if (!selectedSubmission) return;
    const hw = getHomeworkForSubmission(selectedSubmission.homeworkId);
    setAiDraftLoading(true);

    try {
      const res = await fetch('/api/ai-teacher-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hwTitle: hw?.title || 'Задание',
          studentSubmission: selectedSubmission.essayText || 'Аудио-ответ Speaking',
          criteriaScores: criteria,
        }),
      });
      const data = await res.json();
      if (data.suggestedComment) {
        setFeedbackText(data.suggestedComment);
      }
    } catch (err) {
      console.error(err);
      setFeedbackText(
        'Отличная работа! Все требования ФИПИ выполнены. Логика ответа соблюдена, рекомендую обратить внимание на разнообразие вводных слов в следующем задании.'
      );
    } finally {
      setAiDraftLoading(false);
    }
  };

  const handleSaveGrading = () => {
    if (!selectedSubmission) return;
    const hw = getHomeworkForSubmission(selectedSubmission.homeworkId);
    const maxScore = hw?.maxPoints || 14;

    // Strict rule: If teacher left totalScore empty (empty string / undefined / null), send null.
    // NEVER auto-calculate totalScore from criteria, egeItems, qna, or task scores if left empty!
    let finalScore: number | null = null;
    if (
      manualTotalScore !== undefined &&
      manualTotalScore !== null &&
      String(manualTotalScore).trim() !== ''
    ) {
      const parsed = Number(manualTotalScore);
      if (!isNaN(parsed)) {
        finalScore = Math.min(Math.max(0, parsed), maxScore);
      }
    }

    const cleanSchoolGrade =
      schoolGrade !== undefined && schoolGrade !== null && String(schoolGrade).trim() !== '' && !isNaN(Number(schoolGrade))
        ? Number(schoolGrade)
        : null;

    // Sanitize taskFeedbacks: if task score is empty string/undefined/null/NaN, send null (NOT undefined or NaN)
    const sanitizedTaskFeedbacks: Record<string, { comment?: string; score: number | null }> = {};
    (Object.entries(taskFeedbacks) as [string, { comment?: string; score?: number | null }][]).forEach(([tId, fb]) => {
      const rawScore = fb.score;
      const cleanScore =
        rawScore !== undefined &&
        rawScore !== null &&
        String(rawScore).trim() !== '' &&
        !isNaN(Number(rawScore))
          ? Number(rawScore)
          : null;
      const cleanComment = fb.comment?.trim() || '';
      sanitizedTaskFeedbacks[tId] = {
        comment: cleanComment,
        score: cleanScore,
      };
    });

    const now = new Date();
    const formattedCheckedAt = `${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}, ${now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;

    onGradeSubmission(selectedSubmission.id, {
      status: 'graded',
      criteriaScores: finalScore !== null ? criteria : null,
      totalScore: finalScore,
      maxScore: finalScore !== null ? maxScore : null,
      schoolGrade: cleanSchoolGrade,
      testScore: selectedSubmission.testScore != null ? selectedSubmission.testScore : null,
      taskFeedbacks: Object.keys(sanitizedTaskFeedbacks).length > 0 ? sanitizedTaskFeedbacks : {},
      teacherFeedbackText: feedbackText || '',
      teacherVoiceAudioUrl: teacherVoiceUrl || null,
      teacherCheckedAt: formattedCheckedAt,
    });

    setGradeSuccessToast({
      studentName: selectedSubmission.studentName,
      scoreStr:
        cleanSchoolGrade !== null
          ? `Оценка: ${cleanSchoolGrade}`
          : finalScore !== null
          ? `${finalScore} / ${maxScore} баллов`
          : 'Зачтено (без баллов)',
    });

    const remainingPending = submissions.filter(
      (s) => s.status === 'pending' && s.id !== selectedSubmission.id
    );
    if (remainingPending.length > 0) {
      handleSelectSubmission(remainingPending[0]);
    } else {
      setSelectedSubmission(null);
    }

    setTimeout(() => {
      setGradeSuccessToast(null);
    }, 6000);
  };

  // Alias for compatibility
  const handleCompleteGrading = handleSaveGrading;

  const totalCalculatedScore =
    criteria.k1_taskSolution +
    criteria.k2_organization +
    criteria.k3_vocabulary +
    criteria.k4_grammar;

  return (
    <div className="space-y-4 pb-24 relative">
      {/* SUCCESS TOAST BANNER FOR GRADED HOMEWORK */}
      {gradeSuccessToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] max-w-md w-[92%] bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-4 rounded-2xl shadow-2xl border border-emerald-400 flex items-center justify-between space-x-3 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
              <CheckCircle className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-black text-sm text-white">🚀 ДЗ отправлено ученику!</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20 text-emerald-100">
                  {gradeSuccessToast.scoreStr}
                </span>
              </div>
              <p className="text-xs text-emerald-100 mt-0.5">
                Результат и разбор отправлены ученику <strong className="text-white">{gradeSuccessToast.studentName}</strong>
              </p>
            </div>
          </div>
          <button
            onClick={() => setGradeSuccessToast(null)}
            className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10"
          >
            ✕
          </button>
        </div>
      )}
      {/* Admin Panel Header */}
      <div className={`p-4 rounded-2xl border bg-gradient-to-r from-purple-900/40 via-indigo-900/30 to-sky-900/40 ${
        isDarkMode ? 'border-purple-500/30 text-white' : 'border-purple-200 text-slate-900'
      }`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-lg shadow-purple-600/30">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">👑 Админ Панель Ангелины</h2>
              <p className="text-[11px] text-purple-300">
                Загрузка роликов, проверка ДЗ и управление курсом «Делай и Точка»
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-emerald-500 text-white flex items-center gap-1">
            <CheckCircle className="w-3 h-3" />
            <span>Админ Доступ</span>
          </span>
        </div>

        {/* Admin Navigation Tabs */}
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1 mt-4 p-1 rounded-xl bg-black/40 text-[10px] font-bold">
          <button
            onClick={() => handleTabChange('upload_video')}
            className={`py-2 px-1 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${
              adminTab === 'upload_video'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span className="truncate">Заливка</span>
          </button>

          <button
            onClick={() => handleTabChange('review_hw')}
            className={`py-2 px-1 rounded-lg transition-all flex flex-col items-center justify-center gap-1 relative ${
              adminTab === 'review_hw'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <FileText className="w-3.5 h-3.5" />
              {activeSubmissions.filter((s) => s.status === 'pending').length > 0 && (
                <span className="absolute -top-1 -right-2 bg-rose-500 text-white text-[9px] w-3.5 h-3.5 rounded-full flex items-center justify-center font-bold">
                  {activeSubmissions.filter((s) => s.status === 'pending').length}
                </span>
              )}
            </div>
            <span className="truncate">Проверка</span>
          </button>

          <button
            onClick={() => handleTabChange('archive_graded')}
            className={`py-2 px-1 rounded-lg transition-all flex flex-col items-center justify-center gap-1 relative ${
              adminTab === 'archive_graded'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <div className="relative">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              {activeSubmissions.filter((s) => s.status === 'graded').length > 0 && (
                <span className="absolute -top-1 -right-2 bg-emerald-500 text-white text-[9px] px-1 h-3.5 rounded-full flex items-center justify-center font-bold">
                  {activeSubmissions.filter((s) => s.status === 'graded').length}
                </span>
              )}
            </div>
            <span className="text-[9px] sm:text-[10px] leading-tight text-center font-extrabold tracking-tight">
              Проверенные<br />ДЗ
            </span>
          </button>

          <button
            onClick={() => handleTabChange('create_hw')}
            className={`py-2 px-1 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${
              adminTab === 'create_hw'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span className="truncate">Новое ДЗ</span>
          </button>

          <button
            onClick={() => handleTabChange('analytics')}
            className={`py-2 px-1 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${
              adminTab === 'analytics'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span className="truncate">Ученики</span>
          </button>

          <button
            onClick={() => handleTabChange('camp_settings')}
            className={`py-2 px-1 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${
              adminTab === 'camp_settings'
                ? 'bg-sky-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="truncate">Кемп</span>
          </button>

          <button
            onClick={() => handleTabChange('settings')}
            className={`py-2 px-1 rounded-lg transition-all flex flex-col items-center justify-center gap-1 ${
              adminTab === 'settings'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span className="truncate">Пароль</span>
          </button>
        </div>
      </div>

      {/* SUCCESS TOAST FOR VIDEO UPLOAD */}
      {uploadSuccessToast && (
        <div className="p-4 rounded-2xl bg-emerald-500 text-white shadow-xl flex items-center justify-between animate-in slide-in-from-top duration-300">
          <div className="flex items-center space-x-3">
            <CheckCircle2 className="w-6 h-6 shrink-0 text-white" />
            <div>
              <h4 className="font-bold text-xs">Видеоурок успешно опубликован!</h4>
              <p className="text-[11px] opacity-90 line-clamp-1">«{uploadSuccessToast}» появился в Базе знаний учеников!</p>
            </div>
          </div>
          <button
            onClick={() => setUploadSuccessToast(null)}
            className="p-1 rounded-lg hover:bg-white/20 text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SUCCESS TOAST FOR HOMEWORK POST */}
      {hwSuccessToast && (
        <div className="p-4 rounded-2xl bg-sky-500 text-white shadow-xl flex items-center justify-between animate-in slide-in-from-top duration-300">
          <div className="flex items-center space-x-3">
            <CheckCircle2 className="w-6 h-6 shrink-0 text-white" />
            <div>
              <h4 className="font-bold text-xs">Новое ДЗ опубликовано!</h4>
              <p className="text-[11px] opacity-90 line-clamp-1">«{hwSuccessToast}» доступно для сдачи учениками.</p>
            </div>
          </div>
          <button
            onClick={() => setHwSuccessToast(null)}
            className="p-1 rounded-lg hover:bg-white/20 text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================= TAB 1: UPLOAD VIDEO & MANAGE LESSONS ================= */}
      {adminTab === 'upload_video' && (
        <div className="space-y-4">
          <div className={`p-4 rounded-2xl border space-y-4 ${
            isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <div className="flex items-center space-x-2 pb-2 border-b border-slate-200 dark:border-slate-700">
              <Video className="w-5 h-5 text-purple-400" />
              <h3 className="font-bold text-sm">Загрузить новый видеоурок / вебинар</h3>
            </div>

            <form onSubmit={handlePublishWebinar} className="space-y-3.5 text-xs">
              {/* Preset Video Loader Quick Selector */}
              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 space-y-1.5">
                <label className="font-bold text-purple-300 flex items-center space-x-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Быстрый выбор демонстрационного видео (или вставьте свою ссылку):</span>
                </label>
                <select
                  value={presetVideoSelect}
                  onChange={(e) => handleSelectPresetVideo(e.target.value)}
                  className={`w-full p-2 rounded-lg text-xs font-medium border ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                  }`}
                >
                  <option value="custom">✏️ Ввести свою ссылку на MP4 / YouTube</option>
                  {sampleVideos.map((v, idx) => (
                    <option key={idx} value={idx}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Title */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-400">Название урока:</label>
                <input
                  type="text"
                  required
                  value={videoTitle}
                  onChange={(e) => setVideoTitle(e.target.value)}
                  placeholder="Задание 38: Полный разбор графика и эссе для ФИПИ"
                  className={`w-full p-2.5 rounded-xl border ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </div>

              {/* Category, Month, Duration & Linked HW */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-400">Блок / Раздел:</label>
                  <select
                    value={videoBlock}
                    onChange={(e) => setVideoBlock(e.target.value as BlockCategory)}
                    className={`w-full p-2.5 rounded-xl border ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  >
                    <option value="listening">🎧 Аудирование (Listening)</option>
                    <option value="reading">📖 Чтение (Reading)</option>
                    <option value="grammar_vocabulary">📚 Грамматика и лексика</option>
                    <option value="writing">✍️ Письмо (Writing)</option>
                    <option value="speaking">🗣 Говорение (Speaking)</option>
                    <option value="free_webinars">🎁 Бесплатные вебинары</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-400">Месяц публикации:</label>
                  <select
                    value={videoMonth}
                    onChange={(e) => setVideoMonth(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  >
                    {ALL_COURSE_MONTHS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-400">Длительность (мм:сс):</label>
                  <input
                    type="text"
                    value={videoDuration}
                    onChange={(e) => setVideoDuration(e.target.value)}
                    placeholder="45:00"
                    className={`w-full p-2.5 rounded-xl border ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-400">Привязать домашку:</label>
                  <select
                    value={linkedHomeworkId}
                    onChange={(e) => setLinkedHomeworkId(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border ${isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                  >
                    <option value="none">Без домашки</option>
                    {homeworks.map(hw => <option key={hw.id} value={hw.id}>{hw.title} ({hw.month || 'Без месяца'})</option>)}
                  </select>
                </div>
              </div>

              {/* Video URL */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-400">Ссылка на видео (YouTube / MP4 / VK / Rutube):</label>
                <input
                  type="text"
                  value={videoUrl}
                  onChange={(e) => handleVideoUrlInputChange(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... или https://rutube.ru/..."
                  className={`w-full p-2.5 rounded-xl border font-mono text-[11px] ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-400">Ссылка на видео (Часть 2, опционально):</label>
                <input
                  type="text"
                  value={videoUrl2}
                  onChange={(e) => setVideoUrl2(e.target.value)}
                  placeholder="https://youtube.com/... (если есть вторая часть)"
                  className={`w-full p-2.5 rounded-xl text-xs border ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                />
              </div>

              {/* Thumbnail URL */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-400">Обложка урока (Image URL):</label>
                <input
                  type="text"
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/photo-..."
                  className={`w-full p-2.5 rounded-xl border font-mono text-[11px] ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="font-semibold text-slate-400">Описание урока:</label>
                <textarea
                  rows={3}
                  value={videoDescription}
                  onChange={(e) => setVideoDescription(e.target.value)}
                  placeholder="Подробно разбираем требования ФИПИ, типичные ошибки и ключевые фреймы..."
                  className={`w-full p-2.5 rounded-xl border resize-y ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </div>

              {/* TIMECODES MANAGER */}
              <div className="p-3 rounded-xl bg-black/20 space-y-2 border border-slate-700/50">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-sky-400 flex items-center space-x-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Таймкоды к ролику ({timecodes.length})</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateAiTimecodes}
                    disabled={isGeneratingTimecodes}
                    className="text-[10px] font-bold px-2.5 py-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-lg shadow-md flex items-center space-x-1 transition-all"
                  >
                    <Sparkles className={`w-3 h-3 text-amber-300 ${isGeneratingTimecodes ? 'animate-spin' : ''}`} />
                    <span>{isGeneratingTimecodes ? 'Думает...' : '✨ ИИ Авто-таймкоды'}</span>
                  </button>
                </div>

                <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                  {timecodes.map((tc, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-2 rounded-lg bg-black/30 text-[11px]"
                    >
                      <span className="font-mono text-amber-300 font-bold shrink-0 mr-2">{tc.timeStr}</span>
                      <span className="truncate text-slate-300">{tc.label}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTimecode(idx)}
                        className="text-rose-400 hover:text-rose-300 p-1 ml-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex items-center space-x-2 pt-1">
                  <input
                    type="text"
                    value={newTcTime}
                    onChange={(e) => setNewTcTime(e.target.value)}
                    placeholder="10:00"
                    className={`w-20 p-1.5 rounded-lg border font-mono text-[11px] ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  />
                  <input
                    type="text"
                    value={newTcLabel}
                    onChange={(e) => setNewTcLabel(e.target.value)}
                    placeholder="Описание блока (например: Ошибки в вводных словах)"
                    className={`flex-1 p-1.5 rounded-lg border text-[11px] ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleAddTimecode}
                    className="p-1.5 bg-sky-500 hover:bg-sky-600 text-white font-bold rounded-lg shrink-0 flex items-center space-x-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить</span>
                  </button>
                </div>
              </div>

              {/* MATERIALS / PDF ATTACHMENTS */}
              <div className="p-3 rounded-xl bg-black/20 space-y-2 border border-slate-700/50">
                <label className="font-bold text-emerald-400 flex items-center space-x-1">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Прикрепить материалы и конспекты PDF ({materials.length})</span>
                </label>

                <div className="space-y-1">
                  {materials.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-black/30 text-[11px]"
                    >
                      <span className="truncate text-slate-200">{m.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveMaterial(m.id)}
                        className="text-rose-400 hover:text-rose-300 p-1 ml-2"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <input
                    type="text"
                    value={newMatName}
                    onChange={(e) => setNewMatName(e.target.value)}
                    placeholder="Название (например: Таблица.pdf)"
                    className={`w-full p-2.5 rounded-xl text-xs border ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newMatLink}
                      onChange={(e) => setNewMatLink(e.target.value)}
                      placeholder="Ссылка на файл..."
                      className={`flex-1 p-2.5 rounded-xl text-xs border ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                    />
                    <label className={`cursor-pointer px-3 py-2.5 bg-sky-500/20 hover:bg-sky-500/30 text-sky-400 font-bold text-xs rounded-xl border border-sky-500/30 flex items-center shrink-0 transition-all ${isUploadingMaterial ? 'opacity-50 pointer-events-none' : ''}`}>
                      <UploadCloud className={`w-4 h-4 mr-1 ${isUploadingMaterial ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">{isUploadingMaterial ? 'Загрузка...' : 'С ПК'}</span>
                      <input type="file" accept=".pdf,.doc,.docx" className="hidden" disabled={isUploadingMaterial} onChange={handleMaterialFileUpload} />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddMaterialClick}
                    disabled={!newMatName.trim() || !newMatLink.trim()}
                    className="w-full py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center space-x-1"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>Прикрепить материал</span>
                  </button>
                </div>
              </div>

              {/* PUBLISH BUTTON */}
              <div className="flex items-center space-x-2">
                {editingWebinarId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWebinarId(null);
                      setVideoTitle('');
                      setVideoDescription('');
                      setVideoUrl('');
                      setThumbnailUrl('');
                      setLinkedHomeworkId('none');
                    }}
                    className="py-3 px-4 bg-slate-600 hover:bg-slate-500 text-white font-bold text-xs rounded-xl transition-all shrink-0"
                  >
                    Отмена
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-lg shadow-purple-600/30 transition-all flex items-center justify-center space-x-2"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{editingWebinarId ? 'Сохранить изменения' : 'Опубликовать ролик в платформе'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* LIST OF CURRENTLY PUBLISHED WEBINARS */}
          <div className="space-y-2">
            <h3 className="font-bold text-xs text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>Загруженные видеоуроки ({activeWebinars.length})</span>
            </h3>

            <div className="space-y-2">
              {activeWebinars.map((web) => (
                <div
                  key={web.id}
                  className={`p-3 rounded-xl border flex items-center justify-between ${
                    isDarkMode ? 'bg-[#17212b] border-slate-800' : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center space-x-3 overflow-hidden">
                    <img
                      src={web.thumbnailUrl}
                      alt={web.title}
                      className="w-14 h-10 object-cover rounded-lg shrink-0"
                    />
                    <div className="overflow-hidden">
                      <div className="flex items-center space-x-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 shrink-0">
                          {web.block === 'speaking'
                            ? '🗣 Говорение'
                            : web.block === 'writing'
                            ? '✍️ Письмо'
                            : web.block === 'grammar_vocabulary'
                            ? '📚 Грам. и лексика'
                            : web.block === 'listening'
                            ? '🎧 Аудирование'
                            : '📖 Чтение'}
                        </span>
                        <h4 className="font-bold text-xs truncate leading-snug">{web.title}</h4>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {web.duration} • {web.timecodes.length} таймкодов • {web.materials.length} PDF
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-1.5 ml-2 shrink-0">
                    <button
                      onClick={() => {
                        setEditingWebinarId(web.id);
                        setVideoTitle(web.title);
                        setVideoBlock(web.block);
                        setVideoMonth(web.month || getCurrentMonthLabel());
                        setVideoDescription(web.description);
                        setVideoUrl(web.videoUrl);
                        setVideoUrl2(web.videoUrlPart2 || '');
                        setThumbnailUrl(web.thumbnailUrl);
                        setVideoDuration(web.duration);
                        setTimecodes(web.timecodes.map(tc => ({ timeInSeconds: tc.timeInSeconds, label: tc.label, timeStr: '00:00' })));
                        setMaterials(web.materials || []);
                        setLinkedHomeworkId(web.linkedHomeworkId || 'none');
                        setAdminTab('upload_video');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="p-2 bg-sky-500/20 text-sky-400 hover:bg-sky-500/30 rounded-lg transition-colors"
                      title="Редактировать"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    {onDeleteWebinar && (
                      <button
                        onClick={() => handleTriggerDeleteWebinar(web.id, web.title)}
                        title="Удалить ролик"
                        className="p-2 text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: REVIEW SUBMISSIONS ================= */}
      {adminTab === 'review_hw' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => setReviewArchiveMode(false)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border ${!reviewArchiveMode ? 'bg-sky-500 text-white border-sky-500 shadow-md' : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'}`}
            >
              Свежие (актуальные)
            </button>
            <button
              type="button"
              onClick={() => setReviewArchiveMode(true)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border ${reviewArchiveMode ? 'bg-purple-600 text-white border-purple-600 shadow-md' : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'}`}
            >
              Архивные ДЗ (старые)
            </button>
          </div>

          {/* Submissions List Queue with Sub-Tabs */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-700/50 pb-2 flex-wrap gap-2">
              <div className="flex items-center space-x-2 flex-wrap gap-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setReviewSubTab('pending');
                    const firstPending = filteredReviewSubmissions.find((s) => s.status === 'pending');
                    if (firstPending) handleSelectSubmission(firstPending);
                    else setSelectedSubmission(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center space-x-1.5 transition-all ${
                    reviewSubTab === 'pending'
                      ? 'bg-amber-500 text-slate-900 shadow-md'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Очередь на проверку ({filteredReviewSubmissions.filter((s) => s.status === 'pending').length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setReviewSubTab('graded');
                    const firstGraded = filteredReviewSubmissions.find((s) => s.status === 'graded');
                    if (firstGraded) handleSelectSubmission(firstGraded);
                    else setSelectedSubmission(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center space-x-1.5 transition-all ${
                    reviewSubTab === 'graded'
                      ? 'bg-emerald-500 text-white shadow-md'
                      : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Сданные / Проверенные ДЗ ({filteredReviewSubmissions.filter((s) => s.status === 'graded').length})</span>
                </button>
              </div>

              {/* Review Filter Pills: All / HW / Simulator */}
              <div className="flex items-center space-x-1 bg-slate-800/80 p-1 rounded-xl border border-slate-700/50">
                <button
                  type="button"
                  onClick={() => {
                    setReviewFilter('all');
                    const firstMatch = activeSubmissions.find((s) => s.status === reviewSubTab);
                    if (firstMatch) handleSelectSubmission(firstMatch);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    reviewFilter === 'all'
                      ? 'bg-purple-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Все ({activeSubmissions.filter((s) => s.status === reviewSubTab).length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReviewFilter('hw');
                    const firstMatch = activeSubmissions.find(
                      (s) => s.status === reviewSubTab && !s.homeworkId.startsWith('hw-sim-')
                    );
                    if (firstMatch) handleSelectSubmission(firstMatch);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    reviewFilter === 'hw'
                      ? 'bg-purple-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Только ДЗ ({activeSubmissions.filter((s) => s.status === reviewSubTab && !s.homeworkId.startsWith('hw-sim-')).length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReviewFilter('simulator');
                    const firstMatch = activeSubmissions.find(
                      (s) => s.status === reviewSubTab && s.homeworkId.startsWith('hw-sim-')
                    );
                    if (firstMatch) handleSelectSubmission(firstMatch);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    reviewFilter === 'simulator'
                      ? 'bg-purple-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  🎙 Свободная практика ({activeSubmissions.filter((s) => s.status === reviewSubTab && s.homeworkId.startsWith('hw-sim-')).length})
                </button>
              </div>
            </div>

            {/* Submissions List */}
            {filteredReviewSubmissions.filter((s) => s.status === reviewSubTab).length === 0 ? (
              <div
                className={`p-6 text-center rounded-2xl border ${
                  isDarkMode ? 'bg-[#1e2c3a] border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-60" />
                <p className="font-bold text-xs">
                  {reviewSubTab === 'pending'
                    ? reviewFilter === 'simulator'
                      ? 'В очереди нет записей свободной практики тренажёра!'
                      : 'Все задания проверены! Очередь пуста.'
                    : 'Пока нет проверенных работ.'}
                </p>
              </div>
            ) : (
              <div className="flex space-x-2 overflow-x-auto no-scrollbar py-1">
                {filteredReviewSubmissions
                  .filter((s) => s.status === reviewSubTab)
                  .map((sub) => {
                    const hw = getHomeworkForSubmission(sub.homeworkId);
                    const isSelected = selectedSubmission?.id === sub.id;

                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => handleSelectSubmission(sub)}
                        className={`p-3 rounded-xl border text-left shrink-0 w-48 transition-all ${
                          isSelected
                            ? 'bg-purple-600 text-white border-purple-600 shadow-md'
                            : sub.status === 'pending'
                            ? isDarkMode
                              ? 'bg-amber-950/30 border-amber-500/40 text-slate-200'
                              : 'bg-amber-50 border-amber-300 text-slate-900'
                            : isDarkMode
                            ? 'bg-[#17212b] border-slate-800 text-slate-400'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] mb-1">
                          <div className="flex items-center">
                            <span className="font-bold truncate">{sub.studentName}</span>
                            {sub.isLate && <span className="text-[9px] px-1.5 py-0.5 ml-2 rounded bg-rose-500/20 text-rose-400 border border-rose-500/30">Опоздание</span>}
                          </div>
                          <span
                            className={`px-1.5 py-0.2 rounded font-extrabold ${
                              sub.status === 'pending' ? 'bg-amber-400 text-slate-900' : 'bg-emerald-500 text-white'
                            }`}
                          >
                            {sub.status === 'pending' ? 'Ждет' : 'Проверено'}
                          </span>
                        </div>
                        <h4 className="font-bold text-xs truncate leading-snug">
                          {sub.homeworkId.startsWith('hw-sim-')
                            ? '🎙 Тренажёр устной части'
                            : hw?.title || 'Домашнее задание'}
                        </h4>
                        <p className="text-[10px] opacity-80 mt-1">{sub.submittedAt}</p>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Selected Submission Review Interface */}
          {selectedSubmission && (
            <div
              className={`p-4 rounded-2xl border space-y-4 shadow-md ${
                isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              {/* Student Info Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-700">
                <div>
                  <div className="flex items-center flex-wrap gap-2">
                    <h3 className="font-bold text-sm">{selectedSubmission.studentName}</h3>
                    {selectedSubmission.isLate && (
                      <span className="text-[10px] font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">Сдано с опозданием</span>
                    )}
                  </div>
                  <p className="text-xs text-sky-400">
                    Задание: {getHomeworkForSubmission(selectedSubmission.homeworkId)?.title}
                  </p>
                </div>
                <div className="flex items-center space-x-3 shrink-0">
                  <span className="text-xs text-slate-400 font-mono">
                    Сдано: {selectedSubmission.submittedAt && selectedSubmission.submittedAt !== 'Только что' && selectedSubmission.submittedAt !== 'Ранее' ? selectedSubmission.submittedAt : getFormattedDateTime()}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      handleTriggerDeleteSubmission(selectedSubmission.id, selectedSubmission.studentName);
                      setSelectedSubmission(null);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-bold text-xs border border-rose-500/30 transition-colors flex items-center space-x-1"
                    title="Удалить работу ученика"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                    <span>Удалить ДЗ</span>
                  </button>
                </div>
              </div>

              {/* TASK CONDITION / PROMPT DISPLAY */}
              {(() => {
                const hw = getHomeworkForSubmission(selectedSubmission.homeworkId);
                return hw ? (
                  <div className="p-3.5 rounded-xl bg-slate-800/50 border border-slate-700/50 space-y-2 mb-4">
                    <h4 className="text-xs font-bold text-slate-300 flex items-center space-x-1.5">
                      <BookOpen className="w-4 h-4 text-sky-400" />
                      <span>Условие задания:</span>
                    </h4>
                    
                    {/* Общее описание */}
                    {hw.description && (
                      <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">
                        {hw.description}
                      </p>
                    )}

                    {/* Специфичные данные для Speaking */}
                    {hw.type === 'speaking' && hw.speakingPrompt && (
                      <div className="space-y-2 pt-1 border-t border-slate-700/50">
                        <p className="text-xs text-slate-300 italic">{hw.speakingPrompt.textPrompt}</p>
                        {hw.speakingPrompt.imageUrl && (
                          <img 
                            src={hw.speakingPrompt.imageUrl} 
                            alt="Prompt" 
                            className="rounded-lg max-h-40 object-contain border border-slate-700 bg-black/40"
                          />
                        )}
                      </div>
                    )}

                    {/* Специфичные данные для Written (Эссе/Письмо) */}
                    {hw.type === 'written' && hw.writtenPrompt && (
                      <div className="space-y-1 pt-1 border-t border-slate-700/50">
                        <p className="text-xs text-amber-200/90 font-medium">{hw.writtenPrompt.taskTitle}</p>
                        <p className="text-xs text-slate-300">{hw.writtenPrompt.instructions}</p>
                      </div>
                    )}
                  </div>
                ) : null;
              })()}

              {/* WORK CONTENT DISPLAY */}
              {/* Speaking Audio Review */}
              {selectedSubmission.type === 'speaking' && (
                <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-2">
                  <h4 className="text-xs font-bold text-sky-400 flex items-center space-x-1.5">
                    <Mic className="w-4 h-4" />
                    <span>Запись ответа ученика</span>
                  </h4>

                  {Boolean(selectedSubmission.speakingAudioUrl && selectedSubmission.speakingAudioUrl.trim()) ? (
                    <div className="flex items-center space-x-3 bg-black/30 p-2.5 rounded-xl">
                      <audio
                        ref={studentAudioRef}
                        src={selectedSubmission.speakingAudioBase64 || selectedSubmission.speakingAudioUrl}
                        controls
                        className="w-full h-8 accent-sky-500"
                      />

                      <div className="flex items-center space-x-1">
                        {[1.0, 1.25, 1.5].map((sp) => (
                          <button
                            key={sp}
                            onClick={() => {
                              setPlaybackSpeed(sp);
                              if (studentAudioRef.current) {
                                studentAudioRef.current.playbackRate = sp;
                              }
                            }}
                            className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                              playbackSpeed === sp ? 'bg-sky-500 text-white' : 'text-slate-400'
                            }`}
                          >
                            {sp}x
                          </button>
                        ))}
                      </div>

                      <label
                        className="cursor-pointer p-1.5 text-slate-400 hover:text-sky-300 rounded-lg hover:bg-sky-500/10 transition-colors shrink-0"
                        title="Прикрепить или обновить аудиозапись от ученика"
                      >
                        <Paperclip className="w-4 h-4" />
                        <input
                          type="file"
                          accept="audio/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const res = await uploadFileToServer(file);
                              if (res.url) {
                                onGradeSubmission(selectedSubmission.id, {
                                  speakingAudioUrl: res.url,
                                });
                              }
                            } catch (err) {
                              console.error('Failed to attach speaking audio:', err);
                            }
                          }}
                        />
                      </label>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">Аудиозапись не прикреплена</p>
                  )}
                </div>
              )}

              {/* Written Essay Review (Photos shown here ONLY if there are no separate individual tasks) */}
              {selectedSubmission.type === 'written' && (
                <div className="space-y-3">
                  {selectedSubmission.essayText && (
                    <div className="space-y-1">
                      <h4 className="text-xs font-bold text-slate-300">Текст работы ученика:</h4>
                      <div className="p-3.5 rounded-xl bg-black/20 text-xs leading-relaxed max-h-48 overflow-y-auto whitespace-pre-line border border-slate-700/50">
                        {selectedSubmission.essayText}
                      </div>
                    </div>
                  )}

                  {/* Photos submitted by student for assignments without separate tasks */}
                  {selectedSubmission.writtenImageUrls &&
                    selectedSubmission.writtenImageUrls.length > 0 &&
                    !Boolean(getHomeworkForSubmission(selectedSubmission.homeworkId)?.tasks?.length) && (
                      <div className="space-y-1.5">
                        <h4 className="text-xs font-bold text-sky-400">
                          📷 Прикрепленные фото работы ({selectedSubmission.writtenImageUrls.length}):
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {selectedSubmission.writtenImageUrls.map((imgUrl, imgIdx) => (
                            <a
                              key={imgIdx}
                              href={imgUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block rounded-xl overflow-hidden border border-slate-700 aspect-square group relative"
                            >
                              <img
                                src={imgUrl}
                                alt={`Страница ${imgIdx + 1}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/70 text-[9px] text-white rounded">
                                Стр. {imgIdx + 1}
                              </span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              )}

              {/* Multi-Task Answers Review */}
              {(() => {
                const targetHw = getHomeworkForSubmission(selectedSubmission.homeworkId);
                const hasTasks = Boolean(targetHw?.tasks && targetHw.tasks.length > 0);
                const hasTaskAnswers = Boolean(
                  selectedSubmission.taskAnswers && Object.keys(selectedSubmission.taskAnswers).length > 0
                );

                if (!hasTasks && !hasTaskAnswers) return null;

                return (
                  <div className="space-y-2.5 p-3 rounded-xl bg-purple-950/30 border border-purple-500/30">
                    <h4 className="text-xs font-bold text-purple-300">
                      📋 Ответы по индивидуальным заданиям:
                    </h4>
                    <div className="space-y-2.5">
                      {hasTasks
                        ? targetHw!.tasks!.map((task, idx) => {
                            const ans: any = selectedSubmission.taskAnswers?.[task.id] || {};
                            const explicitTaskImages = (ans?.imageUrls && Array.isArray(ans.imageUrls)) ? ans.imageUrls : [];
                            const fallbackTaskImages = (!explicitTaskImages.length && selectedSubmission.writtenImageUrls && selectedSubmission.writtenImageUrls[idx])
                              ? [selectedSubmission.writtenImageUrls[idx]]
                              : [];
                            const taskImages: string[] = explicitTaskImages.length > 0 ? explicitTaskImages : fallbackTaskImages;
                            const isSpeakingTask = task.taskType === 'speaking' || task.block === 'speaking';
                            const isSingleSpeakingTask = Boolean(
                              targetHw?.tasks?.length === 1 ||
                              targetHw?.tasks?.filter(t => t.taskType === 'speaking' || t.block === 'speaking').length === 1
                            );
                            const taskVoiceUrl = (ans.voiceAudioUrl && ans.voiceAudioUrl.trim()) || (isSingleSpeakingTask && selectedSubmission.speakingAudioUrl ? selectedSubmission.speakingAudioUrl : undefined);
                            const taskVoiceBase64 = (ans.voiceAudioBase64 && ans.voiceAudioBase64.trim()) || (isSingleSpeakingTask && selectedSubmission.speakingAudioBase64 ? selectedSubmission.speakingAudioBase64 : undefined);
                            const hasTaskVoice = Boolean(
                              taskVoiceUrl ||
                              taskVoiceBase64 ||
                              isSpeakingTask ||
                              selectedSubmission.reRecordRequestedTaskIds?.includes(task.id)
                            );
                            const hasAnyStudentInput = Boolean(
                              (!isSpeakingTask && ans.textAnswer && ans.textAnswer.trim()) ||
                              (!isSpeakingTask && taskImages.length > 0) ||
                              hasTaskVoice ||
                              (ans.gapInputs && ans.gapInputs.length > 0) ||
                              (ans.qnaInputs && Object.keys(ans.qnaInputs).length > 0) ||
                              ans.selectedOptionIndex !== undefined
                            );

                            return (
                              <div
                                key={task.id || idx}
                                className="p-3 rounded-xl bg-black/30 border border-slate-700/80 text-xs space-y-2"
                              >
                                <div className="flex items-center justify-between border-b border-slate-700/50 pb-1.5">
                                  <span className="font-bold text-purple-300">
                                    {task.taskNumber && task.taskNumber !== 'Без номера'
                                      ? task.taskNumber
                                      : `Задание #${idx + 1}`}
                                  </span>
                                  {task.block && (
                                    <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20 font-medium">
                                      {task.block === 'speaking'
                                        ? '🗣 Говорение'
                                        : task.block === 'grammar_vocabulary'
                                        ? '📝 Грам. и лексика'
                                        : task.block === 'writing'
                                        ? '✍️ Письмо'
                                        : task.block === 'listening'
                                        ? '🎧 Аудирование'
                                        : '📖 Чтение'}
                                    </span>
                                  )}
                                </div>

                                {task.taskPrompt && (
                                  <p className="text-[11px] text-slate-400 italic whitespace-pre-wrap">
                                    Условие: {task.taskPrompt}
                                  </p>
                                )}

                                {/* Teacher condition images */}
                                {Boolean(task.taskImageUrls && task.taskImageUrls.length > 0) && (
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                                    {task.taskImageUrls.map((imgUrl, imgIdx) => (
                                      <a key={imgIdx} href={imgUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg overflow-hidden border border-slate-700 aspect-video block bg-black/40">
                                        <img src={imgUrl} alt={`Условие ${imgIdx + 1}`} className="w-full h-full object-cover" />
                                      </a>
                                    ))}
                                  </div>
                                )}
                                {task.taskFileLink && (
                                  <div className="text-[11px] text-indigo-300">
                                    <a href={task.taskFileLink} target="_blank" rel="noopener noreferrer" className="hover:underline flex items-center gap-1">
                                      <Paperclip className="w-3.5 h-3.5" />
                                      <span>Файл к заданию: {task.taskFileName || 'Открыть документ'}</span>
                                    </a>
                                  </div>
                                )}

                                {/* Teacher Voice condition player: ALWAYS shown under each task if present (except listening_match where external link is shown) */}
                                {task.taskType !== 'listening_match' && Boolean(task.taskAudioUrl && task.taskAudioUrl.trim()) ? (
                                  <div className="p-2.5 rounded-xl bg-sky-950/50 border border-sky-500/40 space-y-1.5 my-1.5">
                                    <div className="flex items-center justify-between text-[11px] font-bold text-sky-400">
                                      <span className="flex items-center space-x-1.5">
                                        <Volume2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                                        <span>🎙 Голосовое от вас (условие задачи):</span>
                                      </span>
                                      <span className="text-[10px] text-slate-400 font-normal">Условие к номеру</span>
                                    </div>
                                    <audio controls src={task.taskAudioUrl} className="w-full h-8 accent-sky-500" />
                                  </div>
                                ) : null}

                                {hasAnyStudentInput ? (
                                  <div className="space-y-1.5 pt-0.5">
                                    {ans.textAnswer && !isSpeakingTask && (
                                      <div>
                                        <span className="text-[10px] text-slate-400 font-semibold block">Ответ ученика:</span>
                                        <p className="text-slate-200 bg-slate-800/40 p-2 rounded-lg border border-slate-700/40 leading-relaxed whitespace-pre-line">
                                          {ans.textAnswer}
                                        </p>
                                      </div>
                                    )}
                                    {task.taskType === 'gap_fill' && task.correctAnswer && (
                                      <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20 text-[11px] space-y-1">
                                        <div className="flex items-center justify-between">
                                          <span className="text-purple-300 font-medium">Правильный ответ:</span>
                                          <span className="font-bold text-white bg-purple-900/60 px-2 py-0.5 rounded border border-purple-500/30">
                                            {task.correctAnswer}
                                          </span>
                                        </div>
                                        {ans?.textAnswer && (
                                          <div className="flex items-center gap-1.5 pt-0.5">
                                            <span className="text-slate-400 text-[10px]">Результат автопроверки:</span>
                                            {ans.textAnswer.trim().toLowerCase() === task.correctAnswer.trim().toLowerCase() ? (
                                              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/30">
                                                ✅ Совпал верно
                                              </span>
                                            ) : (
                                              <span className="text-[10px] font-bold text-rose-400 bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/30">
                                                ❌ Не совпал
                                              </span>
                                            )}
                                          </div>
                                        )}
                                        {task.explanation && (
                                          <p className="text-[10px] text-slate-400 italic pt-0.5">
                                            Пояснение: {task.explanation}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                    {task.taskType === 'ege_gap_fill' && task.egeItems && task.egeItems.length > 0 && (
                                      <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs space-y-2">
                                        <div className="flex items-center justify-between font-bold text-indigo-300 text-[11px]">
                                          <span>Разбор абзацев (ЕГЭ 19–29):</span>
                                          <span className="text-slate-400 font-normal">{task.egeItems.length} заданий</span>
                                        </div>
                                        <div className="space-y-1.5">
                                          {task.egeItems.map((item) => {
                                            const studentAnswer = (ans?.egeAnswers?.[item.id] || '').trim();
                                            const isMatch = studentAnswer.toLowerCase() === item.correctAnswer.trim().toLowerCase();
                                            return (
                                              <div key={item.id} className="p-2 rounded-lg bg-black/30 border border-slate-700/60 flex items-center justify-between gap-2 text-[11px]">
                                                <div className="flex items-center gap-2">
                                                  <span className="w-6 h-6 rounded border border-slate-500 flex items-center justify-center font-bold text-slate-300 shrink-0 text-[11px]">
                                                    {item.number}
                                                  </span>
                                                  <div>
                                                    <div className="flex items-center gap-1.5">
                                                      <span className="text-slate-400 text-[10px]">Ответ:</span>
                                                      <span className={`font-bold ${isMatch ? 'text-emerald-400' : 'text-rose-400'}`}>
                                                        {studentAnswer || '(нет ответа)'}
                                                      </span>
                                                      {isMatch ? (
                                                        <span className="text-[10px] text-emerald-400 font-bold">✅</span>
                                                      ) : (
                                                        <span className="text-[10px] text-rose-400 font-bold">❌</span>
                                                      )}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                                                      <span>Базовое: <b className="text-slate-300 font-mono">{item.baseWord}</b></span>
                                                      <span>|</span>
                                                      <span>Верно: <b className="text-emerald-300 font-mono">{item.correctAnswer}</b></span>
                                                    </div>
                                                  </div>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                    {task.taskType === 'text_bank' && task.gapAnswers && task.gapAnswers.length > 0 && (
                                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-2">
                                        <div className="flex items-center justify-between font-bold text-amber-300 text-[11px]">
                                          <span>Проверка текста с банком слов:</span>
                                          <span className="text-slate-400 font-normal">{task.gapAnswers.length} пропусков</span>
                                        </div>
                                        {task.wordBank && (
                                          <div className="text-[10px] text-amber-200 bg-amber-500/10 px-2 py-1 rounded border border-amber-500/20">
                                            Банк слов: {task.wordBank}
                                          </div>
                                        )}
                                        <div className="space-y-1.5">
                                          {task.gapAnswers.map((targetAns, aIdx) => {
                                            const studentAns = (ans?.gapInputs?.[aIdx] || '').trim();
                                            const isMatch = studentAns.toLowerCase() === targetAns.trim().toLowerCase();
                                            return (
                                              <div key={aIdx} className="p-2 rounded-lg bg-black/30 border border-slate-700/60 flex items-center justify-between gap-2 text-[11px]">
                                                <div className="flex items-center gap-2">
                                                  <span className="w-6 h-6 rounded border border-amber-500/40 flex items-center justify-center font-bold text-amber-300 shrink-0 text-[11px]">
                                                    №{aIdx + 1}
                                                  </span>
                                                  <div>
                                                    <div className="flex items-center gap-1.5">
                                                      <span className="text-slate-400 text-[10px]">Ответ:</span>
                                                      <span className={`font-bold ${isMatch ? 'text-emerald-400' : 'text-rose-400'}`}>
                                                        {studentAns || '(нет ответа)'}
                                                      </span>
                                                      {isMatch ? (
                                                        <span className="text-[10px] text-emerald-400 font-bold">✅</span>
                                                      ) : (
                                                        <span className="text-[10px] text-rose-400 font-bold">❌</span>
                                                      )}
                                                    </div>
                                                    <div className="text-[10px] text-slate-400">
                                                      Верно: <b className="text-emerald-300 font-mono">{targetAns}</b>
                                                    </div>
                                                  </div>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                    {task.taskType === 'qna' && task.qnaItems && task.qnaItems.length > 0 && (
                                      <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-xs space-y-2">
                                        <div className="flex items-center justify-between font-bold text-cyan-300 text-[11px]">
                                          <span>Вопрос-Ответ:</span>
                                          <span className="text-slate-400 font-normal">{task.qnaItems.length} вопросов</span>
                                        </div>
                                        <div className="space-y-1.5">
                                          {task.qnaItems.map((item, qIdx) => {
                                            const studentAns = (ans?.qnaInputs?.[item.id] || '').trim();
                                            const isMatch = studentAns.toLowerCase() === item.correctAnswer.trim().toLowerCase();
                                            return (
                                              <div key={item.id || qIdx} className="p-2 rounded-lg bg-black/30 border border-slate-700/60 flex items-center justify-between gap-2 text-[11px]">
                                                <div className="space-y-0.5">
                                                  <p className="text-slate-300 font-medium">{qIdx + 1}. {item.question}</p>
                                                  <div className="flex items-center gap-1.5">
                                                    <span className="text-slate-400 text-[10px]">Ответ:</span>
                                                    <span className={`font-bold ${isMatch ? 'text-emerald-400' : 'text-rose-400'}`}>
                                                      {studentAns || '(нет ответа)'}
                                                    </span>
                                                    {isMatch ? (
                                                      <span className="text-[10px] text-emerald-400 font-bold">✅</span>
                                                    ) : (
                                                      <span className="text-[10px] text-rose-400 font-bold">❌</span>
                                                    )}
                                                    <span className="text-slate-500">|</span>
                                                    <span className="text-[10px] text-slate-400">
                                                      Верно: <b className="text-emerald-300 font-mono">{item.correctAnswer}</b>
                                                    </span>
                                                  </div>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}
                                    {task.taskType === 'bracket_gaps' && (
                                      <div className="p-2.5 rounded-xl bg-teal-500/10 border border-teal-500/20 text-xs space-y-2">
                                        {(() => {
                                          const answers = task.bracketAnswers && task.bracketAnswers.length > 0
                                            ? task.bracketAnswers
                                            : Array.from((task.bracketText || '').matchAll(/\[(.*?)\]/g)).map((m) => m[1].trim()).filter(Boolean);
                                          const studentInputs = ans?.gapInputs || [];
                                          const normalize = (w: string) => w.trim().toLowerCase().replace(/['’`]/g, "'");
                                          const correctCount = answers.filter((target, i) => normalize(studentInputs[i] || '') === normalize(target)).length;

                                          return (
                                            <>
                                              <div className="flex items-center justify-between font-bold text-teal-300 text-[11px]">
                                                <span>Проверка инлайн-пропусков [в скобках]:</span>
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                  answers.length > 0 && correctCount === answers.length
                                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                                }`}>
                                                  Верно {correctCount} из {answers.length}
                                                </span>
                                              </div>

                                              <div className="space-y-1.5">
                                                {answers.map((targetAns, aIdx) => {
                                                  const studentAns = (studentInputs[aIdx] || '').trim();
                                                  const isMatch = normalize(studentAns) === normalize(targetAns);
                                                  return (
                                                    <div
                                                      key={aIdx}
                                                      className="p-2 rounded-lg bg-black/30 border border-slate-700/60 flex items-center justify-between gap-2 text-[11px]"
                                                    >
                                                      <div className="flex items-center gap-2">
                                                        <span className="w-6 h-6 rounded border border-teal-500/40 flex items-center justify-center font-bold text-teal-300 shrink-0 text-[11px]">
                                                          №{aIdx + 1}
                                                        </span>
                                                        <div>
                                                          <div className="flex items-center gap-1.5">
                                                            <span className="text-slate-400 text-[10px]">Ответ:</span>
                                                            <span className={`font-bold ${isMatch ? 'text-emerald-400' : 'text-rose-400'}`}>
                                                              {studentAns || '(нет ответа)'}
                                                            </span>
                                                            {isMatch ? (
                                                              <span className="text-[10px] text-emerald-400 font-bold">✅</span>
                                                            ) : (
                                                              <span className="text-[10px] text-rose-400 font-bold">❌</span>
                                                            )}
                                                          </div>
                                                          <div className="text-[10px] text-slate-400">
                                                            Верно: <b className="text-emerald-300 font-mono">{targetAns}</b>
                                                          </div>
                                                        </div>
                                                      </div>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    )}

                                    {/* Match Headings Review */}
                                    {task.taskType === 'match_headings' && (
                                      <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs space-y-2 mt-2">
                                        {(() => {
                                          const paragraphs = task.paragraphs || [];
                                          const correctMap = task.correctAnswers || {};
                                          const studentInputs = ans?.matchHeadingsInputs || {};
                                          const correctCount = paragraphs.filter((p) => (studentInputs[p.letter] || '').trim() === (correctMap[p.letter] || '').trim()).length;

                                          return (
                                            <>
                                              <div className="flex items-center justify-between font-bold text-indigo-300 text-[11px]">
                                                <span>Проверка соответствия заголовков (Задание 10):</span>
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                  paragraphs.length > 0 && correctCount === paragraphs.length
                                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                                }`}>
                                                  Верно {correctCount} из {paragraphs.length}
                                                </span>
                                              </div>
                                              <div className="flex flex-wrap gap-2 pt-1">
                                                {paragraphs.map((p) => {
                                                  const letter = p.letter;
                                                  const studentVal = (studentInputs[letter] || '').trim();
                                                  const correctVal = (correctMap[letter] || '').trim();
                                                  const isMatch = studentVal !== '' && studentVal === correctVal;
                                                  const headingText = task.headings?.[parseInt(correctVal, 10) - 1] || '';
                                                  return (
                                                    <div key={letter} className="p-2 rounded-lg bg-black/40 border border-slate-700/80 flex flex-col space-y-1 min-w-[100px] text-[11px]">
                                                      <div className="flex items-center justify-between">
                                                        <span className="font-extrabold text-indigo-400">Текст {letter}:</span>
                                                        {isMatch ? (
                                                          <span className="text-[10px] text-emerald-400 font-bold">✅</span>
                                                        ) : (
                                                          <span className="text-[10px] text-rose-400 font-bold">❌</span>
                                                        )}
                                                      </div>
                                                      <div className="text-[11px]">
                                                        Ответ: <b className={isMatch ? 'text-emerald-400 font-mono' : 'text-rose-400 font-mono'}>{studentVal || '—'}</b>
                                                      </div>
                                                      <div className="text-[10px] text-slate-400">
                                                        Верно: <b className="text-emerald-300 font-mono">{correctVal}</b>
                                                        {headingText && <span className="block text-[9px] text-slate-400 truncate max-w-[140px]" title={headingText}>{headingText}</span>}
                                                      </div>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    )}

                                    {/* Sentence Gaps Review */}
                                    {task.taskType === 'sentence_gaps' && (
                                      <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/20 text-xs space-y-2 mt-2">
                                        {(() => {
                                          const letters = Object.keys(task.correctAnswers || {}).length > 0
                                            ? Object.keys(task.correctAnswers!).sort()
                                            : ['A', 'B', 'C', 'D', 'E', 'F'];
                                          const correctMap = task.correctAnswers || {};
                                          const studentInputs = ans?.sentenceGapsInputs || ans?.matchHeadingsInputs || {};
                                          const correctCount = letters.filter((l) => (studentInputs[l] || '').trim() === (correctMap[l] || '').trim()).length;

                                          return (
                                            <>
                                              <div className="flex items-center justify-between font-bold text-sky-300 text-[11px]">
                                                <span>Проверка заполнения пропусков (Задание 11):</span>
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                  letters.length > 0 && correctCount === letters.length
                                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                                }`}>
                                                  Верно {correctCount} из {letters.length}
                                                </span>
                                              </div>
                                              <div className="flex flex-wrap gap-2 pt-1">
                                                {letters.map((letter) => {
                                                  const studentVal = (studentInputs[letter] || '').trim();
                                                  const correctVal = (correctMap[letter] || '').trim();
                                                  const isMatch = studentVal !== '' && studentVal === correctVal;
                                                  const partText = task.sentenceParts?.[parseInt(correctVal, 10) - 1] || '';
                                                  return (
                                                    <div key={letter} className="p-2 rounded-lg bg-black/40 border border-slate-700/80 flex flex-col space-y-1 min-w-[100px] text-[11px]">
                                                      <div className="flex items-center justify-between">
                                                        <span className="font-extrabold text-sky-400">Пропуск {letter}:</span>
                                                        {isMatch ? (
                                                          <span className="text-[10px] text-emerald-400 font-bold">✅</span>
                                                        ) : (
                                                          <span className="text-[10px] text-rose-400 font-bold">❌</span>
                                                        )}
                                                      </div>
                                                      <div className="text-[11px]">
                                                        Ответ: <b className={isMatch ? 'text-emerald-400 font-mono' : 'text-rose-400 font-mono'}>{studentVal || '—'}</b>
                                                      </div>
                                                      <div className="text-[10px] text-slate-400">
                                                        Верно: <b className="text-emerald-300 font-mono">{correctVal}</b>
                                                        {partText && <span className="block text-[9px] text-slate-400 truncate max-w-[140px]" title={partText}>{partText}</span>}
                                                      </div>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    )}

                                    {/* Listening Match Review */}
                                    {task.taskType === 'listening_match' && (
                                      <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs space-y-2 mt-2">
                                        {(() => {
                                          const letters = Object.keys(task.correctAnswers || {}).length > 0
                                            ? Object.keys(task.correctAnswers!).sort()
                                            : ['A', 'B', 'C', 'D', 'E', 'F'];
                                          const correctMap = task.correctAnswers || {};
                                          const studentInputs = ans?.listeningMatchInputs || {};
                                          const correctCount = letters.filter((l) => (studentInputs[l] || '').trim() === (correctMap[l] || '').trim()).length;

                                          return (
                                            <>
                                              {(task.audioUrl || task.taskAudioUrl) && (
                                                <a
                                                  href={(() => {
                                                    const raw = (task.audioUrl || task.taskAudioUrl || '').trim();
                                                    return /^(https?:\/\/|\/|data:|blob:)/i.test(raw) ? raw : `https://${raw}`;
                                                  })()}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 hover:text-emerald-200 hover:underline mb-1"
                                                >
                                                  <ExternalLink className="w-3.5 h-3.5" />
                                                  <span>Открыть ссылку на аудиозапись</span>
                                                </a>
                                              )}
                                              <div className="flex items-center justify-between font-bold text-emerald-300 text-[11px]">
                                                <span>Проверка соответствия высказываний (Задание 1 Аудирование):</span>
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                  letters.length > 0 && correctCount === letters.length
                                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                                }`}>
                                                  Верно {correctCount} из {letters.length}
                                                </span>
                                              </div>
                                              <div className="flex flex-wrap gap-2 pt-1">
                                                {letters.map((letter) => {
                                                  const studentVal = (studentInputs[letter] || '').trim();
                                                  const correctVal = (correctMap[letter] || '').trim();
                                                  const isMatch = studentVal !== '' && studentVal === correctVal;
                                                  const statementText = task.statements?.[parseInt(correctVal, 10) - 1] || '';
                                                  return (
                                                    <div key={letter} className="p-2 rounded-lg bg-black/40 border border-slate-700/80 flex flex-col space-y-1 min-w-[100px] text-[11px]">
                                                      <div className="flex items-center justify-between">
                                                        <span className="font-extrabold text-emerald-400">Говорящий {letter}:</span>
                                                        {isMatch ? (
                                                          <span className="text-[10px] text-emerald-400 font-bold">✅</span>
                                                        ) : (
                                                          <span className="text-[10px] text-rose-400 font-bold">❌</span>
                                                        )}
                                                      </div>
                                                      <div className="text-[11px]">
                                                        Ответ: <b className={isMatch ? 'text-emerald-400 font-mono' : 'text-rose-400 font-mono'}>{studentVal || '—'}</b>
                                                      </div>
                                                      <div className="text-[10px] text-slate-400">
                                                        Верно: <b className="text-emerald-300 font-mono">{correctVal}</b>
                                                        {statementText && <span className="block text-[9px] text-slate-400 truncate max-w-[140px]" title={statementText}>{statementText}</span>}
                                                      </div>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </>
                                          );
                                        })()}
                                      </div>
                                    )}

                                    {/* Voice Answer */}
                                    {hasTaskVoice && (
                                      <div className="p-2.5 rounded-xl bg-slate-900/60 border border-emerald-500/30 space-y-2 mt-2">
                                        <span className="text-[11px] text-emerald-400 font-bold block flex items-center space-x-1.5">
                                          <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                          <span>🗣 Голосовой ответ ученика на {task.taskNumber && task.taskNumber !== 'Без номера' ? task.taskNumber : `Задание #${idx + 1}`}:</span>
                                        </span>
                                        {Boolean(taskVoiceUrl || taskVoiceBase64) ? (
                                          <TaskVoiceAudioPlayer
                                            voiceAudioUrl={taskVoiceUrl}
                                            voiceAudioBase64={taskVoiceBase64}
                                            taskId={task.id}
                                            submission={selectedSubmission}
                                            onGradeSubmission={handleTeacherGradeSubmission}
                                            onAutoScoreTask={(tId, score, comment) => {
                                              setTaskFeedbacks((prev) => ({
                                                ...prev,
                                                [tId]: { score, comment },
                                              }));
                                            }}
                                            isDarkMode={isDarkMode}
                                          />
                                        ) : (
                                          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center space-x-2">
                                            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                                            <span>Ученик ещё не сдал голосовой ответ на это задание</span>
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {/* Solution Photos for this task */}
                                    {taskImages.length > 0 && !isSpeakingTask && (
                                      <div className="space-y-1.5 pt-1">
                                        <div className="flex items-center justify-between">
                                          <span className="text-[11px] font-bold text-sky-400 flex items-center space-x-1.5">
                                            <ImageIcon className="w-3.5 h-3.5" />
                                            <span>📷 Фото решения к заданию #{idx + 1} ({taskImages.length}):</span>
                                          </span>
                                          <span className="text-[10px] text-slate-400">Нажмите для просмотра</span>
                                        </div>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                          {taskImages.map((imgUrl: string, imgIdx: number) => (
                                            <a
                                              key={imgIdx}
                                              href={imgUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="group relative block rounded-xl overflow-hidden border border-sky-500/30 bg-black/40 aspect-square hover:border-sky-400 transition-all shadow-md"
                                              title="Открыть фото решения в полном размере"
                                            >
                                              <img
                                                src={imgUrl}
                                                alt={`Решение задания #${idx + 1}`}
                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                              />
                                              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-2">
                                                <span className="text-[10px] text-white font-bold flex items-center space-x-1">
                                                  <ExternalLink className="w-3 h-3" />
                                                  <span>Открыть ↗</span>
                                                </span>
                                              </div>
                                              <span className="absolute top-1.5 left-1.5 px-2 py-0.5 bg-black/75 backdrop-blur-sm text-[10px] text-sky-300 rounded-md font-mono border border-sky-500/20 font-semibold">
                                                {taskImages.length > 1 ? `Стр. ${imgIdx + 1}` : `Фото #${idx + 1}`}
                                              </span>
                                            </a>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <p className="text-slate-500 italic text-[11px]">
                                    Ученик не дал ответ на это задание
                                  </p>
                                )}

                                {/* Teacher Grading Interface for this task */}
                                <div className="mt-2.5 pt-2.5 border-t border-purple-500/20 bg-purple-950/20 p-2.5 rounded-xl space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-purple-300">
                                      Оценка за задание:
                                    </span>
                                    <div className="flex items-center space-x-1.5">
                                      <span className="text-[10px] text-slate-400">Балл:</span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        placeholder="Балл (0-100)"
                                        value={taskFeedbacks[task.id]?.score != null && !isNaN(taskFeedbacks[task.id]!.score!) ? taskFeedbacks[task.id]!.score! : ''}
                                        onChange={(e) => {
                                          const raw = e.target.value.trim();
                                          const val = raw === '' ? null : (isNaN(Number(raw)) ? null : Number(raw));
                                          setTaskFeedbacks((prev) => ({
                                            ...prev,
                                            [task.id]: {
                                              ...prev[task.id],
                                              score: val,
                                            },
                                          }));
                                        }}
                                        className={`w-28 px-2 py-1 text-xs rounded-lg border text-center font-bold ${
                                          isDarkMode
                                            ? 'bg-[#17212b] border-slate-700 text-white'
                                            : 'bg-white border-slate-300 text-slate-900'
                                        }`}
                                      />
                                    </div>
                                  </div>
                                  <div>
                                    <textarea
                                      rows={2}
                                      placeholder="Комментарий учителя к конкретному заданию..."
                                      value={taskFeedbacks[task.id]?.comment || ''}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setTaskFeedbacks((prev) => ({
                                          ...prev,
                                          [task.id]: {
                                            ...prev[task.id],
                                            comment: val,
                                          },
                                        }));
                                      }}
                                      className={`w-full p-2 text-xs rounded-lg border leading-relaxed ${
                                        isDarkMode
                                          ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500'
                                          : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                      }`}
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        : Object.entries(selectedSubmission.taskAnswers || {}).map(([taskId, ans]: [string, any], aIdx) => (
                            <div
                              key={taskId}
                              className="p-2.5 rounded-lg bg-black/30 border border-slate-700 text-xs space-y-2"
                            >
                              <span className="font-bold text-purple-400">Задание #{aIdx + 1}:</span>
                              {ans.textAnswer && <p className="text-slate-200">{ans.textAnswer}</p>}
                              {Boolean(
                                (ans.voiceAudioUrl && ans.voiceAudioUrl.trim()) ||
                                (ans.voiceAudioBase64 && ans.voiceAudioBase64.trim())
                              ) && (
                                <TaskVoiceAudioPlayer
                                  voiceAudioUrl={ans.voiceAudioUrl}
                                  voiceAudioBase64={ans.voiceAudioBase64}
                                  taskId={taskId}
                                  submission={selectedSubmission}
                                  onGradeSubmission={handleTeacherGradeSubmission}
                                  onAutoScoreTask={(tId, score, comment) => {
                                    setTaskFeedbacks((prev) => ({
                                      ...prev,
                                      [tId]: { score, comment },
                                    }));
                                  }}
                                  isDarkMode={isDarkMode}
                                />
                              )}
                              {ans.imageUrls && ans.imageUrls.length > 0 && (
                                <div className="grid grid-cols-2 gap-2 mt-1">
                                  {ans.imageUrls.map((imgUrl: string, imgIdx: number) => (
                                    <a key={imgIdx} href={imgUrl} target="_blank" rel="noopener noreferrer">
                                      <img src={imgUrl} alt={`Фото ${imgIdx + 1}`} className="rounded object-cover h-20 w-full" />
                                    </a>
                                  ))}
                                </div>
                              )}

                              {/* Teacher Grading Interface for this task */}
                              <div className="mt-2 pt-2 border-t border-purple-500/20 bg-purple-950/20 p-2 rounded-lg space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-purple-300">
                                    Оценка за задание:
                                  </span>
                                  <div className="flex items-center space-x-1.5">
                                    <span className="text-[10px] text-slate-400">Балл:</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      placeholder="Балл (0-100)"
                                      value={taskFeedbacks[taskId]?.score != null && !isNaN(taskFeedbacks[taskId]!.score!) ? taskFeedbacks[taskId]!.score! : ''}
                                      onChange={(e) => {
                                        const raw = e.target.value.trim();
                                        const val = raw === '' ? null : (isNaN(Number(raw)) ? null : Number(raw));
                                        setTaskFeedbacks((prev) => ({
                                          ...prev,
                                          [taskId]: {
                                            ...prev[taskId],
                                            score: val,
                                          },
                                        }));
                                      }}
                                      className={`w-28 px-2 py-1 text-xs rounded-lg border text-center font-bold ${
                                        isDarkMode
                                          ? 'bg-[#17212b] border-slate-700 text-white'
                                          : 'bg-white border-slate-300 text-slate-900'
                                      }`}
                                    />
                                  </div>
                                </div>
                                <div>
                                  <textarea
                                    rows={2}
                                    placeholder="Комментарий учителя к конкретному заданию..."
                                    value={taskFeedbacks[taskId]?.comment || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setTaskFeedbacks((prev) => ({
                                        ...prev,
                                        [taskId]: {
                                          ...prev[taskId],
                                          comment: val,
                                        },
                                      }));
                                    }}
                                    className={`w-full p-2 text-xs rounded-lg border leading-relaxed ${
                                      isDarkMode
                                        ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500'
                                        : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                    </div>

                    {/* Additional Solution Photos uploaded for this homework if not already mapped to an individual task */}
                    {(() => {
                      const allShownImages = new Set<string>();
                      if (targetHw?.tasks) {
                        targetHw.tasks.forEach((t, i) => {
                          const ans: any = selectedSubmission.taskAnswers?.[t.id] || {};
                          const explicit = (ans?.imageUrls && Array.isArray(ans.imageUrls)) ? ans.imageUrls : [];
                          const fallback = (!explicit.length && selectedSubmission.writtenImageUrls && selectedSubmission.writtenImageUrls[i])
                            ? [selectedSubmission.writtenImageUrls[i]]
                            : [];
                          (explicit.length > 0 ? explicit : fallback).forEach((img: string) => allShownImages.add(img));
                        });
                      }
                      const extraPhotos = (selectedSubmission.writtenImageUrls || []).filter((img) => !allShownImages.has(img));
                      if (!extraPhotos.length) return null;

                      return (
                        <div className="mt-3 p-3 rounded-xl bg-sky-950/30 border border-sky-500/30 space-y-2">
                          <div className="flex items-center justify-between text-sky-300 text-xs font-bold">
                            <span>📷 Дополнительные фото решений ({extraPhotos.length}):</span>
                            <span className="text-[10px] text-slate-400 font-normal">Прикреплены ученицей ко всей работе</span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {extraPhotos.map((imgUrl, rIdx) => (
                              <a
                                key={rIdx}
                                href={imgUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block rounded-xl overflow-hidden border border-sky-500/40 aspect-square group relative shadow-md bg-black/40"
                              >
                                <img
                                  src={imgUrl}
                                  alt={`Доп. фото ${rIdx + 1}`}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                                <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/75 text-[9px] text-sky-200 rounded font-mono">
                                  Доп. фото {rIdx + 1}
                                </span>
                              </a>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* Test Questions & Answers Review */}
              {(() => {
                const targetHw = getHomeworkForSubmission(selectedSubmission.homeworkId);
                const hasTestQuestions = Boolean(targetHw?.testQuestions && targetHw.testQuestions.length > 0);
                const hasTestAnswers = Boolean(
                  selectedSubmission.testAnswers && Object.keys(selectedSubmission.testAnswers).length > 0
                );

                if (!hasTestQuestions && !hasTestAnswers) return null;

                return (
                  <div className="space-y-2.5 p-3 rounded-xl bg-sky-950/30 border border-sky-500/30">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-sky-300">
                        📝 Ответы на тестовые вопросы:
                      </h4>
                      {selectedSubmission.testScore !== undefined && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">
                          Результат: {selectedSubmission.testScore} {selectedSubmission.maxScore ? `/ ${selectedSubmission.maxScore}` : ''}
                        </span>
                      )}
                    </div>
                    <div className="space-y-2">
                      {hasTestQuestions
                        ? targetHw!.testQuestions!.map((q, qIdx) => {
                            const studentAns = selectedSubmission.testAnswers?.[q.id];
                            const isCorrect =
                              studentAns !== undefined &&
                              studentAns.trim().toLowerCase() === (q.correctAnswer || '').trim().toLowerCase();
                            return (
                              <div
                                key={q.id || qIdx}
                                className="p-2.5 rounded-lg bg-black/30 border border-slate-700 text-xs space-y-1.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="font-bold text-sky-400">
                                    Вопрос #{qIdx + 1}: {q.question}
                                  </span>
                                  {studentAns !== undefined && (
                                    <span
                                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                        isCorrect
                                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                          : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                                      }`}
                                    >
                                      {isCorrect ? '✓ Верно' : '✗ Неверно'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-slate-300">
                                  Ответ ученика:{' '}
                                  <span
                                    className={`font-semibold ${
                                      studentAns !== undefined
                                        ? isCorrect
                                          ? 'text-emerald-300'
                                          : 'text-rose-300'
                                        : 'text-slate-500 italic'
                                    }`}
                                  >
                                    {studentAns || '— (нет ответа)'}
                                  </span>
                                </p>
                                {q.correctAnswer && !isCorrect && (
                                  <p className="text-slate-400 text-[11px]">
                                    Правильный ответ: <span className="text-emerald-400 font-medium">{q.correctAnswer}</span>
                                  </p>
                                )}
                              </div>
                            );
                          })
                        : Object.entries(selectedSubmission.testAnswers || {}).map(([qId, studentAns], qIdx) => (
                            <div key={qId} className="p-2.5 rounded-lg bg-black/30 border border-slate-700 text-xs space-y-1">
                              <span className="font-bold text-sky-400">Вопрос #{qIdx + 1}:</span>
                              <p className="text-slate-200">Ответ ученика: <span className="font-semibold text-white">{studentAns}</span></p>
                            </div>
                          ))}
                    </div>
                  </div>
                );
              })()}

              {/* ИТОГОВЫЙ БАЛЛ (TOTAL SCORE) С ПОДДЕРЖКОЙ ЗАЧЕТА "БЕЗ БАЛЛОВ" */}
              {(() => {
                const targetHw = getHomeworkForSubmission(selectedSubmission.homeworkId);
                const maxPoints = targetHw?.maxPoints || 14;
                const isPassMode = manualTotalScore === '' || manualTotalScore == null;

                return (
                  <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Award className="w-4 h-4 text-amber-400" />
                        <h4 className="text-xs font-bold text-amber-300">
                          Итоговый балл за работу (totalScore):
                        </h4>
                      </div>
                      <span className="text-[10px] text-slate-400 font-medium">
                        Оставьте пустым для "Без баллов / Зачет"
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="flex items-center space-x-1.5">
                        <input
                          type="number"
                          min={0}
                          max={maxPoints}
                          placeholder="Без баллов (зачет)"
                          value={manualTotalScore != null ? manualTotalScore : ''}
                          onChange={(e) => {
                            const val = e.target.value.trim();
                            setManualTotalScore(val === '' ? '' : (isNaN(Number(val)) ? '' : Number(val)));
                          }}
                          className={`w-36 p-2 rounded-xl text-xs font-black border text-center ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-amber-300' : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        />
                        <span className="text-xs text-slate-400 font-semibold">из {maxPoints} макс.</span>
                      </div>

                      {!isPassMode ? (
                        <button
                          type="button"
                          onClick={() => setManualTotalScore('')}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-400 hover:text-rose-300 bg-rose-500/10 border border-rose-500/20 transition-colors"
                        >
                          ✕ Сделать без баллов (Зачет)
                        </button>
                      ) : (
                        <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
                          ✓ Режим «Без баллов / Зачет»
                        </span>
                      )}
                    </div>
                    {isPassMode && (
                      <p className="text-[10px] text-emerald-400/90 font-medium">
                        ✨ Поле оставлено пустым: балл не будет начислен, работа сохранится со статусом «Проверено» без искажения статистики ученика.
                      </p>
                    )}
                  </div>
                );
              })()}

              {/* CRITERIA SCORING FORM (ФИПИ) */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-amber-400 flex items-center space-x-1">
                    <Sliders className="w-4 h-4" />
                    <span>Выставление баллов по критериям ФИПИ</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-amber-400 bg-amber-400/20 px-2 py-0.5 rounded-full">
                      Сумма: {totalCalculatedScore} б.
                    </span>
                    <button
                      type="button"
                      onClick={() => setManualTotalScore(totalCalculatedScore)}
                      className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline"
                      title="Подставить сумму критериев в итоговый балл"
                    >
                      Применить в балл ↵
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-black/20 space-y-1">
                    <span className="text-[11px] text-slate-400">К1 (Решение КЗ):</span>
                    <input
                      type="number"
                      min={0}
                      max={4}
                      value={criteria.k1_taskSolution}
                      onChange={(e) =>
                        setCriteria((prev) => ({
                          ...prev,
                          k1_taskSolution: Number(e.target.value),
                        }))
                      }
                      className="w-full p-1.5 rounded bg-slate-800 text-white font-bold"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl bg-black/20 space-y-1">
                    <span className="text-[11px] text-slate-400">К2 (Организация):</span>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={criteria.k2_organization}
                      onChange={(e) =>
                        setCriteria((prev) => ({
                          ...prev,
                          k2_organization: Number(e.target.value),
                        }))
                      }
                      className="w-full p-1.5 rounded bg-slate-800 text-white font-bold"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl bg-black/20 space-y-1">
                    <span className="text-[11px] text-slate-400">К3 (Лексика):</span>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={criteria.k3_vocabulary}
                      onChange={(e) =>
                        setCriteria((prev) => ({ ...prev, k3_vocabulary: Number(e.target.value) }))
                      }
                      className="w-full p-1.5 rounded bg-slate-800 text-white font-bold"
                    />
                  </div>

                  <div className="p-2.5 rounded-xl bg-black/20 space-y-1">
                    <span className="text-[11px] text-slate-400">К4 (Грамматика):</span>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={criteria.k4_grammar}
                      onChange={(e) =>
                        setCriteria((prev) => ({ ...prev, k4_grammar: Number(e.target.value) }))
                      }
                      className="w-full p-1.5 rounded bg-slate-800 text-white font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* ШКОЛЬНАЯ ОЦЕНКА (1-5) */}
              <div className="p-3.5 rounded-2xl bg-indigo-950/30 border border-indigo-500/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <GraduationCap className="w-4 h-4 text-indigo-400" />
                    <h4 className="text-xs font-bold text-indigo-300">
                      Школьная оценка (1-5)
                    </h4>
                  </div>
                  {schoolGrade != null && (
                    <button
                      type="button"
                      onClick={() => setSchoolGrade(null)}
                      className="text-[11px] font-medium text-slate-400 hover:text-rose-400 transition-colors"
                    >
                      Сбросить
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((gradeNum) => {
                    const isSelected = schoolGrade === gradeNum;
                    return (
                      <button
                        key={gradeNum}
                        type="button"
                        onClick={() => setSchoolGrade(isSelected ? null : gradeNum)}
                        className={`py-2 rounded-xl text-sm font-black transition-all border ${
                          isSelected
                            ? 'bg-indigo-600 border-indigo-400 text-white shadow-lg shadow-indigo-600/40 scale-105'
                            : isDarkMode
                            ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-700 hover:text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {gradeNum}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ANGELINA VOICE & TEXT RESPONSE FORM */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300">
                    Персональный разбор Ангелины:
                  </label>

                  <button
                    onClick={handleGenerateAiAssistantDraft}
                    disabled={aiDraftLoading}
                    className="text-[11px] font-bold text-purple-400 hover:text-purple-300 flex items-center space-x-1"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {aiDraftLoading ? 'Генерация...' : '🪄 ИИ-черновик комментария'}
                    </span>
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="Саша, отличная работа! Отдельно похвалю за логику..."
                  className={`w-full p-3 rounded-xl text-xs border ${
                    isDarkMode
                      ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500'
                      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />

                {/* Voice Feedback Recorder & Preview Player */}
                <div className="p-3 rounded-xl bg-black/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-xs">
                      <Mic className="w-4 h-4 text-rose-400" />
                      <span>
                        {teacherVoiceUrl
                          ? '✅ Голосовой разбор записан'
                          : isRecordingVoice
                          ? `🔴 Идет запись голоса... (${recordingVoiceSeconds}с)`
                          : 'Записать голосовой ответ с микрофона'}
                      </span>
                    </div>

                    <button
                      onClick={toggleTeacherVoiceRecording}
                      className={`p-2 rounded-xl text-xs font-bold transition-all ${
                        isRecordingVoice
                          ? 'bg-rose-500 text-white animate-pulse'
                          : teacherVoiceUrl
                          ? 'bg-amber-500 text-white hover:bg-amber-600'
                          : 'bg-sky-500 text-white hover:bg-sky-600'
                      }`}
                    >
                      {isRecordingVoice ? 'Стоп' : teacherVoiceUrl ? 'Перезаписать' : 'Микрофон'}
                    </button>
                  </div>

                  {/* Audio Playback for Teacher to listen back */}
                  {Boolean(teacherVoiceUrl && teacherVoiceUrl.trim()) && (
                    <div className="pt-1 space-y-1">
                      <div className="flex items-center space-x-2">
                        <audio controls src={teacherVoiceUrl} className="w-full h-8 rounded-lg flex-1" />
                        <button
                          type="button"
                          onClick={() => setTeacherVoiceUrl(null)}
                          className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 transition-colors shrink-0"
                          title="Удалить голосовой ответ"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-400">Прослушайте или удалите свою запись перед отправкой ученику</p>
                    </div>
                  )}
                </div>
              </div>

              {/* SAVE & SEND BUTTON */}
              <div className="pt-3">
                <button
                  onClick={handleSaveGrading}
                  className="w-full py-3 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center space-x-2"
                >
                  <CheckCircle className="w-4 h-4" />
                  <span>Сохранить проверку / Отправить результат ученику</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2: ARCHIVE OF GRADED HOMEWORKS ("БАЗА ПРОВЕРЕННЫХ ДЗ") ================= */}
      {adminTab === 'archive_graded' && (
        <div className="space-y-4">
          {/* Header Banner */}
          <div className={`p-4 rounded-2xl border bg-gradient-to-r from-emerald-900/40 via-teal-900/30 to-slate-900/40 ${
            isDarkMode ? 'border-emerald-500/30 text-white' : 'border-emerald-200 text-slate-900'
          }`}>
            <div className="flex flex-col gap-2.5">
              <div>
                <h3 className="font-extrabold text-base sm:text-lg flex items-center space-x-2 flex-wrap gap-2">
                  <span className="text-emerald-400">🗄️ База проверенных ДЗ</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold">
                    Всего: {activeSubmissions.filter((s) => s.status === 'graded').length}
                  </span>
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  Архив сданных работ учеников с выставленными оценками, баллами ФИПИ и разборами
                </p>
              </div>

              {/* Export Button moved below title to prevent edge overflow */}
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={handleExportGradedArchive}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center space-x-2 border border-emerald-400/40"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Выгрузить отчет (TXT)</span>
                </button>
              </div>
            </div>

            {/* Filter controls row */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 mt-4 pt-3 border-t border-slate-700/50">
              {/* Filter by Student */}
              <div>
                <label className="text-[11px] font-bold text-slate-300 mb-1 block">👤 Ученик:</label>
                <select
                  value={archiveSelectedStudent}
                  onChange={(e) => setArchiveSelectedStudent(e.target.value)}
                  className={`w-full p-2 rounded-xl text-xs font-bold border ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="all">👥 Все ученики ({archiveStudentOptions.length})</option>
                  {archiveStudentOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filter by Month */}
              <div>
                <label className="text-[11px] font-bold text-slate-300 mb-1 block">📅 Месяц:</label>
                <select
                  value={archiveSelectedMonth}
                  onChange={(e) => setArchiveSelectedMonth(e.target.value)}
                  className={`w-full p-2 rounded-xl text-xs font-bold border ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="all">🗓️ Все месяцы</option>
                  {[
                    'Январь 2026',
                    'Февраль 2026',
                    'Март 2026',
                    'Апрель 2026',
                    'Май 2026',
                    'Июнь 2026',
                    'Июль 2026',
                    'Август 2026',
                    'Сентябрь 2026',
                    'Октябрь 2026',
                    'Ноябрь 2026',
                    'Декабрь 2026',
                  ].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filter by Block */}
              <div>
                <label className="text-[11px] font-bold text-slate-300 mb-1 block">📚 Раздел:</label>
                <select
                  value={archiveSelectedBlock}
                  onChange={(e) => setArchiveSelectedBlock(e.target.value)}
                  className={`w-full p-2 rounded-xl text-xs font-bold border ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="all">🎯 Все разделы</option>
                  <option value="listening">🎧 Аудирование (Listening)</option>
                  <option value="reading">📖 Чтение (Reading)</option>
                  <option value="grammar_vocabulary">📚 Грамматика и лексика</option>
                  <option value="writing">✍️ Письмо (Writing)</option>
                  <option value="speaking">🗣 Говорение (Speaking)</option>
                </select>
              </div>

              {/* Search input */}
              <div>
                <label className="text-[11px] font-bold text-slate-300 mb-1 block">🔍 Поиск:</label>
                <div className="relative">
                  <input
                    type="text"
                    value={archiveSearchQuery}
                    onChange={(e) => setArchiveSearchQuery(e.target.value)}
                    placeholder="Имя или тема..."
                    className={`w-full p-2 pl-7 rounded-xl text-xs border ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2.5" />
                </div>
              </div>
            </div>
          </div>

          {/* List of Graded Submissions */}
          {gradedArchiveSubmissions.length === 0 ? (
            <div className={`p-8 text-center rounded-2xl border ${
              isDarkMode ? 'bg-[#1e2c3a] border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
            }`}>
              <CheckCircle2 className="w-10 h-10 text-emerald-500/60 mx-auto mb-2" />
              <h4 className="font-bold text-sm text-slate-300">Нет проверенных ДЗ по выбранным фильтрам</h4>
              <p className="text-xs text-slate-400 mt-1">
                Попробуйте выбрать другого ученика, сбросить поиск или проверить работы во вкладке «Проверка».
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {gradedArchiveSubmissions.map((sub) => {
                const hw = homeworks.find((h) => h.id === sub.homeworkId);
                return (
                  <div
                    key={sub.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isDarkMode ? 'bg-[#1e2c3a] border-slate-800 hover:border-slate-700' : 'bg-white border-slate-200 shadow-sm'
                    }`}
                  >
                    {/* Header line: Student + HW Title + Score Badge */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-700/40">
                      <div className="flex items-start space-x-3">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0 shadow-sm">
                          {sub.studentName ? sub.studentName.charAt(0) : 'У'}
                        </div>
                        <div>
                          <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                            <h4 className="font-extrabold text-sm text-white">{sub.studentName}</h4>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                              {hw?.month || getCurrentMonthLabel()}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                              {hw?.block === 'speaking'
                                ? '🗣 Говорение'
                                : hw?.block === 'writing'
                                ? '✍️ Письмо'
                                : hw?.block === 'grammar_vocabulary'
                                ? '📚 Грам. и лексика'
                                : hw?.block === 'listening'
                                ? '🎧 Аудирование'
                                : '📖 Чтение'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 font-medium mt-0.5">
                            «{hw?.title || 'Домашнее задание'}»
                          </p>
                        </div>
                      </div>

                      {/* Final Score Badge & Re-check action stacked vertically */}
                      <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-700/30">
                        <div className="text-left sm:text-right">
                          <span className="text-[10px] text-slate-400 block font-medium">Оценка:</span>
                          {sub.totalScore !== undefined ? (
                            <span className="text-sm font-black text-emerald-400">
                              {sub.totalScore} / {sub.maxScore ?? hw?.maxPoints ?? 14} баллов
                            </span>
                          ) : sub.schoolGrade !== undefined ? (
                            <span className="text-sm font-black text-indigo-400">
                              Оценка: {sub.schoolGrade}
                            </span>
                          ) : sub.testScore !== undefined ? (
                            <span className="text-sm font-black text-emerald-400">
                              {sub.testScore} / {sub.maxScore ?? hw?.maxPoints ?? 14} баллов
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-full inline-flex items-center space-x-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Зачет (без баллов)</span>
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAdminTab('review_hw');
                            setReviewSubTab('graded');
                            handleSelectSubmission(sub);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px] border border-slate-700 transition-colors flex items-center space-x-1 shrink-0"
                          title="Редактировать оценку"
                        >
                          <Edit2 className="w-3 h-3 text-purple-400" />
                          <span>Перепроверить</span>
                        </button>
                      </div>
                    </div>

                    {/* Criteria breakdown if criteriaScores exist */}
                    {sub.criteriaScores && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 my-3 p-2.5 rounded-xl bg-black/20 border border-slate-800 text-center text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block">К1 Решение задачи</span>
                          <span className="font-bold text-amber-300">{sub.criteriaScores.k1_taskSolution} / 3</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">К2 Организация</span>
                          <span className="font-bold text-amber-300">{sub.criteriaScores.k2_organization} / 3</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">К3 Лексика</span>
                          <span className="font-bold text-amber-300">{sub.criteriaScores.k3_vocabulary} / 3</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">К4 Грамматика</span>
                          <span className="font-bold text-amber-300">{sub.criteriaScores.k4_grammar} / 3</span>
                        </div>
                      </div>
                    )}

                    {/* Teacher Feedback Text & Audio */}
                    {sub.teacherFeedbackText && (
                      <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-slate-200 mt-2 space-y-1">
                        <span className="font-bold text-purple-300 block">💬 Разбор Ангелины:</span>
                        <p className="whitespace-pre-wrap leading-relaxed">{sub.teacherFeedbackText}</p>
                      </div>
                    )}

                    {sub.teacherVoiceAudioUrl && (
                      <div className="p-2.5 rounded-xl bg-black/30 border border-slate-800 mt-2 flex items-center space-x-2">
                        <Mic className="w-4 h-4 text-rose-400 shrink-0" />
                        <span className="text-xs font-bold text-slate-300 shrink-0">Голосовой разбор:</span>
                        <audio src={sub.teacherVoiceAudioUrl} controls className="w-full h-7 rounded-lg accent-purple-500" />
                      </div>
                    )}

                    {/* Footer Timestamps & Delete HW button */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] text-slate-400 mt-3 pt-2 border-t border-slate-800 gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <span>📤 Сдано учеником: <strong className="text-slate-300">{sub.submittedAt && sub.submittedAt !== 'Ранее' ? sub.submittedAt : getFormattedDateTime()}</strong></span>
                        <span>✅ Проверено: <strong className="text-emerald-300">{sub.teacherCheckedAt && sub.teacherCheckedAt !== 'Да' && sub.teacherCheckedAt !== 'Только что' ? sub.teacherCheckedAt : getFormattedDateTime()}</strong></span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTriggerDeleteSubmission(sub.id, sub.studentName)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 font-bold text-[11px] border border-rose-500/30 transition-colors flex items-center space-x-1 shrink-0 self-start sm:self-auto"
                        title="Удалить эту работу из базы"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Удалить ДЗ</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {adminTab === 'create_hw' && (
        <div className={`p-4 rounded-2xl border space-y-4 ${
          isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
        }`}>
          {/* Edit mode banner */}
          {editingHomeworkId && (
            <div className="p-3.5 rounded-xl bg-purple-500/20 border border-purple-500/40 text-purple-200 flex items-center justify-between shadow-lg animate-in fade-in duration-300">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-4 h-4 text-purple-300 animate-pulse" />
                <span className="font-bold text-xs sm:text-sm">
                  ✏️ Редактирование ДЗ: «{hwTitle || 'Домашнее задание'}»
                </span>
              </div>
              <button
                type="button"
                onClick={handleCancelEditHomework}
                className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs border border-slate-600 transition-all flex items-center space-x-1"
              >
                <span>❌ Отмена</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-700">
            <div className="flex items-center space-x-2">
              <PlusCircle className="w-5 h-5 text-purple-400" />
              <h3 className="font-bold text-sm">
                {editingHomeworkId ? '✏️ Редактирование домашнего задания' : 'Опубликовать новое домашнее задание'}
              </h3>
            </div>
            <button
              type="button"
              onClick={handleAddTask}
              className="px-3 py-1.5 rounded-xl bg-purple-500/20 text-purple-300 hover:bg-purple-500/30 font-bold text-xs flex items-center space-x-1 transition-all border border-purple-500/30"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>+ Добавить задание</span>
            </button>
          </div>

          <form onSubmit={handlePublishHomework} className="space-y-4 text-xs">
            {/* HW Title & Deadline */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="font-semibold text-slate-400">Название домашнего задания:</label>
                <input
                  type="text"
                  required
                  value={hwTitle}
                  onChange={(e) => setHwTitle(e.target.value)}
                  placeholder="Домашнее задание ЕГЭ #1"
                  className={`w-full p-2.5 rounded-xl border ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-400">Дедлайн сдачи:</label>
                  <label className="flex items-center space-x-1.5 text-xs text-slate-400 cursor-pointer hover:text-slate-300">
                    <input type="checkbox" checked={hasNoDeadline} onChange={(e) => setHasNoDeadline(e.target.checked)} className="accent-sky-500 w-3.5 h-3.5 rounded" />
                    <span>Без дедлайна</span>
                  </label>
                </div>
                {!hasNoDeadline && (
                  <input
                    type="datetime-local"
                    value={hwDeadlineIso}
                    onChange={(e) => setHwDeadlineIso(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border ${isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                  />
                )}
              </div>

              <div className="space-y-1 sm:col-span-3">
                <label className="font-semibold text-slate-400">Основной раздел / блок домашнего задания:</label>
                <select
                  value={hwBlock}
                  onChange={(e) => {
                    const newBlock = e.target.value as BlockCategory;
                    setHwBlock(newBlock);
                    if (newBlock === 'speaking') {
                      setHwType('speaking');
                      setHwTasks((prev) =>
                        prev.map((t) => ({
                          ...t,
                          block: 'speaking',
                          taskType: 'speaking',
                          taskAudioUrl: t.taskAudioUrl,
                        }))
                      );
                    }
                  }}
                  className={`w-full p-2.5 rounded-xl border font-bold ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-sky-400' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="speaking">🗣 Говорение (Speaking / Спикинг - только аудиоответы)</option>
                  <option value="listening">🎧 Аудирование (Listening)</option>
                  <option value="reading">📖 Чтение (Reading)</option>
                  <option value="grammar_vocabulary">📚 Грамматика и лексика</option>
                  <option value="writing">✍️ Письмо (Writing)</option>
                </select>
                {hwBlock === 'speaking' && (
                  <p className="text-[11px] text-purple-300 font-medium bg-purple-500/10 p-2 rounded-lg border border-purple-500/20">
                    ✨ <b>Выбран блок «Говорение»:</b> ученики слушают ваше голосовое условие и сдают <u>только голосовой ответ</u>. Ввод текста и прикрепление фото полностью отключены.
                  </p>
                )}
              </div>

              <div className="space-y-1 sm:col-span-3">
                <label className="font-semibold text-slate-400">Дата публикации (для архива):</label>
                <input
                  type="datetime-local"
                  value={hwCreatedAtIso}
                  onChange={(e) => setHwCreatedAtIso(e.target.value)}
                  className={`w-full p-2.5 rounded-xl border ${isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                />
                <p className="text-[10px] text-slate-500">Если пусто — подставится текущее время.</p>
              </div>

              {/* HW Description */}
              <div className="space-y-1 sm:col-span-3">
                <label className="font-semibold text-slate-400">Описание домашнего задания (для учеников):</label>
                <textarea
                  rows={3}
                  value={hwDescription}
                  onChange={(e) => setHwDescription(e.target.value)}
                  placeholder="Опишите требования или дайте напутствие к домашнему заданию..."
                  className={`w-full p-2.5 rounded-xl border resize-y ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300'
                  }`}
                />
              </div>
            </div>

            {/* List of Sub-tasks */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-slate-300">
                  Задания в домашней работе ({hwTasks.length}):
                </h4>
              </div>

              {hwTasks.map((task, idx) => {
                const options = getTaskNumberOptions(task.block);
                return (
                  <div
                    key={task.id}
                    className={`p-3.5 rounded-2xl border space-y-3 relative ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700/80' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-700/50 pb-2">
                      <span className="font-extrabold text-xs text-purple-400">
                        Задание #{idx + 1}
                      </span>
                      {hwTasks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTask(idx)}
                          className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold"
                        >
                          Удалить
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {/* Task Type selector */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-300 block">Тип задания:</label>
                        <select
                          value={task.taskType || 'test'}
                          onChange={(e) => {
                            const val = e.target.value as 'test' | 'written' | 'speaking' | 'gap_fill' | 'ege_gap_fill' | 'text_bank' | 'qna' | 'bracket_gaps' | 'match_headings' | 'sentence_gaps' | 'listening_match';
                            setHwTasks((prev) =>
                              prev.map((t, i) =>
                                i === idx
                                  ? {
                                      ...t,
                                      taskType: val,
                                      block: val === 'listening_match' ? 'listening' : val === 'match_headings' || val === 'sentence_gaps' ? 'reading' : val === 'speaking' ? 'speaking' : t.block,
                                      taskAudioUrl: t.taskAudioUrl,
                                      options: t.options || ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'],
                                      correctOptionIndex: t.correctOptionIndex ?? 0,
                                      instruction:
                                        val === 'listening_match' && (!t.instruction || t.instruction === 'Инструкция к заданию...')
                                          ? 'Вы услышите 6 высказываний. Установите соответствие между высказываниями каждого говорящего A–F и утверждениями, данными в списке 1–7. Используйте каждое утверждение только один раз. В задании есть одно лишнее утверждение.'
                                          : val === 'sentence_gaps' && (!t.instruction || t.instruction === 'Инструкция к заданию...')
                                          ? 'Прочитайте текст и заполните пропуски A–F частями предложений, обозначенными цифрами 1–7. Одна из частей в списке 1–7 лишняя.'
                                          : val === 'match_headings' && (!t.instruction || t.instruction === 'Инструкция к заданию...')
                                          ? 'Установите соответствие между заголовками 1–8 и текстами A–G. Используйте каждую цифру только один раз. В задании один заголовок лишний.'
                                          : val === 'bracket_gaps' && (!t.instruction || t.instruction === 'Инструкция к заданию...')
                                          ? 'Впишите правильные слова в каждый пропуск. Количество слов указано в скобках.'
                                          : t.instruction,
                                      taskPrompt:
                                        val === 'listening_match' && (!t.taskPrompt || t.taskPrompt === 'Text prompt for speaking task...' || t.taskPrompt === 'Условие задания...')
                                          ? 'Вы услышите 6 высказываний. Установите соответствие между высказываниями каждого говорящего A–F и утверждениями 1–7. Запишите в таблицу выбранные цифры под соответствующими буквами.'
                                          : val === 'sentence_gaps' && (!t.taskPrompt || t.taskPrompt === 'Text prompt for speaking task...' || t.taskPrompt === 'Условие задания...')
                                          ? 'Заполните пропуски A–F частями предложений 1–7. Занесите цифры в таблицу.'
                                          : val === 'match_headings' && (!t.taskPrompt || t.taskPrompt === 'Text prompt for speaking task...' || t.taskPrompt === 'Условие задания...')
                                          ? 'Прочитайте тексты и соотнесите их с заголовками. Запишите в таблицу цифру выбранного заголовка под соответствующей буквой.'
                                          : t.taskPrompt,
                                      statements:
                                        val === 'listening_match'
                                          ? (t.statements && t.statements.length > 0
                                              ? t.statements
                                              : [
                                                  'Learning a foreign language helps improve memory and focus.',
                                                  'Travelling abroad is the fastest way to practice speaking.',
                                                  'Watching films in the original language boosts listening skills.',
                                                  'Online apps make daily vocabulary practice convenient.',
                                                  'Speaking with native speakers builds confidence quickly.',
                                                  'Reading books in a foreign language can be challenging at first.',
                                                  'Using flashcards is ineffective for advanced learners.',
                                                ])
                                          : t.statements,
                                      textTitle:
                                        val === 'sentence_gaps'
                                          ? (t.textTitle || 'The Sydney Opera House')
                                          : t.textTitle,
                                      textWithGaps:
                                        val === 'sentence_gaps'
                                          ? (t.textWithGaps || `The Sydney Opera House is one of the 20th century's most distinctive and famous buildings. Situated on Bennelong Point in Sydney Harbour, with parkland to the south and close to the enormous Sydney Harbour Bridge, the building and its surroundings form an iconic Australian image.\n\nThe building is of modern expressionist design, with a series of large precast concrete "shells", each composed of sections of a sphere of 75.2 metres radius, A_________. The design was by Danish architect Jørn Utzon, B_________. After the competition, Utzon arrived in Sydney in 1957 to supervise the construction, C_________.\n\nThe government pushed for work to begin early, D_________. Many design elements were still unresolved when foundation work commenced. The project experienced significant delays, rising costs, and political controversy, E_________.\n\nDespite the complications during construction, the Sydney Opera House was finally completed in 1973 F_________. In 2007, it became a UNESCO World Heritage Site.`)
                                          : t.textWithGaps,
                                      sentenceParts:
                                        val === 'sentence_gaps'
                                          ? (t.sentenceParts && t.sentenceParts.length > 0
                                              ? t.sentenceParts
                                              : [
                                                  'which was formally opened by Queen Elizabeth II',
                                                  'whose entry was selected as the winner from 233 entries from 32 countries',
                                                  'forming the roofs of the structure',
                                                  'which became an immediate tourist sensation',
                                                  'which eventually led to Utzon resigning from the project in 1966',
                                                  'fearing that funding would be canceled if there were delays',
                                                  'which was originally estimated to take four years',
                                                ])
                                          : t.sentenceParts,
                                      headings:
                                        val === 'match_headings'
                                          ? (t.headings && t.headings.length > 0
                                              ? t.headings
                                              : [
                                                  'Different tastes in music',
                                                  'The power of music',
                                                  'Music and memory',
                                                  'Music in ancient times',
                                                  'Music therapy',
                                                  'Learning through music',
                                                  'Music for productivity',
                                                  'Music industry changes',
                                                ])
                                          : t.headings,
                                      paragraphs:
                                        val === 'match_headings'
                                          ? (t.paragraphs && t.paragraphs.length > 0
                                              ? t.paragraphs
                                              : [
                                                  { letter: 'A', text: 'Music has always been an essential part of human culture. Archeologists have discovered flutes made of animal bones that date back tens of thousands of years. Early civilizations used singing and drumming in religious ceremonies and rituals.' },
                                                  { letter: 'B', text: 'Recent scientific research shows that listening to upbeat melodies can significantly boost our mood and reduce stress levels. In hospitals, doctors frequently use soothing melodies to help patients recover faster after complex operations.' },
                                                  { letter: 'C', text: 'Many teachers notice that students remember foreign words and grammar rules much better when they are put into short songs or rhymes. Rhythm helps the human brain process and store new information easily.' },
                                                  { letter: 'D', text: 'Doctors and psychologists now actively apply musical treatments for people suffering from anxiety, depression, and insomnia. Listening to classical pieces helps lower blood pressure and slows down heart rates.' },
                                                  { letter: 'E', text: 'People rarely agree on what sounds pleasant. While teenagers often enjoy energetic electronic beats or heavy rock, their parents may prefer melodious jazz or classical symphony. Each individual has unique auditory preferences.' },
                                                  { letter: 'F', text: 'Have you ever heard an old song and instantly remembered a specific summer day from ten years ago? Neuroscientists explain that musical melodies are stored in deep emotional memory centres of our brain.' },
                                                  { letter: 'G', text: 'Many office workers and computer programmers wear headphones while working on difficult projects. Instrumental background tracks without lyrics help them maintain intense concentration and ignore office chatter.' },
                                                ])
                                          : t.paragraphs,
                                      correctAnswers:
                                        val === 'listening_match'
                                          ? (t.correctAnswers && Object.keys(t.correctAnswers).length > 0
                                              ? t.correctAnswers
                                              : { A: '2', B: '4', C: '6', D: '1', E: '5', F: '3' })
                                          : val === 'sentence_gaps'
                                          ? (t.correctAnswers && Object.keys(t.correctAnswers).length > 0
                                              ? t.correctAnswers
                                              : { A: '3', B: '2', C: '7', D: '6', E: '5', F: '1' })
                                          : val === 'match_headings'
                                          ? (t.correctAnswers && Object.keys(t.correctAnswers).length > 0
                                              ? t.correctAnswers
                                              : { A: '4', B: '2', C: '6', D: '5', E: '1', F: '3', G: '7' })
                                          : t.correctAnswers,
                                      bracketText:
                                        val === 'bracket_gaps'
                                          ? (t.bracketText ||
                                            `• 1 January - [New] [Year's] [Day] (3 слова);\n• 7 January - [Orthodox] [Christmas] (2 слова);\n• 23 February - [Defender] [of] [the] [Fatherland] [Day] (5 слов);\n• 8 March - [International] [Women's] [Day] (3 слова);`)
                                          : t.bracketText,
                                      gapAnswers: val === 'text_bank' ? (t.gapAnswers && t.gapAnswers.length > 0 ? t.gapAnswers : ['']) : t.gapAnswers,
                                      qnaItems: val === 'qna' ? (t.qnaItems && t.qnaItems.length > 0 ? t.qnaItems : [{ id: `qna-${Date.now()}-1`, question: '', correctAnswer: '' }]) : t.qnaItems,
                                      egeItems:
                                        val === 'ege_gap_fill'
                                          ? t.egeItems && t.egeItems.length > 0
                                            ? t.egeItems
                                            : [
                                                {
                                                  id: `ege-${Date.now()}-1`,
                                                  number: '19',
                                                  text: 'I arrived in London yesterday and I ___ very excited to see Big Ben.',
                                                  baseWord: 'FEEL',
                                                  correctAnswer: 'felt',
                                                  explanation: 'Past Simple от глагола feel: felt.',
                                                },
                                                {
                                                  id: `ege-${Date.now()}-2`,
                                                  number: '20',
                                                  text: 'My friend told me that it was the ___ day of our trip.',
                                                  baseWord: 'ONE',
                                                  correctAnswer: 'first',
                                                  explanation: 'Порядковое числительное от one: first.',
                                                },
                                              ]
                                          : t.egeItems,
                                    }
                                  : t
                              )
                            );
                          }}
                          className={`w-full p-2 rounded-xl text-xs font-bold border ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-amber-300' : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        >
                          <option value="test">📝 Тест (С выбором ответа)</option>
                          <option value="listening_match">🎧 Задание 1: Аудирование — Соответствие (A–F / 1–7)</option>
                          <option value="match_headings">📖 Задание 10: Соответствие заголовков (A–G / 1–8)</option>
                          <option value="sentence_gaps">🧩 Задание 11: Заполнение пропусков частями предложений (A–F / 1–7)</option>
                          <option value="gap_fill">Текст с пропусками (Автопроверка)</option>
                          <option value="ege_gap_fill">Текст с пропусками (ЕГЭ 19-29)</option>
                          <option value="text_bank">Текст с банком слов (Ввод ручками)</option>
                          <option value="bracket_gaps">🔤 Заполнение пропусков [в скобках] (Инлайн-ответы)</option>
                          <option value="qna">Вопрос-Ответ (Ввод ручками)</option>
                          <option value="written">✍️ Письменно / Файл</option>
                          <option value="speaking">🗣 Говорение (Аудио)</option>
                        </select>
                      </div>

                      {/* Section select */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-400 block">Раздел:</label>
                        <select
                          value={task.block}
                          onChange={(e) => {
                            const newBlock = e.target.value as BlockCategory;
                            const newOpts = getTaskNumberOptions(newBlock);
                            setHwTasks((prev) =>
                              prev.map((t, i) =>
                                i === idx ? {
                                  ...t,
                                  block: newBlock,
                                  taskNumber: newOpts[0],
                                  taskType: newBlock === 'speaking' ? 'speaking' : t.taskType,
                                  taskAudioUrl: t.taskAudioUrl,
                                } : t
                              )
                            );
                          }}
                          className={`w-full p-2 rounded-xl text-xs border ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'
                          }`}
                        >
                          <option value="listening">🎧 Аудирование (Listening)</option>
                          <option value="reading">📖 Чтение (Reading)</option>
                          <option value="grammar_vocabulary">📚 Грамматика и лексика</option>
                          <option value="writing">✍️ Письмо (Writing)</option>
                          <option value="speaking">🗣 Говорение (Speaking)</option>
                        </select>
                      </div>

                      {/* Task Number select */}
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-400 block">Номер задания:</label>
                        <select
                          value={task.taskNumber}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHwTasks((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, taskNumber: val } : t))
                            );
                          }}
                          className={`w-full p-2 rounded-xl text-xs border ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'
                          }`}
                        >
                          {options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* TEST TYPE OPTIONS EDITOR */}
                    {(task.taskType === 'test' || !task.taskType) && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-amber-300">Варианты ответа (отметьте правильный):</span>
                          <button
                            type="button"
                            onClick={() => {
                              setHwTasks((prev) =>
                                prev.map((t, i) => {
                                  if (i === idx) {
                                    const opts = t.options || ['Вариант A', 'Вариант B'];
                                    return { ...t, options: [...opts, `Вариант ${String.fromCharCode(65 + opts.length)}`] };
                                  }
                                  return t;
                                })
                              );
                            }}
                            className="text-[11px] font-bold text-amber-400 hover:underline"
                          >
                            + Вариант
                          </button>
                        </div>
                        <div className="space-y-1.5">
                          {(task.options || ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D']).map((opt, optIdx) => {
                            const isCorrect = (task.correctOptionIndex ?? 0) === optIdx;
                            return (
                              <div key={optIdx} className="flex items-center space-x-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHwTasks((prev) =>
                                      prev.map((t, i) => (i === idx ? { ...t, correctOptionIndex: optIdx } : t))
                                    );
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition-all shrink-0 ${
                                    isCorrect
                                      ? 'bg-emerald-500 text-white border-emerald-400 shadow-sm'
                                      : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                                  }`}
                                >
                                  {isCorrect ? '✅ Правильный' : 'Отметить'}
                                </button>
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHwTasks((prev) =>
                                      prev.map((t, i) => {
                                        if (i === idx) {
                                          const newOpts = [...(t.options || ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D'])];
                                          newOpts[optIdx] = val;
                                          return { ...t, options: newOpts };
                                        }
                                        return t;
                                      })
                                    );
                                  }}
                                  placeholder={`Вариант ${optIdx + 1}`}
                                  className={`flex-1 p-2 rounded-xl text-xs border ${
                                    isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setHwTasks((prev) =>
                                      prev.map((t, i) => {
                                        if (i !== idx) return t;
                                        const newOptions = (t.options || ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D']).filter(
                                          (_, oIdx) => oIdx !== optIdx
                                        );
                                        // Защита: чтобы индекс правильного ответа не вышел за пределы массива
                                        const newCorrectIdx =
                                          (t.correctOptionIndex ?? 0) >= newOptions.length ? 0 : t.correctOptionIndex;
                                        return { ...t, options: newOptions, correctOptionIndex: newCorrectIdx };
                                      })
                                    );
                                  }}
                                  className="p-2 text-slate-400 hover:text-rose-500 bg-black/10 hover:bg-rose-500/10 rounded-xl transition-colors shrink-0"
                                  title="Удалить вариант"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* GAP FILL AUTO-CHECK EDITOR */}
                    {task.taskType === 'gap_fill' && (
                      <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20 space-y-3">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-amber-300 block">
                            Базовое слово (для трансформации в номерах 19-24 и 25-29):
                          </label>
                          <input
                            type="text"
                            value={task.baseWord || ''}
                            onChange={(e) => {
                              const val = e.target.value.toUpperCase();
                              setHwTasks((prev) =>
                                prev.map((t, i) => (i === idx ? { ...t, baseWord: val } : t))
                              );
                            }}
                            placeholder="Базовое слово (например, ENJOY или NOT NEED)"
                            className={`w-full p-2 rounded-xl text-xs border font-mono uppercase tracking-wider ${
                              isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-purple-300 block">
                            Правильный ответ (для автопроверки):
                          </label>
                          <input
                            type="text"
                            value={task.correctAnswer || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setHwTasks((prev) =>
                                prev.map((t, i) => (i === idx ? { ...t, correctAnswer: val } : t))
                              );
                            }}
                            placeholder="Правильный ответ (для автопроверки)"
                            className={`w-full p-2 rounded-xl text-xs border ${
                              isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-300 block">
                            Объяснение при ошибке:
                          </label>
                          <textarea
                            rows={3}
                            value={task.explanation || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setHwTasks((prev) =>
                                prev.map((t, i) => (i === idx ? { ...t, explanation: val } : t))
                              );
                            }}
                            placeholder="Объяснение при ошибке"
                            className={`w-full p-2 rounded-xl text-xs border resize-y ${
                              isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>
                      </div>
                    )}

                    {/* Instruction input */}
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-400 block">
                        Инструкция к заданию:
                      </label>
                      <textarea
                        rows={3}
                        value={task.instruction}
                        onChange={(e) => {
                          const val = e.target.value;
                          setHwTasks((prev) =>
                            prev.map((t, i) => (i === idx ? { ...t, instruction: val } : t))
                          );
                        }}
                        placeholder="Внимательно прочитайте задание..."
                        className={`w-full p-2 rounded-xl text-xs border resize-y ${
                          isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>

                    {/* Task Prompt text area */}
                    {task.taskType !== 'text_bank' && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-400 block">
                          {task.taskType === 'ege_gap_fill'
                            ? 'Заголовок / Общее условие текста (например: "The History of Tea"):'
                            : task.taskType === 'qna'
                            ? 'Общее условие / Доступные варианты (taskPrompt):'
                            : 'Задание / Условие (или текст с пропусками `___`):'}
                        </label>
                        <textarea
                          rows={3}
                          value={task.taskPrompt}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHwTasks((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, taskPrompt: val } : t))
                            );
                          }}
                          placeholder={
                            task.taskType === 'ege_gap_fill'
                              ? 'Заголовок текста (например, "The Great Barrier Reef")...'
                              : task.taskType === 'qna'
                              ? 'Используйте a scientist / a writer...'
                              : 'Текст задания, вопрос или предложение с пропусками...'
                          }
                          className={`w-full p-2 rounded-xl text-xs border resize-y ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        />
                      </div>
                    )}

                    {/* EGE GAP FILL (19-29) ITEMS LIST */}
                    {task.taskType === 'ege_gap_fill' && (
                      <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 space-y-4">
                        <div className="flex items-center justify-between border-b border-indigo-500/20 pb-2">
                          <div>
                            <h4 className="text-xs font-extrabold text-indigo-300 flex items-center gap-1.5">
                              <span>📑 Абзацы текста с пропусками (ЕГЭ 19–29)</span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 font-mono font-bold">
                                {task.egeItems?.length || 0} шт.
                              </span>
                            </h4>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              В тексте абзаца обозначьте пропуск тремя подчеркиваниями: <code className="text-amber-300 font-bold bg-black/40 px-1 rounded">___</code>
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              const currentItems = task.egeItems || [];
                              const lastNumber = currentItems.length > 0 ? parseInt(currentItems[currentItems.length - 1].number, 10) : 18;
                              const nextNumber = isNaN(lastNumber) ? `${currentItems.length + 1}` : `${lastNumber + 1}`;
                              const newItem: EgeGapFillItem = {
                                id: `ege-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                                number: nextNumber,
                                text: 'The city was founded in ___ by Peter the Great.',
                                baseWord: 'ONE',
                                correctAnswer: 'first',
                                explanation: 'Пояснение к грамматической форме или слову.',
                              };
                              setHwTasks((prev) =>
                                prev.map((t, i) =>
                                  i === idx
                                    ? { ...t, egeItems: [...(t.egeItems || []), newItem] }
                                    : t
                                )
                              );
                            }}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1 shadow-sm transition-all"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>+ Добавить абзац</span>
                          </button>
                        </div>

                        {/* List of EGE Paragraphs / Items */}
                        <div className="space-y-3">
                          {(task.egeItems && task.egeItems.length > 0 ? task.egeItems : []).map((item, itemIdx) => (
                            <div
                              key={item.id || itemIdx}
                              className={`p-3 rounded-xl border space-y-2.5 relative transition-all ${
                                isDarkMode ? 'bg-[#17212b]/80 border-slate-700/80' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <label className="text-[10px] font-bold text-slate-400">Номер:</label>
                                  <input
                                    type="text"
                                    value={item.number}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                egeItems: t.egeItems?.map((it, j) =>
                                                  j === itemIdx ? { ...it, number: val } : it
                                                ),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder="19"
                                    className={`w-16 p-1.5 rounded-lg text-xs font-bold text-center border ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-amber-300' : 'bg-slate-50 border-slate-300 text-slate-900'
                                    }`}
                                  />
                                </div>

                                <div className="flex items-center gap-2 flex-1 max-w-xs">
                                  <label className="text-[10px] font-bold text-amber-300 shrink-0">Базовое слово:</label>
                                  <input
                                    type="text"
                                    value={item.baseWord}
                                    onChange={(e) => {
                                      const val = e.target.value.toUpperCase();
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                egeItems: t.egeItems?.map((it, j) =>
                                                  j === itemIdx ? { ...it, baseWord: val } : it
                                                ),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder="FEEL"
                                    className={`w-full p-1.5 rounded-lg text-xs font-mono font-bold uppercase border ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                                    }`}
                                  />
                                </div>

                                {task.egeItems && task.egeItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                egeItems: t.egeItems?.filter((_, j) => j !== itemIdx),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    className="p-1 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-rose-500/10 transition-colors"
                                    title="Удалить абзац"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>

                              {/* Text with ___ placeholder */}
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-slate-400 block">
                                  Текст абзаца (вместо пропуска напишите <span className="text-amber-300">___</span>):
                                </label>
                                <textarea
                                  rows={2}
                                  value={item.text}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHwTasks((prev) =>
                                      prev.map((t, i) =>
                                        i === idx
                                          ? {
                                              ...t,
                                              egeItems: t.egeItems?.map((it, j) =>
                                                j === itemIdx ? { ...it, text: val } : it
                                              ),
                                            }
                                          : t
                                      )
                                    );
                                  }}
                                  placeholder="Yesterday I visited London and I ___ very happy to see my friends."
                                  className={`w-full p-2 rounded-xl text-xs border leading-relaxed ${
                                    isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                                  }`}
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <label className="text-[10px] font-bold text-emerald-400 block">
                                    Правильный ответ:
                                  </label>
                                  <input
                                    type="text"
                                    value={item.correctAnswer}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                egeItems: t.egeItems?.map((it, j) =>
                                                  j === itemIdx ? { ...it, correctAnswer: val } : it
                                                ),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder="felt"
                                    className={`w-full p-1.5 rounded-lg text-xs font-semibold border ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-emerald-300' : 'bg-slate-50 border-slate-300 text-emerald-700'
                                    }`}
                                  />
                                </div>

                                <div className="space-y-1">
                                  <label className="text-[10px] font-bold text-slate-400 block">
                                    Объяснение при ошибке:
                                  </label>
                                  <textarea
                                    rows={3}
                                    value={item.explanation}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                egeItems: t.egeItems?.map((it, j) =>
                                                  j === itemIdx ? { ...it, explanation: val } : it
                                                ),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder="Past Simple: felt"
                                    className={`w-full p-2 rounded-xl text-xs border resize-y ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-300 text-slate-800'
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {(!task.egeItems || task.egeItems.length === 0) && (
                          <div className="text-center py-4 text-xs text-slate-400">
                            Абзацы ещё не добавлены. Нажмите «+ Добавить абзац» выше.
                          </div>
                        )}
                      </div>
                    )}

                    {/* TEXT BANK EDITOR (taskType === 'text_bank') */}
                    {task.taskType === 'text_bank' && (
                      <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-4">
                        <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                          <div>
                            <h4 className="text-xs font-extrabold text-amber-300 flex items-center gap-1.5">
                              <span>📚 Текст с банком слов (Ввод ручками)</span>
                            </h4>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              Ученик видит банк слов и вписывает нужные слова в пропуски <code className="text-amber-300 font-bold bg-black/40 px-1 rounded">___</code>
                            </p>
                          </div>
                        </div>

                        {/* wordBank input */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-amber-300 block">
                            Банк слов (Words):
                          </label>
                          <input
                            type="text"
                            value={task.wordBank || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setHwTasks((prev) => prev.map((t, i) => (i === idx ? { ...t, wordBank: val } : t)));
                            }}
                            placeholder="Слова-подсказки: founder, literature..."
                            className={`w-full p-2.5 rounded-xl text-xs border font-medium ${
                              isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-amber-200' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>

                        {/* textWithGaps textarea */}
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-300 block">
                            Текст с пропусками:
                          </label>
                          <textarea
                            rows={4}
                            value={task.textWithGaps || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setHwTasks((prev) => prev.map((t, i) => (i === idx ? { ...t, textWithGaps: val } : t)));
                            }}
                            placeholder="Текст с пропусками ___"
                            className={`w-full p-2.5 rounded-xl text-xs border leading-relaxed resize-y ${
                              isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>

                        {/* Dynamic gapAnswers list */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold text-emerald-400 block">
                              Правильные ответы для пропусков по порядку:
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                setHwTasks((prev) =>
                                  prev.map((t, i) =>
                                    i === idx
                                      ? { ...t, gapAnswers: [...(t.gapAnswers || []), ''] }
                                      : t
                                  )
                                );
                              }}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shadow-sm transition-all"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Добавить ответ для пропуска</span>
                            </button>
                          </div>

                          <div className="space-y-2">
                            {((task.gapAnswers && task.gapAnswers.length > 0) ? task.gapAnswers : ['']).map((ans, aIdx) => (
                              <div key={aIdx} className="flex items-center gap-2">
                                <span className="shrink-0 w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center justify-center font-bold text-xs">
                                  №{aIdx + 1}
                                </span>
                                <input
                                  type="text"
                                  value={ans}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHwTasks((prev) =>
                                      prev.map((t, i) =>
                                        i === idx
                                          ? {
                                              ...t,
                                              gapAnswers: (t.gapAnswers || ['']).map((oldA, j) =>
                                                j === aIdx ? val : oldA
                                              ),
                                            }
                                          : t
                                      )
                                    );
                                  }}
                                  placeholder={`Правильный ответ для пропуска №${aIdx + 1}`}
                                  className={`flex-1 p-2 rounded-xl text-xs border font-medium ${
                                    isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-emerald-300' : 'bg-white border-slate-300 text-emerald-800'
                                  }`}
                                />
                                {task.gapAnswers && task.gapAnswers.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                gapAnswers: t.gapAnswers?.filter((_, j) => j !== aIdx),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    className="p-2 text-rose-400 hover:bg-rose-500/20 rounded-lg transition-all"
                                    title="Удалить ответ"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* QNA EDITOR (taskType === 'qna') */}
                    {task.taskType === 'qna' && (
                      <div className="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 space-y-4">
                        <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
                          <div>
                            <h4 className="text-xs font-extrabold text-cyan-300 flex items-center gap-1.5">
                              <span>❓ Вопрос-Ответ (Ввод ручками)</span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 font-mono font-bold">
                                {task.qnaItems?.length || 0} шт.
                              </span>
                            </h4>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              Список вопросов с индивидуальными полями для ручного ввода ответа и автопроверкой
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              const newItem = {
                                id: `qna-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                                question: '',
                                correctAnswer: '',
                              };
                              setHwTasks((prev) =>
                                prev.map((t, i) =>
                                  i === idx
                                    ? { ...t, qnaItems: [...(t.qnaItems || []), newItem] }
                                    : t
                                )
                              );
                            }}
                            className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1 shadow-sm transition-all"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>+ Добавить вопрос</span>
                          </button>
                        </div>

                        {/* List of QnA items */}
                        <div className="space-y-3">
                          {((task.qnaItems && task.qnaItems.length > 0)
                            ? task.qnaItems
                            : [
                                {
                                  id: `qna-${Date.now()}-1`,
                                  question: '',
                                  correctAnswer: '',
                                },
                              ]
                          ).map((item, qIdx) => (
                            <div
                              key={item.id || qIdx}
                              className={`p-3 rounded-xl border space-y-2.5 relative transition-all ${
                                isDarkMode ? 'bg-[#17212b]/80 border-slate-700/80' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-cyan-400">
                                  Вопрос #{qIdx + 1}
                                </span>
                                {task.qnaItems && task.qnaItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                qnaItems: t.qnaItems?.filter((_, j) => j !== qIdx),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    className="text-rose-400 hover:text-rose-300 p-1 hover:bg-rose-500/10 rounded-lg text-xs transition-all flex items-center gap-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span className="text-[10px]">Удалить</span>
                                  </button>
                                )}
                              </div>

                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-slate-400 block">
                                  Вопрос:
                                </label>
                                <input
                                  type="text"
                                  value={item.question}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHwTasks((prev) =>
                                      prev.map((t, i) =>
                                        i === idx
                                          ? {
                                              ...t,
                                              qnaItems: (t.qnaItems || []).map((q, j) =>
                                                j === qIdx ? { ...q, question: val } : q
                                              ),
                                            }
                                          : t
                                      )
                                    );
                                  }}
                                  placeholder="Вопрос..."
                                  className={`w-full p-2 rounded-lg text-xs font-medium border ${
                                    isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                                  }`}
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-emerald-400 block">
                                  Правильный ответ (скрыто):
                                </label>
                                <input
                                  type="text"
                                  value={item.correctAnswer}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setHwTasks((prev) =>
                                      prev.map((t, i) =>
                                        i === idx
                                          ? {
                                              ...t,
                                              qnaItems: (t.qnaItems || []).map((q, j) =>
                                                j === qIdx ? { ...q, correctAnswer: val } : q
                                              ),
                                            }
                                          : t
                                      )
                                    );
                                  }}
                                  placeholder="Правильный ответ (скрыто)"
                                  className={`w-full p-2 rounded-lg text-xs font-semibold border ${
                                    isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-emerald-300' : 'bg-slate-50 border-slate-300 text-emerald-800'
                                  }`}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* BRACKET GAPS EDITOR (taskType === 'bracket_gaps') */}
                    {task.taskType === 'bracket_gaps' && (() => {
                      const detectedAnswers = Array.from((task.bracketText || '').matchAll(/\[(.*?)\]/g)).map(m => m[1].trim()).filter(Boolean);
                      return (
                        <div className="p-3.5 rounded-2xl bg-teal-500/10 border border-teal-500/30 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-teal-500/20 pb-2">
                            <div>
                              <h4 className="text-xs font-extrabold text-teal-300 flex items-center gap-1.5">
                                <span>🔤 Заполнение пропусков [в скобках]</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-200 font-mono font-bold">
                                  {detectedAnswers.length} {detectedAnswers.length === 1 ? 'пропуск' : detectedAnswers.length < 5 ? 'пропуска' : 'пропусков'}
                                </span>
                              </h4>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Заключите слова-ответы в квадратные скобки <code className="text-teal-300 font-bold bg-black/40 px-1 rounded">[Слово]</code>. Для каждого слова будет отдельный пропуск. Подсказки в круглых скобках <code className="text-slate-300 font-bold bg-black/40 px-1 rounded">(3 слова)</code> останутся видимым текстом.
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const sample = `• 1 January - [New] [Year's] [Day] (3 слова);\n• 7 January - [Orthodox] [Christmas] (2 слова);\n• 23 February - [Defender] [of] [the] [Fatherland] [Day] (5 слов);\n• 8 March - [International] [Women's] [Day] (3 слова);\n• 1 May - [Spring] [and] [Labour] [Day] (3 слова);\n• 9 May - [Victory] [Day] (2 слова);\n• 12 June - [Russia] [Day] (2 слова);\n• 4 November - [Unity] [Day] (2 слова);`;
                                setHwTasks((prev) =>
                                  prev.map((t, i) =>
                                    i === idx
                                      ? {
                                          ...t,
                                          bracketText: sample,
                                          instruction: t.instruction && t.instruction !== 'Инструкция к заданию...' ? t.instruction : 'Впишите правильные слова в каждый пропуск. Количество слов указано в скобках.',
                                        }
                                      : t
                                  )
                                );
                              }}
                              className="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0 shadow-sm transition-all self-start sm:self-auto"
                            >
                              <span>📋 Вставить пример (Праздники)</span>
                            </button>
                          </div>

                          {/* bracketText textarea */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-teal-300 block">
                                Текст с ответами в квадратных скобках [ ]:
                              </label>
                              <span className="text-[10px] text-slate-400">
                                Enter для новой строки
                              </span>
                            </div>
                            <textarea
                              rows={8}
                              value={task.bracketText || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setHwTasks((prev) => prev.map((t, i) => (i === idx ? { ...t, bracketText: val } : t)));
                              }}
                              placeholder={`• 1 January - [New] [Year's] [Day] (3 слова);\n• 7 January - [Orthodox] [Christmas] (2 слова);`}
                              className={`w-full p-3 rounded-xl text-xs font-mono border leading-relaxed resize-y ${
                                isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-teal-100 placeholder-slate-500' : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                              }`}
                            />
                          </div>

                          {/* Live detected answers chips */}
                          {detectedAnswers.length > 0 ? (
                            <div className="p-3 rounded-xl bg-black/30 border border-teal-500/20 space-y-1.5">
                              <p className="text-[10px] font-bold text-teal-400 uppercase tracking-wider">
                                Распознанные правильные слова ({detectedAnswers.length} шт.):
                              </p>
                              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pt-1">
                                {detectedAnswers.map((ans, aIdx) => (
                                  <span
                                    key={aIdx}
                                    className="px-2 py-0.5 rounded-md bg-teal-500/20 border border-teal-500/30 text-teal-200 text-[11px] font-mono flex items-center gap-1"
                                  >
                                    <span className="text-[9px] text-teal-400/80 font-bold">#{aIdx + 1}</span>
                                    <b>{ans}</b>
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px]">
                              ⚠️ Пока не найдено ни одного слова в скобках. Оберните нужное слово в квадратные скобки, например: <code className="bg-black/40 px-1 py-0.5 rounded text-white">[Holiday]</code>.
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* MATCH HEADINGS EDITOR (taskType === 'match_headings') */}
                    {task.taskType === 'match_headings' && (() => {
                      const headings = task.headings || [];
                      const paragraphs = task.paragraphs || [];
                      const correctAnswers = task.correctAnswers || {};

                      return (
                        <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-500/20 pb-2">
                            <div>
                              <h4 className="text-xs font-extrabold text-indigo-300 flex items-center gap-1.5">
                                <span>📖 Задание 10: Соответствие заголовков</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-200 font-mono font-bold">
                                  {paragraphs.length} текстов / {headings.length} заголовков
                                </span>
                              </h4>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Ученик читает тексты A–G и подбирает к каждому цифру заголовка 1–8. Один заголовок лишний.
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const sampleHeadings = [
                                  'Different tastes in music',
                                  'The power of music',
                                  'Music and memory',
                                  'Music in ancient times',
                                  'Music therapy',
                                  'Learning through music',
                                  'Music for productivity',
                                  'Music industry changes',
                                ];
                                const sampleParagraphs = [
                                  { letter: 'A', text: 'Music has always been an essential part of human culture. Archeologists have discovered flutes made of animal bones that date back tens of thousands of years. Early civilizations used singing and drumming in religious ceremonies and rituals.' },
                                  { letter: 'B', text: 'Recent scientific research shows that listening to upbeat melodies can significantly boost our mood and reduce stress levels. In hospitals, doctors frequently use soothing melodies to help patients recover faster after complex operations.' },
                                  { letter: 'C', text: 'Many teachers notice that students remember foreign words and grammar rules much better when they are put into short songs or rhymes. Rhythm helps the human brain process and store new information easily.' },
                                  { letter: 'D', text: 'Doctors and psychologists now actively apply musical treatments for people suffering from anxiety, depression, and insomnia. Listening to classical pieces helps lower blood pressure and slows down heart rates.' },
                                  { letter: 'E', text: 'People rarely agree on what sounds pleasant. While teenagers often enjoy energetic electronic beats or heavy rock, their parents may prefer melodious jazz or classical symphony. Each individual has unique auditory preferences.' },
                                  { letter: 'F', text: 'Have you ever heard an old song and instantly remembered a specific summer day from ten years ago? Neuroscientists explain that musical melodies are stored in deep emotional memory centres of our brain.' },
                                  { letter: 'G', text: 'Many office workers and computer programmers wear headphones while working on difficult projects. Instrumental background tracks without lyrics help them maintain intense concentration and ignore office chatter.' },
                                ];
                                const sampleAnswers = { A: '4', B: '2', C: '6', D: '5', E: '1', F: '3', G: '7' };

                                setHwTasks((prev) =>
                                  prev.map((t, i) =>
                                    i === idx
                                      ? {
                                          ...t,
                                          block: 'reading',
                                          instruction: 'Установите соответствие между заголовками 1–8 и текстами A–G. Используйте каждую цифру только один раз. В задании один заголовок лишний.',
                                          taskPrompt: 'Прочитайте тексты и соотнесите их с заголовками. Запишите в таблицу цифру выбранного заголовка под соответствующей буквой.',
                                          headings: sampleHeadings,
                                          paragraphs: sampleParagraphs,
                                          correctAnswers: sampleAnswers,
                                        }
                                      : t
                                  )
                                );
                              }}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0 shadow-sm transition-all self-start sm:self-auto"
                            >
                              <span>📋 Вставить пример (ФИПИ 2026)</span>
                            </button>
                          </div>

                          {/* 1. Headings (1-8) */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-amber-300 block">
                                Список заголовков (обычно 8 шт.):
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setHwTasks((prev) =>
                                    prev.map((t, i) =>
                                      i === idx
                                        ? { ...t, headings: [...(t.headings || []), `Заголовок ${(t.headings || []).length + 1}`] }
                                        : t
                                    )
                                  );
                                }}
                                className="px-2 py-0.5 bg-amber-600/30 hover:bg-amber-600/50 text-amber-200 border border-amber-500/40 rounded-lg text-[10px] font-bold flex items-center space-x-1 transition-all"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Добавить заголовок</span>
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              {headings.map((heading, hIdx) => (
                                <div key={hIdx} className="flex items-center space-x-2">
                                  <span className="w-6 h-6 rounded-lg bg-black/40 border border-slate-700 font-mono font-bold text-amber-300 text-xs flex items-center justify-center shrink-0">
                                    {hIdx + 1}
                                  </span>
                                  <input
                                    type="text"
                                    value={heading}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                headings: t.headings?.map((h, j) => (j === hIdx ? val : h)),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder={`Заголовок #${hIdx + 1}`}
                                    className={`flex-1 p-2 rounded-xl text-xs font-medium border ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                                    }`}
                                  />
                                  {headings.length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHwTasks((prev) =>
                                          prev.map((t, i) =>
                                            i === idx
                                              ? { ...t, headings: t.headings?.filter((_, j) => j !== hIdx) }
                                              : t
                                          )
                                        );
                                      }}
                                      className="p-2 text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                                      title="Удалить заголовок"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* 2. Paragraphs (A-G) */}
                          <div className="space-y-2 pt-2 border-t border-indigo-500/20">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-indigo-300 block">
                                Тексты абзацев (A–G, обычно 7 шт.):
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
                                  const nextLetter = letters[paragraphs.length] || `P${paragraphs.length + 1}`;
                                  setHwTasks((prev) =>
                                    prev.map((t, i) =>
                                      i === idx
                                        ? { ...t, paragraphs: [...(t.paragraphs || []), { letter: nextLetter, text: '' }] }
                                        : t
                                    )
                                  );
                                }}
                                className="px-2 py-0.5 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-200 border border-indigo-500/40 rounded-lg text-[10px] font-bold flex items-center space-x-1 transition-all"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Добавить абзац</span>
                              </button>
                            </div>

                            <div className="space-y-2.5">
                              {paragraphs.map((para, pIdx) => (
                                <div
                                  key={pIdx}
                                  className={`p-3 rounded-xl border space-y-2 ${
                                    isDarkMode ? 'bg-black/30 border-slate-700/80' : 'bg-white border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center space-x-2">
                                      <span className="text-xs font-bold text-slate-400">Буква:</span>
                                      <input
                                        type="text"
                                        maxLength={2}
                                        value={para.letter}
                                        onChange={(e) => {
                                          const val = e.target.value.toUpperCase();
                                          setHwTasks((prev) =>
                                            prev.map((t, i) =>
                                              i === idx
                                                ? {
                                                    ...t,
                                                    paragraphs: t.paragraphs?.map((p, j) =>
                                                      j === pIdx ? { ...p, letter: val } : p
                                                    ),
                                                  }
                                                : t
                                            )
                                          );
                                        }}
                                        className={`w-10 p-1 text-center font-black text-xs rounded-lg border ${
                                          isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-indigo-300' : 'bg-slate-100 border-slate-300 text-indigo-700'
                                        }`}
                                      />
                                    </div>

                                    {paragraphs.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setHwTasks((prev) =>
                                            prev.map((t, i) =>
                                              i === idx
                                                ? { ...t, paragraphs: t.paragraphs?.filter((_, j) => j !== pIdx) }
                                                : t
                                            )
                                          );
                                        }}
                                        className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold flex items-center space-x-1"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Удалить</span>
                                      </button>
                                    )}
                                  </div>

                                  <textarea
                                    rows={3}
                                    value={para.text}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                paragraphs: t.paragraphs?.map((p, j) =>
                                                  j === pIdx ? { ...p, text: val } : p
                                                ),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder={`Текст абзаца ${para.letter}...`}
                                    className={`w-full p-2.5 rounded-xl text-xs border leading-relaxed resize-y ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                                    }`}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* 3. Correct Answers Matrix (A->1..8) */}
                          <div className="space-y-2 pt-2 border-t border-indigo-500/20">
                            <label className="text-[11px] font-bold text-emerald-400 block">
                              Правильные соответствия (цифра заголовка для каждой буквы):
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                              {paragraphs.map((p) => {
                                const letter = p.letter;
                                const val = correctAnswers[letter] || '';

                                return (
                                  <div
                                    key={letter}
                                    className="p-2 rounded-xl bg-black/40 border border-slate-700 flex items-center space-x-2"
                                  >
                                    <span className="font-black text-xs text-indigo-400">
                                      {letter} =
                                    </span>
                                    <select
                                      value={val}
                                      onChange={(e) => {
                                        const newDigit = e.target.value;
                                        setHwTasks((prev) =>
                                          prev.map((t, i) =>
                                            i === idx
                                              ? {
                                                  ...t,
                                                  correctAnswers: {
                                                    ...(t.correctAnswers || {}),
                                                    [letter]: newDigit,
                                                  },
                                                }
                                              : t
                                          )
                                        );
                                      }}
                                      className={`p-1 rounded-lg text-xs font-bold border ${
                                        isDarkMode ? 'bg-[#1e2c3a] border-slate-600 text-emerald-300' : 'bg-white border-slate-300 text-emerald-700'
                                      }`}
                                    >
                                      <option value="">—</option>
                                      {headings.map((_, hIdx) => (
                                        <option key={hIdx + 1} value={String(hIdx + 1)}>
                                          {hIdx + 1}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* SENTENCE GAPS EDITOR (taskType === 'sentence_gaps') */}
                    {task.taskType === 'sentence_gaps' && (() => {
                      const parts = task.sentenceParts || [];
                      const correctAnswers = task.correctAnswers || {};
                      const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

                      return (
                        <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/30 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-sky-500/20 pb-2">
                            <div>
                              <h4 className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5">
                                <span>🧩 Задание 11: Заполнение пропусков частями предложений</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200 font-mono font-bold">
                                  {parts.length} частей / {letters.length} пропусков (A–F)
                                </span>
                              </h4>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Ученик читает связный текст с пропусками A–F и подбирает фрагменты 1–7. Один фрагмент лишний.
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const sampleTitle = 'The Sydney Opera House';
                                const sampleText = `The Sydney Opera House is one of the 20th century's most distinctive and famous buildings. Situated on Bennelong Point in Sydney Harbour, with parkland to the south and close to the enormous Sydney Harbour Bridge, the building and its surroundings form an iconic Australian image.\n\nThe building is of modern expressionist design, with a series of large precast concrete "shells", each composed of sections of a sphere of 75.2 metres radius, A_________. The design was by Danish architect Jørn Utzon, B_________. After the competition, Utzon arrived in Sydney in 1957 to supervise the construction, C_________.\n\nThe government pushed for work to begin early, D_________. Many design elements were still unresolved when foundation work commenced. The project experienced significant delays, rising costs, and political controversy, E_________.\n\nDespite the complications during construction, the Sydney Opera House was finally completed in 1973 F_________. In 2007, it became a UNESCO World Heritage Site.`;
                                const sampleParts = [
                                  'which was formally opened by Queen Elizabeth II',
                                  'whose entry was selected as the winner from 233 entries from 32 countries',
                                  'forming the roofs of the structure',
                                  'which became an immediate tourist sensation',
                                  'which eventually led to Utzon resigning from the project in 1966',
                                  'fearing that funding would be canceled if there were delays',
                                  'which was originally estimated to take four years',
                                ];
                                const sampleAnswers = { A: '3', B: '2', C: '7', D: '6', E: '5', F: '1' };

                                setHwTasks((prev) =>
                                  prev.map((t, i) =>
                                    i === idx
                                      ? {
                                          ...t,
                                          block: 'reading',
                                          instruction: 'Прочитайте текст и заполните пропуски A–F частями предложений, обозначенными цифрами 1–7. Одна из частей в списке 1–7 лишняя.',
                                          taskPrompt: 'Заполните пропуски A–F частями предложений 1–7. Занесите цифры в таблицу.',
                                          textTitle: sampleTitle,
                                          textWithGaps: sampleText,
                                          sentenceParts: sampleParts,
                                          correctAnswers: sampleAnswers,
                                        }
                                      : t
                                  )
                                );
                              }}
                              className="px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0 shadow-sm transition-all self-start sm:self-auto"
                            >
                              <span>📋 Вставить пример (ФИПИ 2026)</span>
                            </button>
                          </div>

                          {/* 1. Text Title */}
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-sky-300 block">
                              Заголовок текста (опционально):
                            </label>
                            <input
                              type="text"
                              value={task.textTitle || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setHwTasks((prev) =>
                                  prev.map((t, i) =>
                                    i === idx ? { ...t, textTitle: val } : t
                                  )
                                );
                              }}
                              placeholder="Например: The Sydney Opera House"
                              className={`w-full p-2 rounded-xl text-xs font-semibold border ${
                                isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                              }`}
                            />
                          </div>

                          {/* 2. Text with Gaps */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-sky-300 block">
                                Текст с пропусками (A–F):
                              </label>
                              <span className="text-[10px] text-slate-400">
                                Обозначайте пропуски буквами: A________, B________ и т.д.
                              </span>
                            </div>
                            <textarea
                              rows={8}
                              value={task.textWithGaps || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setHwTasks((prev) =>
                                  prev.map((t, i) =>
                                    i === idx ? { ...t, textWithGaps: val } : t
                                  )
                                );
                              }}
                              placeholder="Вставьте связный текст с пропусками A_________, B_________, C_________, D_________, E_________, F_________..."
                              className={`w-full p-3 rounded-xl text-xs font-serif leading-relaxed border resize-y ${
                                isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                              }`}
                            />
                          </div>

                          {/* 3. Sentence Parts (1-7) */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-amber-300 block">
                                Варианты частей предложений (обычно 7 шт., 1 лишняя):
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setHwTasks((prev) =>
                                    prev.map((t, i) =>
                                      i === idx
                                        ? { ...t, sentenceParts: [...(t.sentenceParts || []), `Часть ${(t.sentenceParts || []).length + 1}`] }
                                        : t
                                    )
                                  );
                                }}
                                className="px-2 py-0.5 bg-amber-600/30 hover:bg-amber-600/50 text-amber-200 border border-amber-500/40 rounded-lg text-[10px] font-bold flex items-center space-x-1 transition-all"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Добавить часть</span>
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              {parts.map((part, pIdx) => (
                                <div key={pIdx} className="flex items-center space-x-2">
                                  <span className="w-6 h-6 rounded-lg bg-black/40 border border-slate-700 font-mono font-bold text-sky-300 text-xs flex items-center justify-center shrink-0">
                                    {pIdx + 1}
                                  </span>
                                  <input
                                    type="text"
                                    value={part}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                sentenceParts: t.sentenceParts?.map((p, j) => (j === pIdx ? val : p)),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder={`Часть предложения #${pIdx + 1}`}
                                    className={`flex-1 p-2 rounded-xl text-xs border ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                                    }`}
                                  />
                                  {parts.length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHwTasks((prev) =>
                                          prev.map((t, i) =>
                                            i === idx
                                              ? { ...t, sentenceParts: t.sentenceParts?.filter((_, j) => j !== pIdx) }
                                              : t
                                          )
                                        );
                                      }}
                                      className="p-1.5 text-rose-400 hover:text-rose-300 rounded-lg hover:bg-rose-500/10 transition-all shrink-0"
                                      title="Удалить вариант"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* 4. Correct Answers selector */}
                          <div className="p-3 rounded-xl bg-black/30 border border-slate-700/70 space-y-2">
                            <label className="text-[11px] font-bold text-emerald-400 block">
                              Правильные соответствия (цифра части предложения 1–{parts.length} для каждого пропуска A–F):
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                              {letters.map((letter) => {
                                const val = correctAnswers[letter] || '';

                                return (
                                  <div
                                    key={letter}
                                    className="p-2 rounded-xl bg-black/40 border border-slate-700 flex items-center space-x-2"
                                  >
                                    <span className="font-black text-xs text-sky-400">
                                      {letter} =
                                    </span>
                                    <select
                                      value={val}
                                      onChange={(e) => {
                                        const newDigit = e.target.value;
                                        setHwTasks((prev) =>
                                          prev.map((t, i) =>
                                            i === idx
                                              ? {
                                                  ...t,
                                                  correctAnswers: {
                                                    ...(t.correctAnswers || {}),
                                                    [letter]: newDigit,
                                                  },
                                                }
                                              : t
                                          )
                                        );
                                      }}
                                      className={`p-1 rounded-lg text-xs font-bold border ${
                                        isDarkMode ? 'bg-[#1e2c3a] border-slate-600 text-emerald-300' : 'bg-white border-slate-300 text-emerald-700'
                                      }`}
                                    >
                                      <option value="">—</option>
                                      {parts.map((_, pIdx) => (
                                        <option key={pIdx + 1} value={String(pIdx + 1)}>
                                          {pIdx + 1}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* LISTENING MATCH EDITOR (taskType === 'listening_match') */}
                    {task.taskType === 'listening_match' && (() => {
                      const statements = task.statements || [];
                      const correctAnswers = task.correctAnswers || {};
                      const letters = Object.keys(correctAnswers).length > 0
                        ? Object.keys(correctAnswers).sort()
                        : ['A', 'B', 'C', 'D', 'E', 'F'];
                      const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
                      const getNextLetter = (curLetters: string[]): string | null => {
                        const last = curLetters[curLetters.length - 1];
                        if (last) {
                          const lastIdx = alphabet.indexOf(last);
                          if (lastIdx >= 0 && lastIdx + 1 < alphabet.length) {
                            return alphabet[lastIdx + 1];
                          }
                        }
                        return alphabet.find((ch) => !curLetters.includes(ch)) || null;
                      };
                      const nextLetter = getNextLetter(letters);
                      const lettersRangeLabel = `${letters[0]}${letters.length > 1 ? `–${letters[letters.length - 1]}` : ''}`;

                      return (
                        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-500/20 pb-2">
                            <div>
                              <h4 className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                                <span>🎧 Аудирование: Соответствие / True-False</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 font-mono font-bold">
                                  {statements.length} утверждений / {letters.length} {letters.length === 1 ? 'ответ' : letters.length < 5 ? 'ответа' : 'ответов'} ({lettersRangeLabel})
                                </span>
                              </h4>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                Вставьте ссылку на диск или облако с аудиозаписью (Google Диск, Яндекс Диск и др.) и список утверждений. Ученики будут переходить по ссылке для прослушивания.
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                const sampleStatements = [
                                  'Learning a foreign language helps improve memory and focus.',
                                  'Travelling abroad is the fastest way to practice speaking.',
                                  'Watching films in the original language boosts listening skills.',
                                  'Online apps make daily vocabulary practice convenient.',
                                  'Speaking with native speakers builds confidence quickly.',
                                  'Reading books in a foreign language can be challenging at first.',
                                  'Using flashcards is ineffective for advanced learners.',
                                ];
                                const sampleAnswers = { A: '2', B: '4', C: '6', D: '1', E: '5', F: '3' };

                                setHwTasks((prev) =>
                                  prev.map((t, i) =>
                                    i === idx
                                      ? {
                                          ...t,
                                          block: 'listening',
                                          instruction: 'Вы услышите 6 высказываний. Установите соответствие между высказываниями каждого говорящего A–F и утверждениями, данными в списке 1–7. Используйте каждое утверждение только один раз. В задании есть одно лишнее утверждение.',
                                          taskPrompt: 'Вы услышите 6 высказываний. Установите соответствие между высказываниями каждого говорящего A–F и утверждениями 1–7. Запишите в таблицу выбранные цифры под соответствующими буквами.',
                                          statements: sampleStatements,
                                          correctAnswers: sampleAnswers,
                                        }
                                      : t
                                  )
                                );
                              }}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1 shrink-0 shadow-sm transition-all self-start sm:self-auto"
                            >
                              <span>📋 Вставить пример (ФИПИ 2026)</span>
                            </button>
                          </div>

                          {/* 1. Main Audio Disk Link */}
                          <div className="p-3 rounded-xl bg-black/30 border border-emerald-500/25 space-y-2">
                            <label className="text-[11px] font-bold text-emerald-300 block">
                              🔗 Ссылка на аудиозапись (Google Диск / Яндекс Диск / облако):
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={task.audioUrl || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setHwTasks((prev) =>
                                    prev.map((t, i) => (i === idx ? { ...t, audioUrl: val } : t))
                                  );
                                }}
                                placeholder="Вставьте ссылку на диск с аудио (например, https://drive.google.com/...)"
                                className={`flex-1 min-w-[180px] p-2.5 rounded-xl text-xs border ${
                                  isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                }`}
                              />
                              {Boolean(task.audioUrl && task.audioUrl.trim()) && (
                                <a
                                  href={(() => {
                                    const raw = task.audioUrl!.trim();
                                    return /^(https?:\/\/|\/|data:|blob:)/i.test(raw) ? raw : `https://${raw}`;
                                  })()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-sm shrink-0 flex items-center space-x-1.5 transition-all"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Проверить ссылку</span>
                                </a>
                              )}
                            </div>
                            <p className="text-[10px] text-slate-400">
                              Ученик нажмёт кнопку «Открыть аудио» и перейдёт по этой ссылке в новой вкладке.
                            </p>
                          </div>

                          {/* 2. Optional Per-speaker Disk Links */}
                          <div className="p-3 rounded-xl bg-black/30 border border-slate-700/70 space-y-2">
                            <label className="text-[11px] font-bold text-sky-300 block">
                              🔗 Или отдельные ссылки на диск для каждого пункта {lettersRangeLabel} (опционально):
                            </label>
                            <div className="grid grid-cols-1 gap-2">
                              {letters.map((letter) => {
                                const curUrl = task.audioUrls?.[letter] || '';
                                return (
                                  <div key={letter} className="flex flex-wrap items-center gap-2">
                                    <span className="w-6 h-6 rounded-lg bg-emerald-600/25 border border-emerald-500/40 font-black text-emerald-300 text-xs flex items-center justify-center shrink-0">
                                      {letter}
                                    </span>
                                    <input
                                      type="text"
                                      value={curUrl}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setHwTasks((prev) =>
                                          prev.map((t, i) =>
                                            i === idx
                                              ? {
                                                  ...t,
                                                  audioUrls: {
                                                    ...(t.audioUrls || {}),
                                                    [letter]: val,
                                                  },
                                                }
                                              : t
                                          )
                                        );
                                      }}
                                      placeholder={`Ссылка на аудио говорящего ${letter} (Google / Яндекс Диск)...`}
                                      className={`flex-1 min-w-[150px] p-1.5 rounded-lg text-xs border ${
                                        isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                                      }`}
                                    />
                                    {Boolean(curUrl && curUrl.trim()) && (
                                      <a
                                        href={(() => {
                                          const raw = curUrl.trim();
                                          return /^(https?:\/\/|\/|data:|blob:)/i.test(raw) ? raw : `https://${raw}`;
                                        })()}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Открыть ссылку говорящего ${letter}`}
                                        className="px-2.5 py-1.5 bg-sky-600/80 hover:bg-sky-600 text-white font-bold text-[10px] rounded-lg shrink-0 flex items-center space-x-1 transition-all"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                        <span>Открыть</span>
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* 3. Statements (1-7) */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[11px] font-bold text-amber-300 block">
                                Список утверждений (обычно 7 шт., 1 лишнее):
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  setHwTasks((prev) =>
                                    prev.map((t, i) =>
                                      i === idx
                                        ? { ...t, statements: [...(t.statements || []), `Утверждение ${(t.statements || []).length + 1}`] }
                                        : t
                                    )
                                  );
                                }}
                                className="px-2 py-0.5 bg-amber-600/30 hover:bg-amber-600/50 text-amber-200 border border-amber-500/40 rounded-lg text-[10px] font-bold flex items-center space-x-1 transition-all"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Добавить утверждение</span>
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              {statements.map((stmt, sIdx) => (
                                <div key={sIdx} className="flex items-center space-x-2">
                                  <span className="w-6 h-6 rounded-lg bg-black/40 border border-slate-700 font-mono font-bold text-emerald-300 text-xs flex items-center justify-center shrink-0">
                                    {sIdx + 1}
                                  </span>
                                  <input
                                    type="text"
                                    value={stmt}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setHwTasks((prev) =>
                                        prev.map((t, i) =>
                                          i === idx
                                            ? {
                                                ...t,
                                                statements: t.statements?.map((s, j) => (j === sIdx ? val : s)),
                                              }
                                            : t
                                        )
                                      );
                                    }}
                                    placeholder={`Утверждение #${sIdx + 1}`}
                                    className={`flex-1 p-2 rounded-xl text-xs border ${
                                      isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-slate-100' : 'bg-white border-slate-300 text-slate-900'
                                    }`}
                                  />
                                  {statements.length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setHwTasks((prev) =>
                                          prev.map((t, i) =>
                                            i === idx
                                              ? { ...t, statements: t.statements?.filter((_, j) => j !== sIdx) }
                                              : t
                                          )
                                        );
                                      }}
                                      className="p-1.5 text-rose-400 hover:text-rose-300 rounded-lg hover:bg-rose-500/10 transition-all shrink-0"
                                      title="Удалить утверждение"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* 4. Correct Answers editor (dynamic letters + duplicate digits allowed) */}
                          <div className="p-3 rounded-xl bg-black/30 border border-slate-700/70 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <label className="text-[11px] font-bold text-emerald-400 block">
                                  Правильные ответы ({lettersRangeLabel}):
                                </label>
                                <span className="text-[10px] text-slate-400 block">
                                  Впишите цифру для каждой буквы (повторяющиеся цифры разрешены, например для True/False/Not stated).
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={!nextLetter}
                                onClick={() => {
                                  if (!nextLetter) return;
                                  setHwTasks((prev) =>
                                    prev.map((t, i) => {
                                      if (i !== idx) return t;
                                      const baseAnswers: Record<string, string> =
                                        t.correctAnswers && Object.keys(t.correctAnswers).length > 0
                                          ? { ...t.correctAnswers }
                                          : Object.fromEntries(letters.map((l) => [l, '']));
                                      baseAnswers[nextLetter] = '';
                                      return {
                                        ...t,
                                        correctAnswers: baseAnswers,
                                      };
                                    })
                                  );
                                }}
                                className="px-2.5 py-1 bg-emerald-600/30 hover:bg-emerald-600/50 disabled:opacity-40 text-emerald-200 border border-emerald-500/40 rounded-lg text-[10px] font-bold flex items-center space-x-1 transition-all shrink-0"
                              >
                                <span>+ Добавить ответ</span>
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {letters.map((letter) => {
                                const val = correctAnswers[letter] || '';

                                return (
                                  <div
                                    key={letter}
                                    className="p-2 rounded-xl bg-black/40 border border-slate-700 flex items-center space-x-1.5"
                                  >
                                    <span className="font-black text-xs text-emerald-400">
                                      {letter} =
                                    </span>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      maxLength={1}
                                      value={val}
                                      onChange={(e) => {
                                        const newDigit = e.target.value.replace(/[^1-9]/g, '');
                                        setHwTasks((prev) =>
                                          prev.map((t, i) => {
                                            if (i !== idx) return t;
                                            const baseAnswers: Record<string, string> =
                                              t.correctAnswers && Object.keys(t.correctAnswers).length > 0
                                                ? { ...t.correctAnswers }
                                                : Object.fromEntries(letters.map((l) => [l, '']));
                                            baseAnswers[letter] = newDigit;
                                            return {
                                              ...t,
                                              correctAnswers: baseAnswers,
                                            };
                                          })
                                        );
                                      }}
                                      placeholder="—"
                                      className={`w-9 h-8 text-center rounded-lg text-xs font-black border focus:outline-none focus:border-emerald-400 ${
                                        isDarkMode ? 'bg-[#1e2c3a] border-slate-600 text-emerald-300' : 'bg-white border-slate-300 text-emerald-700'
                                      }`}
                                    />
                                    {letters.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setHwTasks((prev) =>
                                            prev.map((t, i) => {
                                              if (i !== idx) return t;
                                              const baseAnswers: Record<string, string> =
                                                t.correctAnswers && Object.keys(t.correctAnswers).length > 0
                                                  ? { ...t.correctAnswers }
                                                  : Object.fromEntries(letters.map((l) => [l, '']));
                                              delete baseAnswers[letter];
                                              const nextAudioUrls = t.audioUrls ? { ...t.audioUrls } : undefined;
                                              if (nextAudioUrls && letter in nextAudioUrls) {
                                                delete nextAudioUrls[letter];
                                              }
                                              return {
                                                ...t,
                                                correctAnswers: baseAnswers,
                                                audioUrls: nextAudioUrls,
                                              };
                                            })
                                          );
                                        }}
                                        className="p-1 text-rose-400 hover:text-rose-300 rounded-md hover:bg-rose-500/15 transition-all"
                                        title={`Удалить ответ ${letter}`}
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Media attach buttons panel */}
                    <div className="flex items-center space-x-2 pt-1 pb-2 border-b border-slate-700/40">
                      {(!task.taskImageUrls || task.taskImageUrls.length === 0) && task.taskImageUrl === undefined && (
                        <button
                          type="button"
                          onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskImageUrls: [] } : t))}
                          className="px-3 py-1.5 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 text-[10px] font-bold rounded-lg border border-purple-500/30 transition-all flex items-center space-x-1.5"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>+ Фото (до 5 шт)</span>
                        </button>
                      )}
                      {task.taskFileLink === undefined && (
                        <button
                          type="button"
                          onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskFileLink: '', taskFileName: '' } : t))}
                          className="px-3 py-1.5 bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 text-[10px] font-bold rounded-lg border border-indigo-500/30 transition-all flex items-center space-x-1.5"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          <span>+ Файл (Ссылка)</span>
                        </button>
                      )}
                      {task.taskAudioUrl === undefined && (
                        <button
                          type="button"
                          onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskAudioUrl: '' } : t))}
                          className="px-3 py-1.5 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 text-[10px] font-bold rounded-lg border border-sky-500/30 transition-all flex items-center space-x-1.5"
                        >
                          <Mic className="w-3.5 h-3.5" />
                          <span>+ Добавить аудио</span>
                        </button>
                      )}
                      {task.taskVideoUrl === undefined && (
                        <button
                          type="button"
                          onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskVideoUrl: '' } : t))}
                          className="px-3 py-1.5 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-[10px] font-bold rounded-lg border border-rose-500/30 transition-all flex items-center space-x-1.5"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>+ Добавить видео</span>
                        </button>
                      )}
                    </div>

                    {/* ORGANIZED ATTACHMENT ROWS */}
                    {(task.taskImageUrls !== undefined || task.taskImageUrl !== undefined || task.taskFileLink !== undefined || task.taskAudioUrl !== undefined || task.taskVideoUrl !== undefined) && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-700/50">
                        {/* БЛОК ИЗОБРАЖЕНИЙ (ДО 5 ШТ) */}
                        {task.taskImageUrls !== undefined && (
                          <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/50 space-y-2 mb-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-slate-300 flex items-center space-x-1.5">
                                <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                                <span>Фотографии к заданию (Макс. 5)</span>
                              </label>
                              <button
                                type="button"
                                onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskImageUrls: undefined } : t))}
                                className="text-slate-400 hover:text-rose-400 transition-colors p-1 rounded-lg hover:bg-rose-500/10"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                              {task.taskImageUrls.map((url, imgIdx) => (
                                <div key={imgIdx} className="relative aspect-square rounded-xl overflow-hidden border border-slate-700 bg-black/40 group">
                                  <img src={url} alt={`Upload ${imgIdx + 1}`} className="w-full h-full object-cover" />
                                  <button
                                    type="button"
                                    onClick={() => setHwTasks(prev => prev.map((t, i) => {
                                      if (i !== idx) return t;
                                      const newArr = [...(t.taskImageUrls || [])];
                                      newArr.splice(imgIdx, 1);
                                      return { ...t, taskImageUrls: newArr };
                                    }))}
                                    className="absolute top-1 right-1 p-1 bg-rose-600/90 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                              {task.taskImageUrls.length < 5 && (
                                <label className="cursor-pointer aspect-square rounded-xl border-2 border-dashed border-slate-600 hover:border-purple-500 flex flex-col items-center justify-center text-slate-500 hover:text-purple-400 transition-colors bg-black/20">
                                  <Plus className="w-6 h-6 mb-1" />
                                  <span className="text-[9px] font-bold">С ПК</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) {
                                        const reader = new FileReader();
                                        reader.onload = (event) => {
                                          if (event.target?.result) {
                                            setHwTasks(prev => prev.map((t, i) => {
                                              if (i !== idx) return t;
                                              return { ...t, taskImageUrls: [...(t.taskImageUrls || []), event.target!.result as string] };
                                            }));
                                          }
                                        };
                                        reader.readAsDataURL(file);
                                      }
                                    }}
                                  />
                                </label>
                              )}
                            </div>
                          </div>
                        )}

                        {/* БЛОК ПРИКРЕПЛЕНИЯ ФАЙЛА */}
                        {task.taskFileLink !== undefined && (
                          <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/50 space-y-2 mb-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-slate-300 flex items-center space-x-1.5">
                                <Paperclip className="w-3.5 h-3.5 text-indigo-400" />
                                <span>Прикрепленный файл к заданию (PDF, Doc)</span>
                              </label>
                              <button
                                type="button"
                                onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskFileLink: undefined, taskFileName: undefined } : t))}
                                className="text-slate-400 hover:text-rose-400 transition-colors p-1 rounded-lg hover:bg-rose-500/10"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="flex flex-col gap-2">
                              <input
                                type="text"
                                value={task.taskFileName || ''}
                                onChange={(e) => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskFileName: e.target.value } : t))}
                                placeholder="Название (напр. Таблица.pdf)"
                                className={`w-full p-2.5 rounded-xl text-xs border ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                              />
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={task.taskFileLink || ''}
                                  onChange={(e) => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskFileLink: e.target.value } : t))}
                                  placeholder="Ссылка на файл (Google Диск / Telegram)"
                                  className={`flex-1 p-2.5 rounded-xl text-xs border ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                                />
                                <label className="cursor-pointer px-3 py-2.5 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 font-bold text-xs rounded-xl border border-indigo-500/30 transition-all flex items-center space-x-1 shrink-0">
                                  <UploadCloud className="w-4 h-4" />
                                  <span className="hidden sm:inline">С ПК</span>
                                  <input
                                    type="file"
                                    accept=".pdf,.doc,.docx"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (file) {
                                        const reader = new FileReader();
                                        reader.onload = (event) => {
                                          if (event.target?.result) {
                                            setHwTasks(prev => prev.map((t, i) => {
                                              if (i !== idx) return t;
                                              return { ...t, taskFileName: file.name, taskFileLink: event.target!.result as string };
                                            }));
                                          }
                                        };
                                        reader.readAsDataURL(file);
                                      }
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* ROW 2: AUDIO / VOICE ATTACHMENT + RECORD BUTTON */}
                        {task.taskAudioUrl !== undefined && (
                          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/25 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-sky-300 flex items-center space-x-1.5">
                                <Mic className="w-3.5 h-3.5 text-sky-400" />
                                <span>🎙 Голосовое от преподавателя (условие задачи)</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskAudioUrl: undefined } : t))}
                                className="text-rose-400 hover:text-rose-300 transition-colors px-2 py-1 rounded-lg hover:bg-rose-500/10 flex items-center space-x-1 border border-rose-500/20"
                                title="Удалить аудио условие"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span className="text-[10px] font-bold">Удалить аудио условие</span>
                              </button>
                            </div>

                            {(task.block === 'speaking' || task.taskType === 'speaking') && (
                              <div className="p-2 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-200 text-[11px] flex items-center space-x-2">
                                <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                                <span><b>Режим «Говорение (аудио)»:</b> ученик сдает <u>только голосовой ответ</u>. Если голосовое условие от учителя не требуется, вы можете удалить его кнопкой выше.</span>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={task.taskAudioUrl || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setHwTasks((prev) =>
                                    prev.map((t, i) => (i === idx ? { ...t, taskAudioUrl: val || undefined } : t))
                                  );
                                }}
                                placeholder="Ссылка на аудио файл..."
                                className={`flex-1 min-w-[160px] p-2 rounded-xl text-xs border ${
                                  isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'
                                }`}
                              />
                              <label className="cursor-pointer px-3 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs rounded-xl shadow-sm shrink-0 flex items-center space-x-1">
                                <Paperclip className="w-3.5 h-3.5" />
                                <span>Загрузить аудио / Telegram</span>
                                <input
                                  type="file"
                                  accept="audio/*"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      try {
                                        const res = await uploadFileToServer(file);
                                        if (res.url) {
                                          setHwTasks((prev) =>
                                            prev.map((t, i) => (i === idx ? { ...t, taskAudioUrl: res.url } : t))
                                          );
                                        }
                                      } catch (err) {
                                        console.error('Failed to upload audio file:', err);
                                      }
                                    }
                                  }}
                                />
                              </label>

                              {/* DIRECT VOICE RECORDING BUTTON */}
                              {recordingTaskIdx === idx ? (
                                <button
                                  type="button"
                                  onClick={stopTeacherRecording}
                                  className="px-3 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl animate-pulse flex items-center space-x-1.5 shadow-lg"
                                >
                                  <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping" />
                                  <span>⏹ Завершить ({teacherRecordingSeconds}с)</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => startTeacherRecording(idx)}
                                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center space-x-1 shadow-sm shrink-0"
                                >
                                  <Mic className="w-3.5 h-3.5" />
                                  <span>{task.taskAudioUrl ? '🎙 Перезаписать голосовое' : '🎙 Записать голосовое'}</span>
                                </button>
                              )}
                            </div>
                            {Boolean(task.taskAudioUrl && task.taskAudioUrl.trim()) && (
                              <div className="pt-1 bg-black/30 p-2 rounded-xl border border-sky-500/20 space-y-1">
                                <span className="text-[10px] text-sky-400 font-semibold block">Прослушать условие задачи:</span>
                                <audio controls src={task.taskAudioUrl} className="w-full h-8" />
                              </div>
                            )}
                          </div>
                        )}

                        {/* ROW 3: SHORT VIDEO ATTACHMENT */}
                        {task.taskVideoUrl !== undefined && (
                          <div className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/50 space-y-2 mb-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-slate-300 flex items-center space-x-1.5">
                                <Video className="w-3.5 h-3.5 text-rose-400" />
                                <span>Строка 3: Короткое видео (MP4 / Reels)</span>
                              </label>
                              <button
                                type="button"
                                onClick={() => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskVideoUrl: undefined } : t))}
                                className="text-slate-400 hover:text-rose-400 transition-colors p-1 rounded-lg hover:bg-rose-500/10"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={task.taskVideoUrl || ''}
                                onChange={(e) => setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskVideoUrl: e.target.value } : t))}
                                placeholder="Прямая ссылка или выберите файл..."
                                className={`flex-1 p-2.5 rounded-xl text-xs border ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'}`}
                              />
                              <label className="cursor-pointer px-3 py-2.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 font-bold text-xs rounded-xl border border-rose-500/30 transition-all flex items-center space-x-1 shrink-0">
                                <UploadCloud className="w-4 h-4" />
                                <span className="hidden sm:inline">С ПК</span>
                                <input
                                  type="file"
                                  accept="video/mp4,video/webm,video/quicktime"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      const reader = new FileReader();
                                      reader.onload = (event) => {
                                        if (event.target?.result) {
                                          setHwTasks(prev => prev.map((t, i) => i === idx ? { ...t, taskVideoUrl: event.target.result as string } : t));
                                        }
                                      };
                                      reader.readAsDataURL(file);
                                    }
                                  }}
                                />
                              </label>
                            </div>
                            {Boolean(task.taskVideoUrl && task.taskVideoUrl.trim()) && (
                              <div className="mt-2 rounded-xl overflow-hidden bg-black flex justify-center border border-slate-700/50 max-h-48">
                                <video
                                  src={task.taskVideoUrl}
                                  autoPlay
                                  muted
                                  loop
                                  playsInline
                                  controls
                                  className="w-full max-h-48 object-contain"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom Action Bar */}
            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={handleAddTask}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-purple-300 font-bold text-xs rounded-xl border border-purple-500/30 flex items-center justify-center space-x-2 transition-all"
              >
                <PlusCircle className="w-4 h-4" />
                <span>+ Добавить еще задание в этот ДЗ</span>
              </button>

              <button
                type="submit"
                className="w-full py-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold text-xs rounded-xl shadow-xl shadow-purple-600/25 transition-all flex items-center justify-center space-x-2"
              >
                <Send className="w-4 h-4" />
                <span>{editingHomeworkId ? 'Сохранить изменения в ДЗ' : 'Опубликовать ДЗ и оповестить учеников'}</span>
              </button>
            </div>
          </form>

          {/* LIST OF PUBLISHED HOMEWORKS WITH EDIT AND DELETE BUTTONS AND MONTH FILTER */}
          <div className="pt-4 border-t border-slate-700/50 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h4 className="font-bold text-xs text-purple-300 flex items-center space-x-2">
                <BookOpen className="w-4 h-4" />
                <span>Опубликованные задания ({activeHomeworks.filter(h => selectedPublishedMonth === 'all' || (h.month || getCurrentMonthLabel()) === selectedPublishedMonth).length}):</span>
              </h4>

              {/* Month Selector Buttons */}
              <div className="flex items-center space-x-1 overflow-x-auto max-w-full pb-1">
                {[
                  { id: 'all', label: 'Все' },
                  { id: 'Январь 2026', label: 'Янв' },
                  { id: 'Февраль 2026', label: 'Фев' },
                  { id: 'Март 2026', label: 'Мар' },
                  { id: 'Апрель 2026', label: 'Апр' },
                  { id: 'Май 2026', label: 'Май' },
                  { id: 'Июнь 2026', label: 'Июн' },
                  { id: 'Июль 2026', label: 'Июл' },
                  { id: 'Август 2026', label: 'Авг' },
                  { id: 'Сентябрь 2026', label: 'Сен' },
                  { id: 'Октябрь 2026', label: 'Окт' },
                  { id: 'Ноябрь 2026', label: 'Ноя' },
                  { id: 'Декабрь 2026', label: 'Дек' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedPublishedMonth(m.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${
                      selectedPublishedMonth === m.id
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeHomeworks
                .filter((hw) => selectedPublishedMonth === 'all' || (hw.month || getCurrentMonthLabel()) === selectedPublishedMonth)
                .map((hw) => (
                <div
                  key={hw.id}
                  className={`p-3.5 rounded-2xl border space-y-2 flex flex-col justify-between ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {hw.block === 'speaking'
                          ? '🗣 Говорение'
                          : hw.block === 'writing'
                          ? '✍️ Письмо'
                          : hw.block === 'grammar_vocabulary'
                          ? '📚 Грам. и лексика'
                          : hw.block === 'listening'
                          ? '🎧 Аудирование'
                          : '📖 Чтение'}
                      </span>
                      <span className="text-[10px] text-slate-400">{hw.month || getCurrentMonthLabel()} | {hw.deadline}</span>
                    </div>
                    <h5 className="font-bold text-xs text-white leading-tight">{hw.title}</h5>
                    <p className="text-[11px] text-slate-400 line-clamp-2">{hw.description}</p>
                    <p className="text-[10px] text-sky-400 font-mono">
                      {hw.tasks?.length || 1} заданий | Макс. {hw.maxPoints} баллов
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-slate-700/50">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleStartEditHomework(hw);
                      }}
                      className="py-2 bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 font-bold text-xs rounded-xl border border-purple-500/40 transition-all flex items-center justify-center space-x-1"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>✏️ Изменить</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTriggerDeleteHomework(hw.id, hw.title)}
                      className="py-2 bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 font-bold text-xs rounded-xl border border-rose-500/40 transition-all flex items-center justify-center space-x-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>🗑️ Удалить</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 4: STUDENTS & ANALYTICS ================= */}
      {adminTab === 'analytics' && (
        <div className="space-y-4">
          {/* Toast Notification when student added */}
          {addStudentToast && (
            <div className="p-4 rounded-2xl bg-emerald-500 text-white shadow-xl flex items-center justify-between animate-in slide-in-from-top duration-300">
              <div className="flex items-center space-x-3">
                <CheckCircle2 className="w-6 h-6 shrink-0 text-white" />
                <div>
                  <h4 className="font-bold text-sm">Ученик успешно добавлен!</h4>
                  <p className="text-xs opacity-90">{addStudentToast}</p>
                </div>
              </div>
            </div>
          )}

          {/* Add Student Card */}
          <div className={`p-4 rounded-2xl border space-y-3 ${
            isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <div className="flex items-center space-x-2 border-b border-slate-700/50 pb-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center">
                <UserPlus className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm">Создать аккаунт ученика (Логин)</h3>
                <p className="text-[11px] text-slate-400">Задайте логин для ученика. Имя ученик выберет сам при первом входе.</p>
              </div>
            </div>

            <form onSubmit={handleCreateStudentSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-400 block">
                    Логин ученика (для входа):
                  </label>
                  <input
                    type="text"
                    required
                    value={addStudentLogin}
                    onChange={(e) => setAddStudentLogin(e.target.value)}
                    placeholder="Логин"
                    className={`w-full p-2.5 rounded-xl text-xs border ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-400 block">
                    Имя ученика (необязательно):
                  </label>
                  <input
                    type="text"
                    value={addStudentName}
                    onChange={(e) => setAddStudentName(e.target.value)}
                    placeholder="Имя и Фамилия"
                    className={`w-full p-2.5 rounded-xl text-xs border ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-center space-x-2 transition-all active:scale-[0.99]"
              >
                <UserPlus className="w-4 h-4" />
                <span>Создать аккаунт ученика</span>
              </button>
            </form>
          </div>

          {/* Group Stats */}
          <div className={`p-4 rounded-2xl border space-y-3 ${
            isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <h3 className="font-bold text-sm flex items-center space-x-2">
              <BarChart3 className="w-5 h-5 text-sky-400" />
              <span>Статистика учеников платформы</span>
            </h3>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-3 rounded-xl bg-black/20">
                <span className="text-lg font-extrabold text-sky-400">{activeRegisteredStudents.length}</span>
                <p className="text-[10px] text-slate-400">Всего учеников</p>
              </div>
              <div className="p-3 rounded-xl bg-black/20">
                <span className="text-lg font-extrabold text-emerald-400">
                  {averageScorePercent !== null ? `${averageScorePercent}%` : '—'}
                </span>
                <p className="text-[10px] text-slate-400">Средний балл учеников</p>
              </div>
              <div className="p-3 rounded-xl bg-black/20">
                <span className="text-lg font-extrabold text-amber-400">{averageStreakDays} дн</span>
                <p className="text-[10px] text-slate-400">Средний стрик</p>
              </div>
            </div>
          </div>

          {/* Students List with All / Regular / Trial Filter */}
          {(() => {
            const trialStudentsCount = activeRegisteredStudents.filter((st) => Boolean(st.isTrial)).length;
            const regularStudentsCount = activeRegisteredStudents.length - trialStudentsCount;
            const filteredStudentsList = activeRegisteredStudents.filter((st) => {
              if (studentTypeFilter === 'trial') return Boolean(st.isTrial);
              if (studentTypeFilter === 'regular') return !st.isTrial;
              return true;
            });

            return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-xs text-slate-400 uppercase">
                Зарегистрированные ученики ({filteredStudentsList.length}):
              </h4>

              <div className="flex items-center gap-1 p-1 rounded-xl bg-black/25 border border-slate-700/60 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setStudentTypeFilter('all')}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    studentTypeFilter === 'all'
                      ? 'bg-sky-500 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Все ({activeRegisteredStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStudentTypeFilter('regular')}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    studentTypeFilter === 'regular'
                      ? 'bg-sky-500 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Основные ({regularStudentsCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStudentTypeFilter('trial')}
                  className={`px-2.5 py-1 rounded-lg transition-colors ${
                    studentTypeFilter === 'trial'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Триал ({trialStudentsCount})
                </button>
              </div>
            </div>

            {filteredStudentsList.length === 0 ? (
              <p className="text-xs text-slate-400 italic">
                {studentTypeFilter === 'trial'
                  ? 'Пока нет учеников, зарегистрировавшихся на 3-дневный Кемп.'
                  : 'Пока нет учеников в этой категории.'}
              </p>
            ) : (
              filteredStudentsList.map((st) => {
                const isEditingThis = editingStudentId === st.id;
                const stSubs = activeSubmissions.filter(
                  (s) => s.studentName === st.name && s.status === 'graded' && (s.totalScore !== undefined || s.testScore !== undefined)
                );
                let avgScoreDisplay = '—';
                if (stSubs.length > 0) {
                  const totalPct = stSubs.reduce((acc, sub) => {
                    const hw = homeworks.find((h) => h.id === sub.homeworkId);
                    const max = sub.maxScore || hw?.maxPoints || 14;
                    const score = sub.totalScore !== undefined ? sub.totalScore : (sub.testScore || 0);
                    return acc + Math.min(100, Math.max(0, (score / max) * 100));
                  }, 0);
                  const avg = Math.round(totalPct / stSubs.length);
                  avgScoreDisplay = `${avg}%`;
                }

                return (
                  <div
                    key={st.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between text-xs ${
                      isDarkMode ? 'bg-[#17212b] border-slate-800' : 'bg-white border-slate-200'
                    }`}
                  >
                    {isEditingThis ? (
                      <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2 mr-2">
                        <input
                          type="text"
                          value={editStudentNameVal}
                          onChange={(e) => setEditStudentNameVal(e.target.value)}
                          placeholder="Имя"
                          className={`flex-1 min-w-[120px] p-1.5 rounded-lg text-xs border ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'
                          }`}
                        />
                        <input
                          type="text"
                          value={editStudentLoginVal}
                          onChange={(e) => setEditStudentLoginVal(e.target.value)}
                          placeholder="Логин / ТГ"
                          className={`flex-1 min-w-[120px] p-1.5 rounded-lg text-xs border ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'
                          }`}
                        />
                        <div className="flex items-center space-x-1 bg-amber-500/10 px-2 py-1 rounded-lg border border-amber-500/20">
                          <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                          <input
                            type="number"
                            min="1"
                            max="365"
                            value={editStudentStreakVal}
                            onChange={(e) => setEditStudentStreakVal(Math.max(1, parseInt(e.target.value, 10) || 1))}
                            title="Стрик дней (активность)"
                            className={`w-12 p-0.5 rounded text-xs font-bold text-amber-400 text-center border ${
                              isDarkMode ? 'bg-[#1e2c3a] border-slate-700' : 'bg-white border-slate-300'
                            }`}
                          />
                          <span className="text-[10px] text-amber-300">дн</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const cleanLogin = editStudentLoginVal.trim().toLowerCase().replace('@', '');
                            if (cleanLogin) {
                              const updatedObj: Partial<RegisteredStudent> = {
                                login: cleanLogin,
                                name: editStudentNameVal.trim() || st.name,
                                telegramHandle: `@${cleanLogin}`,
                                streakDays: editStudentStreakVal,
                                lastVisitDate: st.lastVisitDate || getTodayDateString(),
                                firstLoginDate: st.firstLoginDate,
                              };
                              dbUpdateStudent(st.id, updatedObj);
                              if (onUpdateStudent) {
                                onUpdateStudent(st.id, updatedObj);
                              }
                            }
                            setEditingStudentId(null);
                          }}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition-colors"
                        >
                          Сохранить
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingStudentId(null)}
                          className="px-2.5 py-1.5 bg-slate-700 hover:bg-slate-800 text-slate-300 rounded-lg text-xs transition-colors"
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h5 className="font-bold text-sm">{st.name || 'Имя не выбрано'}</h5>
                            <span className="text-[10px] text-sky-400 font-mono bg-sky-500/10 px-1.5 py-0.5 rounded">
                              {st.telegramHandle || `@${st.login}`}
                            </span>
                            {st.isTrial && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30">
                                Кемп / Триал · {isTrialExpired(st) ? 'истёк' : formatTrialRemaining(st.trialExpiresAt)} · {(st.trialUnlockedWebinarIds || []).length}/2 ур.
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStudentId(st.id);
                                setEditStudentNameVal(st.name || '');
                                setEditStudentLoginVal(st.login || st.telegramHandle?.replace('@', '') || '');
                                setEditStudentStreakVal(st.streakDays || 1);
                              }}
                              className="text-slate-400 hover:text-sky-400 p-1 transition-colors"
                              title="Редактировать логин и стрик"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDiaryModalStudent(st);
                                setDiarySection('Грамматика');
                                setDiaryErrorText('');
                                setDiaryCorrectAnswer('');
                                setDiaryExplanation('');
                                setDiarySuccessToast(null);
                              }}
                              className="px-2 py-0.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 text-[10px] font-bold flex items-center space-x-1 transition-all"
                              title="Добавить ошибку в дневник ученика"
                            >
                              <BookPlus className="w-3.5 h-3.5 text-purple-400" />
                              <span>+ Ошибка</span>
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-400">
                            <span className="inline-flex items-center space-x-1 font-bold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                              <Flame className="w-3 h-3 fill-amber-400" />
                              <span>{st.streakDays || 1} дн</span>
                            </span>
                            <span>•</span>
                            <span>Первый вход: {st.firstLoginDate ? (formatRussianDate(st.firstLoginDate) || st.firstLoginDate) : (st.lastVisitDate ? (formatRussianDate(st.lastVisitDate) || st.lastVisitDate) : 'Ещё не заходил')}</span>
                            {st.lastVisitDate && st.lastVisitDate !== st.firstLoginDate && (
                              <>
                                <span>•</span>
                                <span>Посл. визит: {formatRussianDate(st.lastVisitDate) || st.lastVisitDate}</span>
                              </>
                            )}
                            <span>•</span>
                            <span>Сданных ДЗ: {stSubs.length}</span>
                            <span>•</span>
                            <span className="font-bold text-emerald-400">
                              Балл ДЗ: {avgScoreDisplay !== '—' ? `${avgScoreDisplay} (${stSubs.length} пров.)` : '—'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <div className="text-right mr-1">
                            <span className={`text-sm font-extrabold ${stSubs.length > 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
                              {avgScoreDisplay}
                            </span>
                            <p className="text-[10px] text-slate-400">
                              {stSubs.length > 0 ? 'Средний балл' : 'Нет оценок'}
                            </p>
                          </div>

                          {st.isTrial && (
                            <button
                              type="button"
                              disabled={convertingStudentId === st.id}
                              onClick={() => handleConvertTrialStudent(st.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-[10px] transition-colors flex items-center space-x-1 shadow-sm"
                              title="Убрать триальные ограничения и перевести на основной тариф"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>
                                {convertingStudentId === st.id ? 'Перевод...' : 'Перевести на полный доступ'}
                              </span>
                            </button>
                          )}

                          {st.isFirstLogin || !st.password ? (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold text-[10px]">
                              <KeyRound className="w-3 h-3 text-amber-400" />
                              <span className="hidden sm:inline">Ожидает 1-го входа</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold text-[10px]">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              <span className="hidden sm:inline">Пароль установлен</span>
                            </span>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setAccessModalStudent(st);
                              setSelectedAccessMonths(st.accessibleMonths || []);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 font-bold text-[10px] border border-sky-500/30 transition-colors flex items-center space-x-1"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Доступы</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTriggerDeleteStudent(st.id, st.name)}
                            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                            title="Удалить ученика (с возможностью отмены)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
            );
          })()}
        </div>
      )}

      {/* ================= TAB: CAMP / TRIAL SETTINGS ================= */}
      {adminTab === 'camp_settings' && (
        <div className="space-y-4">
          {/* Invite Link Card */}
          <div
            className={`p-5 rounded-2xl border space-y-3 ${
              isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center space-x-3 border-b border-slate-700/50 pb-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center border border-sky-500/30">
                <Link2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm">Настройка Кемпа / Триала (3 дня, 2 урока)</h3>
                <p className="text-xs text-slate-400">
                  Отдельная ссылка для бесплатной регистрации новых учеников без сбора телефона или Telegram
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={campInviteUrl}
                onFocus={(e) => e.currentTarget.select()}
                className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-mono border ${
                  isDarkMode
                    ? 'bg-[#17212b] border-slate-700 text-sky-300'
                    : 'bg-slate-50 border-slate-300 text-slate-800'
                }`}
              />
              <button
                type="button"
                onClick={handleCopyCampLink}
                className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center space-x-2 transition-all shrink-0 ${
                  campLinkCopied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-sky-500 hover:bg-sky-600 text-white shadow-md'
                }`}
              >
                {campLinkCopied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{campLinkCopied ? 'Ссылка скопирована!' : 'Скопировать ссылку для Кемпа'}</span>
              </button>
            </div>
          </div>

          {/* Camp Statistics Panel (Funnel, Top-5 Lessons, Participant Table) */}
          <CampAnalyticsPanel
            students={activeRegisteredStudents}
            submissions={activeSubmissions}
            webinars={webinars}
            isDarkMode={isDarkMode}
            convertingStudentId={convertingStudentId}
            onConvertTrialStudent={handleConvertTrialStudent}
            onDeleteStudent={handleTriggerDeleteStudent}
          />

          {/* Offer Editor Card */}
          <div
            className={`p-5 rounded-2xl border space-y-4 ${
              isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center space-x-3 border-b border-slate-700/50 pb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center border border-amber-500/30">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm">Финальный оффер после 72 часов (или лимита 2/2)</h3>
                <p className="text-xs text-slate-400">
                  Редактируется под текущий месяц курса и сохраняется в PostgreSQL
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveCampOffer} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">
                    Месяц или название потока:
                  </label>
                  <input
                    type="text"
                    required
                    value={campOfferDraft.courseMonth}
                    onChange={(e) => setCampOfferDraft((prev) => ({ ...prev, courseMonth: e.target.value }))}
                    placeholder="Например: Майский интенсив 2026"
                    className={`w-full p-2.5 rounded-xl border text-xs ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">
                    Цена участия:
                  </label>
                  <input
                    type="text"
                    required
                    value={campOfferDraft.price}
                    onChange={(e) => setCampOfferDraft((prev) => ({ ...prev, price: e.target.value }))}
                    placeholder="Например: 3 490 ₽ / мес"
                    className={`w-full p-2.5 rounded-xl border text-xs ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-300 block">
                  Заголовок экрана оффера:
                </label>
                <input
                  type="text"
                  required
                  value={campOfferDraft.headline}
                  onChange={(e) => setCampOfferDraft((prev) => ({ ...prev, headline: e.target.value }))}
                  placeholder="Например: Твой 3-дневный бесплатный доступ к Кемпу завершён"
                  className={`w-full p-2.5 rounded-xl border text-xs ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-300 block">
                  Текст предложения и бонусы для участников Кемпа:
                </label>
                <textarea
                  rows={3}
                  required
                  value={campOfferDraft.description}
                  onChange={(e) => setCampOfferDraft((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Опишите, что входит в полный доступ и какие бонусы получает ученик..."
                  className={`w-full p-2.5 rounded-xl border text-xs leading-relaxed resize-y ${
                    isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">
                    Текст на кнопке:
                  </label>
                  <input
                    type="text"
                    required
                    value={campOfferDraft.buttonText}
                    onChange={(e) => setCampOfferDraft((prev) => ({ ...prev, buttonText: e.target.value }))}
                    placeholder="Например: Открыть полный доступ"
                    className={`w-full p-2.5 rounded-xl border text-xs ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label className={`font-semibold block ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    Ссылка на оплату или в Telegram (https:// или tg://):
                  </label>
                  <input
                    type="text"
                    required
                    value={campOfferDraft.buttonUrl}
                    onChange={(e) => setCampOfferDraft((prev) => ({ ...prev, buttonUrl: e.target.value }))}
                    placeholder="https://t.me/angelina_ege"
                    className={`w-full p-2.5 rounded-xl border text-xs font-mono ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Расписание на будущий месяц (загрузка фото через POST /api/upload) */}
              <div
                className={`p-4 rounded-2xl border space-y-3 ${
                  isDarkMode ? 'bg-[#17212b] border-slate-700/80' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className={`font-bold text-xs ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      Расписание на будущий месяц
                    </h4>
                    <p className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      Картинка с расписанием отобразится ученику в карточке рядом с составом курса и откроется на весь экран по клику
                    </p>
                  </div>
                </div>

                <input
                  ref={scheduleFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleScheduleImageSelect}
                  className="hidden"
                />

                {campOfferDraft.scheduleImageUrl ? (
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
                    <div
                      className={`w-full sm:w-44 h-28 rounded-xl border overflow-hidden flex items-center justify-center shrink-0 ${
                        isDarkMode ? 'bg-[#0f1721] border-slate-700' : 'bg-white border-slate-200'
                      }`}
                    >
                      <img
                        src={campOfferDraft.scheduleImageUrl}
                        alt="Мини-превью расписания"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={scheduleUploadState === 'uploading'}
                        onClick={() => scheduleFileInputRef.current?.click()}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                          isDarkMode
                            ? 'bg-[#1e2c3a] border-slate-600 hover:border-sky-400 text-slate-200'
                            : 'bg-white border-slate-300 hover:border-sky-500 text-slate-800'
                        }`}
                      >
                        <UploadCloud className="w-3.5 h-3.5 text-sky-400" />
                        <span>{scheduleUploadState === 'uploading' ? 'Загрузка...' : 'Заменить фото'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={scheduleUploadState === 'uploading'}
                        onClick={handleRemoveScheduleImage}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                          isDarkMode
                            ? 'bg-rose-500/10 border-rose-500/30 hover:bg-rose-500/20 text-rose-300'
                            : 'bg-rose-50 border-rose-200 hover:bg-rose-100 text-rose-700'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Удалить фото</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={scheduleUploadState === 'uploading'}
                    onClick={() => scheduleFileInputRef.current?.click()}
                    className={`w-full py-4 px-4 rounded-xl border border-dashed flex flex-col items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                      isDarkMode
                        ? 'border-slate-600 hover:border-sky-400 bg-[#0f1721]/60 text-slate-300'
                        : 'border-slate-300 hover:border-sky-500 bg-white text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-xs">
                      <ImageIcon className="w-4 h-4 text-sky-400" />
                      <span>
                        {scheduleUploadState === 'uploading'
                          ? 'Загружаем расписание на сервер...'
                          : 'Загрузить фото расписания (PNG, JPG, WebP)'}
                      </span>
                    </div>
                    <span className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      Файл загружается через сервер и сразу сохраняется в базе
                    </span>
                  </button>
                )}

                {scheduleUploadError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
                    {scheduleUploadError}
                  </div>
                )}
              </div>

              {/* Конструктор списка «Что внутри курса» */}
              <div
                className={`p-4 rounded-2xl border space-y-3 ${
                  isDarkMode ? 'bg-[#17212b] border-slate-700/80' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className={`font-bold text-xs ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      Что внутри курса (список преимуществ)
                    </h4>
                    <p className={`text-[11px] ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                      У каждого пункта задаётся заголовок и пояснение для ученика
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(campOfferDraft.features || []).length === 0 && (
                      <button
                        type="button"
                        onClick={handleResetDefaultCampFeatures}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                          isDarkMode
                            ? 'bg-[#1e2c3a] border-slate-600 hover:border-slate-500 text-slate-300'
                            : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        Вернуть базовые пункты
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleAddCampFeature}
                      className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 font-bold text-xs flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Добавить пункт</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {(campOfferDraft.features || []).map((feat, idx) => (
                    <div
                      key={feat.id}
                      className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                        isDarkMode ? 'bg-[#0f1721] border-slate-700/80' : 'bg-white border-slate-200'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-lg text-[11px] font-bold flex items-center justify-center shrink-0 mt-1 tabular-nums ${
                          isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={feat.title}
                          onChange={(e) => handleUpdateCampFeature(feat.id, 'title', e.target.value)}
                          placeholder="Заголовок пункта (напр.: Мини-группы 5–6 человек)"
                          className={`w-full p-2 rounded-lg border text-xs font-semibold ${
                            isDarkMode
                              ? 'bg-[#17212b] border-slate-700 text-white placeholder:text-slate-500'
                              : 'bg-slate-50 border-slate-300 text-slate-900 placeholder:text-slate-400'
                          }`}
                        />
                        <input
                          type="text"
                          value={feat.description}
                          onChange={(e) => handleUpdateCampFeature(feat.id, 'description', e.target.value)}
                          placeholder="Описание (напр.: Живые вебинары с Ангелиной и поддержка в чате)"
                          className={`w-full p-2 rounded-lg border text-xs ${
                            isDarkMode
                              ? 'bg-[#17212b] border-slate-700 text-slate-200 placeholder:text-slate-500'
                              : 'bg-slate-50 border-slate-300 text-slate-800 placeholder:text-slate-400'
                          }`}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCampFeature(feat.id)}
                        aria-label={`Удалить пункт ${idx + 1}`}
                        className={`p-2 rounded-lg transition-colors shrink-0 ${
                          isDarkMode
                            ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                            : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {campSaveError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold">
                  {campSaveError}
                </div>
              )}

              {campSaveState === 'saved' && (
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Настройки оффера сохранены в базе и сразу обновились для всех участников Кемпа!</span>
                </div>
              )}

              <button
                type="submit"
                disabled={campSaveState === 'saving' || scheduleUploadState === 'uploading'}
                className="w-full py-3 bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-lg flex items-center justify-center space-x-2 transition-all"
              >
                <CheckCircle className="w-4 h-4" />
                <span>{campSaveState === 'saving' ? 'Сохраняем...' : 'Сохранить настройки Кемпа'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================= TAB 5: ADMIN PIN & SECURITY SETTINGS ================= */}
      {adminTab === 'settings' && (
        <div className="space-y-4">
          {pinChangeToast && (
            <div className="p-4 rounded-2xl bg-emerald-500 text-white shadow-xl flex items-center justify-between animate-in slide-in-from-top duration-300">
              <div className="flex items-center space-x-3">
                <CheckCircle2 className="w-6 h-6 shrink-0 text-white" />
                <div>
                  <h4 className="font-bold text-sm">Новый PIN-код успешно сохранен!</h4>
                  <p className="text-xs opacity-90">Используйте ваш новый PIN («{pinChangeToast}») при следующем входе в админ-панель.</p>
                </div>
              </div>
            </div>
          )}

          <div className={`p-5 rounded-2xl border space-y-4 ${
            isDarkMode ? 'bg-[#1e2c3a] border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <div className="flex items-center space-x-3 border-b border-slate-700/50 pb-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center border border-purple-500/30">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm">Безопасность и пароль админа</h3>
                <p className="text-xs text-slate-400">Настройка PIN-кода для входа преподавателя Ангелины</p>
              </div>
            </div>

            <form onSubmit={handleSaveNewPin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">
                  Новый PIN-код (или пароль) для админки:
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={newPinInput}
                    onChange={(e) => setNewPinInput(e.target.value)}
                    placeholder="Например: 2026, angelina или 5555"
                    className={`w-full pl-9 pr-3 py-2.5 rounded-xl text-xs font-mono tracking-widest border ${
                      isDarkMode
                        ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500'
                        : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <p className="text-[11px] text-slate-400 pt-0.5">
                  Вы можете ввести любые цифры или буквы. Новый PIN-код мгновенно сохранится в браузере.
                </p>
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-lg shadow-purple-600/20 transition-all flex items-center justify-center space-x-2"
              >
                <CheckCircle className="w-4 h-4" />
                <span>Сохранить новый PIN-код</span>
              </button>
            </form>
          </div>

          {/* Скрытый сервисный блок переноса данных из Firebase Firestore в PostgreSQL */}
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                const next = !showDbTools;
                setShowDbTools(next);
                if (next) handleLoadDbStatus();
              }}
              className="text-[11px] text-slate-500 hover:text-slate-300 transition-colors underline underline-offset-4 mx-auto block"
            >
              {showDbTools ? 'Скрыть сервисные настройки БД' : 'Сервисные настройки базы данных'}
            </button>

            {showDbTools && (
              <div
                className={`mt-3 p-4 rounded-2xl border space-y-3 ${
                  isDarkMode ? 'bg-[#17212b] border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-200">
                      PostgreSQL (Railway) — резервный перенос из Firebase
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Только чтение из Firestore и безопасное копирование в PostgreSQL без удаления старых данных.
                    </p>
                  </div>
                  <span
                    className={`text-[10px] px-2.5 py-1 rounded-full font-bold self-start sm:self-auto ${
                      dbStatus?.connected
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {dbStatus?.connected ? 'PostgreSQL подключён' : 'Ожидание DATABASE_URL'}
                  </span>
                </div>

                {dbStatus?.counts && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    {Object.entries(dbStatus.counts).map(([tbl, cnt]) => (
                      <div
                        key={tbl}
                        className="p-2 rounded-xl bg-black/30 border border-slate-700/60 flex items-center justify-between"
                      >
                        <span className="text-slate-400 font-mono">{tbl}</span>
                        <span className="font-bold text-slate-100">{cnt}</span>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  disabled={isMigrating}
                  onClick={handleManualMigration}
                  className="w-full py-2.5 px-4 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center space-x-2"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isMigrating ? 'animate-spin' : ''}`} />
                  <span>{isMigrating ? 'Выполняется перенос из Firebase...' : 'Перенести данные из Firebase'}</span>
                </button>

                {migrationError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                    {migrationError}
                  </div>
                )}

                {migrationReport && (
                  <div
                    className={`p-3 rounded-xl border text-xs space-y-2 ${
                      migrationReport.ok
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                        : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                    }`}
                  >
                    <div className="font-bold">
                      {migrationReport.ok
                        ? 'Перенос данных успешно завершён!'
                        : migrationReport.quotaExceeded
                        ? 'Квота Firestore временно исчерпана — повторите после сброса'
                        : 'Перенос завершён с предупреждениями'}
                    </div>
                    {migrationReport.reason && (
                      <p className="text-[11px] opacity-90">{migrationReport.reason}</p>
                    )}
                    {migrationReport.tables && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-mono">
                        {Object.keys(migrationReport.tables).map((tbl) => {
                          const st = migrationReport.tables[tbl];
                          return (
                            <div
                              key={tbl}
                              className="px-2 py-1 rounded-lg bg-black/30 flex items-center justify-between"
                            >
                              <span>{tbl}</span>
                              <span>
                                {st.read} → {st.written}
                                {st.error ? ' ⚠️' : ' ✅'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CUSTOM DELETE CONFIRMATION MODAL */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div
            className={`w-full max-w-sm rounded-2xl p-6 shadow-2xl border transition-all ${
              isDarkMode
                ? 'bg-slate-900 border-slate-800 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center space-x-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-rose-500/20 text-rose-500 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-base">Подтверждение удаления</h3>
            </div>
            
            <p className="text-sm opacity-80 mb-6 leading-relaxed">
              {deleteConfirm.title}
            </p>

            <div className="flex items-center justify-end space-x-3">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className={`px-4 py-2.5 rounded-xl font-medium text-xs transition-colors ${
                  isDarkMode
                    ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={deleteConfirm.onConfirm}
                className="px-4 py-2.5 rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white shadow-lg transition-all active:scale-95"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACCESS MANAGEMENT MODAL */}
      {accessModalStudent && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className={`w-full max-w-sm rounded-2xl p-5 shadow-2xl border ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
            <div className="flex items-center justify-between border-b border-slate-700/50 pb-3 mb-3">
              <div className="flex items-center space-x-2">
                <Lock className="w-5 h-5 text-sky-400" />
                <h3 className="font-bold text-sm">Доступы: {accessModalStudent.name}</h3>
              </div>
              <button onClick={() => setAccessModalStudent(null)} className="p-1.5 rounded-lg hover:bg-slate-700/50 text-slate-400 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {ALL_COURSE_MONTHS.map((month) => {
                const hasAccess = selectedAccessMonths.includes(month);
                return (
                  <label key={month} className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${hasAccess ? 'bg-sky-500/20 border-sky-500/50' : 'bg-black/20 border-slate-700 hover:bg-black/30'}`}>
                    <span className={`text-xs font-bold ${hasAccess ? 'text-sky-300' : 'text-slate-400'}`}>{month}</span>
                    <input
                      type="checkbox"
                      checked={hasAccess}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedAccessMonths(prev => [...prev, month]);
                        } else {
                          setSelectedAccessMonths(prev => prev.filter(m => m !== month));
                        }
                      }}
                      className="w-4 h-4 accent-sky-500 rounded"
                    />
                  </label>
                );
              })}
            </div>
            <button
              onClick={() => {
                if (onUpdateStudentAccess) onUpdateStudentAccess(accessModalStudent.id, selectedAccessMonths);
                setAccessModalStudent(null);
              }}
              className="w-full mt-4 py-3 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-xl shadow-lg flex items-center justify-center space-x-2 transition-all"
            >
              <CheckCircle className="w-4 h-4" />
              <span>Сохранить доступы</span>
            </button>
          </div>
        </div>
      )}

      {/* TEACHER DIARY ADD ERROR MODAL */}
      {diaryModalStudent && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className={`w-full max-w-md rounded-2xl p-5 shadow-2xl border space-y-4 ${isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
            <div className="flex items-center justify-between border-b border-slate-700/50 pb-3">
              <div className="flex items-center space-x-2">
                <BookPlus className="w-5 h-5 text-purple-400" />
                <h3 className="font-bold text-sm">Добавить ошибку в дневник</h3>
              </div>
              <button
                type="button"
                onClick={() => setDiaryModalStudent(null)}
                className="p-1.5 rounded-lg hover:bg-slate-700/50 text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-xs text-purple-300">
              Ученик: <strong className="text-white font-bold">{diaryModalStudent.name}</strong> ({diaryModalStudent.telegramHandle || `@${diaryModalStudent.login}`})
            </div>

            {diarySuccessToast ? (
              <div className="p-4 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold text-center flex items-center justify-center space-x-2">
                <CheckCircle className="w-4 h-4" />
                <span>{diarySuccessToast}</span>
              </div>
            ) : (
              <form onSubmit={handleTeacherAddDiary} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">Раздел:</label>
                  <select
                    value={diarySection}
                    onChange={(e) => setDiarySection(e.target.value)}
                    className={`w-full p-2.5 rounded-xl border text-xs ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="Грамматика">Грамматика</option>
                    <option value="Произношение">Произношение</option>
                    <option value="Лексика">Лексика</option>
                    <option value="Словообразование">Словообразование</option>
                    <option value="Письмо">Письмо</option>
                    <option value="Эссе">Эссе</option>
                    <option value="Аудирование">Аудирование</option>
                    <option value="Чтение">Чтение</option>
                    <option value="Разное">Разное</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">
                    Условие задачи / Контекст (необязательно):
                  </label>
                  <textarea
                    rows={2}
                    value={diaryTaskPrompt}
                    onChange={(e) => setDiaryTaskPrompt(e.target.value)}
                    placeholder="Например: She is fond ___ classical music."
                    className={`w-full p-2.5 rounded-xl border text-xs leading-relaxed resize-y ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">
                    Слово / фраза с ошибкой: <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={diaryErrorText}
                    onChange={(e) => setDiaryErrorText(e.target.value)}
                    placeholder="Например: He don't know"
                    className={`w-full p-2.5 rounded-xl border text-xs font-semibold ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">
                    Верный ответ: <span className="text-emerald-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={diaryCorrectAnswer}
                    onChange={(e) => setDiaryCorrectAnswer(e.target.value)}
                    placeholder="Например: He doesn't know"
                    className={`w-full p-2.5 rounded-xl border text-xs font-semibold ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-300 block">Разбор / Правило / Формула:</label>
                  <textarea
                    rows={3}
                    value={diaryExplanation}
                    onChange={(e) => setDiaryExplanation(e.target.value)}
                    placeholder="Пояснение правила для ученика..."
                    className={`w-full p-2.5 rounded-xl border text-xs leading-relaxed resize-y ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>

                <div className="pt-2 flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDiaryModalStudent(null);
                      setDiaryTaskPrompt('');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition-colors"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold transition-all shadow-md flex items-center justify-center space-x-1.5"
                  >
                    <BookPlus className="w-4 h-4" />
                    <span>Добавить в дневник</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
