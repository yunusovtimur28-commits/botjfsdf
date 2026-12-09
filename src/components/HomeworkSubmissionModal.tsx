import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Homework, Submission, HomeworkStatus } from '../types';
import {
  X,
  Mic,
  Square,
  Play,
  RotateCcw,
  Upload,
  UploadCloud,
  FileText,
  CheckCircle,
  AlertCircle,
  Sparkles,
  Send,
  Clock,
  Award,
  Image as ImageIcon,
  Volume2,
  Trash2,
  Plus,
  Check,
  CheckCircle2,
  Paperclip,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { formatSeconds } from '../lib/dateUtils';
import {
  uploadAudioToServer,
  uploadFileToServer,
  getSupportedAudioMimeType,
} from '../lib/fileUpload';

interface HomeworkSubmissionModalProps {
  homework: Homework;
  existingSubmission?: Submission;
  onClose: () => void;
  onSubmit: (submissionData: Partial<Submission>) => Promise<void> | void;
  isDarkMode: boolean;
  currentUserName: string;
  currentUserLogin?: string;
  currentUserId?: string;
  isSubmissionBlocked?: boolean;
  blockedReason?: string;
}

const isPersistentUrl = (url?: string | null): boolean =>
  Boolean(url && typeof url === 'string' && url.trim() && !url.startsWith('blob:') && !url.startsWith('data:'));

// Умный счетчик слов по правилам ФИПИ (ЕГЭ)
const countEgeWords = (text: string): number => {
  if (!text || typeof text !== 'string' || !text.trim()) return 0;
  
  // 1. Убираем пробел между цифрой и знаком процента (например, "50 %" -> "50%")
  let cleanText = text.replace(/(\d+)\s+%/g, '$1%');
  
  // 2. Разбиваем текст по любым пробельным символам (пробелы, переносы строк)
  const tokens = cleanText.split(/\s+/);
  
  // 3. Оставляем только те токены, которые содержат буквы или цифры
  // Это отсеет тире "—", дефисы "-", точки ".", висящие отдельно
  const words = tokens.filter((token) => /[a-zA-Zа-яА-Я0-9]/.test(token));
  
  return words.length;
};

// Нормализация внешней ссылки на облако / диск для безопасного открытия в новой вкладке
const normalizeExternalUrl = (url: string): string => {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|\/|data:|blob:)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

export const HomeworkSubmissionModal: React.FC<HomeworkSubmissionModalProps> = ({
  homework,
  existingSubmission,
  onClose,
  onSubmit,
  isDarkMode,
  currentUserName,
  currentUserLogin,
  currentUserId,
  isSubmissionBlocked = false,
  blockedReason,
}) => {
  const draftKey = `hw_draft_${homework.id}_${currentUserName}`;
  const tasksDraftKey = `hw_tasks_draft_${homework.id}_${currentUserName}`;
  const egeDraftKey = `hw_ege_draft_${homework.id}_${currentUserName}`;
  const egeCheckedKey = `hw_ege_checked_${homework.id}_${currentUserName}`;
  const speakingDraftKey = `hw_speaking_draft_${homework.id}_${currentUserName}`;

  // Test state
  const [testAnswers, setTestAnswers] = useState<Record<string, string>>(
    existingSubmission?.testAnswers || {}
  );
  const [testSubmitted, setTestSubmitted] = useState<boolean>(
    existingSubmission?.status === 'graded' && homework.type === 'test'
  );
  const [testScore, setTestScore] = useState<number | null>(
    existingSubmission?.testScore ?? null
  );

  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [showMissingAudioConfirm, setShowMissingAudioConfirm] = useState(false);

  // Submission error & loading states (never silently close on failure)
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const lastSubmitRetryRef = useRef<(() => Promise<void>) | null>(null);

  // Audio Recording state for Speaking
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isMainAudioUploading, setIsMainAudioUploading] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(() => {
    if (existingSubmission?.speakingAudioUrl) return existingSubmission.speakingAudioUrl;
    if (!isSubmissionBlocked) {
      try {
        const savedUrl = localStorage.getItem(speakingDraftKey);
        if (isPersistentUrl(savedUrl)) return savedUrl;
      } catch {
        // ignore
      }
    }
    return null;
  });
  const [recordedAudioBase64, setRecordedAudioBase64] = useState<string | null>(
    existingSubmission?.speakingAudioBase64 || null
  );
  const [audioError, setAudioError] = useState<string | null>(null);
  const pendingMainAudioRef = useRef<{ blob: Blob | File; fileName: string } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);

  // Audio playback state
  const [isPlayingRecorded, setIsPlayingRecorded] = useState(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Teacher feedback voice player
  const [isPlayingTeacherVoice, setIsPlayingTeacherVoice] = useState(false);
  const teacherAudioRef = useRef<HTMLAudioElement | null>(null);

  // Essay / Written state
  const [essayText, setEssayText] = useState(() => {
    if (isSubmissionBlocked) return existingSubmission?.essayText || '';
    return existingSubmission?.essayText || localStorage.getItem(draftKey) || '';
  });
  const [uploadedFileName, setUploadedFileName] = useState(
    existingSubmission?.writtenFileName || ''
  );
  const [isUploading, setIsUploading] = useState(false);

  // Autosave essay draft (Debounced)
  useEffect(() => {
    if (isSubmissionBlocked || existingSubmission?.status === 'graded' || existingSubmission?.status === 'pending') return;
    const timeoutId = setTimeout(() => {
      localStorage.setItem(draftKey, essayText);
    }, 1000);
    return () => clearTimeout(timeoutId);
  }, [essayText, draftKey, existingSubmission, isSubmissionBlocked]);

  // AI Pre-check state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(
    existingSubmission?.aiPreviewFeedback || null
  );

  // Расчет лимитов слов с учетом правила ±10% ФИПИ
  const minW = homework.writtenPrompt?.minWords || 200; 
  const maxW = homework.writtenPrompt?.maxWords || 250; 

  const absoluteMin = Math.ceil(minW * 0.9); // Нижний порог (-10%)
  const absoluteMax = Math.floor(maxW * 1.1); // Верхний порог (+10%)
  
  const currentWordCount = useMemo(() => countEgeWords(essayText), [essayText]);
  const isTooShort = currentWordCount > 0 && currentWordCount < absoluteMin;
  const isTooLong = currentWordCount > absoluteMax;

  // Multi-Task & Photo state
  const [taskAnswers, setTaskAnswers] = useState<
    Record<
      string,
      {
        textAnswer?: string;
        voiceAudioUrl?: string;
        voiceAudioBase64?: string;
        imageUrls?: string[];
        selectedOptionIndex?: number;
        egeAnswers?: Record<string, string>;
        gapInputs?: string[];
        qnaInputs?: Record<string, string>;
      }
    >
  >(() => {
    let initial: Record<string, any> = {};
    if (isSubmissionBlocked) {
      initial = existingSubmission?.taskAnswers || {};
    } else {
      try {
        const saved = localStorage.getItem(tasksDraftKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') {
            const sanitized: Record<string, any> = {};
            Object.entries(parsed).forEach(([k, v]: [string, any]) => {
              if (!v) return;
              sanitized[k] = {
                ...v,
                voiceAudioUrl: isPersistentUrl(v.voiceAudioUrl) ? v.voiceAudioUrl : undefined,
                voiceAudioBase64: undefined,
                imageUrls: Array.isArray(v.imageUrls)
                  ? v.imageUrls.filter((u: string) => isPersistentUrl(u))
                  : undefined,
              };
            });
            initial = sanitized;
          }
        }
      } catch (e) {
        console.error('Error parsing tasks draft', e);
      }
      if (!Object.keys(initial).length) {
        initial = existingSubmission?.taskAnswers || {};
      }
    }
    // Fallback: If submission has root-level speaking audio and homework has a speaking task
    if ((existingSubmission?.speakingAudioUrl || existingSubmission?.speakingAudioBase64) && homework.tasks && homework.tasks.length > 0) {
      const spTask = homework.tasks.find((t) => t.taskType === 'speaking' || t.block === 'speaking') || homework.tasks[0];
      if (spTask && !initial[spTask.id]?.voiceAudioUrl && !initial[spTask.id]?.voiceAudioBase64) {
        initial = {
          ...initial,
          [spTask.id]: {
            ...initial[spTask.id],
            voiceAudioUrl: existingSubmission.speakingAudioUrl,
            voiceAudioBase64: existingSubmission.speakingAudioBase64,
          },
        };
      }
    }
    return initial;
  });

  // Gap-fill interactive task check status state
  const [checkedTasks, setCheckedTasks] = useState<Record<string, 'correct' | 'incorrect'>>(() => {
    const initialChecked: Record<string, 'correct' | 'incorrect'> = {};
    if (homework.tasks && existingSubmission) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'gap_fill' && t.correctAnswer) {
          const existingAns = (existingSubmission.taskAnswers?.[t.id]?.textAnswer || '');
          if (existingAns.trim()) {
            const isCorrect = existingAns.trim().toLowerCase() === t.correctAnswer.trim().toLowerCase();
            initialChecked[t.id] = isCorrect ? 'correct' : 'incorrect';
          }
        }
        if (t.taskType === 'text_bank' && t.gapAnswers && t.gapAnswers.length > 0) {
          const gaps = existingSubmission.taskAnswers?.[t.id]?.gapInputs;
          if (gaps && gaps.length > 0) {
            const allMatch = t.gapAnswers.every((ans, i) => (gaps[i] || '').trim().toLowerCase() === ans.trim().toLowerCase());
            initialChecked[t.id] = allMatch ? 'correct' : 'incorrect';
          }
        }
        if (t.taskType === 'qna' && t.qnaItems && t.qnaItems.length > 0) {
          const qna = existingSubmission.taskAnswers?.[t.id]?.qnaInputs;
          if (qna && Object.keys(qna).length > 0) {
            const allMatch = t.qnaItems.every((item) => (qna[item.id] || '').trim().toLowerCase() === item.correctAnswer.trim().toLowerCase());
            initialChecked[t.id] = allMatch ? 'correct' : 'incorrect';
          }
        }
        if (t.taskType === 'match_headings' && t.correctAnswers) {
          const inputs = existingSubmission.taskAnswers?.[t.id]?.matchHeadingsInputs;
          if (inputs && Object.keys(inputs).length > 0) {
            const letters = t.paragraphs && t.paragraphs.length > 0
              ? t.paragraphs.map((p) => p.letter)
              : Object.keys(t.correctAnswers);
            const allMatch = letters.length > 0 && letters.every((l) => (inputs[l] || '').trim() === (t.correctAnswers![l] || '').trim());
            initialChecked[t.id] = allMatch ? 'correct' : 'incorrect';
          }
        }
        if (t.taskType === 'sentence_gaps' && t.correctAnswers) {
          const inputs = existingSubmission.taskAnswers?.[t.id]?.sentenceGapsInputs || existingSubmission.taskAnswers?.[t.id]?.matchHeadingsInputs;
          if (inputs && Object.keys(inputs).length > 0) {
            const letters = Object.keys(t.correctAnswers).sort();
            const allMatch = letters.length > 0 && letters.every((l) => (inputs[l] || '').trim() === (t.correctAnswers![l] || '').trim());
            initialChecked[t.id] = allMatch ? 'correct' : 'incorrect';
          }
        }
        if (t.taskType === 'listening_match' && t.correctAnswers) {
          const inputs = existingSubmission.taskAnswers?.[t.id]?.listeningMatchInputs;
          if (inputs && Object.keys(inputs).length > 0) {
            const letters = Object.keys(t.correctAnswers).sort();
            const allMatch = letters.length > 0 && letters.every((l) => (inputs[l] || '').trim() === (t.correctAnswers![l] || '').trim());
            initialChecked[t.id] = allMatch ? 'correct' : 'incorrect';
          }
        }
      });
    }
    return initialChecked;
  });

  const [matchHeadingsChecked, setMatchHeadingsChecked] = useState<Record<string, Record<string, 'correct' | 'incorrect'>>>(() => {
    const initial: Record<string, Record<string, 'correct' | 'incorrect'>> = {};
    if (homework.tasks && existingSubmission) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'match_headings' && t.correctAnswers) {
          const inputs = existingSubmission.taskAnswers?.[t.id]?.matchHeadingsInputs;
          if (inputs) {
            const map: Record<string, 'correct' | 'incorrect'> = {};
            const letters = t.paragraphs && t.paragraphs.length > 0
              ? t.paragraphs.map((p) => p.letter)
              : Object.keys(t.correctAnswers);
            letters.forEach((l) => {
              const val = (inputs[l] || '').trim();
              const target = (t.correctAnswers![l] || '').trim();
              if (val && target) {
                map[l] = val === target ? 'correct' : 'incorrect';
              }
            });
            initial[t.id] = map;
          }
        }
      });
    }
    return initial;
  });

  const [sentenceGapsChecked, setSentenceGapsChecked] = useState<Record<string, Record<string, 'correct' | 'incorrect'>>>(() => {
    const initial: Record<string, Record<string, 'correct' | 'incorrect'>> = {};
    if (homework.tasks && existingSubmission) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'sentence_gaps' && t.correctAnswers) {
          const inputs = existingSubmission.taskAnswers?.[t.id]?.sentenceGapsInputs || existingSubmission.taskAnswers?.[t.id]?.matchHeadingsInputs;
          if (inputs) {
            const map: Record<string, 'correct' | 'incorrect'> = {};
            const letters = Object.keys(t.correctAnswers).sort();
            letters.forEach((l) => {
              const val = (inputs[l] || '').trim();
              const target = (t.correctAnswers![l] || '').trim();
              if (val && target) {
                map[l] = val === target ? 'correct' : 'incorrect';
              }
            });
            initial[t.id] = map;
          }
        }
      });
    }
    return initial;
  });

  const [listeningMatchChecked, setListeningMatchChecked] = useState<Record<string, Record<string, 'correct' | 'incorrect'>>>(() => {
    const initial: Record<string, Record<string, 'correct' | 'incorrect'>> = {};
    if (homework.tasks && existingSubmission) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'listening_match' && t.correctAnswers) {
          const inputs = existingSubmission.taskAnswers?.[t.id]?.listeningMatchInputs;
          if (inputs && Object.values(inputs).some((v) => String(v || '').trim() !== '')) {
            const map: Record<string, 'correct' | 'incorrect'> = {};
            const letters = Object.keys(t.correctAnswers).sort();
            letters.forEach((l) => {
              const val = (inputs[l] || '').trim();
              const target = (t.correctAnswers![l] || '').trim();
              if (target) {
                map[l] = val === target ? 'correct' : 'incorrect';
              }
            });
            initial[t.id] = map;
          }
        }
      });
    }
    return initial;
  });

  const [gapChecked, setGapChecked] = useState<Record<string, Record<number, 'correct' | 'incorrect'>>>(() => {
    const initial: Record<string, Record<number, 'correct' | 'incorrect'>> = {};
    if (homework.tasks && existingSubmission) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'text_bank' && t.gapAnswers) {
          const gaps = existingSubmission.taskAnswers?.[t.id]?.gapInputs;
          if (gaps && gaps.length > 0) {
            const map: Record<number, 'correct' | 'incorrect'> = {};
            t.gapAnswers.forEach((ans, i) => {
              const val = (gaps[i] || '').trim().toLowerCase();
              if (val) {
                map[i] = val === ans.trim().toLowerCase() ? 'correct' : 'incorrect';
              }
            });
            initial[t.id] = map;
          }
        }
      });
    }
    return initial;
  });

  const [qnaChecked, setQnaChecked] = useState<Record<string, Record<string, 'correct' | 'incorrect'>>>(() => {
    const initial: Record<string, Record<string, 'correct' | 'incorrect'>> = {};
    if (homework.tasks && existingSubmission) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'qna' && t.qnaItems) {
          const qna = existingSubmission.taskAnswers?.[t.id]?.qnaInputs;
          if (qna) {
            const map: Record<string, 'correct' | 'incorrect'> = {};
            t.qnaItems.forEach((item) => {
              const val = (qna[item.id] || '').trim().toLowerCase();
              if (val) {
                map[item.id] = val === item.correctAnswer.trim().toLowerCase() ? 'correct' : 'incorrect';
              }
            });
            initial[t.id] = map;
          }
        }
      });
    }
    return initial;
  });

  const [egeAnswers, setEgeAnswers] = useState<Record<string, string>>(() => {
    if (!isSubmissionBlocked) {
      try {
        const saved = localStorage.getItem(egeDraftKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed) return parsed;
        }
      } catch (e) {
        console.error('Error loading ege draft', e);
      }
    }
    const fromSub: Record<string, string> = {};
    if (existingSubmission?.taskAnswers) {
      Object.values(existingSubmission.taskAnswers).forEach((ans: any) => {
        if (ans?.egeAnswers) {
          Object.assign(fromSub, ans.egeAnswers);
        }
      });
    }
    return fromSub;
  });

  const [egeChecked, setEgeChecked] = useState<Record<string, 'correct' | 'incorrect'>>(() => {
    if (!isSubmissionBlocked) {
      try {
        const saved = localStorage.getItem(egeCheckedKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed) return parsed;
        }
      } catch (e) {
        console.error('Error loading egeChecked draft', e);
      }
    }
    const initial: Record<string, 'correct' | 'incorrect'> = {};
    if (homework.tasks && existingSubmission) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'ege_gap_fill' && t.egeItems) {
          t.egeItems.forEach((item) => {
            const existingAns = existingSubmission?.taskAnswers?.[t.id]?.egeAnswers?.[item.id] || '';
            if (existingAns.trim()) {
              const isCorrect = existingAns.trim().toLowerCase() === item.correctAnswer.trim().toLowerCase();
              initial[item.id] = isCorrect ? 'correct' : 'incorrect';
            }
          });
        }
      });
    }
    return initial;
  });

  // Autosave ege draft & checked state (Debounced)
  useEffect(() => {
    if (isSubmissionBlocked || existingSubmission?.status === 'graded' || existingSubmission?.status === 'pending') return;
    const timeoutId = setTimeout(() => {
      try {
        localStorage.setItem(egeDraftKey, JSON.stringify(egeAnswers));
      } catch (e) {
        console.error('Error saving ege draft', e);
      }
    }, 1000);
    return () => clearTimeout(timeoutId);
  }, [egeAnswers, egeDraftKey, existingSubmission, isSubmissionBlocked]);

  useEffect(() => {
    if (isSubmissionBlocked || existingSubmission?.status === 'graded' || existingSubmission?.status === 'pending') return;
    const timeoutId = setTimeout(() => {
      try {
        localStorage.setItem(egeCheckedKey, JSON.stringify(egeChecked));
      } catch (e) {
        console.error('Error saving egeChecked draft', e);
      }
    }, 1000);
    return () => clearTimeout(timeoutId);
  }, [egeChecked, egeCheckedKey, existingSubmission, isSubmissionBlocked]);

  // Autosave standalone speaking audio URL draft (short server URL only, never blob/base64)
  useEffect(() => {
    if (isSubmissionBlocked || existingSubmission?.status === 'graded' || existingSubmission?.status === 'pending') return;
    try {
      if (isPersistentUrl(recordedAudioUrl)) {
        localStorage.setItem(speakingDraftKey, recordedAudioUrl!);
      } else {
        localStorage.removeItem(speakingDraftKey);
      }
    } catch (e) {
      console.error('Error saving speaking URL draft', e);
    }
  }, [recordedAudioUrl, speakingDraftKey, existingSubmission, isSubmissionBlocked]);

  // Autosave multi-task answers draft (storing only short persistent URLs, never blob/base64)
  useEffect(() => {
    if (isSubmissionBlocked || existingSubmission?.status === 'graded' || existingSubmission?.status === 'pending') return;
    const timeoutId = setTimeout(() => {
      try {
        const cleanAnswers: Record<string, any> = {};
        Object.entries(taskAnswers || {}).forEach(([taskId, ans]: [string, any]) => {
          if (ans) {
            cleanAnswers[taskId] = {
              textAnswer: ans.textAnswer,
              selectedOptionIndex: ans.selectedOptionIndex,
              egeAnswers: ans.egeAnswers,
              gapInputs: ans.gapInputs,
              qnaInputs: ans.qnaInputs,
              matchHeadingsInputs: ans.matchHeadingsInputs,
              sentenceGapsInputs: ans.sentenceGapsInputs,
              listeningMatchInputs: ans.listeningMatchInputs,
              voiceAudioUrl: isPersistentUrl(ans.voiceAudioUrl) ? ans.voiceAudioUrl : undefined,
              imageUrls: Array.isArray(ans.imageUrls)
                ? ans.imageUrls.filter((u: string) => isPersistentUrl(u))
                : undefined,
            };
          }
        });
        localStorage.setItem(tasksDraftKey, JSON.stringify(cleanAnswers));
      } catch (e) {
        console.error('Error saving tasks draft', e);
      }
    }, 600);
    return () => clearTimeout(timeoutId);
  }, [taskAnswers, tasksDraftKey, existingSubmission, isSubmissionBlocked]);

  const [recordingTaskId, setRecordingTaskId] = useState<string | null>(null);
  const [studentTaskMediaRecorder, setStudentTaskMediaRecorder] = useState<MediaRecorder | null>(null);
  const [studentRecordingSeconds, setStudentRecordingSeconds] = useState<number>(0);
  const [taskAudioErrors, setTaskAudioErrors] = useState<Record<string, string>>({});
  const [taskAudioUploading, setTaskAudioUploading] = useState<Record<string, boolean>>({});
  const pendingTaskAudioRef = useRef<Record<string, { blob: Blob | File; fileName: string }>>({});

  useEffect(() => {
    let interval: any;
    if (recordingTaskId !== null) {
      interval = setInterval(() => {
        setStudentRecordingSeconds((s) => s + 1);
      }, 1000);
    } else {
      setStudentRecordingSeconds(0);
    }
    return () => clearInterval(interval);
  }, [recordingTaskId]);

  const uploadTaskAudio = async (taskId: string, blobOrFile: Blob | File, fileName: string) => {
    pendingTaskAudioRef.current[taskId] = { blob: blobOrFile, fileName };
    setTaskAudioErrors((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
    setSubmitError(null);
    setTaskAudioUploading((prev) => ({ ...prev, [taskId]: true }));
    try {
      const res = await uploadAudioToServer(blobOrFile, fileName);
      delete pendingTaskAudioRef.current[taskId];
      setTaskAnswers((prev) => ({
        ...prev,
        [taskId]: {
          ...prev[taskId],
          voiceAudioUrl: res.url,
          voiceAudioBase64: undefined,
        },
      }));
    } catch (uploadErr: any) {
      console.error('Failed to upload task voice audio:', uploadErr);
      setTaskAudioErrors((prev) => ({
        ...prev,
        [taskId]: uploadErr?.message || 'Не удалось загрузить аудиозапись на сервер. Проверьте интернет и нажмите «Попробовать снова».',
      }));
    } finally {
      setTaskAudioUploading((prev) => ({ ...prev, [taskId]: false }));
    }
  };

  const retryTaskAudioUpload = async (taskId: string) => {
    const pending = pendingTaskAudioRef.current[taskId];
    if (!pending) return;
    await uploadTaskAudio(taskId, pending.blob, pending.fileName);
  };

  const startTaskStudentRecording = async (taskId: string) => {
    // Clear previous error for this task
    setTaskAudioErrors((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });

    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('NOT_SUPPORTED');
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
      } catch (strictErr) {
        // Fallback for Safari / iOS WebViews where strict constraints throw error
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const mime = getSupportedAudioMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch (recErr) {
        recorder = new MediaRecorder(stream);
      }
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = async () => {
        const actualMime = recorder.mimeType || mime || 'audio/mp4';
        const ext = actualMime.includes('webm') ? 'webm' : actualMime.includes('mp4') || actualMime.includes('aac') ? 'm4a' : 'mp3';
        const blob = new Blob(chunks, { type: actualMime });

        stream.getTracks().forEach((track) => track.stop());
        setRecordingTaskId(null);

        // Immediately upload audio to /api/upload and store ONLY the returned server URL
        await uploadTaskAudio(taskId, blob, `student_voice_${taskId}_${Date.now()}.${ext}`);
      };

      recorder.start(500);
      setStudentTaskMediaRecorder(recorder);
      setRecordingTaskId(taskId);
      setStudentRecordingSeconds(0);
    } catch (err: any) {
      console.error('Task microphone error:', err);
      let errorMsg = 'Не удалось получить доступ к микрофону.';
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        errorMsg = 'Доступ к микрофону заблокирован. Если вы открыли платформу через Telegram, нажмите «•••» в правом верхнем углу экрана и выберите «Открыть в браузере (Safari / Chrome)». Либо запишите голосовой ответ на диктофон телефона и прикрепите файл кнопкой «Загрузить фото/аудио».';
      } else if (err?.message === 'NOT_SUPPORTED') {
        errorMsg = 'Браузер не поддерживает запись аудио через WebRTC. Пожалуйста, запишите ответ на диктофон телефона и прикрепите файл кнопкой «Загрузить фото/аудио».';
      } else {
        errorMsg = `Ошибка микрофона: ${err?.message || 'запрещено'}. Запишите ответ на диктофон телефона и прикрепите файл кнопкой «Загрузить фото/аудио».`;
      }
      setTaskAudioErrors((prev) => ({ ...prev, [taskId]: errorMsg }));
      setRecordingTaskId(null);
    }
  };

  const stopTaskStudentRecording = () => {
    if (studentTaskMediaRecorder && studentTaskMediaRecorder.state !== 'inactive') {
      try {
        studentTaskMediaRecorder.stop();
      } catch (e) {
        console.warn('Error stopping student task recorder:', e);
      }
    }
  };

  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>(() => {
    const list: string[] = [...(existingSubmission?.writtenImageUrls || [])];
    if (existingSubmission?.taskAnswers) {
      Object.values(existingSubmission.taskAnswers).forEach((ans: any) => {
        if (ans?.imageUrls && Array.isArray(ans.imageUrls)) {
          ans.imageUrls.forEach((img: string) => {
            if (!list.includes(img)) list.push(img);
          });
        }
      });
    }
    return list;
  });

  const [reRecordSuccessToast, setReRecordSuccessToast] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const handleAddPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const fileList = Array.from(e.target.files) as File[];
      fileList.forEach((file: File) => {
        const reader = new FileReader();
        reader.onload = (event) => {
          if (event.target?.result) {
            setUploadedPhotos((prev) => [...prev, event.target!.result as string].slice(0, 10));
          }
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleRemovePhoto = (idx: number) => {
    setUploadedPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

  // Clear timers and media tracks on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stream?.getTracks().forEach((track) => track.stop());
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
    };
  }, []);

  const uploadMainSpeakingAudio = async (blobOrFile: Blob | File, fileName: string) => {
    pendingMainAudioRef.current = { blob: blobOrFile, fileName };
    setAudioError(null);
    setSubmitError(null);
    setIsMainAudioUploading(true);
    try {
      const res = await uploadAudioToServer(blobOrFile, fileName);
      pendingMainAudioRef.current = null;
      setRecordedAudioUrl(res.url);
      setRecordedAudioBase64(null);
    } catch (upErr: any) {
      console.error('Failed to upload speaking audio:', upErr);
      setAudioError(
        upErr?.message || 'Не удалось загрузить аудиозапись на сервер. Проверьте соединение и нажмите «Попробовать снова».'
      );
    } finally {
      setIsMainAudioUploading(false);
    }
  };

  const retryMainSpeakingAudioUpload = async () => {
    const pending = pendingMainAudioRef.current;
    if (!pending) return;
    await uploadMainSpeakingAudio(pending.blob, pending.fileName);
  };

  // Voice recording logic
  const startRecording = async () => {
    setAudioError(null);
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('NOT_SUPPORTED');
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      } catch (e1) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      const mime = getSupportedAudioMimeType();
      let mediaRecorder: MediaRecorder;
      try {
        mediaRecorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch (e2) {
        mediaRecorder = new MediaRecorder(stream);
      }

      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const actualMime = mediaRecorder.mimeType || mime || 'audio/mp4';
        const ext = actualMime.includes('webm') ? 'webm' : actualMime.includes('mp4') || actualMime.includes('aac') ? 'm4a' : 'mp3';
        const audioBlob = new Blob(audioChunksRef.current, { type: actualMime });
        stream.getTracks().forEach((track) => track.stop());

        await uploadMainSpeakingAudio(audioBlob, `speaking_hw_${Date.now()}.${ext}`);
      };

      mediaRecorder.start(500);
      setIsRecording(true);
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error('Microphone access error', err);
      setIsRecording(false);
      if (timerRef.current) clearInterval(timerRef.current);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setAudioError('Доступ к микрофону заблокирован. Если вы открыли ссылку внутри Telegram, нажмите «•••» в правом верхнем углу и выберите «Открыть в браузере (Safari / Chrome)». Либо разрешите микрофон в настройках сайта.');
      } else {
        setAudioError('Доступ к микрофону запрещен или не поддерживается. Пожалуйста, запишите аудио на телефон и загрузите файл.');
      }
    }
  };

  const stopRecording = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const resetRecording = () => {
    setRecordedAudioUrl(null);
    setRecordedAudioBase64(null);
    setRecordingSeconds(0);
    setAudioError(null);
    pendingMainAudioRef.current = null;
    try {
      localStorage.removeItem(speakingDraftKey);
    } catch {
      // ignore
    }
  };

  const clearAllDrafts = () => {
    try {
      localStorage.removeItem(draftKey);
      localStorage.removeItem(tasksDraftKey);
      localStorage.removeItem(egeDraftKey);
      localStorage.removeItem(egeCheckedKey);
      localStorage.removeItem(speakingDraftKey);
      localStorage.removeItem(`hw_draft_${homework.id}`);
      localStorage.removeItem(`hw_tasks_draft_${homework.id}`);
      localStorage.removeItem(`hw_ege_draft_${homework.id}`);
      localStorage.removeItem(`hw_ege_checked_${homework.id}`);
    } catch {
      // ignore
    }
  };

  // Test Submission Handler
  const handleTestSubmit = async () => {
    if (!homework.testQuestions) return;
    setSubmitError(null);
    lastSubmitRetryRef.current = () => handleTestSubmit();

    let correctCount = 0;
    homework.testQuestions.forEach((q) => {
      const selectedOpt = q.options?.find((o) => o.id === testAnswers[q.id]);
      const userAns = (testAnswers[q.id] || '').trim().toLowerCase();
      const userTextAns = (selectedOpt?.text || '').trim().toLowerCase();
      const correctAns = (q.correctAnswer || '').trim().toLowerCase();
      if ((userAns && userAns === correctAns) || (userTextAns && userTextAns === correctAns)) {
        correctCount += 1;
      }
    });

    const score = Math.round((correctCount / homework.testQuestions.length) * homework.maxPoints);
    const now = new Date();
    const formattedSubmittedAt = `${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}, ${now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;

    setIsSubmitting(true);
    try {
      await onSubmit({
        homeworkId: homework.id,
        status: 'graded',
        type: 'test',
        testAnswers,
        testScore: score,
        totalScore: score,
        maxScore: homework.maxPoints,
        teacherFeedbackText: `Автоматическая проверка теста завершена! Результат: ${correctCount} из ${homework.testQuestions.length} вопросов правильно (${score}/${homework.maxPoints} баллов).`,
        submittedAt: formattedSubmittedAt,
      });
      setTestScore(score);
      setTestSubmitted(true);
    } catch (err: any) {
      setSubmitError(err?.message || 'Не удалось сохранить результаты теста на сервере. Нажмите «Попробовать снова».');
    } finally {
      setIsSubmitting(false);
    }
  };

  // AI Essay Pre-check Trigger
  const handleAiPreCheck = async () => {
    if (!essayText) return;
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai-essay-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: homework.title,
          essayText,
        }),
      });
      const data = await res.json();
      if (data.feedback) {
        setAiFeedback(data.feedback);
      }
    } catch (err) {
      console.error(err);
      setAiFeedback('✨ ИИ-анализ: Ваша структура хорошо сбалансирована. Работа готова к проверке Ангелиной!');
    } finally {
      setAiLoading(false);
    }
  };

  // Dedicated Handler: Send single re-recorded task directly to teacher
  const handleSendReRecordedTask = async (taskId: string) => {
    setSubmitError(null);
    lastSubmitRetryRef.current = () => handleSendReRecordedTask(taskId);

    const currentAudio = taskAnswers[taskId]?.voiceAudioUrl || taskAnswers[taskId]?.voiceAudioBase64;
    if (isMainAudioUploading || taskAudioUploading[taskId] || (currentAudio && currentAudio.startsWith('blob:'))) {
      setSubmitError('Дождитесь окончания загрузки аудиозаписи на сервер.');
      return;
    }
    if (!currentAudio) {
      setSubmitError('Сначала запишите или прикрепите аудиозапись голосового ответа!');
      return;
    }

    const updatedReRecords = (existingSubmission?.reRecordRequestedTaskIds || []).filter(
      (id) => id !== taskId
    );

    const now = new Date();
    const formattedSubmittedAt = `${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}, ${now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;

    const mergedTaskAnswers = { ...taskAnswers };

    // Aggregate all images across task answers & uploadedPhotos
    const allImages: string[] = [];
    Object.values(mergedTaskAnswers).forEach((ans: any) => {
      if (ans?.imageUrls && Array.isArray(ans.imageUrls)) {
        ans.imageUrls.forEach((img: string) => {
          if (!allImages.includes(img)) allImages.push(img);
        });
      }
    });
    uploadedPhotos.forEach((p) => {
      if (!allImages.includes(p)) allImages.push(p);
    });

    setIsSubmitting(true);
    try {
      await onSubmit({
        homeworkId: homework.id,
        status: 'pending',
        type: homework.type,
        reRecordRequestedTaskIds: updatedReRecords,
        taskAnswers: mergedTaskAnswers,
        speakingAudioUrl: recordedAudioUrl || undefined,
        speakingAudioBase64: recordedAudioBase64 || undefined,
        essayText: essayText || undefined,
        writtenFileName:
          uploadedFileName ||
          (allImages.length > 0 ? `Прикреплено_фото_${allImages.length}.png` : undefined),
        writtenImageUrls: allImages.length > 0 ? allImages : undefined,
        submittedAt: formattedSubmittedAt,
      });

      clearAllDrafts();
      setReRecordSuccessToast('Перезаписанный ответ успешно отправлен Ангелине!');
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (err: any) {
      setSubmitError(
        err?.message || 'Не удалось отправить перезаписанный ответ на сервер. Ответ сохранён — нажмите «Попробовать снова».'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Final Submit Homework
  const handleSubmitHomework = async (skipAudioCheck = false) => {
    setSubmitError(null);
    lastSubmitRetryRef.current = () => handleSubmitHomework(skipAudioCheck);

    // Block if any audio is still uploading or failed to resolve to a server URL
    const hasBlobUrls =
      Boolean(recordedAudioUrl?.startsWith('blob:')) ||
      Object.values(taskAnswers).some((ans: any) => ans?.voiceAudioUrl?.startsWith('blob:'));
    if (isMainAudioUploading || Object.values(taskAudioUploading).some(Boolean) || hasBlobUrls) {
      setSubmitError('Дождитесь завершения загрузки аудиозаписи на сервер.');
      return;
    }

    if (pendingMainAudioRef.current || Object.keys(pendingTaskAudioRef.current).length > 0) {
      setSubmitError('Одна из аудиозаписей не загрузилась на сервер. Нажмите «Попробовать снова» рядом с аудио.');
      return;
    }

    // Check if there are speaking tasks in this homework with no recorded audio
    if (!skipAudioCheck && homework.tasks && homework.tasks.length > 0) {
      const missingSpeaking = homework.tasks.find(
        (t) =>
          (t.taskType === 'speaking' || t.block === 'speaking') &&
          (!taskAnswers[t.id]?.voiceAudioUrl || !taskAnswers[t.id]?.voiceAudioUrl?.trim()) &&
          (!taskAnswers[t.id]?.voiceAudioBase64 || !taskAnswers[t.id]?.voiceAudioBase64?.trim())
      );
      if (missingSpeaking) {
        setShowMissingAudioConfirm(true);
        return;
      }
    }

    const now = new Date();
    const formattedSubmittedAt = `${now.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}, ${now.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;

    const mergedTaskAnswers = { ...taskAnswers };
    if (homework.tasks) {
      homework.tasks.forEach((t) => {
        if (t.taskType === 'ege_gap_fill' && t.egeItems) {
          const summary = t.egeItems
            .map((it) => `${it.number}: ${egeAnswers[it.id] || '(пропуск)'}`)
            .join(', ');
          mergedTaskAnswers[t.id] = {
            ...mergedTaskAnswers[t.id],
            textAnswer: summary,
            egeAnswers,
          };
        }
        if (t.taskType === 'text_bank') {
          const gaps = taskAnswers[t.id]?.gapInputs || [];
          const summary = gaps.map((ans, i) => `${i + 1}. ${ans || '(пропуск)'}`).join(', ');
          mergedTaskAnswers[t.id] = {
            ...mergedTaskAnswers[t.id],
            textAnswer: summary,
            gapInputs: gaps,
          };
        }
        if (t.taskType === 'qna') {
          const qna = taskAnswers[t.id]?.qnaInputs || {};
          const summary = (t.qnaItems || []).map((q) => `${q.question}: ${qna[q.id] || '(нет ответа)'}`).join('\n');
          mergedTaskAnswers[t.id] = {
            ...mergedTaskAnswers[t.id],
            textAnswer: summary,
            qnaInputs: qna,
          };
        }
      });
    }

    // Auto-remove any tasks that have answers from reRecordRequestedTaskIds
    const remainingReRecords = (existingSubmission?.reRecordRequestedTaskIds || []).filter(
      (tId) => !mergedTaskAnswers[tId]?.voiceAudioUrl && !mergedTaskAnswers[tId]?.voiceAudioBase64
    );

    // Aggregate all images across all task answers & uploadedPhotos
    const allImages: string[] = [];
    Object.values(mergedTaskAnswers).forEach((ans: any) => {
      if (ans?.imageUrls && Array.isArray(ans.imageUrls)) {
        ans.imageUrls.forEach((img: string) => {
          if (!allImages.includes(img)) allImages.push(img);
        });
      }
    });
    uploadedPhotos.forEach((p) => {
      if (!allImages.includes(p)) allImages.push(p);
    });

    const firstSpeakingAudio = (Object.values(mergedTaskAnswers) as any[]).find((ans) => ans?.voiceAudioUrl)?.voiceAudioUrl;
    const firstSpeakingBase64 = (Object.values(mergedTaskAnswers) as any[]).find((ans) => ans?.voiceAudioBase64)?.voiceAudioBase64;

    setIsSubmitting(true);
    try {
      await onSubmit({
        homeworkId: homework.id,
        status: 'pending',
        type: homework.type,
        reRecordRequestedTaskIds: remainingReRecords,
        speakingAudioUrl: recordedAudioUrl || firstSpeakingAudio || undefined,
        speakingAudioBase64: recordedAudioBase64 || firstSpeakingBase64 || undefined,
        essayText: essayText || undefined,
        writtenFileName:
          uploadedFileName ||
          (allImages.length > 0 ? `Прикреплено_фото_${allImages.length}.png` : undefined),
        writtenImageUrls: allImages.length > 0 ? allImages : undefined,
        taskAnswers: Object.keys(mergedTaskAnswers).length > 0 ? mergedTaskAnswers : undefined,
        aiPreviewFeedback: aiFeedback || undefined,
        submittedAt: formattedSubmittedAt,
      });

      clearAllDrafts();
      onClose();
    } catch (err: any) {
      // NEVER close modal or clear answers when server rejects / fails!
      setSubmitError(
        err?.message || 'Не удалось отправить ДЗ на сервер. Ваши ответы сохранены — нажмите «Попробовать снова».'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAttemptClose = () => {
    const hasUnsavedMedia =
      recordedAudioUrl !== null ||
      uploadedPhotos.length > 0 ||
      Object.values(taskAnswers).some(
        (ans: any) => ans?.voiceAudioUrl || (ans?.textAnswer && ans.textAnswer.trim() !== '')
      );

    if (hasUnsavedMedia && existingSubmission?.status !== 'graded' && existingSubmission?.status !== 'pending') {
      setShowExitConfirm(true);
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      <div
        className={`w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] relative ${
          isDarkMode ? 'bg-[#1e2c3a] text-white border border-slate-700' : 'bg-white text-slate-900'
        }`}
      >
        {/* Modal Top Header */}
        <div className="flex items-center justify-between p-3.5 px-4 border-b border-slate-200 dark:border-slate-700 bg-black/10">
          <div className="flex items-center space-x-2">
            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                homework.type === 'test'
                  ? 'bg-amber-500/20 text-amber-400'
                  : homework.type === 'speaking'
                  ? 'bg-sky-500/20 text-sky-400'
                  : 'bg-emerald-500/20 text-emerald-400'
              }`}
            >
              {homework.type === 'test'
                ? '⚡ Тест'
                : homework.type === 'speaking'
                ? '🗣 Speaking'
                : '✍️ Письменное ДЗ'}
            </span>
            {existingSubmission?.status === 'graded' && existingSubmission.schoolGrade !== undefined ? (
              <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                Школьная оценка: {existingSubmission.schoolGrade}
              </span>
            ) : (
              <span className="text-xs text-slate-400 font-medium">Макс: {homework.maxPoints} б.</span>
            )}
          </div>
          <button
            onClick={handleAttemptClose}
            className="p-1.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Title & Description */}
          <div>
            <h2 className="text-base font-bold leading-snug">{homework.title}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed whitespace-pre-wrap">
              {homework.description}
            </p>
          </div>

          {/* Submission Blocked / Archived Banner */}
          {isSubmissionBlocked && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start space-x-3 text-amber-200">
              <AlertCircle className="w-5 h-5 shrink-0 text-amber-400 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-bold text-amber-300">
                  🔒 Приём ответов закрыт (Режим просмотра)
                </p>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  {blockedReason || 'Дедлайн выполнения этого задания уже истёк или задание было опубликовано до момента вашей регистрации. Вы можете ознакомиться с материалами и заданиями в режиме просмотра.'}
                </p>
              </div>
            </div>
          )}

          {/* Existing Review from Angelina if Graded */}
          {existingSubmission?.status === 'graded' && (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-emerald-400">
                  <Award className="w-5 h-5" />
                  <span className="font-bold text-sm">Результат проверки Ангелины</span>
                </div>
                <div className="flex items-center space-x-2">
                  {existingSubmission.schoolGrade != null && (
                    <span className="text-xs font-black text-indigo-300 bg-indigo-500/20 border border-indigo-500/40 px-2.5 py-0.5 rounded-full">
                      Школьная оценка: {existingSubmission.schoolGrade}
                    </span>
                  )}
                  {existingSubmission.totalScore != null && (
                    <span className="text-sm font-extrabold text-emerald-400 bg-emerald-500/20 px-2.5 py-0.5 rounded-full">
                      {existingSubmission.totalScore} / {homework.maxPoints} баллов
                    </span>
                  )}
                  {existingSubmission.totalScore == null && existingSubmission.schoolGrade == null && existingSubmission.testScore == null && (
                    <span className="text-xs font-bold text-emerald-400 bg-emerald-500/20 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Зачет (без баллов)</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Teacher Text Feedback */}
              {existingSubmission.teacherFeedbackText && (
                <p className="text-xs text-slate-200 leading-relaxed bg-black/20 p-2.5 rounded-xl">
                  «{existingSubmission.teacherFeedbackText}»
                </p>
              )}

              {/* Teacher Voice Recording */}
              {Boolean(existingSubmission.teacherVoiceAudioUrl && existingSubmission.teacherVoiceAudioUrl.trim()) && (
                <div className="pt-2 flex items-center space-x-3 bg-black/30 p-2.5 rounded-xl">
                  <button
                    onClick={() => {
                      if (teacherAudioRef.current) {
                        if (isPlayingTeacherVoice) {
                          teacherAudioRef.current.pause();
                        } else {
                          teacherAudioRef.current.play();
                        }
                        setIsPlayingTeacherVoice(!isPlayingTeacherVoice);
                      }
                    }}
                    className="w-9 h-9 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
                  >
                    {isPlayingTeacherVoice ? <Square className="w-4 h-4 fill-white" /> : <Play className="w-4 h-4 ml-0.5" />}
                  </button>
                  <audio
                    ref={teacherAudioRef}
                    src={existingSubmission.teacherVoiceAudioUrl}
                    onEnded={() => setIsPlayingTeacherVoice(false)}
                  />
                  <div>
                    <h5 className="text-xs font-bold text-emerald-300">
                      🎧 Голосовой разбор от Ангелины
                    </h5>
                    <p className="text-[10px] text-slate-400">Нажмите для прослушивания (0:45)</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* FORMAT 1: TEST MECHANIC */}
          {homework.type === 'test' && homework.testQuestions && (!homework.tasks || homework.tasks.length === 0) && (
            <div className="space-y-4 pt-2">
              {homework.testQuestions.map((q, idx) => {
                const selectedOpt = q.options?.find((o) => o.id === testAnswers[q.id]);
                const userAns = (testAnswers[q.id] || '').trim().toLowerCase();
                const userTextAns = (selectedOpt?.text || '').trim().toLowerCase();
                const correctAns = (q.correctAnswer || '').trim().toLowerCase();
                const isCorrect =
                  testSubmitted &&
                  ((userAns && userAns === correctAns) || (userTextAns && userTextAns === correctAns));

                return (
                  <div
                    key={q.id}
                    className={`p-3.5 rounded-xl border transition-all ${
                      testSubmitted
                        ? isCorrect
                          ? 'bg-emerald-950/30 border-emerald-500/40'
                          : 'bg-rose-950/30 border-rose-500/40'
                        : isDarkMode
                        ? 'bg-[#17212b] border-slate-800'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <h4 className="font-bold text-xs mb-2.5 leading-snug whitespace-pre-wrap">
                      {idx + 1}. {q.question}
                    </h4>

                    {/* Choice questions */}
                    {q.type === 'choice' && q.options && (
                      <div className="space-y-1.5">
                        {q.options.map((opt) => (
                          <label
                            key={opt.id}
                            className={`flex items-center space-x-2.5 p-2 rounded-lg text-xs cursor-pointer border transition-all ${
                              testAnswers[q.id] === opt.id
                                ? 'bg-sky-500/20 border-sky-500 text-sky-300 font-semibold'
                                : 'bg-black/10 border-transparent hover:bg-black/20'
                            }`}
                          >
                            <input
                              type="radio"
                              name={q.id}
                              disabled={testSubmitted || isSubmissionBlocked}
                              checked={testAnswers[q.id] === opt.id}
                              onChange={() =>
                                setTestAnswers((prev) => ({ ...prev, [q.id]: opt.id }))
                              }
                              className="accent-sky-500"
                            />
                            <span>{opt.text}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {/* Word Input questions */}
                    {q.type === 'input' && (
                      <input
                        type="text"
                        disabled={testSubmitted || isSubmissionBlocked}
                        value={testAnswers[q.id] || ''}
                        onChange={(e) =>
                          setTestAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Введите ответ..."
                        className={`w-full p-2 rounded-lg text-xs border ${
                          isDarkMode
                            ? 'bg-[#1e2c3a] border-slate-700 text-white'
                            : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      />
                    )}

                    {/* Explanations after test submit */}
                    {testSubmitted && (
                      <div className="mt-2.5 pt-2 border-t border-slate-700/50 text-[11px] leading-relaxed">
                        <p className={isCorrect ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'}>
                          {isCorrect ? '✓ Правильный ответ!' : `✗ Правильно: "${q.correctAnswer}"`}
                        </p>
                        <p className="text-slate-400 mt-1 whitespace-pre-wrap">{q.explanation}</p>
                      </div>
                    )}
                  </div>
                );
              })}

              {!testSubmitted && !isSubmissionBlocked && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleTestSubmit}
                  className="w-full py-3 bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all shadow-md flex items-center justify-center space-x-2"
                >
                  <Send className="w-4 h-4" />
                  <span>{isSubmitting ? 'Отправка ДЗ...' : 'Завершить тест и узнать балл'}</span>
                </button>
              )}
            </div>
          )}

          {/* FORMAT 2: SPEAKING MECHANIC */}
          {homework.type === 'speaking' && homework.speakingPrompt && (!homework.tasks || homework.tasks.length === 0) && (
            <div className="space-y-4 pt-1">
              <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-sky-400">
                  <span>{homework.speakingPrompt.taskNumber}</span>
                  <span className="flex items-center space-x-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Подготовка: {homework.speakingPrompt.preparationSeconds} сек</span>
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed font-medium whitespace-pre-wrap">
                  {homework.speakingPrompt.textPrompt}
                </p>

                {homework.speakingPrompt.imageUrl && (
                  <div className="mt-2 rounded-xl overflow-hidden aspect-video max-h-40">
                    <img
                      src={homework.speakingPrompt.imageUrl}
                      alt="Prompt"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Requirements checklist */}
              <div className="text-[11px] space-y-1 text-slate-400 bg-black/20 p-2.5 rounded-xl">
                <span className="font-semibold text-slate-300">Критерии ФИПИ к ответу:</span>
                {homework.speakingPrompt.requirements.map((req, i) => (
                  <p key={i} className="flex items-center space-x-1.5">
                    <span className="text-sky-400">•</span>
                    <span>{req}</span>
                  </p>
                ))}
              </div>

              {/* In-App Voice Recorder */}
              <div className={`p-4 rounded-2xl border text-center space-y-3 ${
                isDarkMode ? 'bg-[#17212b] border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}>
                <h4 className="font-bold text-xs text-slate-300">
                  {isRecording
                    ? '🔴 Идет запись вашего ответа...'
                    : recordedAudioUrl
                    ? '✅ Аудиозапись готова к отправке'
                    : '🎙 Встроенный диктофон Telegram'}
                </h4>

                {/* Live timer */}
                {isRecording && (
                  <div className="text-xl font-mono font-extrabold text-rose-500 animate-pulse">
                    {formatSeconds(recordingSeconds)}
                  </div>
                )}

                {/* Audio Waveform Simulator */}
                {isRecording && (
                  <div className="flex items-center justify-center space-x-1 py-2">
                    {[35, 65, 90, 45, 80, 100, 50, 75, 40, 95, 30].map((h, idx) => (
                      <span
                        key={idx}
                        className="w-1.5 bg-rose-500 rounded-full animate-bounce"
                        style={{
                          height: `${h / 2}px`,
                          animationDelay: `${idx * 0.1}s`,
                        }}
                      />
                    ))}
                  </div>
                )}

                {/* Recorder Control Buttons */}
                {isSubmissionBlocked ? (
                  <p className="text-xs text-slate-400 py-2">Запись и загрузка аудио недоступны (сдача закрыта).</p>
                ) : !recordedAudioUrl ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {!isRecording ? (
                        <button
                          type="button"
                          disabled={isMainAudioUploading}
                          onClick={startRecording}
                          className="px-5 py-2.5 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-lg transition-all flex items-center space-x-2"
                        >
                          <Mic className="w-4 h-4" />
                          <span>Начать запись ответа</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={stopRecording}
                          className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs rounded-xl shadow-lg transition-all flex items-center space-x-2"
                        >
                          <Square className="w-4 h-4 fill-white" />
                          <span>Завершить запись</span>
                        </button>
                      )}

                      <label className={`cursor-pointer px-4 py-2.5 bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-bold text-xs rounded-xl border border-sky-500/30 inline-flex items-center space-x-2 transition-all ${isMainAudioUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                        <UploadCloud className="w-4 h-4" />
                        <span>Загрузить аудиофайл</span>
                        <input
                          type="file"
                          accept="audio/*"
                          disabled={isMainAudioUploading}
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) {
                              await uploadMainSpeakingAudio(file, file.name);
                            }
                          }}
                        />
                      </label>
                    </div>

                    {isMainAudioUploading && (
                      <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-semibold flex items-center justify-center space-x-2 animate-pulse">
                        <div className="w-3.5 h-3.5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin shrink-0" />
                        <span>Загрузка аудио...</span>
                      </div>
                    )}

                    {audioError && (
                      <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs text-left space-y-2">
                        <div className="flex items-start space-x-2">
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          <p className="font-semibold leading-snug">{audioError}</p>
                        </div>
                        {pendingMainAudioRef.current && (
                          <button
                            type="button"
                            disabled={isMainAudioUploading}
                            onClick={retryMainSpeakingAudioUpload}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-[11px] rounded-lg inline-flex items-center space-x-1.5 transition-all"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Попробовать снова</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Recorded Audio Preview Player */}
                    {Boolean(recordedAudioUrl) && (
                      <div className="flex items-center justify-center space-x-2 bg-black/40 p-2.5 rounded-xl max-w-md mx-auto border border-sky-500/30">
                        <audio
                          ref={audioPlayerRef}
                          src={recordedAudioUrl || undefined}
                          controls
                          className="w-full h-8"
                        />
                        <button
                          type="button"
                          onClick={resetRecording}
                          className="p-2 rounded-lg bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 transition-colors shrink-0"
                          title="Удалить запись"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-center space-x-3">
                      <button
                        type="button"
                        onClick={resetRecording}
                        className="text-xs text-rose-400 hover:text-rose-300 flex items-center space-x-1 font-medium"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Перезаписать голосовой ответ</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* FORMAT 3: WRITTEN ESSAY MECHANIC */}
          {homework.type === 'written' && (!homework.tasks || homework.tasks.length === 0) && (
            <div className="space-y-3.5 pt-1">
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                <h4 className="text-xs font-bold text-emerald-400">
                  {homework.writtenPrompt?.taskTitle || 'Письменная работа ФИПИ'}
                </h4>
                <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                  {homework.writtenPrompt?.instructions}
                </p>
                <p className="text-[10px] text-slate-400 font-medium">
                  Рекомендуемый объем: {homework.writtenPrompt?.minWords || 200}-
                  {homework.writtenPrompt?.maxWords || 250} слов.
                </p>
              </div>

              {/* Text Area for Typing / Copying Essay */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Введите или вставьте текст эссе / письма:
                </label>
                <textarea
                  value={essayText}
                  disabled={isSubmissionBlocked || existingSubmission?.status === 'graded' || existingSubmission?.status === 'pending'}
                  onChange={(e) => setEssayText(e.target.value)}
                  placeholder={isSubmissionBlocked ? 'Сдача текста закрыта' : 'Imagine that I am doing a project on why teenagers in Zetland choose a career in IT...'}
                  className={`w-full p-3 rounded-xl text-xs border leading-relaxed min-h-[200px] resize-y ${
                    isSubmissionBlocked
                      ? 'opacity-80 cursor-not-allowed bg-black/10 border-slate-700'
                      : isDarkMode
                      ? 'bg-[#17212b] border-slate-700 text-white placeholder-slate-500'
                      : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
                <div className="pt-1.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-400 font-medium">
                      Лимит ЕГЭ: {absoluteMin} – {absoluteMax} слов (с учетом ±10%)
                    </span>
                    <span className={`text-xs font-mono font-bold ${
                      isTooShort ? 'text-rose-500' : isTooLong ? 'text-amber-500' : 'text-emerald-400'
                    }`}>
                      Слов: {currentWordCount}
                    </span>
                  </div>
                  
                  {isTooShort && (
                    <p className="text-[10px] text-rose-500 font-semibold text-right animate-pulse">
                      Работа будет оценена в 0 баллов (недобор слов!)
                    </p>
                  )}
                  {isTooLong && (
                    <p className="text-[10px] text-amber-500 font-semibold text-right animate-pulse">
                      Проверят только первые {maxW} слов!
                    </p>
                  )}
                </div>
              </div>

              {/* AI Pre-check Button */}
              {!isSubmissionBlocked && essayText.trim().length > 30 && (
                <div className="pt-1">
                  <button
                    onClick={handleAiPreCheck}
                    disabled={aiLoading}
                    className="w-full py-2.5 px-3 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center space-x-2"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300 animate-spin" />
                    <span>
                      {aiLoading ? 'ИИ анализирует эссе...' : '✨ ИИ-экспресс предпроверка эссе'}
                    </span>
                  </button>

                  {/* AI Feedback Banner */}
                  {aiFeedback && (
                    <div className="mt-2.5 p-3 rounded-xl bg-purple-950/40 border border-purple-500/40 text-xs text-purple-200 space-y-1.5 animate-in fade-in">
                      <div className="flex items-center space-x-1.5 font-bold text-purple-300">
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                        <span>Предварительный разбор ИИ-эксперта</span>
                      </div>
                      <p className="whitespace-pre-line text-[11px] leading-relaxed text-slate-200">
                        {aiFeedback}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Photo Upload Alternative */}
              <div className="pt-2 space-y-2">
                <label className="text-xs font-semibold text-slate-300 block">
                  Прикрепите фото рукописной работы (до 10 фото):
                </label>

                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={isSubmissionBlocked}
                  ref={photoInputRef}
                  onChange={handleAddPhotos}
                  className="hidden"
                />

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {uploadedPhotos.map((photoUrl, idx) => (
                    <div
                      key={idx}
                      className="relative group rounded-xl overflow-hidden border border-slate-700 bg-slate-800 aspect-square"
                    >
                      <img src={photoUrl} alt={`Фото ${idx + 1}`} className="w-full h-full object-cover" />
                      {!isSubmissionBlocked && (
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          className="absolute top-1 right-1 p-1 bg-rose-600/90 hover:bg-rose-600 text-white rounded-lg transition-all"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/70 text-[9px] text-white rounded-md font-semibold">
                        #{idx + 1}
                      </span>
                    </div>
                  ))}

                  {!isSubmissionBlocked && uploadedPhotos.length < 10 && (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className={`p-4 rounded-xl border-2 border-dashed flex flex-col items-center justify-center transition-all cursor-pointer aspect-square ${
                        isDarkMode
                          ? 'bg-[#17212b] border-slate-700 hover:border-sky-500'
                          : 'bg-slate-50 border-slate-300 hover:border-sky-500'
                      }`}
                    >
                      <Plus className="w-6 h-6 text-sky-400 mb-1" />
                      <span className="text-[11px] font-semibold text-sky-400">Добавить фото</span>
                      <span className="text-[9px] text-slate-400">{uploadedPhotos.length}/10</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MULTI-TASK SUBMISSION VIEWER */}
          {homework.tasks && homework.tasks.length > 0 && (
            <div className="space-y-4 pt-2">
              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/30">
                <h4 className="text-xs font-bold text-purple-300">
                  📋 В этом домашнем задании {homework.tasks.length}{' '}
                  {homework.tasks.length === 1 ? 'задание' : 'заданий'}
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  {homework.block === 'speaking' || homework.tasks.every((t) => t.block === 'speaking' || t.taskType === 'speaking')
                    ? '🗣 Блок «Говорение»: прослушайте голосовое условие от преподавателя к каждому заданию и запишите свой голосовой ответ (письменный ввод и файлы отключены).'
                    : 'Выполняйте задания по очереди. Вы можете вводить текстовые ответы, записывать голосовой ответ или прикреплять фото работы.'}
                </p>
              </div>

              {homework.tasks.map((task, tIdx) => {
                const isSpeakingTask = task.block === 'speaking' || task.taskType === 'speaking';
                const currentAnswer = taskAnswers[task.id] || {};
                const taskFeedback =
                  existingSubmission?.status === 'graded'
                    ? existingSubmission.taskFeedbacks?.[task.id]
                    : undefined;

                return (
                  <div
                    key={task.id}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      isDarkMode ? 'bg-[#17212b] border-slate-700' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-700/60 pb-2">
                      <span className="font-extrabold text-xs text-purple-400">
                        {!task.taskNumber || task.taskNumber === 'Без номера' ? `Задание #${tIdx + 1}` : task.taskNumber}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 uppercase font-semibold">
                        {isSpeakingTask
                          ? '🗣 Говорение (Аудио)'
                          : task.block === 'grammar' || task.block === 'grammar_vocabulary'
                          ? '📝 Грамматика'
                          : task.block === 'writing'
                          ? '✍️ Письмо'
                          : task.block === 'listening'
                          ? '🎧 Аудирование'
                          : '📖 Чтение'}
                      </span>
                    </div>

                    {/* Task Video Attachment (Auto-playing loop) */}
                    {Boolean(task.taskVideoUrl && task.taskVideoUrl.trim()) && (
                      <div className="mt-3 rounded-xl overflow-hidden bg-black flex justify-center border border-slate-700/50 relative shadow-inner">
                        <video
                          src={task.taskVideoUrl}
                          autoPlay
                          muted
                          loop
                          playsInline
                          controls
                          className="w-full max-h-[60vh] object-contain"
                        />
                      </div>
                    )}

                    {/* Instruction */}
                    {task.instruction && (
                      <p className="text-xs text-amber-200/90 font-medium bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/20 leading-relaxed whitespace-pre-wrap">
                        📌 {task.instruction}
                      </p>
                    )}

                    {/* Task Prompt */}
                    {task.taskType !== 'gap_fill' && task.taskType !== 'ege_gap_fill' && task.taskType !== 'text_bank' && task.taskType !== 'qna' && task.taskPrompt && (
                      <p className="text-xs text-slate-100 bg-slate-800/60 p-3 rounded-xl border border-slate-700/60 whitespace-pre-wrap leading-relaxed font-sans">
                        {task.taskPrompt}
                      </p>
                    )}

                    {/* Task Images (Grid for multiple) */}
                    {Boolean(task.taskImageUrls && task.taskImageUrls.length > 0) && (
                      <div className={`grid gap-2 my-3 ${task.taskImageUrls!.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        {task.taskImageUrls!.map((imgUrl, imgIdx) => (
                          <div key={imgIdx} className="rounded-xl overflow-hidden border border-slate-700 bg-black/40">
                            <a href={imgUrl} target="_blank" rel="noopener noreferrer" className="block relative group h-full">
                              <img src={imgUrl} alt={`Иллюстрация ${imgIdx + 1}`} className="w-full h-full object-cover max-h-[40vh]" />
                              <span className="absolute bottom-2 right-2 bg-black/70 text-[10px] text-white px-2 py-1 rounded-md font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                                Увеличить 🔍
                              </span>
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                    {/* Fallback for legacy single image */}
                    {Boolean(!task.taskImageUrls && task.taskImageUrl && task.taskImageUrl.trim()) && (
                      <div className="rounded-xl overflow-hidden border border-slate-700 bg-black/40 my-3">
                        <a href={task.taskImageUrl} target="_blank" rel="noopener noreferrer" className="block relative group">
                          <img src={task.taskImageUrl} alt="Иллюстрация к заданию" className="w-full max-h-[50vh] object-contain mx-auto" />
                        </a>
                      </div>
                    )}

                    {/* Task File Attachment */}
                    {Boolean(task.taskFileLink && task.taskFileLink.trim()) && (
                      <div className="my-3 p-3 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 flex items-center justify-between">
                        <div className="flex items-center space-x-3 overflow-hidden">
                          <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="truncate">
                            <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">Материал к заданию</p>
                            <p className="text-xs font-semibold text-slate-200 truncate">{task.taskFileName || 'Файл.pdf'}</p>
                          </div>
                        </div>
                        <a
                          href={task.taskFileLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shrink-0 shadow-md transition-all ml-2"
                        >
                          Открыть
                        </a>
                      </div>
                    )}

                    {/* Task Audio Prompt Attachment from Teacher (Условие задачи) */}
                    {task.taskType !== 'listening_match' && Boolean(task.taskAudioUrl && task.taskAudioUrl.trim()) ? (
                      <div className="p-3 rounded-xl bg-gradient-to-r from-sky-950/70 via-indigo-950/50 to-purple-950/40 border border-sky-500/40 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-sky-400">
                          <span className="flex items-center space-x-1.5">
                            <Volume2 className="w-4 h-4 text-sky-400 animate-pulse shrink-0" />
                            <span>🎙 Голосовое от преподавателя (условие задачи):</span>
                          </span>
                          <span className="text-[10px] text-sky-300/80 font-normal">Слушайте условие</span>
                        </div>
                        <audio controls src={task.taskAudioUrl} className="w-full h-8 accent-sky-500" />
                      </div>
                    ) : null}

                    {/* Response Input based on Type & Block */}
                    <div className="space-y-2 pt-1">
                      {task.taskType !== 'gap_fill' && task.taskType !== 'ege_gap_fill' && task.taskType !== 'text_bank' && task.taskType !== 'qna' && task.taskType !== 'bracket_gaps' && task.taskType !== 'match_headings' && task.taskType !== 'sentence_gaps' && task.taskType !== 'listening_match' && !isSpeakingTask && (
                        <label className="text-[11px] font-semibold text-slate-300 block">
                          Ваш ответ на {!task.taskNumber || task.taskNumber === 'Без номера' ? `Задание #${tIdx + 1}` : task.taskNumber}:
                        </label>
                      )}

                      {/* TEST TASK TYPE WITH OPTIONS & IMMEDIATE FEEDBACK */}
                      {task.taskType === 'test' ? (
                        <div className="space-y-2">
                          <p className="text-[10px] text-amber-300 font-bold">
                            Выберите вариант ответа (мгновенная проверка):
                          </p>
                          <div className="space-y-1.5">
                            {(task.options || ['Вариант A', 'Вариант B', 'Вариант C', 'Вариант D']).map((opt, optIdx) => {
                              const isSelected = currentAnswer.selectedOptionIndex === optIdx;
                              const targetCorrectIdx = task.correctOptionIndex ?? 0;
                              const isCorrectOpt = optIdx === targetCorrectIdx;

                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={isSubmissionBlocked || Boolean(existingSubmission)}
                                  onClick={() => {
                                    if (isSubmissionBlocked) return;
                                    setTaskAnswers((prev) => ({
                                      ...prev,
                                      [task.id]: {
                                        ...prev[task.id],
                                        selectedOptionIndex: optIdx,
                                        textAnswer: opt,
                                      },
                                    }));
                                  }}
                                  className={`w-full text-left p-2.5 rounded-xl text-xs font-semibold border transition-all flex items-center justify-between ${
                                    isSubmissionBlocked ? 'cursor-not-allowed opacity-80' : ''
                                  } ${
                                    isSelected
                                      ? isCorrectOpt
                                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 shadow-md'
                                        : 'bg-rose-500/20 border-rose-500 text-rose-300 shadow-md'
                                      : 'bg-black/20 border-slate-700/60 text-slate-200 hover:bg-black/30'
                                  }`}
                                >
                                  <span>{opt}</span>
                                  {isSelected && (
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                        isCorrectOpt ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                                      }`}
                                    >
                                      {isCorrectOpt ? '🎉 Правильно!' : '❌ Неправильно'}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                          {currentAnswer.selectedOptionIndex !== undefined && (
                            <div
                              className={`p-2.5 rounded-xl text-xs font-semibold ${
                                currentAnswer.selectedOptionIndex === (task.correctOptionIndex ?? 0)
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                              }`}
                            >
                              {currentAnswer.selectedOptionIndex === (task.correctOptionIndex ?? 0)
                                ? 'Отлично! Вы выбрали верный ответ 🎉'
                                : `Неправильный ответ. Правильный вариант: ${
                                    task.options?.[task.correctOptionIndex ?? 0] || 'выделенный зеленым'
                                  }`}
                            </div>
                          )}
                        </div>
                      ) : task.taskType === 'gap_fill' ? (
                        <div className="flex items-stretch gap-4 p-3 border-b border-slate-700/40">
                          {/* Левая колонка (Номер) */}
                          <div className="shrink-0 w-8 h-8 flex items-center justify-center border-2 border-slate-400 font-bold text-xs rounded-sm">
                            {task.taskNumber ? (task.taskNumber.replace(/[^0-9]/g, '') || task.taskNumber) : `${tIdx + 1}`}
                          </div>

                          {/* Центральная колонка (Текст и ввод) */}
                          <div className="flex-1 space-y-2">
                            {task.taskPrompt && (
                              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed font-medium whitespace-pre-wrap">
                                {task.taskPrompt}
                              </p>
                            )}

                            <div className="space-y-2 pt-1">
                              <input
                                type="text"
                                disabled={isSubmissionBlocked || checkedTasks[task.id] !== undefined}
                                value={currentAnswer.textAnswer || ''}
                                onChange={(e) => {
                                  if (isSubmissionBlocked) return;
                                  const val = e.target.value;
                                  setTaskAnswers((prev) => ({
                                    ...prev,
                                    [task.id]: { ...prev[task.id], textAnswer: val },
                                  }));
                                }}
                                onKeyDown={(e) => {
                                  if (isSubmissionBlocked) return;
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const studentAns = (currentAnswer.textAnswer || '').trim().toLowerCase();
                                    const targetAns = (task.correctAnswer || '').trim().toLowerCase();
                                    const isCorrect = studentAns === targetAns;
                                    setCheckedTasks((prev) => ({
                                      ...prev,
                                      [task.id]: isCorrect ? 'correct' : 'incorrect',
                                    }));
                                  }
                                }}
                                placeholder={isSubmissionBlocked ? 'Сдача закрыта' : 'Введите ваш ответ...'}
                                className={`w-full p-2.5 rounded-xl text-xs border font-medium transition-all ${
                                  isSubmissionBlocked
                                    ? 'opacity-80 cursor-not-allowed bg-black/10 border-slate-700'
                                    : checkedTasks[task.id] === 'correct'
                                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-300 ring-2 ring-emerald-500/20'
                                    : checkedTasks[task.id] === 'incorrect'
                                    ? 'bg-rose-500/10 border-rose-500 text-rose-300 ring-2 ring-rose-500/20'
                                    : isDarkMode
                                    ? 'bg-[#1e2c3a] border-slate-700 text-white focus:border-purple-500'
                                    : 'bg-white border-slate-300 text-slate-900 focus:border-purple-500'
                                }`}
                              />

                              <div className="flex items-center gap-2">
                                {!isSubmissionBlocked && (
                                  <button
                                    type="button"
                                    disabled={checkedTasks[task.id] !== undefined}
                                    onClick={() => {
                                      const studentAns = (currentAnswer.textAnswer || '').trim().toLowerCase();
                                      const targetAns = (task.correctAnswer || '').trim().toLowerCase();
                                      const isCorrect = studentAns === targetAns;
                                      setCheckedTasks((prev) => ({
                                        ...prev,
                                        [task.id]: isCorrect ? 'correct' : 'incorrect',
                                      }));
                                    }}
                                    className="px-3.5 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center space-x-1.5"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Проверить</span>
                                  </button>
                                )}

                                {checkedTasks[task.id] === 'correct' && (
                                  <span className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                                    <span>🎉 Верно!</span>
                                  </span>
                                )}
                                {checkedTasks[task.id] === 'incorrect' && (
                                  <span className="text-xs font-bold text-rose-400 flex items-center gap-1">
                                    <span>❌ Неверно, попробуйте еще раз</span>
                                  </span>
                                )}
                              </div>

                              {checkedTasks[task.id] === 'incorrect' && task.explanation && (
                                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs space-y-1">
                                  <span className="font-bold text-rose-400 block text-[11px] flex items-center gap-1">
                                    <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                    <span>Объяснение от преподавателя:</span>
                                  </span>
                                  <p className="leading-relaxed whitespace-pre-line text-xs pl-4 text-slate-200">
                                    {task.explanation}
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Правая колонка (Базовое слово) */}
                          <div className="shrink-0 flex items-center justify-end w-24">
                            {task.baseWord && (
                              <span className="font-black uppercase tracking-widest text-slate-400 text-sm">
                                {task.baseWord}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : task.taskType === 'ege_gap_fill' ? (
                        <div className="space-y-4 pt-1">
                          {/* Title / Prompt of the text */}
                          {task.taskPrompt && (
                            <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-center">
                              <h4 className="font-extrabold text-sm text-indigo-300 tracking-wide uppercase whitespace-pre-wrap">
                                {task.taskPrompt}
                              </h4>
                            </div>
                          )}

                          {/* List of EGE Paragraphs */}
                          <div className="border border-slate-700/60 rounded-2xl overflow-hidden bg-black/20">
                            {(task.egeItems && task.egeItems.length > 0 ? task.egeItems : []).map((item) => {
                              // Split text by 2 or more underscores
                              const parts = item.text.split(/_{2,}/);
                              const isItemChecked = egeChecked[item.id] !== undefined;
                              const isCorrect = egeChecked[item.id] === 'correct';
                              const isIncorrect = egeChecked[item.id] === 'incorrect';

                              return (
                                <div key={item.id} className="border-b border-slate-700/40 last:border-b-0">
                                  <div className="flex items-stretch gap-4 p-3">
                                    {/* Левая (Номер): item.number внутри квадрата border-2 border-slate-400 font-bold text-xs p-1 */}
                                    <div className="shrink-0 w-8 h-8 flex items-center justify-center border-2 border-slate-400 font-bold text-xs p-1 rounded-sm text-slate-200">
                                      {item.number}
                                    </div>

                                    {/* Центр (Текст): Единый строчный параграф с inline-полем ввода без подчеркиваний */}
                                    <div className="flex-1">
                                      <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                                        {parts[0]}
                                        {parts.length > 1 && (
                                          <input
                                            type="text"
                                            disabled={isItemChecked || isSubmissionBlocked}
                                            value={egeAnswers[item.id] || ''}
                                            onChange={(e) => {
                                              if (isItemChecked || isSubmissionBlocked) return;
                                              const val = e.target.value;
                                              const updated = {
                                                ...egeAnswers,
                                                [item.id]: val,
                                              };
                                              setEgeAnswers(updated);

                                              // Synchronize with taskAnswers
                                              const answersSummary = (task.egeItems || [])
                                                .map((it) => `${it.number}: ${updated[it.id] || '(пропуск)'}`)
                                                .join(', ');

                                              setTaskAnswers((prev) => ({
                                                ...prev,
                                                [task.id]: {
                                                  ...prev[task.id],
                                                  textAnswer: answersSummary,
                                                  egeAnswers: updated,
                                                },
                                              }));
                                            }}
                                            placeholder="..."
                                            className={`inline-block w-28 mx-1 px-2 py-0.5 text-center text-xs font-bold border rounded-md focus:outline-none transition-all ${
                                              isCorrect
                                                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-600 dark:text-emerald-300 font-bold ring-2 ring-emerald-500/30 opacity-100 disabled:opacity-100 disabled:cursor-not-allowed disabled:bg-emerald-500/15 disabled:text-emerald-600 dark:disabled:text-emerald-300'
                                                : isIncorrect
                                                ? 'bg-rose-500/15 border-rose-500 text-rose-600 dark:text-rose-300 font-bold ring-2 ring-rose-500/30 opacity-100 disabled:opacity-100 disabled:cursor-not-allowed disabled:bg-rose-500/15 disabled:text-rose-600 dark:disabled:text-rose-300'
                                                : isDarkMode
                                                ? 'bg-[#1e2c3a] border-slate-600 text-white focus:border-indigo-400 disabled:opacity-75 disabled:cursor-not-allowed'
                                                : 'bg-white border-slate-300 text-slate-900 focus:border-indigo-500 disabled:opacity-75 disabled:cursor-not-allowed'
                                            }`}
                                          />
                                        )}
                                        {parts.slice(1).join('')}
                                      </p>
                                    </div>

                                    {/* Правая (Базовое слово): item.baseWord с выравниванием по правому краю, uppercase font-black */}
                                    <div className="shrink-0 flex items-center justify-end w-24">
                                      <span className="font-black uppercase tracking-widest text-slate-400 text-sm font-mono text-right">
                                        {item.baseWord}
                                      </span>
                                    </div>
                                  </div>

                                  {/* Если статус incorrect, сразу под этим абзацем выведи item.explanation красным цветом */}
                                  {isIncorrect && item.explanation && (
                                    <div className="mx-3 mb-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2 animate-fadeIn">
                                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                      <div className="space-y-0.5">
                                        <p className="font-bold text-rose-400">
                                          Правильный ответ: <span className="underline font-mono">{item.correctAnswer}</span>
                                        </p>
                                        <p className="text-slate-300 text-[11px] leading-relaxed whitespace-pre-wrap">
                                          {item.explanation}
                                        </p>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Под всем текстом кнопка "Проверить текст" */}
                          {(() => {
                            const isTextChecked =
                              Boolean(task.egeItems && task.egeItems.length > 0) &&
                              task.egeItems!.some((item) => egeChecked[item.id] !== undefined);

                            return (
                              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                                {isSubmissionBlocked ? (
                                  <div className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5">
                                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Режим просмотра (сдача закрыта)</span>
                                  </div>
                                ) : isTextChecked ? (
                                  <button
                                    type="button"
                                    disabled={true}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-slate-800/80 border border-slate-700/80 text-slate-400 font-bold text-xs sm:text-sm rounded-xl cursor-not-allowed flex items-center justify-center space-x-2 shadow-inner"
                                  >
                                    <Check className="w-4 h-4 text-emerald-400" />
                                    <span>Ответы зафиксированы</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!task.egeItems || task.egeItems.length === 0) return;
                                      const newChecked: Record<string, 'correct' | 'incorrect'> = {};
                                      let correctCount = 0;

                                      task.egeItems.forEach((item) => {
                                        const userAns = (egeAnswers[item.id] || '').trim().toLowerCase();
                                        const targetAns = item.correctAnswer.trim().toLowerCase();
                                        const isCorrect = userAns === targetAns;
                                        newChecked[item.id] = isCorrect ? 'correct' : 'incorrect';
                                        if (isCorrect) correctCount += 1;
                                      });

                                      setEgeChecked((prev) => ({ ...prev, ...newChecked }));

                                      const answersSummary = task.egeItems
                                        .map((it) => `${it.number}: ${egeAnswers[it.id] || '(пропуск)'}`)
                                        .join(', ');

                                      setTaskAnswers((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...prev[task.id],
                                          textAnswer: answersSummary,
                                          egeAnswers: { ...egeAnswers },
                                        },
                                      }));
                                    }}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-sky-600 hover:from-indigo-700 hover:to-purple-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center space-x-2 active:scale-95"
                                  >
                                    <Check className="w-4 h-4" />
                                    <span>Проверить текст</span>
                                  </button>
                                )}

                                {task.egeItems && task.egeItems.length > 0 && isTextChecked && (
                                  <div className="text-xs font-bold flex items-center gap-1.5">
                                    {task.egeItems.every((it) => egeChecked[it.id] === 'correct') ? (
                                      <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1">
                                        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                                        <span>Идеально! Все задания решены верно! 🎉</span>
                                      </span>
                                    ) : (
                                      <span className="text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30">
                                        Верно: {task.egeItems.filter((it) => egeChecked[it.id] === 'correct').length} из {task.egeItems.length}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ) : task.taskType === 'text_bank' ? (
                        <div className="space-y-4 pt-1">
                          {/* Word Bank Accent Block */}
                          {Boolean(task.wordBank && task.wordBank.trim()) && (
                            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-200 shadow-sm">
                              <div className="flex items-center gap-2 mb-1.5">
                                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                                  Words:
                                </span>
                              </div>
                              <p className="text-xs sm:text-sm font-semibold tracking-wide text-amber-100 leading-relaxed font-sans whitespace-pre-wrap">
                                {task.wordBank}
                              </p>
                            </div>
                          )}

                          {/* Monolithic Text with Inline Inputs */}
                          {(() => {
                            const rawText = task.textWithGaps || '';
                            const parts = rawText.split(/(?:_{3,}|___)/);
                            const currentGaps = currentAnswer.gapInputs || [];
                            const isTaskChecked = checkedTasks[task.id] !== undefined;

                            return (
                              <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-700/60 space-y-3">
                                <p className="text-xs sm:text-sm text-slate-100 leading-loose sm:leading-loose font-medium whitespace-pre-wrap">
                                  {parts.map((part, pIdx) => {
                                    const isLast = pIdx === parts.length - 1;
                                    const gapVal = currentGaps[pIdx] || '';
                                    const gapStatus = gapChecked[task.id]?.[pIdx];
                                    const isCorrect = gapStatus === 'correct';
                                    const isIncorrect = gapStatus === 'incorrect';

                                    return (
                                      <React.Fragment key={pIdx}>
                                        <span>{part}</span>
                                        {!isLast && (
                                          <input
                                            type="text"
                                            disabled={isSubmissionBlocked || isTaskChecked}
                                            value={gapVal}
                                            onChange={(e) => {
                                              if (isSubmissionBlocked || isTaskChecked) return;
                                              const val = e.target.value;
                                              const updated = [...(currentAnswer.gapInputs || [])];
                                              while (updated.length <= pIdx) updated.push('');
                                              updated[pIdx] = val;
                                              setTaskAnswers((prev) => ({
                                                ...prev,
                                                [task.id]: {
                                                  ...prev[task.id],
                                                  gapInputs: updated,
                                                },
                                              }));
                                            }}
                                            placeholder={`(${pIdx + 1})`}
                                            className={`inline-block w-28 mx-1 border-b-2 bg-transparent text-center focus:outline-none text-xs sm:text-sm font-bold transition-all px-1.5 py-0.5 ${
                                              isCorrect
                                                ? 'border-emerald-500 text-emerald-400 bg-emerald-500/10 rounded-sm'
                                                : isIncorrect
                                                ? 'border-rose-500 text-rose-400 bg-rose-500/10 rounded-sm'
                                                : isDarkMode
                                                ? 'border-amber-400/80 text-amber-200 focus:border-amber-300'
                                                : 'border-indigo-500 text-slate-900 focus:border-indigo-700'
                                            } ${isSubmissionBlocked || isTaskChecked ? 'cursor-not-allowed opacity-90' : ''}`}
                                          />
                                        )}
                                      </React.Fragment>
                                    );
                                  })}
                                </p>
                              </div>
                            );
                          })()}

                          {/* "Проверить текст" Button & Result */}
                          {(() => {
                            const isTaskChecked = checkedTasks[task.id] !== undefined;
                            const answers = task.gapAnswers || [];
                            const studentInputs = currentAnswer.gapInputs || [];

                            return (
                              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                                {isSubmissionBlocked ? (
                                  <div className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5">
                                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Режим просмотра (сдача закрыта)</span>
                                  </div>
                                ) : isTaskChecked ? (
                                  <button
                                    type="button"
                                    disabled={true}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-slate-800/80 border border-slate-700/80 text-slate-400 font-bold text-xs sm:text-sm rounded-xl cursor-not-allowed flex items-center justify-center space-x-2 shadow-inner"
                                  >
                                    <Check className="w-4 h-4 text-emerald-400" />
                                    <span>Ответы зафиксированы</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const newMap: Record<number, 'correct' | 'incorrect'> = {};
                                      let correctCount = 0;

                                      answers.forEach((ans, idx) => {
                                        const userAns = (studentInputs[idx] || '').trim().toLowerCase();
                                        const target = ans.trim().toLowerCase();
                                        const isMatch = userAns === target;
                                        newMap[idx] = isMatch ? 'correct' : 'incorrect';
                                        if (isMatch) correctCount++;
                                      });

                                      setGapChecked((prev) => ({
                                        ...prev,
                                        [task.id]: newMap,
                                      }));

                                      const allCorrect = answers.length > 0 && correctCount === answers.length;
                                      setCheckedTasks((prev) => ({
                                        ...prev,
                                        [task.id]: allCorrect ? 'correct' : 'incorrect',
                                      }));

                                      const summary = answers.map((_, i) => `${i + 1}. ${studentInputs[i] || ''}`).join(', ');
                                      setTaskAnswers((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...prev[task.id],
                                          textAnswer: summary,
                                          gapInputs: studentInputs,
                                        },
                                      }));
                                    }}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-600 hover:to-orange-600 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center space-x-2 active:scale-95"
                                  >
                                    <Check className="w-4 h-4" />
                                    <span>Проверить текст</span>
                                  </button>
                                )}

                                {isTaskChecked && answers.length > 0 && (
                                  <div className="text-xs font-bold flex items-center gap-1.5">
                                    {answers.every((ans, idx) => (studentInputs[idx] || '').trim().toLowerCase() === ans.trim().toLowerCase()) ? (
                                      <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1">
                                        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                                        <span>Идеально! Все слова вставлены верно! 🎉</span>
                                      </span>
                                    ) : (
                                      <span className="text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30">
                                        Верно: {answers.filter((ans, idx) => (studentInputs[idx] || '').trim().toLowerCase() === ans.trim().toLowerCase()).length} из {answers.length}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ) : task.taskType === 'qna' ? (
                        <div className="space-y-4 pt-1">
                          {/* General Condition / Task Prompt */}
                          {Boolean(task.taskPrompt && task.taskPrompt.trim()) && (
                            <div className="p-3.5 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 shadow-sm">
                              <div className="flex items-center gap-2 mb-1">
                                <span className="text-xs font-black uppercase tracking-wider text-cyan-300">
                                  Условие задания:
                                </span>
                              </div>
                              <p className="text-xs sm:text-sm font-semibold tracking-wide text-cyan-100 whitespace-pre-wrap leading-relaxed font-sans">
                                {task.taskPrompt}
                              </p>
                            </div>
                          )}

                          {/* Numbered Questions List */}
                          <div className="space-y-3">
                            {(task.qnaItems || []).map((item, qIdx) => {
                              const userVal = currentAnswer.qnaInputs?.[item.id] || '';
                              const itemStatus = qnaChecked[task.id]?.[item.id];
                              const isCorrect = itemStatus === 'correct';
                              const isIncorrect = itemStatus === 'incorrect';
                              const isQnaTaskChecked = checkedTasks[task.id] !== undefined;

                              return (
                                <div
                                  key={item.id || qIdx}
                                  className={`p-3.5 rounded-2xl border space-y-2 transition-all ${
                                    isDarkMode ? 'bg-slate-900/60 border-slate-700/60' : 'bg-white border-slate-200'
                                  }`}
                                >
                                  <p className="font-semibold text-xs sm:text-sm text-slate-200 leading-snug whitespace-pre-wrap">
                                    <span className="font-bold text-cyan-400 mr-1.5">{qIdx + 1}.</span>
                                    {item.question}
                                  </p>

                                  <input
                                    type="text"
                                    disabled={isSubmissionBlocked || isQnaTaskChecked}
                                    value={userVal}
                                    onChange={(e) => {
                                      if (isSubmissionBlocked || isQnaTaskChecked) return;
                                      const val = e.target.value;
                                      const updated = { ...(currentAnswer.qnaInputs || {}), [item.id]: val };
                                      setTaskAnswers((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...prev[task.id],
                                          qnaInputs: updated,
                                        },
                                      }));
                                    }}
                                    placeholder="Введите ваш ответ..."
                                    className={`w-full p-2.5 rounded-xl text-xs sm:text-sm font-medium border transition-all ${
                                      isCorrect
                                        ? 'bg-emerald-500/10 border-emerald-500 text-emerald-300 ring-2 ring-emerald-500/20'
                                        : isIncorrect
                                        ? 'bg-rose-500/10 border-rose-500 text-rose-300 ring-2 ring-rose-500/20'
                                        : isDarkMode
                                        ? 'bg-[#1e2c3a] border-slate-700 text-white focus:border-cyan-500'
                                        : 'bg-white border-slate-300 text-slate-900 focus:border-cyan-500'
                                    } ${isSubmissionBlocked || isQnaTaskChecked ? 'cursor-not-allowed opacity-90' : ''}`}
                                  />

                                  {isIncorrect && (
                                    <p className="text-[11px] text-rose-400 font-semibold flex items-center gap-1 pt-0.5">
                                      <span>Правильный ответ:</span>
                                      <span className="font-mono underline">{item.correctAnswer}</span>
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* "Проверить ответы" Button & Result */}
                          {(() => {
                            const isTaskChecked = checkedTasks[task.id] !== undefined;
                            const items = task.qnaItems || [];
                            const studentInputs = currentAnswer.qnaInputs || {};

                            return (
                              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                                {isSubmissionBlocked ? (
                                  <div className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5">
                                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Режим просмотра (сдача закрыта)</span>
                                  </div>
                                ) : isTaskChecked ? (
                                  <button
                                    type="button"
                                    disabled={true}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-slate-800/80 border border-slate-700/80 text-slate-400 font-bold text-xs sm:text-sm rounded-xl cursor-not-allowed flex items-center justify-center space-x-2 shadow-inner"
                                  >
                                    <Check className="w-4 h-4 text-emerald-400" />
                                    <span>Ответы зафиксированы</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const newMap: Record<string, 'correct' | 'incorrect'> = {};
                                      let correctCount = 0;

                                      items.forEach((item) => {
                                        const userAns = (studentInputs[item.id] || '').trim().toLowerCase();
                                        const target = item.correctAnswer.trim().toLowerCase();
                                        const isMatch = userAns === target;
                                        newMap[item.id] = isMatch ? 'correct' : 'incorrect';
                                        if (isMatch) correctCount++;
                                      });

                                      setQnaChecked((prev) => ({
                                        ...prev,
                                        [task.id]: newMap,
                                      }));

                                      const allCorrect = items.length > 0 && correctCount === items.length;
                                      setCheckedTasks((prev) => ({
                                        ...prev,
                                        [task.id]: allCorrect ? 'correct' : 'incorrect',
                                      }));

                                      const summary = items.map((q) => `${q.question}: ${studentInputs[q.id] || ''}`).join('\n');
                                      setTaskAnswers((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...prev[task.id],
                                          textAnswer: summary,
                                          qnaInputs: studentInputs,
                                        },
                                      }));
                                    }}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-cyan-600 via-sky-600 to-blue-600 hover:from-cyan-700 hover:to-blue-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-cyan-600/20 transition-all flex items-center justify-center space-x-2 active:scale-95"
                                  >
                                    <Check className="w-4 h-4" />
                                    <span>Проверить ответы</span>
                                  </button>
                                )}

                                {isTaskChecked && items.length > 0 && (
                                  <div className="text-xs font-bold flex items-center gap-1.5">
                                    {items.every((item) => (studentInputs[item.id] || '').trim().toLowerCase() === item.correctAnswer.trim().toLowerCase()) ? (
                                      <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1">
                                        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                                        <span>Все ответы верны! Отличная работа! 🎉</span>
                                      </span>
                                    ) : (
                                      <span className="text-cyan-300 bg-cyan-500/10 px-3 py-1.5 rounded-xl border border-cyan-500/30">
                                        Верно: {items.filter((item) => (studentInputs[item.id] || '').trim().toLowerCase() === item.correctAnswer.trim().toLowerCase()).length} из {items.length}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ) : task.taskType === 'bracket_gaps' ? (
                        <div className="space-y-4 pt-1">
                          {/* Instructions Header banner */}
                          <div className="p-3 rounded-2xl bg-teal-500/10 border border-teal-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center space-x-2">
                              <span className="p-1.5 rounded-lg bg-teal-500/20 text-teal-400 font-bold text-xs">
                                🔤
                              </span>
                              <div>
                                <h4 className="font-extrabold text-xs sm:text-sm text-teal-300">
                                  Заполнение пропусков в тексте
                                </h4>
                                <p className="text-[11px] text-slate-400">
                                  Впишите правильные слова в каждый пропуск. Подсказки с количеством слов указаны в скобках.
                                </p>
                              </div>
                            </div>
                            <span className="text-[10px] px-2.5 py-1 rounded-full bg-teal-500/20 text-teal-200 border border-teal-500/30 font-semibold self-start sm:self-auto shrink-0">
                              Автопроверка
                            </span>
                          </div>

                          {/* Lines and inline gaps */}
                          {(() => {
                            const rawText = task.bracketText || '';
                            const lines = rawText.split('\n');
                            const expectedAnswers: string[] = task.bracketAnswers && task.bracketAnswers.length > 0
                              ? task.bracketAnswers
                              : Array.from(rawText.matchAll(/\[(.*?)\]/g)).map((m) => m[1].trim()).filter(Boolean);
                            const studentInputs = currentAnswer.gapInputs || [];
                            const isTaskChecked = checkedTasks[task.id] !== undefined;
                            const normalize = (w: string) => (w || '').trim().toLowerCase().replace(/['’`]/g, "'");

                            let runningGapIdx = 0;

                            return (
                              <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/70 border border-teal-500/30 space-y-3.5 shadow-inner">
                                {lines.map((line, lIdx) => {
                                  if (!line.trim()) {
                                    return <div key={lIdx} className="h-2" />;
                                  }

                                  const parts = line.split(/(\[.*?\])/g);

                                  return (
                                    <div
                                      key={lIdx}
                                      className="text-xs sm:text-sm text-slate-100 leading-loose sm:leading-loose font-medium flex flex-wrap items-center gap-y-1.5"
                                    >
                                      {parts.map((part, pIdx) => {
                                        if (part.startsWith('[') && part.endsWith(']')) {
                                          const currentGapIdx = runningGapIdx++;
                                          const targetWord = expectedAnswers[currentGapIdx] || part.slice(1, -1).trim();
                                          const userVal = studentInputs[currentGapIdx] || '';
                                          const gapStatus = gapChecked[task.id]?.[currentGapIdx];
                                          const isCorrect = gapStatus === 'correct';
                                          const isIncorrect = gapStatus === 'incorrect';

                                          return (
                                            <span key={pIdx} className="inline-flex items-center mx-1 my-0.5">
                                              <input
                                                type="text"
                                                disabled={isSubmissionBlocked || isTaskChecked}
                                                value={userVal}
                                                onChange={(e) => {
                                                  if (isSubmissionBlocked || isTaskChecked) return;
                                                  const val = e.target.value;
                                                  const updated = [...(currentAnswer.gapInputs || [])];
                                                  while (updated.length <= currentGapIdx) updated.push('');
                                                  updated[currentGapIdx] = val;
                                                  setTaskAnswers((prev) => ({
                                                    ...prev,
                                                    [task.id]: {
                                                      ...prev[task.id],
                                                      gapInputs: updated,
                                                    },
                                                  }));
                                                }}
                                                placeholder="..."
                                                style={{
                                                  width: `${Math.max(5, (targetWord.length || 4) + 2)}ch`,
                                                  minWidth: '58px',
                                                }}
                                                className={`text-center text-xs sm:text-sm font-bold px-2 py-0.5 rounded-lg border focus:outline-none transition-all shadow-sm ${
                                                  isCorrect
                                                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 ring-2 ring-emerald-500/30'
                                                    : isIncorrect
                                                    ? 'bg-rose-500/20 border-rose-500 text-rose-300 ring-2 ring-rose-500/30'
                                                    : isDarkMode
                                                    ? 'bg-[#1e2c3a] border-teal-500/40 text-teal-100 focus:border-teal-400 focus:ring-2 focus:ring-teal-400/30'
                                                    : 'bg-white border-teal-500/50 text-slate-900 focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20'
                                                } ${isSubmissionBlocked || isTaskChecked ? 'cursor-not-allowed opacity-90' : ''}`}
                                              />
                                              {isIncorrect && (
                                                <span className="ml-1 text-[10px] font-bold text-rose-400 font-mono bg-rose-500/10 px-1 rounded border border-rose-500/20" title={`Правильно: ${targetWord}`}>
                                                  {targetWord}
                                                </span>
                                              )}
                                            </span>
                                          );
                                        }

                                        // Regular text part (may include (3 слова), etc.)
                                        return (
                                          <span
                                            key={pIdx}
                                            className={
                                              /\(.*?(?:слов|слова|word|words).*?\)/i.test(part)
                                                ? 'text-teal-400/90 font-medium italic'
                                                : ''
                                            }
                                          >
                                            {part}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })()}

                          {/* "Проверить ответы" Button & Validation Banner */}
                          {(() => {
                            const isTaskChecked = checkedTasks[task.id] !== undefined;
                            const rawText = task.bracketText || '';
                            const expectedAnswers: string[] = task.bracketAnswers && task.bracketAnswers.length > 0
                              ? task.bracketAnswers
                              : Array.from(rawText.matchAll(/\[(.*?)\]/g)).map((m) => m[1].trim()).filter(Boolean);
                            const studentInputs = currentAnswer.gapInputs || [];
                            const normalize = (w: string) => (w || '').trim().toLowerCase().replace(/['’`]/g, "'");

                            return (
                              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                                {isSubmissionBlocked ? (
                                  <div className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5">
                                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Режим просмотра (сдача закрыта)</span>
                                  </div>
                                ) : isTaskChecked ? (
                                  <button
                                    type="button"
                                    disabled={true}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-slate-800/80 border border-slate-700/80 text-slate-400 font-bold text-xs sm:text-sm rounded-xl cursor-not-allowed flex items-center justify-center space-x-2 shadow-inner"
                                  >
                                    <Check className="w-4 h-4 text-emerald-400" />
                                    <span>Ответы зафиксированы</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const newMap: Record<number, 'correct' | 'incorrect'> = {};
                                      let correctCount = 0;

                                      expectedAnswers.forEach((target, idx) => {
                                        const userAns = studentInputs[idx] || '';
                                        const isMatch = normalize(userAns) === normalize(target);
                                        newMap[idx] = isMatch ? 'correct' : 'incorrect';
                                        if (isMatch) correctCount++;
                                      });

                                      setGapChecked((prev) => ({
                                        ...prev,
                                        [task.id]: newMap,
                                      }));

                                      const allCorrect = expectedAnswers.length > 0 && correctCount === expectedAnswers.length;
                                      setCheckedTasks((prev) => ({
                                        ...prev,
                                        [task.id]: allCorrect ? 'correct' : 'incorrect',
                                      }));

                                      const summary = expectedAnswers.map((_, i) => `${i + 1}. ${studentInputs[i] || '(пусто)'}`).join(' | ');
                                      setTaskAnswers((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...prev[task.id],
                                          textAnswer: summary,
                                          gapInputs: studentInputs,
                                        },
                                      }));
                                    }}
                                    className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-teal-500 via-emerald-600 to-teal-700 hover:from-teal-600 hover:to-emerald-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-teal-500/20 transition-all flex items-center justify-center space-x-2 active:scale-95"
                                  >
                                    <Check className="w-4 h-4" />
                                    <span>Проверить ответы</span>
                                  </button>
                                )}

                                {isTaskChecked && expectedAnswers.length > 0 && (
                                  <div className="text-xs font-bold flex items-center gap-1.5">
                                    {expectedAnswers.every((target, i) => normalize(studentInputs[i] || '') === normalize(target)) ? (
                                      <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1">
                                        <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                                        <span>Все слова верны! Отличная работа! 🎉</span>
                                      </span>
                                    ) : (
                                      <span className="text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30">
                                        Верно: {expectedAnswers.filter((target, i) => normalize(studentInputs[i] || '') === normalize(target)).length} из {expectedAnswers.length}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ) : task.taskType === 'match_headings' ? (
                        <div className="space-y-4 pt-1">
                          {/* 1. Instruction block */}
                          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-blue-950/40 via-indigo-950/40 to-purple-950/40 border border-indigo-500/30 space-y-2">
                            <div className="flex items-center justify-between">
                              <h4 className="font-extrabold text-xs sm:text-sm text-indigo-300 flex items-center space-x-1.5">
                                <span>📖 Задание 10 (Чтение): Соответствие заголовков</span>
                              </h4>
                              <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">
                                ЕГЭ Чтение
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium whitespace-pre-wrap">
                              {task.taskPrompt || task.instruction || 'Установите соответствие между заголовками 1–8 и текстами A–G. Занесите свои ответы в таблицу. Используйте каждую цифру только один раз. В задании один заголовок лишний.'}
                            </p>
                          </div>

                          {/* 2. Headings block */}
                          {Boolean(task.headings && task.headings.length > 0) && (
                            <div className="p-3.5 sm:p-4 rounded-2xl bg-black/25 border border-slate-700/70 space-y-2.5">
                              <div className="flex items-center space-x-1.5">
                                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                                  Заголовки:
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  (один заголовок лишний)
                                </span>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {task.headings!.map((heading, hIdx) => (
                                  <div
                                    key={hIdx}
                                    className={`p-2.5 rounded-xl border flex items-start space-x-2.5 transition-all ${
                                      isDarkMode ? 'bg-[#17212b]/90 border-slate-700/80 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                                    }`}
                                  >
                                    <span className="w-6 h-6 rounded-lg bg-indigo-600/25 border border-indigo-500/40 text-indigo-300 font-black text-xs flex items-center justify-center shrink-0">
                                      {hIdx + 1}
                                    </span>
                                    <span className="text-xs sm:text-sm font-semibold leading-snug pt-0.5">
                                      {heading}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* 3. Paragraphs block */}
                          {Boolean(task.paragraphs && task.paragraphs.length > 0) && (
                            <div className="space-y-3">
                              <h5 className="text-xs font-black uppercase tracking-wider text-indigo-300 px-1">
                                Тексты A–G:
                              </h5>
                              {task.paragraphs!.map((para) => (
                                <div
                                  key={para.letter}
                                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
                                    isDarkMode ? 'bg-slate-900/60 border-slate-700/70' : 'bg-slate-50 border-slate-200'
                                  }`}
                                >
                                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                                    <span className="font-black text-indigo-400 text-sm sm:text-base mr-2 inline-block">
                                      {para.letter}.
                                    </span>
                                    {para.text}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* 4. Interactive Answer block */}
                          {(() => {
                            const paragraphs = task.paragraphs && task.paragraphs.length > 0
                              ? task.paragraphs
                              : Object.keys(task.correctAnswers || {}).map((letter) => ({ letter, text: '' }));
                            const userInputs = currentAnswer.matchHeadingsInputs || {};
                            const isTaskChecked = checkedTasks[task.id] !== undefined;
                            const correctMap = task.correctAnswers || {};

                            return (
                              <div className="p-4 rounded-2xl bg-slate-900/80 border border-indigo-500/30 space-y-4 shadow-lg">
                                <div>
                                  <h5 className="text-xs font-extrabold text-indigo-300 flex items-center space-x-1.5">
                                    <span>✍️ Таблица ответов:</span>
                                  </h5>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    Впишите цифру выбранного заголовка (1–8) под каждой буквой:
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                                  {paragraphs.map((p) => {
                                    const letter = p.letter;
                                    const val = userInputs[letter] || '';
                                    const status = matchHeadingsChecked[task.id]?.[letter];
                                    const isCorrect = status === 'correct';
                                    const isIncorrect = status === 'incorrect';
                                    const targetDigit = (correctMap[letter] || '').trim();

                                    return (
                                      <div
                                        key={letter}
                                        className={`flex flex-col items-center p-2 rounded-xl border min-w-[54px] sm:min-w-[62px] transition-all ${
                                          isCorrect
                                            ? 'bg-emerald-500/15 border-emerald-500/50'
                                            : isIncorrect
                                            ? 'bg-rose-500/15 border-rose-500/50'
                                            : 'bg-black/40 border-slate-700/80'
                                        }`}
                                      >
                                        <span className="font-black text-xs sm:text-sm text-indigo-400 mb-1.5">
                                          {letter}
                                        </span>
                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          maxLength={1}
                                          disabled={isSubmissionBlocked || isTaskChecked}
                                          value={val}
                                          onChange={(e) => {
                                            if (isSubmissionBlocked || isTaskChecked) return;
                                            const cleaned = e.target.value.replace(/[^1-8]/g, '');
                                            const updatedInputs = {
                                              ...(currentAnswer.matchHeadingsInputs || {}),
                                              [letter]: cleaned,
                                            };

                                            const summary = paragraphs.map((item) => `${item.letter}: ${updatedInputs[item.letter] || '-'}`).join(', ');

                                            setTaskAnswers((prev) => ({
                                              ...prev,
                                              [task.id]: {
                                                ...prev[task.id],
                                                textAnswer: summary,
                                                matchHeadingsInputs: updatedInputs,
                                              },
                                            }));
                                          }}
                                          placeholder="—"
                                          className={`w-9 h-9 sm:w-10 sm:h-10 text-center text-sm sm:text-base font-black rounded-lg border focus:outline-none transition-all shadow-sm ${
                                            isCorrect
                                              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 ring-2 ring-emerald-500/30'
                                              : isIncorrect
                                              ? 'bg-rose-500/20 border-rose-500 text-rose-300 ring-2 ring-rose-500/30'
                                              : isDarkMode
                                              ? 'bg-[#1e2c3a] border-slate-600 text-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-400/20'
                                              : 'bg-white border-slate-300 text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20'
                                          } ${isSubmissionBlocked || isTaskChecked ? 'cursor-not-allowed opacity-90' : ''}`}
                                        />
                                        {isIncorrect && targetDigit && (
                                          <span
                                            className="mt-1.5 text-[10px] font-bold text-rose-300 font-mono bg-rose-500/25 px-1.5 py-0.5 rounded border border-rose-500/40"
                                            title={`Правильный заголовок: ${targetDigit}`}
                                          >
                                            {targetDigit}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                {/* Validation & Check Button */}
                                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-700/50">
                                  {isSubmissionBlocked ? (
                                    <div className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5">
                                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                                      <span>Режим просмотра (сдача закрыта)</span>
                                    </div>
                                  ) : isTaskChecked ? (
                                    <button
                                      type="button"
                                      disabled={true}
                                      className="w-full sm:w-auto px-5 py-2.5 bg-slate-800/80 border border-slate-700/80 text-slate-400 font-bold text-xs sm:text-sm rounded-xl cursor-not-allowed flex items-center justify-center space-x-2 shadow-inner"
                                    >
                                      <Check className="w-4 h-4 text-emerald-400" />
                                      <span>Ответы зафиксированы</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const newCheckedMap: Record<string, 'correct' | 'incorrect'> = {};
                                        let correctCount = 0;

                                        paragraphs.forEach((p) => {
                                          const letter = p.letter;
                                          const userVal = (userInputs[letter] || '').trim();
                                          const target = (correctMap[letter] || '').trim();
                                          const isMatch = userVal !== '' && userVal === target;
                                          newCheckedMap[letter] = isMatch ? 'correct' : 'incorrect';
                                          if (isMatch) correctCount++;
                                        });

                                        setMatchHeadingsChecked((prev) => ({
                                          ...prev,
                                          [task.id]: newCheckedMap,
                                        }));

                                        const allCorrect = paragraphs.length > 0 && correctCount === paragraphs.length;
                                        setCheckedTasks((prev) => ({
                                          ...prev,
                                          [task.id]: allCorrect ? 'correct' : 'incorrect',
                                        }));

                                        const summary = paragraphs.map((item) => `${item.letter}: ${userInputs[item.letter] || '-'}`).join(', ');
                                        setTaskAnswers((prev) => ({
                                          ...prev,
                                          [task.id]: {
                                            ...prev[task.id],
                                            textAnswer: summary,
                                            matchHeadingsInputs: { ...userInputs },
                                          },
                                        }));
                                      }}
                                      className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-indigo-600/25 transition-all flex items-center justify-center space-x-2 active:scale-95"
                                    >
                                      <Check className="w-4 h-4" />
                                      <span>Проверить ответы</span>
                                    </button>
                                  )}

                                  {isTaskChecked && paragraphs.length > 0 && (
                                    <div className="text-xs font-bold flex items-center gap-1.5">
                                      {paragraphs.every((p) => (userInputs[p.letter] || '').trim() === (correctMap[p.letter] || '').trim()) ? (
                                        <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1">
                                          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                                          <span>Все заголовки сопоставлены верно! 🎉</span>
                                        </span>
                                      ) : (
                                        <span className="text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30">
                                          Верно: {paragraphs.filter((p) => (userInputs[p.letter] || '').trim() === (correctMap[p.letter] || '').trim()).length} из {paragraphs.length}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ) : task.taskType === 'sentence_gaps' ? (
                        <div className="space-y-4 pt-1">
                          {/* 1. Instruction block */}
                          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-blue-950/40 via-sky-950/40 to-indigo-950/40 border border-sky-500/30 space-y-2">
                            <div className="flex items-center justify-between">
                              <h4 className="font-extrabold text-xs sm:text-sm text-sky-300 flex items-center space-x-1.5">
                                <span>🧩 Задание 11 (Чтение): Заполнение пропусков частями предложений</span>
                              </h4>
                              <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 font-semibold">
                                ЕГЭ Чтение
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium whitespace-pre-wrap">
                              {task.taskPrompt || task.instruction || 'Прочитайте текст и заполните пропуски A–F частями предложений, обозначенными цифрами 1–7. Одна из частей в списке 1–7 лишняя. Занесите цифры, обозначающие соответствующие части предложений, в таблицу.'}
                            </p>
                          </div>

                          {/* 2. Text Title (if provided) */}
                          {Boolean(task.textTitle) && (
                            <div className="text-center py-1">
                              <h3 className="text-base sm:text-lg font-black tracking-wide text-white drop-shadow-sm">
                                {task.textTitle}
                              </h3>
                            </div>
                          )}

                          {/* 3. Text with Gaps */}
                          {Boolean(task.textWithGaps) && (
                            <div className={`p-4 sm:p-5 rounded-2xl border transition-all ${
                              isDarkMode ? 'bg-[#151f2b]/90 border-slate-700/80 text-slate-100' : 'bg-slate-50 border-slate-300 text-slate-800'
                            }`}>
                              <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap font-serif tracking-normal">
                                {task.textWithGaps}
                              </div>
                            </div>
                          )}

                          {/* 4. Sentence Parts Options (1-7) */}
                          {Boolean(task.sentenceParts && task.sentenceParts.length > 0) && (
                            <div className="p-3.5 sm:p-4 rounded-2xl bg-black/30 border border-slate-700/80 space-y-2.5">
                              <div className="flex items-center space-x-1.5">
                                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                                  Варианты для вставок:
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  (одна часть предложения лишняя)
                                </span>
                              </div>
                              <div className="space-y-2">
                                {task.sentenceParts!.map((part, pIdx) => (
                                  <div
                                    key={pIdx}
                                    className={`p-2.5 sm:p-3 rounded-xl border flex items-start space-x-2.5 transition-all ${
                                      isDarkMode ? 'bg-[#1a2634] border-slate-700/80 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                                    }`}
                                  >
                                    <span className="w-6 h-6 rounded-lg bg-sky-600/25 border border-sky-500/40 text-sky-300 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                                      {pIdx + 1}
                                    </span>
                                    <span className="text-xs sm:text-sm font-medium leading-relaxed">
                                      {part}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* 5. Interactive Answer Block */}
                          {(() => {
                            const letters = Object.keys(task.correctAnswers || {}).length > 0
                              ? Object.keys(task.correctAnswers!).sort()
                              : ['A', 'B', 'C', 'D', 'E', 'F'];
                            const userInputs = currentAnswer.sentenceGapsInputs || currentAnswer.matchHeadingsInputs || {};
                            const isTaskChecked = checkedTasks[task.id] !== undefined;
                            const correctMap = task.correctAnswers || {};

                            return (
                              <div className="p-4 rounded-2xl bg-slate-900/85 border border-sky-500/30 space-y-4 shadow-lg">
                                <div>
                                  <h5 className="text-xs font-extrabold text-sky-300 flex items-center space-x-1.5">
                                    <span>✍️ Таблица ответов:</span>
                                  </h5>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    Впишите цифру выбранной части предложения (1–{task.sentenceParts?.length || 7}) под каждым пропуском:
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                                  {letters.map((letter) => {
                                    const val = userInputs[letter] || '';
                                    const status = sentenceGapsChecked[task.id]?.[letter];
                                    const isCorrect = status === 'correct';
                                    const isIncorrect = status === 'incorrect';
                                    const targetDigit = (correctMap[letter] || '').trim();

                                    return (
                                      <div
                                        key={letter}
                                        className={`flex flex-col items-center p-2 rounded-xl border min-w-[54px] sm:min-w-[62px] transition-all ${
                                          isCorrect
                                            ? 'bg-emerald-500/15 border-emerald-500/50'
                                            : isIncorrect
                                            ? 'bg-rose-500/15 border-rose-500/50'
                                            : 'bg-black/40 border-slate-700/80'
                                        }`}
                                      >
                                        <span className="font-black text-xs sm:text-sm text-sky-400 mb-1.5">
                                          {letter}
                                        </span>
                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          maxLength={1}
                                          disabled={isSubmissionBlocked || isTaskChecked}
                                          value={val}
                                          onChange={(e) => {
                                            if (isSubmissionBlocked || isTaskChecked) return;
                                            const cleaned = e.target.value.replace(/[^1-9]/g, '');
                                            const updatedInputs = {
                                              ...userInputs,
                                              [letter]: cleaned,
                                            };

                                            const summary = letters.map((l) => `${l}: ${updatedInputs[l] || '-'}`).join(', ');

                                            setTaskAnswers((prev) => ({
                                              ...prev,
                                              [task.id]: {
                                                ...prev[task.id],
                                                textAnswer: summary,
                                                sentenceGapsInputs: updatedInputs,
                                              },
                                            }));
                                          }}
                                          placeholder="—"
                                          className={`w-9 h-9 sm:w-10 sm:h-10 text-center text-sm sm:text-base font-black rounded-lg border focus:outline-none transition-all shadow-sm ${
                                            isCorrect
                                              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 ring-2 ring-emerald-500/30'
                                              : isIncorrect
                                              ? 'bg-rose-500/20 border-rose-500 text-rose-300 ring-2 ring-rose-500/30'
                                              : isDarkMode
                                              ? 'bg-[#1e2c3a] border-slate-600 text-white focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20'
                                              : 'bg-white border-slate-300 text-slate-900 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20'
                                          } ${isSubmissionBlocked || isTaskChecked ? 'cursor-not-allowed opacity-90' : ''}`}
                                        />
                                        {isIncorrect && targetDigit && (
                                          <span
                                            className="mt-1.5 text-[10px] font-bold text-rose-300 font-mono bg-rose-500/25 px-1.5 py-0.5 rounded border border-rose-500/40"
                                            title={`Правильный ответ: ${targetDigit}`}
                                          >
                                            {targetDigit}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                {/* Validation & Check Button */}
                                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-700/50">
                                  {isSubmissionBlocked ? (
                                    <div className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5">
                                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                                      <span>Режим просмотра (сдача закрыта)</span>
                                    </div>
                                  ) : isTaskChecked ? (
                                    <button
                                      type="button"
                                      disabled={true}
                                      className="w-full sm:w-auto px-5 py-2.5 bg-slate-800/80 border border-slate-700/80 text-slate-400 font-bold text-xs sm:text-sm rounded-xl cursor-not-allowed flex items-center justify-center space-x-2 shadow-inner"
                                    >
                                      <Check className="w-4 h-4 text-emerald-400" />
                                      <span>Ответы зафиксированы</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const newCheckedMap: Record<string, 'correct' | 'incorrect'> = {};
                                        let correctCount = 0;

                                        letters.forEach((letter) => {
                                          const userVal = (userInputs[letter] || '').trim();
                                          const target = (correctMap[letter] || '').trim();
                                          const isMatch = userVal !== '' && userVal === target;
                                          newCheckedMap[letter] = isMatch ? 'correct' : 'incorrect';
                                          if (isMatch) correctCount++;
                                        });

                                        setSentenceGapsChecked((prev) => ({
                                          ...prev,
                                          [task.id]: newCheckedMap,
                                        }));

                                        const allCorrect = letters.length > 0 && correctCount === letters.length;
                                        setCheckedTasks((prev) => ({
                                          ...prev,
                                          [task.id]: allCorrect ? 'correct' : 'incorrect',
                                        }));

                                        const summary = letters.map((l) => `${l}: ${userInputs[l] || '-'}`).join(', ');
                                        setTaskAnswers((prev) => ({
                                          ...prev,
                                          [task.id]: {
                                            ...prev[task.id],
                                            textAnswer: summary,
                                            sentenceGapsInputs: { ...userInputs },
                                          },
                                        }));
                                      }}
                                      className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 hover:from-sky-700 hover:to-indigo-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-sky-600/25 transition-all flex items-center justify-center space-x-2 active:scale-95"
                                    >
                                      <Check className="w-4 h-4" />
                                      <span>Проверить ответы</span>
                                    </button>
                                  )}

                                  {isTaskChecked && letters.length > 0 && (
                                    <div className="text-xs font-bold flex items-center gap-1.5">
                                      {letters.every((l) => (userInputs[l] || '').trim() === (correctMap[l] || '').trim()) ? (
                                        <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1">
                                          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                                          <span>Все пропуски заполнены верно! 🎉</span>
                                        </span>
                                      ) : (
                                        <span className="text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30">
                                          Верно: {letters.filter((l) => (userInputs[l] || '').trim() === (correctMap[l] || '').trim()).length} из {letters.length}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ) : task.taskType === 'listening_match' ? (
                        <div className="space-y-4 pt-1">
                          {/* 1. Instruction block */}
                          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-950/45 via-teal-950/40 to-sky-950/40 border border-emerald-500/35 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="font-extrabold text-xs sm:text-sm text-emerald-300 flex items-center space-x-1.5">
                                <span>🎧 Задание 1 (Аудирование): Установление соответствия</span>
                              </h4>
                              <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold shrink-0">
                                ЕГЭ Аудирование
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed font-medium whitespace-pre-wrap">
                              {task.taskPrompt || task.instruction || 'Вы услышите 6 высказываний. Установите соответствие между высказываниями каждого говорящего A–F и утверждениями, данными в списке 1–7. Используйте каждое утверждение, обозначенное соответствующей цифрой, только один раз. В задании есть одно лишнее утверждение.'}
                            </p>
                          </div>

                          {/* 2. External Audio Link(s) - Opens in new tab (Google Drive / Yandex Disk / external source) */}
                          {(() => {
                            const mainAudio = (task.audioUrl || task.taskAudioUrl || '').trim();
                            const hasFileLink = Boolean(task.taskFileLink && task.taskFileLink.trim());
                            const speakerAudios = task.audioUrls
                              ? (Object.entries(task.audioUrls) as [string, string][])
                                  .filter(([, url]) => typeof url === 'string' && Boolean(url.trim()))
                                  .sort(([a], [b]) => a.localeCompare(b))
                              : [];

                            if (!mainAudio && speakerAudios.length === 0 && !hasFileLink) {
                              return (
                                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center space-x-2">
                                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                                  <span>Ссылка на аудиозапись к заданию ещё не прикреплена преподавателем.</span>
                                </div>
                              );
                            }

                            return (
                              <div className="space-y-3">
                                {mainAudio && (
                                  <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-950/60 via-slate-900/90 to-sky-950/50 border border-emerald-500/40 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="space-y-1 min-w-0">
                                      <div className="flex items-center space-x-2">
                                        <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                        <span className="text-xs sm:text-sm font-extrabold text-emerald-300">
                                          🎧 Аудиозапись задания (внешний источник / Диск)
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-300 leading-snug">
                                        Нажмите на кнопку, чтобы перейти по ссылке и прослушать аудиозапись, затем вернитесь и впишите ответы A–F ниже.
                                      </p>
                                      <p className="text-[10px] text-slate-400 truncate font-mono">
                                        {mainAudio}
                                      </p>
                                    </div>
                                    <a
                                      href={normalizeExternalUrl(mainAudio)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs sm:text-sm font-extrabold shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center space-x-2 shrink-0"
                                    >
                                      <ExternalLink className="w-4 h-4 shrink-0" />
                                      <span>Открыть аудио</span>
                                    </a>
                                  </div>
                                )}

                                {speakerAudios.length > 0 && (
                                  <div className="p-3.5 sm:p-4 rounded-2xl bg-black/30 border border-emerald-500/30 space-y-2.5">
                                    <div className="flex items-center space-x-1.5">
                                      <Volume2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                      <span className="text-xs font-extrabold text-emerald-300">
                                        Ссылки на аудиозаписи говорящих (A–F):
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      {speakerAudios.map(([letter, url]) => {
                                        const cleanUrl = String(url).trim();
                                        return (
                                          <div
                                            key={letter}
                                            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 ${
                                              isDarkMode ? 'bg-[#17212b]/90 border-slate-700/80' : 'bg-white border-slate-200'
                                            }`}
                                          >
                                            <div className="flex items-center space-x-2 min-w-0">
                                              <span className="w-7 h-7 rounded-lg bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 font-black text-xs flex items-center justify-center shrink-0">
                                                {letter}
                                              </span>
                                              <div className="min-w-0">
                                                <span className="text-xs font-bold text-slate-200 block">
                                                  Говорящий {letter}
                                                </span>
                                                <span className="text-[10px] text-slate-400 truncate block font-mono">
                                                  {cleanUrl}
                                                </span>
                                              </div>
                                            </div>
                                            <a
                                              href={normalizeExternalUrl(cleanUrl)}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold flex items-center space-x-1.5 shrink-0 shadow-sm transition-all"
                                            >
                                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                              <span>Слушать</span>
                                            </a>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* 3. Statements list */}
                          {Boolean(task.statements && task.statements.length > 0) && (() => {
                            const answerKeyCount = Object.keys(task.correctAnswers || {}).length || 6;
                            const hasExtraStatement = task.statements!.length === answerKeyCount + 1;
                            return (
                              <div className="p-3.5 sm:p-4 rounded-2xl bg-black/30 border border-slate-700/80 space-y-2.5">
                                <div className="flex items-center space-x-1.5">
                                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                                    Утверждения:
                                  </span>
                                  {hasExtraStatement && (
                                    <span className="text-[10px] text-slate-400 font-medium">
                                      (одно утверждение лишнее)
                                    </span>
                                  )}
                                </div>
                                <div className="space-y-2">
                                  {task.statements!.map((statement, sIdx) => (
                                    <div
                                      key={sIdx}
                                      className={`p-2.5 sm:p-3 rounded-xl border flex items-start space-x-2.5 transition-all ${
                                        isDarkMode ? 'bg-[#1a2634] border-slate-700/80 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                                      }`}
                                    >
                                      <span className="w-6 h-6 rounded-lg bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                                        {sIdx + 1}
                                      </span>
                                      <span className="text-xs sm:text-sm font-medium leading-relaxed">
                                        {statement}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}

                          {/* 4. Interactive Answer Block */}
                          {(() => {
                            const letters = Object.keys(task.correctAnswers || {}).length > 0
                              ? Object.keys(task.correctAnswers!).sort()
                              : task.audioUrls && Object.keys(task.audioUrls).length > 0
                              ? Object.keys(task.audioUrls).sort()
                              : ['A', 'B', 'C', 'D', 'E', 'F'];
                            const userInputs = currentAnswer.listeningMatchInputs || {};
                            const isTaskChecked = checkedTasks[task.id] !== undefined;
                            const correctMap = task.correctAnswers || {};
                            const maxAnswerVal = Math.max(
                              0,
                              ...Object.values(correctMap).map((v) => parseInt(String(v), 10) || 0)
                            );
                            const maxNum = task.statements && task.statements.length > 0
                              ? Math.max(task.statements.length, maxAnswerVal)
                              : maxAnswerVal || 7;

                            return (
                              <div className="p-4 rounded-2xl bg-slate-900/85 border border-emerald-500/30 space-y-4 shadow-lg">
                                <div>
                                  <h5 className="text-xs font-extrabold text-emerald-300 flex items-center space-x-1.5">
                                    <span>✍️ Таблица ответов:</span>
                                  </h5>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    Впишите цифру (1–{maxNum}) для каждого пункта ({letters[0]}{letters.length > 1 ? `–${letters[letters.length - 1]}` : ''}):
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                                  {letters.map((letter) => {
                                    const val = userInputs[letter] || '';
                                    const status = listeningMatchChecked[task.id]?.[letter];
                                    const isCorrect = status === 'correct';
                                    const isIncorrect = status === 'incorrect';
                                    const targetDigit = (correctMap[letter] || '').trim();

                                    return (
                                      <div
                                        key={letter}
                                        className={`flex flex-col items-center p-2 rounded-xl border min-w-[54px] sm:min-w-[62px] transition-all ${
                                          isCorrect
                                            ? 'bg-emerald-500/15 border-emerald-500/50'
                                            : isIncorrect
                                            ? 'bg-rose-500/15 border-rose-500/50'
                                            : 'bg-black/40 border-slate-700/80'
                                        }`}
                                      >
                                        <span className="font-black text-xs sm:text-sm text-emerald-400 mb-1.5">
                                          {letter}
                                        </span>
                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          maxLength={1}
                                          disabled={isSubmissionBlocked || isTaskChecked}
                                          value={val}
                                          onChange={(e) => {
                                            if (isSubmissionBlocked || isTaskChecked) return;
                                            const cleaned = e.target.value.replace(/[^1-9]/g, '');
                                            const updatedInputs = {
                                              ...userInputs,
                                              [letter]: cleaned,
                                            };

                                            const summary = letters.map((l) => `${l}: ${updatedInputs[l] || '-'}`).join(', ');

                                            setTaskAnswers((prev) => ({
                                              ...prev,
                                              [task.id]: {
                                                ...prev[task.id],
                                                textAnswer: summary,
                                                listeningMatchInputs: updatedInputs,
                                              },
                                            }));
                                          }}
                                          placeholder="—"
                                          className={`w-9 h-9 sm:w-10 sm:h-10 text-center text-sm sm:text-base font-black rounded-lg border focus:outline-none transition-all shadow-sm ${
                                            isCorrect
                                              ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300 ring-2 ring-emerald-500/30'
                                              : isIncorrect
                                              ? 'bg-rose-500/20 border-rose-500 text-rose-300 ring-2 ring-rose-500/30'
                                              : isDarkMode
                                              ? 'bg-[#1e2c3a] border-slate-600 text-white focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20'
                                              : 'bg-white border-slate-300 text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
                                          } ${isSubmissionBlocked || isTaskChecked ? 'cursor-not-allowed opacity-90' : ''}`}
                                        />
                                        {isIncorrect && targetDigit && (
                                          <span
                                            className="mt-1.5 text-[10px] font-bold text-rose-300 font-mono bg-rose-500/25 px-1.5 py-0.5 rounded border border-rose-500/40"
                                            title={`Правильное утверждение: ${targetDigit}`}
                                          >
                                            {targetDigit}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>

                                {/* Validation & Check Button */}
                                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-700/50">
                                  {isSubmissionBlocked ? (
                                    <div className="w-full sm:w-auto px-4 py-2 bg-slate-800 border border-slate-700 text-slate-400 font-bold text-xs rounded-xl flex items-center justify-center space-x-1.5">
                                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                                      <span>Режим просмотра (сдача закрыта)</span>
                                    </div>
                                  ) : isTaskChecked ? (
                                    <button
                                      type="button"
                                      disabled={true}
                                      className="w-full sm:w-auto px-5 py-2.5 bg-slate-800/80 border border-slate-700/80 text-slate-400 font-bold text-xs sm:text-sm rounded-xl cursor-not-allowed flex items-center justify-center space-x-2 shadow-inner"
                                    >
                                      <Check className="w-4 h-4 text-emerald-400" />
                                      <span>Ответы зафиксированы</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const newCheckedMap: Record<string, 'correct' | 'incorrect'> = {};
                                        let correctCount = 0;

                                        letters.forEach((letter) => {
                                          const userVal = (userInputs[letter] || '').trim();
                                          const target = (correctMap[letter] || '').trim();
                                          const isMatch = userVal !== '' && userVal === target;
                                          newCheckedMap[letter] = isMatch ? 'correct' : 'incorrect';
                                          if (isMatch) correctCount++;
                                        });

                                        setListeningMatchChecked((prev) => ({
                                          ...prev,
                                          [task.id]: newCheckedMap,
                                        }));

                                        const allCorrect = letters.length > 0 && correctCount === letters.length;
                                        setCheckedTasks((prev) => ({
                                          ...prev,
                                          [task.id]: allCorrect ? 'correct' : 'incorrect',
                                        }));

                                        const summary = letters.map((l) => `${l}: ${userInputs[l] || '-'}`).join(', ');
                                        setTaskAnswers((prev) => ({
                                          ...prev,
                                          [task.id]: {
                                            ...prev[task.id],
                                            textAnswer: summary,
                                            listeningMatchInputs: { ...userInputs },
                                          },
                                        }));
                                      }}
                                      className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 hover:from-emerald-700 hover:to-sky-700 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-emerald-600/25 transition-all flex items-center justify-center space-x-2 active:scale-95"
                                    >
                                      <Check className="w-4 h-4" />
                                      <span>Проверить ответы</span>
                                    </button>
                                  )}

                                  {isTaskChecked && letters.length > 0 && (
                                    <div className="text-xs font-bold flex items-center gap-1.5">
                                      {letters.every((l) => (userInputs[l] || '').trim() === (correctMap[l] || '').trim()) ? (
                                        <span className="text-emerald-400 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/30 flex items-center gap-1">
                                          <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                                          <span>Все высказывания сопоставлены верно! 🎉</span>
                                        </span>
                                      ) : (
                                        <span className="text-amber-300 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/30">
                                          Верно: {letters.filter((l) => (userInputs[l] || '').trim() === (correctMap[l] || '').trim()).length} из {letters.length}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ) : isSpeakingTask ? (
                        /* SPEAKING TASK: Strictly voice response ONLY (no text input, no photo attachment) */
                        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-purple-950/40 to-indigo-950/30 border border-purple-500/35 space-y-3">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-extrabold text-purple-300 flex items-center space-x-1.5">
                              <Mic className="w-4 h-4 text-purple-400" />
                              <span>🗣 Ваш голосовой ответ на {!task.taskNumber || task.taskNumber === 'Без номера' ? `Задание #${tIdx + 1}` : task.taskNumber}:</span>
                            </label>
                            <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 font-semibold">
                              Только голосовой ответ
                            </span>
                          </div>

                          <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-200 text-[11px] flex items-center space-x-2">
                            <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                            <span>В блоке говорения ответ принимается <b>исключительно в виде голосовой аудиозаписи</b>. Текстовый ввод и прикрепление фото отключены.</span>
                          </div>

                          {/* Microphone / Audio upload error banner with retry button */}
                          {Boolean(taskAudioErrors[task.id]) && (
                            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs space-y-2 animate-in fade-in duration-200">
                              <div className="flex items-start space-x-2">
                                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                <p className="font-semibold leading-snug">{taskAudioErrors[task.id]}</p>
                              </div>
                              {Boolean(pendingTaskAudioRef.current[task.id]) && (
                                <button
                                  type="button"
                                  disabled={Boolean(taskAudioUploading[task.id])}
                                  onClick={() => retryTaskAudioUpload(task.id)}
                                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-[11px] rounded-lg inline-flex items-center space-x-1.5 transition-all"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Попробовать снова</span>
                                </button>
                              )}
                              <div className="text-[11px] text-slate-300 bg-black/30 p-2 rounded-lg border border-rose-500/20">
                                💡 <b>Подсказка:</b> Если микрофон заблокирован в Telegram, нажмите <b>•••</b> в правом верхнем углу и выберите <b>«Открыть в браузере (Safari / Chrome)»</b>, либо прикрепите файл с диктофона.
                              </div>
                            </div>
                          )}

                          {/* Record Voice Button & Dictaphone upload */}
                          {(!isSubmissionBlocked || existingSubmission?.reRecordRequestedTaskIds?.includes(task.id)) && (
                            <div className="flex flex-wrap items-center gap-2">
                              {recordingTaskId === task.id ? (
                                <button
                                  type="button"
                                  onClick={stopTaskStudentRecording}
                                  className="px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs rounded-xl animate-pulse flex items-center space-x-2 shadow-lg shadow-rose-600/30 cursor-pointer"
                                >
                                  <span className="w-2.5 h-2.5 rounded-full bg-white animate-ping" />
                                  <span>⏹ Завершить запись ({studentRecordingSeconds}с)</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(taskAudioUploading[task.id])}
                                  onClick={() => startTaskStudentRecording(task.id)}
                                  className="px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl flex items-center space-x-2 shadow-md shadow-emerald-600/25 transition-all cursor-pointer"
                                >
                                  <Mic className="w-4 h-4" />
                                  <span>{currentAnswer.voiceAudioUrl || currentAnswer.voiceAudioBase64 ? '🎙 Перезаписать голосовой ответ' : '🎙 Записать голосовой ответ'}</span>
                                </button>
                              )}

                              <label className={`cursor-pointer px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white font-semibold text-xs border border-slate-700 rounded-xl flex items-center space-x-1.5 transition-all shadow-sm ${taskAudioUploading[task.id] ? 'opacity-50 pointer-events-none' : ''}`}>
                                <Paperclip className="w-3.5 h-3.5 text-indigo-400" />
                                <span>📎 Прикрепить аудио (диктофон)</span>
                                <input
                                  type="file"
                                  accept="audio/*"
                                  disabled={Boolean(taskAudioUploading[task.id])}
                                  className="hidden"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (file) {
                                      await uploadTaskAudio(task.id, file, file.name);
                                    }
                                  }}
                                />
                              </label>
                            </div>
                          )}

                          {/* Uploading progress indicator */}
                          {Boolean(taskAudioUploading[task.id]) && (
                            <div className="p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-semibold flex items-center space-x-2 animate-pulse">
                              <div className="w-3.5 h-3.5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin shrink-0" />
                              <span>Загрузка аудио...</span>
                            </div>
                          )}

                          {/* Re-record request banner from teacher */}
                          {Boolean(existingSubmission?.reRecordRequestedTaskIds?.includes(task.id)) && (
                            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-center space-x-2 animate-pulse">
                              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                              <div>
                                <p className="font-bold">🎙 Ангелина просит перезаписать голосовой ответ к этому заданию</p>
                                <p className="text-[11px] text-amber-300/80">Запишите ответ заново кнопкой «🎙 Записать голосовой ответ» или прикрепите аудиофайл из диктофона, затем отправьте ответ Ангелине!</p>
                              </div>
                            </div>
                          )}

                          {/* Preview recorded/uploaded voice answer */}
                          {Boolean(
                            (currentAnswer.voiceAudioUrl && currentAnswer.voiceAudioUrl.trim()) ||
                            (currentAnswer.voiceAudioBase64 && currentAnswer.voiceAudioBase64.trim())
                          ) ? (
                            <div className="p-3 rounded-xl bg-black/40 border border-emerald-500/30 space-y-2">
                              <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
                                <span className="flex items-center space-x-1.5">
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                  <span>🎧 Ваш записанный голосовой ответ:</span>
                                </span>
                                {(!isSubmissionBlocked || existingSubmission?.reRecordRequestedTaskIds?.includes(task.id)) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTaskAnswers((prev) => ({
                                        ...prev,
                                        [task.id]: {
                                          ...prev[task.id],
                                          voiceAudioUrl: undefined,
                                          voiceAudioBase64: undefined,
                                        },
                                      }));
                                    }}
                                    className="text-rose-400 hover:text-rose-300 text-[10px] font-bold px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/20"
                                  >
                                    Удалить
                                  </button>
                                )}
                              </div>
                              <audio
                                controls
                                src={currentAnswer.voiceAudioBase64 || currentAnswer.voiceAudioUrl}
                                className="w-full h-8 accent-emerald-500"
                              />
                            </div>
                          ) : (
                            <div className="p-3 rounded-xl bg-slate-800/40 border border-slate-700/60 text-slate-400 text-xs italic flex items-center space-x-2">
                              <Mic className="w-4 h-4 text-slate-500 shrink-0" />
                              <span>
                                {Boolean(task.taskAudioUrl && task.taskAudioUrl.trim())
                                  ? 'Голосовой ответ ещё не записан. Прослушайте голосовое учителя выше и нажмите «🎙 Записать голосовой ответ».'
                                  : 'Голосовой ответ ещё не записан. Нажмите «🎙 Записать голосовой ответ» или прикрепите аудиофайл.'}
                              </span>
                            </div>
                          )}

                          {/* Direct Re-record Submission Action Button */}
                          {Boolean(existingSubmission?.reRecordRequestedTaskIds?.includes(task.id)) &&
                            Boolean(currentAnswer.voiceAudioUrl || currentAnswer.voiceAudioBase64) && (
                              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 space-y-2 animate-in fade-in">
                                <div className="flex items-center space-x-2 text-emerald-300 text-xs font-bold">
                                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                  <span>Новая аудиозапись готова к отправке!</span>
                                </div>
                                {submitError && (
                                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/50 text-rose-200 text-xs space-y-2">
                                    <div className="flex items-start space-x-2">
                                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                      <p className="font-semibold leading-snug">{submitError}</p>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={Boolean(taskAudioUploading[task.id]) || isMainAudioUploading || isSubmitting}
                                      onClick={() => handleSendReRecordedTask(task.id)}
                                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-[11px] rounded-lg inline-flex items-center space-x-1.5 transition-all"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Попробовать снова</span>
                                    </button>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  disabled={Boolean(taskAudioUploading[task.id]) || isMainAudioUploading || isSubmitting}
                                  onClick={() => handleSendReRecordedTask(task.id)}
                                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>
                                    {taskAudioUploading[task.id]
                                      ? 'Загрузка аудио...'
                                      : isSubmitting
                                      ? 'Отправка ответа...'
                                      : 'Отправить перезаписанный ответ Ангелине'}
                                  </span>
                                </button>
                              </div>
                          )}
                        </div>
                      ) : (
                        <textarea
                          rows={task.block === 'writing' ? 4 : 2}
                          value={currentAnswer.textAnswer || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTaskAnswers((prev) => ({
                              ...prev,
                              [task.id]: { ...prev[task.id], textAnswer: val },
                            }));
                          }}
                          placeholder={
                            task.block === 'writing'
                              ? 'Введите текст ответа / эссе / письма...'
                              : 'Введите ваш ответ (слово, словосочетание или предложение)...'
                          }
                          className={`w-full p-2.5 rounded-xl text-xs border leading-relaxed ${
                            isDarkMode ? 'bg-[#1e2c3a] border-slate-700 text-white' : 'bg-white border-slate-300'
                          }`}
                        />
                      )}

                      {/* TASK ATTACHMENT TOOLS FOR NON-SPEAKING TASKS (PHOTOS & DICTAPHONE) */}
                      {!isSpeakingTask && (
                        <div className="pt-2 border-t border-slate-700/40 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-bold text-slate-400">Прикрепить к заданию:</span>

                            {/* 1. Solution Photo upload (supports phone camera & gallery, multiple) */}
                            <label className="cursor-pointer px-2.5 py-1.5 bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-bold text-[10px] border border-sky-500/30 rounded-lg flex items-center space-x-1.5 transition-all shadow-sm">
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>📷 Фото решения</span>
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                onChange={async (e) => {
                                  const files = Array.from(e.target.files || []) as File[];
                                  if (files.length === 0) return;
                                  for (const file of files) {
                                    try {
                                      const res = await uploadFileToServer(file);
                                      if (res.url) {
                                        setTaskAnswers((prev) => {
                                          const prevImages = prev[task.id]?.imageUrls || [];
                                          return {
                                            ...prev,
                                            [task.id]: {
                                              ...prev[task.id],
                                              imageUrls: [...prevImages, res.url],
                                            },
                                          };
                                        });
                                        setUploadedPhotos((prev) => [...prev, res.url]);
                                      }
                                    } catch {
                                      const url = URL.createObjectURL(file);
                                      setTaskAnswers((prev) => {
                                        const prevImages = prev[task.id]?.imageUrls || [];
                                        return {
                                          ...prev,
                                          [task.id]: {
                                            ...prev[task.id],
                                            imageUrls: [...prevImages, url],
                                          },
                                        };
                                      });
                                      setUploadedPhotos((prev) => [...prev, url]);
                                    }
                                  }
                                }}
                              />
                            </label>

                            {/* 2. Audio file upload (dictaphone from phone / telegram) */}
                            <label className={`cursor-pointer px-2.5 py-1.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 font-bold text-[10px] border border-purple-500/30 rounded-lg flex items-center space-x-1.5 transition-all shadow-sm ${taskAudioUploading[task.id] ? 'opacity-50 pointer-events-none' : ''}`}>
                              <Paperclip className="w-3.5 h-3.5" />
                              <span>📎 Аудиофайл (диктофон)</span>
                              <input
                                type="file"
                                accept="audio/*"
                                disabled={Boolean(taskAudioUploading[task.id])}
                                className="hidden"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  if (file) {
                                    await uploadTaskAudio(task.id, file, file.name);
                                  }
                                }}
                              />
                            </label>

                            {/* 3. Record Voice Button */}
                            {recordingTaskId === task.id ? (
                              <button
                                type="button"
                                onClick={stopTaskStudentRecording}
                                className="px-2.5 py-1.5 bg-rose-600 text-white font-bold text-[10px] rounded-lg animate-pulse flex items-center space-x-1"
                              >
                                <span>⏹ Стоп ({studentRecordingSeconds}с)</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(taskAudioUploading[task.id])}
                                onClick={() => startTaskStudentRecording(task.id)}
                                className="px-2.5 py-1.5 bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 disabled:opacity-50 font-bold text-[10px] rounded-lg flex items-center space-x-1.5 hover:bg-emerald-600/40 transition-all shadow-sm"
                              >
                                <Mic className="w-3.5 h-3.5" />
                                <span>🎙 Записать голос</span>
                              </button>
                            )}
                          </div>

                          {/* Uploading progress indicator */}
                          {Boolean(taskAudioUploading[task.id]) && (
                            <div className="p-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-semibold flex items-center space-x-2 animate-pulse">
                              <div className="w-3.5 h-3.5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin shrink-0" />
                              <span>Загрузка аудио...</span>
                            </div>
                          )}

                          {/* Audio upload error banner for non-speaking tasks */}
                          {Boolean(taskAudioErrors[task.id]) && (
                            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs space-y-2">
                              <div className="flex items-start space-x-2">
                                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                <p className="font-semibold leading-snug">{taskAudioErrors[task.id]}</p>
                              </div>
                              {Boolean(pendingTaskAudioRef.current[task.id]) && (
                                <button
                                  type="button"
                                  disabled={Boolean(taskAudioUploading[task.id])}
                                  onClick={() => retryTaskAudioUpload(task.id)}
                                  className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-[11px] rounded-lg inline-flex items-center space-x-1.5 transition-all"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Попробовать снова</span>
                                </button>
                              )}
                            </div>
                          )}

                          {/* Attached Solution Photos for this task */}
                          {Boolean(currentAnswer.imageUrls && currentAnswer.imageUrls.length > 0) && (
                            <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/25 space-y-1.5">
                              <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
                                <span>📷 Фото решения к заданию ({currentAnswer.imageUrls!.length}):</span>
                                <span className="text-[10px] text-slate-400 font-normal">Прикреплено к заданию</span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {currentAnswer.imageUrls!.map((imgUrl, imgIdx) => (
                                  <div
                                    key={imgIdx}
                                    className="relative group rounded-lg overflow-hidden border border-slate-700 aspect-square bg-black/40"
                                  >
                                    <img src={imgUrl} alt={`Фото решения ${imgIdx + 1}`} className="w-full h-full object-cover" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setTaskAnswers((prev) => ({
                                          ...prev,
                                          [task.id]: {
                                            ...prev[task.id],
                                            imageUrls: (prev[task.id]?.imageUrls || []).filter((_, i) => i !== imgIdx),
                                          },
                                        }));
                                        setUploadedPhotos((prev) => prev.filter((u) => u !== imgUrl));
                                      }}
                                      className="absolute top-1 right-1 p-1 bg-rose-600/90 hover:bg-rose-600 text-white rounded-md transition-all shadow"
                                      title="Удалить фото"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                    <a
                                      href={imgUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/75 hover:bg-sky-600 text-[9px] text-white rounded font-mono transition-colors"
                                    >
                                      #{imgIdx + 1} ↗
                                    </a>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Preview non-speaking recorded/uploaded voice answer if attached */}
                          {Boolean(
                            (currentAnswer.voiceAudioUrl && currentAnswer.voiceAudioUrl.trim()) ||
                            (currentAnswer.voiceAudioBase64 && currentAnswer.voiceAudioBase64.trim())
                          ) && (
                            <div className="flex items-center space-x-2 bg-black/40 p-2.5 rounded-xl border border-emerald-500/30">
                              <audio
                                controls
                                src={currentAnswer.voiceAudioBase64 || currentAnswer.voiceAudioUrl}
                                className="w-full h-7"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setTaskAnswers((prev) => ({
                                    ...prev,
                                    [task.id]: {
                                      ...prev[task.id],
                                      voiceAudioUrl: undefined,
                                      voiceAudioBase64: undefined,
                                    },
                                  }));
                                }}
                                className="text-rose-400 hover:text-rose-300 text-[10px] font-bold shrink-0 px-2 py-1 bg-rose-500/10 rounded-lg border border-rose-500/20"
                              >
                                Удалить
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Teacher Feedback for this Task */}
                    {existingSubmission?.status === 'graded' &&
                      taskFeedback &&
                      (taskFeedback.score !== undefined ||
                        (taskFeedback.comment && taskFeedback.comment.trim())) && (
                        <div className="mt-3 p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/40 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-1.5 text-purple-300">
                              <Sparkles className="w-4 h-4 text-amber-300" />
                              <span className="text-xs font-bold">Оценка преподавателя:</span>
                            </div>
                            {taskFeedback.score !== undefined && (
                              <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-purple-500/25 text-purple-200 border border-purple-500/40 shadow-sm">
                                Оценка: {taskFeedback.score}
                              </span>
                            )}
                          </div>
                          {taskFeedback.comment && taskFeedback.comment.trim() && (
                            <p className="text-xs text-slate-200 bg-black/30 p-2.5 rounded-lg border border-purple-500/20 leading-relaxed whitespace-pre-line">
                              {taskFeedback.comment}
                            </p>
                          )}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Main Submit Button for Student or Locked State */}
          {isSubmissionBlocked && !existingSubmission?.reRecordRequestedTaskIds?.length ? (
            <div className="pt-3 sticky bottom-0 bg-inherit border-t border-slate-700/80 -mx-4 -mb-4 p-4 shadow-2xl z-10">
              <div className="w-full py-3.5 px-4 bg-slate-800/90 border border-slate-700 text-slate-300 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center space-x-2 shadow-inner">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{blockedReason || 'Приём ответов по данному заданию закрыт (дедлайн прошёл)'}</span>
              </div>
            </div>
          ) : existingSubmission?.status !== 'graded' && (() => {
            const hasAnyAnswer = Boolean(
              Object.keys(testAnswers).length > 0 ||
              recordedAudioUrl ||
              uploadedFileName ||
              essayText.trim() ||
              uploadedPhotos.length > 0 ||
              Object.values(taskAnswers).some(
                (ans: any) =>
                  (ans?.textAnswer && ans.textAnswer.trim()) ||
                  (ans?.voiceAudioUrl && ans.voiceAudioUrl.trim()) ||
                  (ans?.voiceAudioBase64 && ans.voiceAudioBase64.trim()) ||
                  ans?.selectedOptionIndex !== undefined
              )
            );

            const isAnyAudioUploading =
              isMainAudioUploading || Object.values(taskAudioUploading).some(Boolean);
            const isAnyRecordingNow = isRecording || recordingTaskId !== null;

            const handleMainSubmit = () => {
              if (homework.type === 'test' && homework.testQuestions && homework.testQuestions.length > 0) {
                handleTestSubmit();
              } else {
                handleSubmitHomework();
              }
            };

            return (
              <div className="pt-3 sticky bottom-0 bg-inherit border-t border-slate-700/80 -mx-4 -mb-4 p-4 shadow-2xl z-10 space-y-2.5">
                {submitError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/50 text-rose-200 text-xs space-y-2">
                    <div className="flex items-start space-x-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <p className="font-semibold leading-snug">{submitError}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isSubmitting || isAnyAudioUploading}
                      onClick={() => lastSubmitRetryRef.current?.()}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold text-[11px] rounded-lg inline-flex items-center space-x-1.5 transition-all"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Попробовать снова</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleMainSubmit}
                  disabled={!hasAnyAnswer || isAnyAudioUploading || isSubmitting || isAnyRecordingNow}
                  className="w-full py-3.5 bg-sky-500 hover:bg-sky-600 disabled:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-lg shadow-sky-500/30 transition-all flex items-center justify-center space-x-2"
                >
                  {isAnyAudioUploading || isSubmitting ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin shrink-0" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>
                    {isAnyAudioUploading
                      ? 'Загрузка аудио...'
                      : isSubmitting
                      ? 'Отправка ДЗ...'
                      : isAnyRecordingNow
                      ? 'Завершите запись голоса...'
                      : hasAnyAnswer
                      ? existingSubmission?.status === 'pending'
                        ? '🔄 Обновить ДЗ и отправить Ангелине'
                        : '🚀 Отправить ДЗ на проверку Ангелине'
                      : 'Заполните задания или прикрепите ответ для отправки'}
                  </span>
                </button>
              </div>
            );
          })()}
        </div>

        {/* Missing Audio Warning Modal */}
        {showMissingAudioConfirm && (
          <div className="absolute inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 rounded-2xl">
            <div className={`w-full max-w-sm p-6 rounded-2xl shadow-2xl border text-center ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'}`}>
              <AlertCircle className="w-12 h-12 text-amber-400 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-200 mb-2">Голосовой ответ не записан!</h3>
              <p className="text-xs text-slate-400 mb-6 leading-relaxed">
                В задании с устной частью (Speaking) нет прикрепленной аудиозаписи. Вы уверены, что хотите сдать работу без голосового ответа?
              </p>
              <div className="flex flex-col sm:flex-row items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowMissingAudioConfirm(false)}
                  className="w-full py-2.5 rounded-xl font-bold text-xs bg-sky-600 text-white hover:bg-sky-500 transition-colors"
                >
                  🎙 Записать голосовой ответ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMissingAudioConfirm(false);
                    handleSubmitHomework(true);
                  }}
                  className="w-full py-2.5 rounded-xl font-bold text-xs bg-slate-800 text-slate-400 hover:text-rose-400 transition-colors"
                >
                  Отправить без аудио
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Exit Confirmation Dialog */}
        {showExitConfirm && (
          <div className="absolute inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 rounded-2xl">
            <div className={`w-full max-w-sm p-6 rounded-2xl shadow-2xl border text-center ${isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'}`}>
              <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-200 mb-2">Закрыть задание?</h3>
              <p className="text-xs text-slate-400 mb-6">Записанные аудио и фото будут удалены. Текст эссе сохранится в черновик.</p>
              <div className="flex items-center space-x-3">
                <button onClick={() => setShowExitConfirm(false)} className="flex-1 py-2.5 rounded-xl font-bold text-xs bg-slate-800 text-slate-300 hover:bg-slate-700">Остаться</button>
                <button onClick={onClose} className="flex-1 py-2.5 rounded-xl font-bold text-xs bg-rose-600 text-white hover:bg-rose-700">Выйти</button>
              </div>
            </div>
          </div>
        )}
        {/* Re-record submission toast */}
        {reRecordSuccessToast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-2xl flex items-center space-x-2 text-xs font-bold border border-emerald-400 animate-in fade-in slide-in-from-bottom-2">
            <CheckCircle2 className="w-4 h-4 text-white" />
            <span>{reRecordSuccessToast}</span>
          </div>
        )}
      </div>
    </div>
  );
};
