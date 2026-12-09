import React, { useState, useRef, useEffect } from 'react';
import { AlertCircle, Paperclip, CheckCircle2, RotateCcw, ExternalLink, Download, RefreshCw } from 'lucide-react';
import { Submission } from '../types';
import { uploadFileToServer } from '../lib/fileUpload';

interface TaskVoiceAudioPlayerProps {
  voiceAudioUrl?: string;
  voiceAudioBase64?: string;
  taskId: string;
  submission: Submission;
  onGradeSubmission: (submissionId: string, updatedData: Partial<Submission>) => void;
  onAutoScoreTask?: (taskId: string, score: number, comment: string) => void;
  isDarkMode?: boolean;
}

export const TaskVoiceAudioPlayer: React.FC<TaskVoiceAudioPlayerProps> = ({
  voiceAudioUrl,
  voiceAudioBase64,
  taskId,
  submission,
  onGradeSubmission,
  onAutoScoreTask,
}) => {
  const [hasError, setHasError] = useState(false);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const effectiveAudioSrc = voiceAudioBase64 || voiceAudioUrl || '';
  const isReRecordRequested = Boolean(submission.reRecordRequestedTaskIds?.includes(taskId));

  useEffect(() => {
    setHasError(false);
  }, [effectiveAudioSrc]);

  useEffect(() => {
    if (effectiveAudioSrc && submission.reRecordRequestedTaskIds?.includes(taskId)) {
      const next = (submission.reRecordRequestedTaskIds || []).filter((id) => id !== taskId);
      onGradeSubmission(submission.id, {
        reRecordRequestedTaskIds: next,
      });
    }
  }, [effectiveAudioSrc, submission.reRecordRequestedTaskIds, taskId, submission.id, onGradeSubmission]);

  const handleAudioError = () => {
    if (effectiveAudioSrc) {
      setHasError(true);
    }
  };

  const handleRetryAudio = () => {
    setHasError(false);
    if (audioRef.current) {
      audioRef.current.load();
    }
  };

  const handleAttachAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingAudio(true);
    try {
      const res = await uploadFileToServer(file);
      if (res.url) {
        const updatedTaskAnswers = {
          ...(submission.taskAnswers || {}),
          [taskId]: {
            ...(submission.taskAnswers?.[taskId] || {}),
            voiceAudioUrl: res.url,
          },
        };

        const filteredReRecords = (submission.reRecordRequestedTaskIds || []).filter(
          (id) => id !== taskId
        );

        onGradeSubmission(submission.id, {
          taskAnswers: updatedTaskAnswers,
          reRecordRequestedTaskIds: filteredReRecords,
        });

        setHasError(false);
      }
    } catch (err) {
      console.error('Failed to attach teacher audio:', err);
    } finally {
      setIsUploadingAudio(false);
    }
  };

  const handleAcceptWithoutReRecord = () => {
    if (onAutoScoreTask) {
      onAutoScoreTask(taskId, 5, 'Голосовой ответ зачтен преподавателем (без перезаписи).');
    }
    const filteredReRecords = (submission.reRecordRequestedTaskIds || []).filter(
      (id) => id !== taskId
    );
    onGradeSubmission(submission.id, {
      reRecordRequestedTaskIds: filteredReRecords,
    });
  };

  const handleToggleRequestReRecord = () => {
    const prev = submission.reRecordRequestedTaskIds || [];
    const next = prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId];
    onGradeSubmission(submission.id, {
      reRecordRequestedTaskIds: next,
    });
  };

  const handleCancelReRecordRequest = () => {
    const prev = submission.reRecordRequestedTaskIds || [];
    const next = prev.filter((id) => id !== taskId);
    onGradeSubmission(submission.id, {
      reRecordRequestedTaskIds: next,
    });
  };

  return (
    <div className="space-y-2 mt-1">
      {effectiveAudioSrc && (
        <div className="space-y-1.5">
          <div className="flex items-center space-x-2 bg-[#031633] p-2 rounded-xl border border-[rgba(254,254,254,0.12)] shadow-sm">
            <audio
              ref={audioRef}
              controls
              src={effectiveAudioSrc}
              onError={handleAudioError}
              className="w-full h-8 accent-[#F3C3CF]"
            />

            <div className="flex items-center space-x-0.5 shrink-0">
              {[1.0, 1.25, 1.5].map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => {
                    setPlaybackSpeed(sp);
                    if (audioRef.current) {
                      audioRef.current.playbackRate = sp;
                    }
                  }}
                  className={`text-[9px] px-1.5 py-0.5 rounded font-medium transition-all ${
                    playbackSpeed === sp
                      ? 'bg-[#F3C3CF] text-[#042045] font-bold'
                      : 'text-[#A9BAD4] hover:text-[#FEFEFE]'
                  }`}
                >
                  {sp}x
                </button>
              ))}
            </div>

            <a
              href={effectiveAudioSrc}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="p-1.5 text-[#A9BAD4] hover:text-[#F3C3CF] rounded-lg hover:bg-white/5 transition-colors shrink-0"
              title="Открыть или скачать аудиофайл напрямую"
            >
              <Download className="w-3.5 h-3.5" />
            </a>

            <label
              className="cursor-pointer p-1.5 text-[#A9BAD4] hover:text-[#F3C3CF] rounded-lg hover:bg-white/5 transition-colors shrink-0"
              title="Заменить аудиозапись"
            >
              <Paperclip className="w-3.5 h-3.5" />
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                disabled={isUploadingAudio}
                onChange={handleAttachAudioFile}
              />
            </label>
          </div>

          <div className="flex items-center justify-between text-[11px] px-1 text-[#A9BAD4]">
            <span className="flex items-center space-x-1 text-[#F3C3CF]">
              <CheckCircle2 className="w-3 h-3" />
              <span>Голосовой ответ прикреплен</span>
            </span>
            <button
              type="button"
              onClick={handleToggleRequestReRecord}
              className="hover:text-[#F3C3CF] transition-colors text-[10px] flex items-center space-x-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Запросить перезапись</span>
            </button>
          </div>

          {hasError && (
            <div className="p-2 rounded-xl bg-[#041B3B] border border-[rgba(243,195,207,0.30)] flex items-center justify-between text-xs text-[#FEFEFE]">
              <span className="text-[11px] text-[#A9BAD4]">Файл доступен через прямое прослушивание</span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleRetryAudio}
                  className="px-2 py-0.5 bg-white/10 hover:bg-white/15 text-[#FEFEFE] rounded font-medium text-[10px] flex items-center space-x-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Обновить плеер</span>
                </button>
                <a
                  href={effectiveAudioSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-0.5 bg-[#173CB3] hover:bg-[#1e48d1] text-[#FEFEFE] rounded font-medium text-[10px] flex items-center space-x-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Слушать напрямую</span>
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {!effectiveAudioSrc && isReRecordRequested && (
        <div className="p-2.5 rounded-xl bg-[#041B3B] border border-[rgba(243,195,207,0.30)] text-[#FEFEFE] text-xs flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <RotateCcw className="w-3.5 h-3.5 text-[#F3C3CF] shrink-0" />
            <span className="font-medium text-[11px] truncate">Запрошена перезапись ответа у ученика</span>
          </div>
          <button
            type="button"
            onClick={handleCancelReRecordRequest}
            className="px-2.5 py-1 bg-white/10 hover:bg-white/15 text-[#FEFEFE] rounded-lg text-[10px] font-medium border border-[rgba(254,254,254,0.15)] shrink-0 flex items-center space-x-1"
          >
            <CheckCircle2 className="w-3 h-3 text-[#F3C3CF]" />
            <span>Снять запрос</span>
          </button>
        </div>
      )}

      {!effectiveAudioSrc && (
        <div className="p-3 rounded-xl bg-[#041B3B] border border-[rgba(254,254,254,0.12)] text-[#FEFEFE] text-xs space-y-2.5">
          <div className="flex items-start space-x-2">
            <AlertCircle className="w-4 h-4 text-[#F3C3CF] shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-[#FEFEFE]">Запись ответа ещё не прикреплена</p>
              <p className="text-[11px] text-[#A9BAD4] mt-0.5 leading-relaxed">
                Можно зачесть задание без перезаписи, прикрепить аудиофайл вручную или запросить перезапись:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[rgba(254,254,254,0.10)]">
            <label className="cursor-pointer px-2.5 py-1.5 bg-[#173CB3] hover:bg-[#1e48d1] text-[#FEFEFE] font-medium text-[11px] rounded-lg flex items-center space-x-1.5 transition-all">
              <Paperclip className="w-3.5 h-3.5" />
              <span>{isUploadingAudio ? 'Загрузка...' : 'Прикрепить аудио'}</span>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                disabled={isUploadingAudio}
                onChange={handleAttachAudioFile}
              />
            </label>

            <button
              type="button"
              onClick={handleAcceptWithoutReRecord}
              className="px-2.5 py-1.5 bg-[#F3C3CF]/12 hover:bg-[#F3C3CF]/20 text-[#F3C3CF] border border-[#F3C3CF]/35 font-medium text-[11px] rounded-lg flex items-center space-x-1.5 transition-all"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#F3C3CF]" />
              <span>Зачесть без перезаписи</span>
            </button>

            <button
              type="button"
              onClick={handleToggleRequestReRecord}
              className={`px-2.5 py-1.5 font-medium text-[11px] rounded-lg flex items-center space-x-1.5 transition-all ${
                isReRecordRequested
                  ? 'bg-[#F3C3CF]/15 text-[#F3C3CF] border border-[#F3C3CF]/40'
                  : 'bg-[#031633] hover:bg-[#0B3063] text-[#A9BAD4] border border-[rgba(254,254,254,0.12)]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#F3C3CF]" />
              <span>{isReRecordRequested ? 'Запрошено (отменить)' : 'Запросить перезапись'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
