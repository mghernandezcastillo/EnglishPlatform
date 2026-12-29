import React, { useState } from 'react';
import { Check, Clock, MessageCircle, Sparkles, Play, BookOpen, Copy, Film } from 'lucide-react';
import { ClassSlide, CurriculumClass } from '../types';
import { resolveHomeworkData, buildWhatsAppHomeworkMessage, getActiveStudentName, getActiveStudentId } from '../lib/homeworkResolver';
import { safeEncodeURIComponent } from '../lib/safeUrl';
import { fireClassCompletionConfetti } from '../lib/celebration';
import { missionService } from '../lib/missionService';
import { InterestVideoHomeworkPanel } from './InterestVideoHomeworkPanel';

interface HomeworkSlideCardProps {
  slide: ClassSlide;
  cls?: CurriculumClass;
  teacherNote?: string;
  isLastSlide?: boolean;
  onComplete?: () => void;
  studentName?: string;
  parentReportEnabled?: boolean;
  onOpenParentRecap?: () => void;
}

export function HomeworkSlideCard({ slide, cls, teacherNote, onComplete, studentName, parentReportEnabled, onOpenParentRecap }: HomeworkSlideCardProps) {
  const [copied, setCopied] = useState(false);
  const [copiedClipboard, setCopiedClipboard] = useState(false);
  const [homeworkMode, setHomeworkMode] = useState<'standard' | 'interest-video'>('standard');
  const data = resolveHomeworkData(slide, cls);
  const activeStudent = studentName?.trim() || getActiveStudentName();
  const whatsAppMessage = buildWhatsAppHomeworkMessage(slide, cls, activeStudent);
  const whatsAppUrl = `https://wa.me/?text=${safeEncodeURIComponent(whatsAppMessage)}`;

  const handleCopyToClipboard = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(whatsAppMessage);
      } catch {
        const textArea = document.createElement('textarea');
        textArea.value = whatsAppMessage;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
    }
    setCopiedClipboard(true);
    setTimeout(() => setCopiedClipboard(false), 3000);
  };

  const handleShareWhatsApp = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(whatsAppMessage).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 4000);
  };

  const handleOpenMission = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!cls?.id) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const studentId = getActiveStudentId();
    const linkParam = studentId ? `?studentId=${studentId}&mission=${cls.id}` : `?mission=${cls.id}`;
    window.open(`${origin}/${linkParam}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-3xl border-2 border-indigo-500/50 bg-gradient-to-br from-[#0e1333] via-[#161d4a] to-[#0a0d24] p-3.5 sm:p-4.5 lg:p-5 text-white shadow-2xl select-text">
      {/* Dynamic Background Glows */}
      <div className="pointer-events-none absolute -top-28 -left-28 w-[450px] h-[450px] bg-indigo-600/25 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -right-28 w-[450px] h-[450px] bg-amber-500/20 rounded-full blur-3xl" />

      {/* Header with Mode Switcher */}
      <div className="relative z-10 shrink-0 mb-2 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider shadow-md">
              🎯 Reto de la Clase
            </span>
            <span className="text-xs font-bold text-indigo-300">
              {data.dueDate || 'Próxima Clase'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl lg:text-[2.1rem] font-black text-white mt-1 tracking-tight leading-tight drop-shadow-md">
            {homeworkMode === 'standard'
              ? `📝 ${slide.title?.includes('/') ? slide.title.split('/')[0].trim() : slide.title || 'Homework'}`
              : '🎬 Video Homework por Gustos (10 Palabras)'}
          </h1>
        </div>

        {/* Toggle between Standard Homework and Personalized Interest Video Homework */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-2xl bg-slate-950/80 p-1 border border-indigo-400/40 shadow-inner">
            <button
              type="button"
              onClick={() => setHomeworkMode('standard')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-black transition cursor-pointer ${
                homeworkMode === 'standard'
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md'
                  : 'text-indigo-200/80 hover:text-white'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              <span>Tarea Estándar</span>
            </button>
            <button
              type="button"
              onClick={() => setHomeworkMode('interest-video')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-black transition cursor-pointer ${
                homeworkMode === 'interest-video'
                  ? 'bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 text-slate-950 shadow-md'
                  : 'text-amber-300 hover:text-amber-200'
              }`}
            >
              <Film className="h-4 w-4" />
              <span>Video por Gustos ✨</span>
            </button>
          </div>

          {homeworkMode === 'standard' && (
            <div className="hidden xl:flex items-center gap-2 bg-indigo-900/70 border border-indigo-400/40 px-3 py-1.5 rounded-xl text-xs font-black text-indigo-200 shadow-inner">
              <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>Tiempo estimado: <strong className="text-white">Solo 5 minutos</strong></span>
            </div>
          )}
        </div>
      </div>

      {homeworkMode === 'interest-video' ? (
        <InterestVideoHomeworkPanel cls={cls} studentName={activeStudent} />
      ) : (
        /* Main Grid: Screen-Share Optimized 2-Column Area */
        <div className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] gap-3 sm:gap-4 min-h-0 items-stretch my-1 sm:my-1.5">
          {/* LEFT COLUMN: 3 Clean Notebook Steps (+, −, ?) with Large Legible Font */}
          <div className="rounded-2xl sm:rounded-3xl border border-white/20 bg-white/10 p-3 sm:p-4 backdrop-blur-md flex flex-col justify-between shadow-xl min-h-0">
            <div className="min-h-0 flex flex-col justify-between">
              <div className="flex items-center gap-2.5 mb-2 shrink-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow-md shrink-0">
                  <BookOpen className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                </div>
                <div>
                  <h3 className="font-black text-base sm:text-lg text-white tracking-tight leading-tight">1. En tu Cuaderno (Solo 3 Frases)</h3>
                  <p className="text-xs text-indigo-200 font-medium">Usa las fórmulas y vocabulario de la clase:</p>
                </div>
              </div>

              {/* 3 Step Cards */}
              <div className="flex flex-col gap-1.5 sm:gap-2 min-h-0">
                {data.taskSteps && data.taskSteps.length > 0 ? (
                  data.taskSteps.slice(0, 3).map((step, idx) => {
                    const tagColors = [
                      'bg-emerald-500/25 text-emerald-300 border-emerald-400/50',
                      'bg-rose-500/25 text-rose-300 border-rose-400/50',
                      'bg-amber-500/25 text-amber-300 border-amber-400/50'
                    ];
                    const symbols = ['(+)', '(−)', '(?)'];

                    return (
                      <div
                        key={idx}
                        className="p-2 sm:p-2.5 rounded-xl bg-black/35 border border-white/15 flex flex-col gap-0.5 sm:gap-1 shadow-sm"
                      >
                        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] sm:text-xs font-black shrink-0 ${tagColors[idx % 3]}`}>
                            {symbols[idx % 3]} Paso {step.number || idx + 1}
                          </span>
                          <span className="text-xs sm:text-sm lg:text-[0.95rem] font-bold text-white leading-snug">
                            {step.instruction}
                          </span>
                        </div>
                        {step.example && (
                          <div className="text-[11px] sm:text-xs text-amber-200 font-mono italic pl-2 border-l-2 border-amber-400/60 mt-0.5">
                            💡 Ejemplo: "{step.example}"
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="p-3 rounded-xl bg-black/35 border border-white/15 text-sm font-bold text-white">
                    {data.task}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs sm:text-sm font-bold text-emerald-100 flex items-center gap-2 shrink-0">
              <span className="shrink-0 text-base">📸</span>
              <span>
                <strong className="text-emerald-300">Nota:</strong> Toma una foto de la tarea en tu cuaderno y compártela por <strong className="text-emerald-300">WhatsApp</strong>.
              </span>
            </div>
          </div>

          {/* RIGHT COLUMN: 3D Mascot Digital Mission Hero */}
          <div className="rounded-2xl sm:rounded-3xl border-2 border-amber-400/60 bg-gradient-to-br from-amber-500/20 via-orange-500/20 to-rose-600/20 p-3 sm:p-4 backdrop-blur-md flex flex-col justify-between shadow-xl min-h-0">
            <div className="flex flex-col items-center text-center gap-2 my-auto">
              <div className="relative">
                <img
                  src="/images/mascot/tiger_mentor_wave.jpg"
                  alt="Tigre Maven 3D"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 sm:border-3 border-amber-300 shadow-2xl bg-white"
                />
                <div className="absolute -bottom-1 -right-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-black bg-yellow-400 text-slate-950 shadow-lg border border-white">
                  +150 XP 🏆
                </div>
              </div>

              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-400/30 text-amber-300 border border-amber-300/50 text-[11px] sm:text-xs font-black uppercase tracking-wider">
                  2. Misión Digital
                </span>
                <h3 className="text-base sm:text-lg lg:text-xl font-black text-white mt-1">
                  ¡Juega tu Misión de 5 Minutos! 🚀
                </h3>
                <p className="text-xs text-slate-200 font-medium mt-1 max-w-xs mx-auto line-clamp-2">
                  Practica vocabulario, listening y mantén tu racha de fuego activa con el Tigre Maven.
                </p>
              </div>
            </div>

            {cls?.id && (
              <button
                onClick={handleOpenMission}
                className="w-full py-2.5 sm:py-3 px-4 rounded-xl sm:rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-black text-sm sm:text-base shadow-xl shadow-orange-500/40 flex items-center justify-center gap-2 transform active:scale-95 transition-all cursor-pointer border-2 border-amber-200 mt-2 shrink-0"
              >
                <Play className="w-4 h-4 fill-current text-slate-950" />
                <span>▶️ ABRIR MISIÓN DIGITAL</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="relative z-10 mt-2 pt-2 flex items-center justify-between gap-3 border-t border-white/20 shrink-0 flex-wrap">
        <div className="text-xs font-bold text-slate-300 truncate max-w-xs sm:max-w-md">
          {homeworkMode === 'interest-video'
            ? '🎬 Tarea personalizada por gustos: 10 palabras nuevas + 10 frases + explicar el video en la próxima clase.'
            : teacherNote || '💡 Motiva al estudiante a enviar sus 3 frases y jugar su misión interactiva.'}
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap justify-end">
          {parentReportEnabled && onOpenParentRecap && (
            <button
              type="button"
              onClick={onOpenParentRecap}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-600 hover:from-indigo-400 hover:to-fuchsia-500 px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs sm:text-sm font-black text-white shadow-xl shadow-indigo-500/35 hover:scale-105 active:scale-95 transition-all border border-indigo-300/60 cursor-pointer"
              title="Compartir resumen y preguntas con los padres"
            >
              <span>👨‍👩‍👧</span>
              <span>Reporte Padres</span>
            </button>
          )}
          {onComplete && (
            <button
              type="button"
              onClick={() => {
                fireClassCompletionConfetti();
                if (cls?.id) {
                  try {
                    const profileRaw = localStorage.getItem('active_student_profile');
                    if (profileRaw) {
                      const parsed = JSON.parse(profileRaw);
                      if (parsed.id) {
                        missionService.unlockMission(parsed.id, cls.id).catch(() => {});
                      }
                    }
                  } catch {}
                }
                onComplete();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-green-600 hover:from-emerald-400 hover:to-green-500 px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-black text-white shadow-xl shadow-emerald-500/40 hover:scale-105 active:scale-95 transition-all border border-emerald-300/70 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-yellow-300" />
              <span>¡Completar Clase!</span>
              <Check className="w-4 h-4 stroke-[3]" />
            </button>
          )}

          {homeworkMode === 'standard' && (
            <>
              <button
                type="button"
                onClick={handleCopyToClipboard}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 border border-slate-600 px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-black text-white shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer"
                title="Copiar texto de la tarea al portapapeles"
              >
                {copiedClipboard ? (
                  <>
                    <Check className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 stroke-[3]" />
                    <span className="text-emerald-300">¡Copiado al portapapeles! ✅</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-300" />
                    <span>Copiar al portapapeles</span>
                  </>
                )}
              </button>

              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleShareWhatsApp}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 px-4 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-black text-white shadow-xl shadow-emerald-500/40 hover:scale-105 active:scale-95 transition-all cursor-pointer border border-emerald-300/60 no-underline"
              >
                <MessageCircle className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                <span>{copied ? '¡Copiado & Abriendo! ✅' : 'Compartir por WhatsApp'}</span>
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
