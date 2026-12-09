import React, { useState, useRef, useEffect } from 'react';
import { Webinar, MaterialFile, Homework } from '../types';
import {
  X,
  Play,
  Pause,
  Clock,
  Download,
  FileText,
  CheckCircle,
  Sparkles,
  BookOpen,
  ChevronRight,
} from 'lucide-react';

interface WebinarModalProps {
  webinar: Webinar;
  onClose: () => void;
  isDarkMode: boolean;
  onSaveProgress?: (webinarId: string, positionSeconds: number) => void;
  linkedHomework?: Homework;
  onNavigateToHomework?: () => void;
}

function getVideoEmbedInfo(url: string) {
  if (!url) return { isEmbed: false, embedUrl: '', type: 'direct' as const };
  const cleanUrl = url.trim();

  const ytMatch = cleanUrl.match(
    /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/|youtube\.com\/shorts\/)([^"&?\/\s]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    return {
      isEmbed: true,
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0&enablejsapi=1`,
      type: 'youtube' as const,
      ytId: ytMatch[1],
    };
  }

  const rutubeMatch = cleanUrl.match(/rutube\.ru\/(?:video|play\/embed)\/([a-zA-Z0-9]+)/i);
  if (rutubeMatch && rutubeMatch[1]) {
    return {
      isEmbed: true,
      embedUrl: `https://rutube.ru/play/embed/${rutubeMatch[1]}?autoStart=true`,
      type: 'rutube' as const,
    };
  }

  const vkMatch = cleanUrl.match(/vk\.com\/video_ext\.php|vk\.com\/video-?(\d+)_(\d+)|vkvideo\.ru\/video-?(\d+)_(\d+)/i);
  if (vkMatch) {
    if (cleanUrl.includes('video_ext.php')) {
      return { isEmbed: true, embedUrl: cleanUrl, type: 'vk' as const };
    }
    const oid = vkMatch[1] || vkMatch[3];
    const id = vkMatch[2] || vkMatch[4];
    if (oid && id) {
      return {
        isEmbed: true,
        embedUrl: `https://vk.com/video_ext.php?oid=-${oid}&id=${id}&autoplay=1`,
        type: 'vk' as const,
      };
    }
  }

  const vimeoMatch = cleanUrl.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      isEmbed: true,
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`,
      type: 'vimeo' as const,
    };
  }

  return { isEmbed: false, embedUrl: cleanUrl, type: 'direct' as const };
}

const base64ToBlob = (dataURI: string): Blob => {
  const splitIndex = dataURI.indexOf(',');
  const meta = dataURI.slice(0, splitIndex);
  const base64Data = dataURI.slice(splitIndex + 1);
  const mime = meta.split(':')[1].split(';')[0] || 'application/octet-stream';

  const byteCharacters = atob(base64Data);
  const byteArrays = [];

  for (let offset = 0; offset < byteCharacters.length; offset += 512) {
    const slice = byteCharacters.slice(offset, offset + 512);
    const byteNumbers = new Array(slice.length);
    for (let i = 0; i < slice.length; i++) {
      byteNumbers[i] = slice.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    byteArrays.push(byteArray);
  }

  return new Blob(byteArrays, { type: mime });
};

export const WebinarModal: React.FC<WebinarModalProps> = ({
  webinar,
  onClose,
  isDarkMode,
  onSaveProgress,
  linkedHomework,
  onNavigateToHomework,
}) => {
  const [activePart, setActivePart] = useState<1 | 2>(1);
  const currentUrl = activePart === 1 ? webinar.videoUrl : (webinar.videoUrlPart2 || webinar.videoUrl);
  const embedInfo = getVideoEmbedInfo(currentUrl);
  const [iframeUrl, setIframeUrl] = useState<string>(embedInfo.embedUrl);

  useEffect(() => {
    setIframeUrl(getVideoEmbedInfo(currentUrl).embedUrl);
  }, [currentUrl]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [currentTime, setCurrentTime] = useState<number>(webinar.viewedPositionSeconds || 0);
  const [duration, setDuration] = useState<number>(webinar.durationSeconds || 0);
  const [activeTab, setActiveTab] = useState<'timecodes' | 'materials'>(() =>
    webinar.timecodes && webinar.timecodes.length === 0 && webinar.materials && webinar.materials.length > 0
      ? 'materials'
      : 'timecodes'
  );
  const [downloadSuccessMessage, setDownloadSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (videoRef.current && webinar.viewedPositionSeconds) {
      videoRef.current.currentTime = webinar.viewedPositionSeconds;
    }
  }, [webinar]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
    } else {
      videoRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const handleSeekTimecode = (timeInSeconds: number) => {
    if (embedInfo.isEmbed) {
      if (embedInfo.type === 'youtube' && embedInfo.ytId) {
        setIframeUrl(`https://www.youtube.com/embed/${embedInfo.ytId}?autoplay=1&start=${timeInSeconds}&rel=0`);
      }
      setCurrentTime(timeInSeconds);
    } else if (videoRef.current) {
      videoRef.current.currentTime = timeInSeconds;
      setCurrentTime(timeInSeconds);
      if (!isPlaying) {
        videoRef.current.play();
        setIsPlaying(true);
      }
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const cur = videoRef.current.currentTime;
      setCurrentTime(cur);
      if (onSaveProgress) {
        onSaveProgress(webinar.id, Math.floor(cur));
      }
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handleDownload = async (material: MaterialFile) => {
    setDownloadSuccessMessage(`Скачиваем «${material.name}»...`);
    setTimeout(() => setDownloadSuccessMessage(null), 3000);

    try {
      if (material.url.startsWith('data:')) {
        const blob = base64ToBlob(material.url);
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = material.name || 'Материал_урока';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      } else if (material.url.startsWith('blob:') || material.url.startsWith('/uploads/')) {
        const link = document.createElement('a');
        link.href = material.url;
        link.download = material.name || 'Материал_урока';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        window.open(material.url, '_blank', 'noopener,noreferrer');
      }
    } catch (error) {
      console.error('Ошибка при скачивании файла:', error);
    }
  };

  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const cleanDesc = (webinar.description || '').trim();
  const hasDescription = cleanDesc.length > 0 && cleanDesc !== 'Описание не указано';

  return (
    <div className="fixed inset-0 z-50 bg-[#021229]/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="w-full max-w-2xl rounded-2xl shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden flex flex-col max-h-[92vh] border bg-[#082752] text-[#FEFEFE] border-[rgba(254,254,254,0.10)]">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 px-5 border-b bg-[#041B3B] border-[rgba(254,254,254,0.08)]">
          <div className="flex items-center space-x-2">
            <span className="text-xs px-2.5 py-0.5 rounded-full font-medium bg-[rgba(243,195,207,0.14)] text-[#F3C3CF]">
              {webinar.block === 'speaking'
                ? 'Speaking'
                : webinar.block === 'grammar' || webinar.block === 'grammar_vocabulary'
                ? 'Грамматика'
                : webinar.block === 'writing'
                ? 'Письмо'
                : webinar.block === 'listening'
                ? 'Аудирование'
                : 'Урок'}
            </span>
            <span className="text-xs text-[#A9BAD4] font-medium">{webinar.duration}</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[rgba(254,254,254,0.08)] text-[#A9BAD4] hover:text-[#FEFEFE] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {webinar.videoUrlPart2 && (
          <div className="flex bg-[#031633] border-b border-[rgba(254,254,254,0.08)]">
            <button
              onClick={() => setActivePart(1)}
              className={`flex-1 py-2.5 text-xs font-medium transition-all ${
                activePart === 1 ? 'bg-[#F3C3CF] text-[#042045]' : 'text-[#A9BAD4] hover:text-[#FEFEFE]'
              }`}
            >
              Часть 1
            </button>
            <button
              onClick={() => setActivePart(2)}
              className={`flex-1 py-2.5 text-xs font-medium transition-all ${
                activePart === 2 ? 'bg-[#F3C3CF] text-[#042045]' : 'text-[#A9BAD4] hover:text-[#FEFEFE]'
              }`}
            >
              Часть 2
            </button>
          </div>
        )}

        {/* Video Player Area */}
        <div className="relative bg-black aspect-video flex items-center justify-center group overflow-hidden">
          {embedInfo.isEmbed ? (
            <iframe
              src={iframeUrl}
              title={webinar.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                src={currentUrl}
                poster={webinar.thumbnailUrl}
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={() => setIsPlaying(false)}
                className="w-full h-full object-contain"
              />

              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 opacity-0 group-hover:opacity-100 transition-opacity p-3 flex flex-col justify-between">
                <div className="flex justify-between items-center text-xs text-white/90">
                  <span className="font-medium drop-shadow">{webinar.title}</span>
                  <span className="bg-black/60 px-2 py-0.5 rounded font-mono">
                    {formatSeconds(currentTime)} / {formatSeconds(duration)}
                  </span>
                </div>

                <button
                  onClick={togglePlay}
                  className="self-center w-14 h-14 rounded-full bg-[#F3C3CF] text-[#042045] flex items-center justify-center hover:scale-110 transition-transform shadow-lg"
                >
                  {isPlaying ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7 ml-1 fill-[#042045]" />}
                </button>

                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    value={currentTime}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (videoRef.current) {
                        videoRef.current.currentTime = val;
                        setCurrentTime(val);
                      }
                    }}
                    className="w-full h-1 bg-white/30 rounded-lg appearance-none cursor-pointer accent-[#F3C3CF]"
                  />

                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <button onClick={togglePlay} className="text-white hover:text-[#F3C3CF]">
                        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>
                      <span className="text-[11px] text-white/80 font-mono">
                        {formatSeconds(currentTime)}
                      </span>
                    </div>

                    <div className="flex items-center space-x-1 bg-black/60 p-1 rounded-lg">
                      <span className="text-[10px] text-[#A9BAD4] mr-1 hidden sm:inline">Скорость:</span>
                      {[1.0, 1.25, 1.5, 2.0].map((s) => (
                        <button
                          key={s}
                          onClick={() => handleSpeedChange(s)}
                          className={`text-[11px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                            playbackSpeed === s ? 'bg-[#173CB3] text-white' : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Content Details & Tabs */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          <div>
            <h2 className="text-base font-medium leading-snug text-[#FEFEFE]">{webinar.title}</h2>
            {hasDescription && (
              <p className="text-xs mt-1.5 leading-relaxed text-[#A9BAD4]">
                {cleanDesc}
              </p>
            )}
          </div>

          {downloadSuccessMessage && (
            <div className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 p-2.5 rounded-xl text-xs flex items-center space-x-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <span>{downloadSuccessMessage}</span>
            </div>
          )}

          {linkedHomework && onNavigateToHomework && (
            <div className="p-4 rounded-2xl border flex items-center justify-between gap-2 bg-[#031633] border-[rgba(243,195,207,0.28)]">
              <div className="flex items-center space-x-2.5 overflow-hidden">
                <div className="p-2 rounded-xl bg-[rgba(243,195,207,0.14)] text-[#F3C3CF] shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="overflow-hidden">
                  <p className="text-[10px] uppercase tracking-wider font-medium text-[#F3C3CF]">
                    Домашнее задание к уроку
                  </p>
                  <p className="text-xs font-medium truncate text-[#FEFEFE]">{linkedHomework.title}</p>
                </div>
              </div>
              <button
                onClick={onNavigateToHomework}
                className="px-3.5 py-2 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] rounded-xl text-xs font-medium shrink-0 flex items-center space-x-1 transition-all ml-2"
              >
                <span>Перейти к ДЗ</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Tab Navigation (only shown when timecodes or materials exist) */}
          {(webinar.timecodes.length > 0 || webinar.materials.length > 0) && (
            <>
              <div className="flex border-b border-[rgba(254,254,254,0.10)]">
                {webinar.timecodes.length > 0 && (
                  <button
                    onClick={() => setActiveTab('timecodes')}
                    className={`pb-2.5 px-4 font-medium text-xs border-b-2 transition-all flex items-center space-x-1.5 ${
                      activeTab === 'timecodes'
                        ? 'border-[#F3C3CF] text-[#F3C3CF]'
                        : 'border-transparent text-[#A9BAD4] hover:text-[#FEFEFE]'
                    }`}
                  >
                    <Clock className="w-4 h-4" />
                    <span>Таймкоды урока ({webinar.timecodes.length})</span>
                  </button>
                )}

                {webinar.materials.length > 0 && (
                  <button
                    onClick={() => setActiveTab('materials')}
                    className={`pb-2.5 px-4 font-medium text-xs border-b-2 transition-all flex items-center space-x-1.5 ${
                      activeTab === 'materials'
                        ? 'border-[#F3C3CF] text-[#F3C3CF]'
                        : 'border-transparent text-[#A9BAD4] hover:text-[#FEFEFE]'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                    <span>Материалы ({webinar.materials.length})</span>
                  </button>
                )}
              </div>

              {activeTab === 'timecodes' && webinar.timecodes.length > 0 ? (
                <div className="space-y-2">
                  {webinar.timecodes.map((tc, idx) => {
                    const isActive = Math.abs(currentTime - tc.timeInSeconds) < 30;
                    return (
                      <button
                        key={idx}
                        onClick={() => handleSeekTimecode(tc.timeInSeconds)}
                        className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between text-xs ${
                          isActive
                            ? 'bg-[rgba(243,195,207,0.12)] border-[#F3C3CF]/50 text-[#FEFEFE] font-medium'
                            : 'bg-[#031633] border-[rgba(254,254,254,0.10)] hover:border-[rgba(243,195,207,0.35)]'
                        }`}
                      >
                        <span>{tc.label}</span>
                        <Play className="w-3.5 h-3.5 text-[#F3C3CF] shrink-0 ml-2" />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {webinar.materials.map((mat) => (
                    <div
                      key={mat.id}
                      className="p-3 rounded-xl border flex items-center justify-between transition-all bg-[#031633] border-[rgba(254,254,254,0.10)]"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="p-2 rounded-lg bg-[rgba(243,195,207,0.12)] text-[#F3C3CF]">
                          <BookOpen className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="font-medium text-xs">{mat.name}</h4>
                          <p className="text-[10px] text-[#A9BAD4]">{mat.size}</p>
                        </div>
                      </div>

                      <button
                        onClick={() => handleDownload(mat)}
                        className="px-3 py-2 bg-[#F3C3CF] hover:bg-[#eab2c0] text-[#042045] rounded-lg transition-colors flex items-center space-x-1 text-xs font-medium"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Скачать</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
