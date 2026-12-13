import React, { useState, useEffect, useRef } from 'react';
import {
  Timer,
  Mic,
  Square,
  Play,
  RotateCcw,
  Send,
  CheckCircle2,
  Clock,
  AlertCircle,
  UploadCloud,
  Trash2,
} from 'lucide-react';
import { getAudioContext } from '../lib/audio';
import { formatSeconds } from '../lib/dateUtils';

interface SpeakingSimulatorProps {
  isDarkMode: boolean;
  onFinishSimulatedSpeaking: (audioUrl: string) => void;
  onTrainingCompleted?: () => void;
}

export const SpeakingSimulator: React.FC<SpeakingSimulatorProps> = ({
  isDarkMode,
  onFinishSimulatedSpeaking,
  onTrainingCompleted,
}) => {
  const [selectedTaskIndex, setSelectedTaskIndex] = useState(0);
  const [stage, setStage] = useState<'intro' | 'prep' | 'transition' | 'recording' | 'finished'>('intro');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [micStatus, setMicStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [audioProgress, setAudioProgress] = useState(0);

  const [volumeLevels, setVolumeLevels] = useState<number[]>(new Array(11).fill(10));
  const audioContextRef = useRef<AudioContext | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  const stopAudioAnalyser = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    setVolumeLevels(new Array(11).fill(10));
  };

  const tasks = [
    {
      id: 'task-3',
      number: 'Задание 3 (Интервью ФИПИ)',
      title: 'Answer 5 questions about learning foreign languages',
      prepTime: 40,
      answerTime: 90,
      imageUrl: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=800&q=80',
      questions: [
        '1. What language courses or apps do you use to prepare for exams?',
        '2. Why is speaking practice the most challenging part for students?',
        '3. How often do you listen to English audio or watch videos?',
        '4. What advice would you give to someone starting to learn English?',
        '5. What career opportunities open up with C1 level English?',
      ],
    },
    {
      id: 'task-4',
      number: 'Задание 4 (Сравнение фото и Монолог)',
      title: 'Compare 2 pictures & express your opinion on working remotely vs in office',
      prepTime: 90,
      answerTime: 180,
      imageUrl: 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=800&q=80',
      questions: [
        '1. Give a brief description of the photos and highlight differences',
        '2. Mention advantages and disadvantages of both working formats',
        '3. Express your opinion on which format you would prefer and why',
      ],
    },
  ];

  const currentTask = tasks[selectedTaskIndex];

  const [countdown, setCountdown] = useState(currentTask.prepTime);
  const timerRef = useRef<any>(null);

  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isPlayingRecorded, setIsPlayingRecorded] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const playBeep = () => {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      gainNode.gain.value = 0.05;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, ctx.currentTime);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.3);
    } catch (e) {}
  };

  const checkMicrophone = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicStatus('success');
      setAudioError(null);
    } catch (err) {
      setMicStatus('error');
      setAudioError('Микрофон недоступен. Потребуется ручная загрузка аудиофайла.');
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      stopAudioAnalyser();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stream?.getTracks().forEach((track) => track.stop());
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startPrep = () => {
    playBeep();
    setAudioError(null);
    setStage('prep');
    setCountdown(currentTask.prepTime);
  };

  useEffect(() => {
    if (stage === 'prep') {
      timerRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            playBeep();
            setStage('transition');
            setCountdown(3);
            return 3;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (stage === 'transition') {
      timerRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            playBeep();
            startRecordingStage();
            return 0;
          }
          playBeep();
          return prev - 1;
        });
      }, 1000);
    } else if (stage === 'recording') {
      timerRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current);
            playBeep();
            finishRecording();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [stage]);

  const startRecordingStage = async () => {
    setStage('recording');
    setCountdown(currentTask.answerTime);
    setAudioError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      try {
        const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
        audioContextRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        analyser.fftSize = 32;

        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        const updateLiveVolume = () => {
          analyser.getByteFrequencyData(dataArray);
          const newLevels = Array.from({ length: 11 }, (_, i) => {
            const dataIdx = Math.min(Math.floor((i * bufferLength) / 11), bufferLength - 1);
            const val = dataArray[dataIdx] || 0;
            return Math.max(10, Math.min(100, Math.round(10 + (val / 255) * 90)));
          });
          setVolumeLevels(newLevels);
          animationFrameRef.current = requestAnimationFrame(updateLiveVolume);
        };
        animationFrameRef.current = requestAnimationFrame(updateLiveVolume);
      } catch (err) {
        console.warn('AudioContext not supported or restricted', err);
      }

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        stopAudioAnalyser();
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/mp3' });
        const audioUrl = URL.createObjectURL(audioBlob);
        setRecordedAudioUrl(audioUrl);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
    } catch (err) {
      console.error('Microphone access error in SpeakingSimulator', err);
      setAudioError('Доступ к микрофону запрещен или не поддерживается. Запиши аудио на телефон и загрузи файл.');
    }
  };

  const finishRecording = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    stopAudioAnalyser();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (onTrainingCompleted) {
      onTrainingCompleted();
    }
    setStage('finished');
  };

  const resetSimulator = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    stopAudioAnalyser();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stream?.getTracks().forEach((track) => track.stop());
      mediaRecorderRef.current.stop();
    }
    setStage('intro');
    setRecordedAudioUrl(null);
    setAudioError(null);
    setIsPlayingRecorded(false);
    setAudioProgress(0);
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div>
        <h2 className="font-display text-base sm:text-lg tracking-tight text-[#FEFEFE]">Тренажёр устной части (ФИПИ)</h2>
        <p className="text-xs mt-1 text-[#A9BAD4]">
          Точная симуляция экзамена: подготовка ➔ обратный отсчёт ➔ автоматическая запись ответа
        </p>
      </div>

      {/* Task Selector Tabs */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        {tasks.map((task, idx) => (
          <button
            key={task.id}
            onClick={() => {
              setSelectedTaskIndex(idx);
              resetSimulator();
            }}
            className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-medium transition-all border ${
              selectedTaskIndex === idx
                ? 'bg-[#F3C3CF] text-[#042045] border-[#F3C3CF]'
                : 'bg-[rgba(254,254,254,0.05)] border-[rgba(254,254,254,0.10)] text-[#A9BAD4] hover:text-[#FEFEFE] hover:bg-[rgba(254,254,254,0.09)]'
            }`}
          >
            {task.number}
          </button>
        ))}
      </div>

      {/* Simulator Main Card */}
      <div className="p-6 rounded-2xl border space-y-5 bg-[#082752] border-[rgba(254,254,254,0.10)] shadow-[0_12px_32px_rgba(0,0,0,0.30)] text-[#FEFEFE]">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#F3C3CF] bg-[rgba(243,195,207,0.12)] px-2.5 py-0.5 rounded-full">
              {currentTask.number}
            </span>
            <div className="flex items-center space-x-3 text-xs text-[#A9BAD4]">
              <span className="flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5 text-[#F3C3CF]" />
                <span>Подготовка: {currentTask.prepTime}с</span>
              </span>
              <span className="flex items-center space-x-1">
                <Mic className="w-3.5 h-3.5 text-emerald-400" />
                <span>Ответ: {currentTask.answerTime}с</span>
              </span>
            </div>
          </div>

          <h3 className="font-medium text-sm sm:text-base leading-snug">{currentTask.title}</h3>
        </div>

        {stage !== 'intro' && (
          <div className="max-h-[40vh] overflow-y-auto no-scrollbar pb-2 space-y-3">
            <div className="rounded-xl overflow-hidden aspect-video max-h-48 bg-[#031633] relative">
              <img src={currentTask.imageUrl} alt="Exam Task" className="w-full h-full object-cover" />
            </div>

            <div className="p-4 rounded-xl bg-[#031633] border border-[rgba(254,254,254,0.10)] space-y-1.5 text-xs text-[#FEFEFE]">
              <span className="font-medium text-[#F3C3CF] block mb-1">Вопросы:</span>
              {currentTask.questions.map((q, i) => (
                <p key={i} className="leading-relaxed">
                  {q}
                </p>
              ))}
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="sticky bottom-0 bg-inherit border-t border-[rgba(254,254,254,0.10)] pt-4 mt-2">
          {stage === 'intro' && (
            <div className="pt-2 text-center space-y-3">
              <div className="flex items-center justify-center space-x-2 pb-1">
                {micStatus === 'idle' && (
                  <button
                    type="button"
                    onClick={checkMicrophone}
                    className="text-xs font-medium px-3.5 py-2 rounded-xl bg-[#031633] hover:bg-[#0B3063] text-[#FEFEFE] border border-[rgba(254,254,254,0.12)] transition-colors flex items-center space-x-1.5"
                  >
                    <Mic className="w-3.5 h-3.5 text-[#F3C3CF]" />
                    <span>Проверить микрофон</span>
                  </button>
                )}
                {micStatus === 'success' && (
                  <div className="text-xs font-medium px-3.5 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center space-x-1.5 border border-emerald-500/30">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Микрофон работает отлично</span>
                  </div>
                )}
                {micStatus === 'error' && (
                  <div className="text-xs font-medium px-3.5 py-2 rounded-xl bg-rose-500/20 text-rose-300 flex items-center space-x-1.5 border border-rose-500/30">
                    <AlertCircle className="w-4 h-4 text-rose-400" />
                    <span>Микрофон недоступен</span>
                  </div>
                )}
              </div>

              <p className="text-xs text-[#A9BAD4]">
                У тебя будет <span className="text-[#F3C3CF] font-medium">{currentTask.prepTime} секунд</span> на подготовку, после чего запись включится автоматически.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  onClick={startPrep}
                  className="px-5 py-3 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs rounded-xl shadow-lg transition-all flex items-center justify-center space-x-2"
                >
                  <Timer className="w-4 h-4" />
                  <span>Запустить симулятор экзамена</span>
                </button>

                <label className="cursor-pointer px-4 py-3 bg-[rgba(254,254,254,0.06)] hover:bg-[rgba(254,254,254,0.12)] text-[#FEFEFE] border border-[rgba(254,254,254,0.12)] font-medium text-xs rounded-xl inline-flex items-center space-x-2 transition-all">
                  <UploadCloud className="w-4 h-4 text-[#F3C3CF]" />
                  <span>Загрузить файл</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setRecordedAudioUrl(URL.createObjectURL(file));
                        setStage('finished');
                      }
                    }}
                  />
                </label>
              </div>

              {audioError && <p className="text-rose-400 text-[11px] mt-1 font-medium">{audioError}</p>}
            </div>
          )}

          {stage === 'prep' && (
            <div className="p-6 rounded-2xl bg-[#031633] border border-[#F3C3CF]/35 text-center space-y-3">
              <span className="text-xs font-semibold text-[#F3C3CF] tracking-normal">
                Подготовка к ответу
              </span>
              <div className="font-bold text-3xl sm:text-4xl text-[#FEFEFE] tabular-nums">
                {formatSeconds(countdown)}
              </div>
              <p className="text-xs text-[#A9BAD4]">
                Прочитай вопросы, продумай вступительные и связующие фразы.
              </p>
              <button
                onClick={() => {
                  if (timerRef.current) clearInterval(timerRef.current);
                  playBeep();
                  setStage('transition');
                  setCountdown(3);
                }}
                className="text-xs font-medium text-[#F3C3CF] hover:underline"
              >
                Пропустить таймер подготовки →
              </button>
            </div>
          )}

          {stage === 'transition' && (
            <div className="p-6 rounded-2xl bg-[#031633] border border-[#F3C3CF]/40 text-center space-y-3">
              <span className="text-xs font-semibold text-[#F3C3CF] tracking-normal">
                Приготовься к записи
              </span>
              <div className="font-bold text-4xl sm:text-5xl text-[#F3C3CF] my-2 tabular-nums">
                {countdown}
              </div>
              <p className="text-xs text-[#A9BAD4]">Запись начнётся через секунду...</p>
            </div>
          )}

          {stage === 'recording' && (
            <div className="p-6 rounded-2xl bg-rose-500/10 border border-rose-500/40 text-center space-y-3">
              <div className="flex items-center justify-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                <span className="text-xs font-semibold text-rose-300 tracking-normal">
                  Идёт запись ответа
                </span>
              </div>

              <div className="font-bold text-3xl sm:text-4xl text-rose-400 tabular-nums">
                {formatSeconds(countdown)}
              </div>

              <div className="flex items-center justify-center space-x-1.5 py-2 h-14">
                {volumeLevels.map((h, idx) => (
                  <span
                    key={idx}
                    className="w-1.5 bg-[#F3C3CF] rounded-full transition-all duration-75"
                    style={{ height: `${Math.max(6, Math.round(h * 0.45))}px` }}
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  onClick={finishRecording}
                  className="px-4 py-2 bg-[#031633] text-[#FEFEFE] font-medium text-xs rounded-xl hover:bg-[#0B3063] border border-[rgba(254,254,254,0.12)] transition-colors inline-flex items-center space-x-2"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Завершить раньше</span>
                </button>

                <label className="cursor-pointer px-4 py-2 bg-[rgba(254,254,254,0.06)] hover:bg-[rgba(254,254,254,0.12)] text-[#FEFEFE] border border-[rgba(254,254,254,0.12)] font-medium text-xs rounded-xl inline-flex items-center space-x-2 transition-all">
                  <UploadCloud className="w-3.5 h-3.5 text-[#F3C3CF]" />
                  <span>Загрузить аудиофайл</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setRecordedAudioUrl(URL.createObjectURL(file));
                        finishRecording();
                      }
                    }}
                  />
                </label>
              </div>

              {audioError && <p className="text-rose-400 text-[11px] mt-2 font-medium">{audioError}</p>}
            </div>
          )}

          {stage === 'finished' && (
            <div className="p-5 rounded-2xl bg-[#031633] border border-[rgba(254,254,254,0.10)] text-center space-y-3">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>

              <h4 className="font-medium text-sm text-emerald-300">Запись успешно сформирована</h4>

              {Boolean(recordedAudioUrl) && (
                <div className="flex items-center space-x-3 bg-[#082752] p-3 rounded-xl max-w-sm mx-auto border border-[rgba(254,254,254,0.10)]">
                  <button
                    onClick={() => {
                      if (audioPlayerRef.current) {
                        if (isPlayingRecorded) {
                          audioPlayerRef.current.pause();
                        } else {
                          audioPlayerRef.current.play();
                        }
                        setIsPlayingRecorded(!isPlayingRecorded);
                      }
                    }}
                    className="w-9 h-9 rounded-full bg-[#F3C3CF] text-[#042045] flex items-center justify-center shrink-0 hover:bg-[#eab2c0] transition-colors"
                  >
                    {isPlayingRecorded ? <Square className="w-4 h-4 fill-[#042045]" /> : <Play className="w-4 h-4 ml-0.5 fill-[#042045]" />}
                  </button>

                  <div className="flex-1 space-y-1 text-left">
                    <div className="w-full h-2 bg-[#031633] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#F3C3CF] transition-all duration-100"
                        style={{ width: `${audioProgress}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-[#A9BAD4] block">
                      {isPlayingRecorded ? 'Воспроизведение...' : 'Прослушать ответ'}
                    </span>
                  </div>

                  <audio
                    ref={audioPlayerRef}
                    src={recordedAudioUrl || undefined}
                    onTimeUpdate={(e) => {
                      const dur = e.currentTarget.duration;
                      if (dur) {
                        setAudioProgress((e.currentTarget.currentTime / dur) * 100);
                      }
                    }}
                    onEnded={() => {
                      setIsPlayingRecorded(false);
                      setAudioProgress(0);
                    }}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  onClick={() => setShowDeleteConfirm(true)}
                  className="px-4 py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 font-medium text-xs rounded-xl transition-colors border border-rose-500/30 flex items-center space-x-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Удалить ответ</span>
                </button>
                <button
                  onClick={resetSimulator}
                  className="px-4 py-2 bg-[#082752] hover:bg-[#0B3063] text-[#FEFEFE] border border-[rgba(254,254,254,0.12)] font-medium text-xs rounded-xl transition-colors flex items-center space-x-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Попробовать снова</span>
                </button>
                <button
                  onClick={() => {
                    if (recordedAudioUrl) {
                      onFinishSimulatedSpeaking(recordedAudioUrl);
                    }
                  }}
                  className="px-4 py-2 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] font-medium text-xs rounded-xl shadow-md transition-colors flex items-center space-x-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Отправить Ангелине</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirm Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 bg-[#021229]/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm p-6 rounded-3xl shadow-[0_12px_32px_rgba(0,0,0,0.45)] border text-center bg-[#082752] border-[rgba(254,254,254,0.10)] text-[#FEFEFE]">
            <AlertCircle className="w-12 h-12 text-rose-400 mx-auto mb-3" />
            <h3 className="text-base font-medium mb-2">Удалить эту запись?</h3>
            <p className="text-xs text-[#A9BAD4] mb-6">Это действие нельзя отменить. Запись будет удалена навсегда.</p>
            <div className="flex items-center space-x-3">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-3 rounded-xl font-medium text-xs bg-[#031633] text-[#A9BAD4] hover:bg-[#0B3063] hover:text-[#FEFEFE] transition-colors"
              >
                Отмена
              </button>
              <button
                onClick={() => {
                  setShowDeleteConfirm(false);
                  resetSimulator();
                }}
                className="flex-1 py-3 rounded-xl font-medium text-xs bg-rose-600 text-white hover:bg-rose-700 transition-colors"
              >
                Да, удалить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
