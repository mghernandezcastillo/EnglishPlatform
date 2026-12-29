import { useEffect, useState } from 'react';
import { Check, Volume2, Eye, EyeOff, MessageSquareHeart, Sparkles, Send } from 'lucide-react';
import { ParentClassRecapRecord, ParentQuestionFeedbackValue, ParentRecapAccent } from '../types';
import { parentRecapService } from '../lib/parentRecapService';
import { playAudio, prepareAudio } from '../lib/audio';
import { useBrand } from '../hooks/useBrand';

interface ParentRecapViewProps {
  recapId: string;
}

const ACCENT_STYLES: Record<ParentRecapAccent, {
  heroBg: string;
  chipBg: string;
  chipText: string;
  badgeBg: string;
  numBg: string;
  ring: string;
}> = {
  indigo: {
    heroBg: 'from-indigo-600 via-violet-600 to-indigo-800',
    chipBg: 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200/80',
    chipText: 'text-indigo-800',
    badgeBg: 'bg-indigo-50 text-indigo-700',
    numBg: 'bg-indigo-600',
    ring: 'focus:ring-indigo-300',
  },
  emerald: {
    heroBg: 'from-emerald-600 via-teal-600 to-emerald-800',
    chipBg: 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200/80',
    chipText: 'text-emerald-800',
    badgeBg: 'bg-emerald-50 text-emerald-700',
    numBg: 'bg-emerald-600',
    ring: 'focus:ring-emerald-300',
  },
  amber: {
    heroBg: 'from-amber-500 via-orange-500 to-amber-700',
    chipBg: 'bg-amber-50 hover:bg-amber-100 border-amber-200/80',
    chipText: 'text-amber-900',
    badgeBg: 'bg-amber-50 text-amber-800',
    numBg: 'bg-amber-500',
    ring: 'focus:ring-amber-300',
  },
  rose: {
    heroBg: 'from-rose-500 via-pink-600 to-rose-800',
    chipBg: 'bg-rose-50 hover:bg-rose-100 border-rose-200/80',
    chipText: 'text-rose-800',
    badgeBg: 'bg-rose-50 text-rose-700',
    numBg: 'bg-rose-600',
    ring: 'focus:ring-rose-300',
  },
  cyan: {
    heroBg: 'from-cyan-600 via-sky-600 to-blue-800',
    chipBg: 'bg-cyan-50 hover:bg-cyan-100 border-cyan-200/80',
    chipText: 'text-cyan-900',
    badgeBg: 'bg-cyan-50 text-cyan-800',
    numBg: 'bg-cyan-600',
    ring: 'focus:ring-cyan-300',
  },
  violet: {
    heroBg: 'from-violet-600 via-fuchsia-600 to-purple-800',
    chipBg: 'bg-violet-50 hover:bg-violet-100 border-violet-200/80',
    chipText: 'text-violet-900',
    badgeBg: 'bg-violet-50 text-violet-800',
    numBg: 'bg-violet-600',
    ring: 'focus:ring-violet-300',
  },
};

function formatSpanishDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('es-CO', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function ParentRecapView({ recapId }: ParentRecapViewProps) {
  const { brand } = useBrand();
  const [recap, setRecap] = useState<ParentClassRecapRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<Record<string, ParentQuestionFeedbackValue>>({});
  const [savingFeedback, setSavingFeedback] = useState<string | null>(null);
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [showCommentBox, setShowCommentBox] = useState(false);
  const [comment, setComment] = useState('');
  const [commentSaved, setCommentSaved] = useState(false);
  const [savingComment, setSavingComment] = useState(false);

  useEffect(() => {
    prepareAudio();
    const isPreview = new URLSearchParams(window.location.search).get('preview') === '1';
    let cancelled = false;

    parentRecapService
      .getRecapById(recapId)
      .then((data) => {
        if (cancelled) return;
        setRecap(data);
        if (data) {
          setFeedback(data.parent_feedback || {});
          setComment(data.parent_comment || '');
          if (data.parent_comment) setShowCommentBox(true);
          if (!isPreview) {
            parentRecapService.markViewed(data.id).catch(() => {});
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [recapId]);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleFeedback = async (questionId: string, value: ParentQuestionFeedbackValue) => {
    if (!recap) return;
    const nextValue = feedback[questionId] === value ? undefined : value;
    const nextFeedback: Record<string, ParentQuestionFeedbackValue> = { ...feedback };
    if (nextValue) {
      nextFeedback[questionId] = nextValue;
    } else {
      delete nextFeedback[questionId];
    }

    setFeedback(nextFeedback);
    setSavingFeedback(questionId);
    const ok = await parentRecapService.submitFeedback(recap.id, nextFeedback, comment || undefined);
    setSavingFeedback(null);
    if (ok) {
      setSavedNoticeId(questionId);
      setTimeout(() => setSavedNoticeId((cur) => (cur === questionId ? null : cur)), 2000);
    }
  };

  const handleSaveComment = async () => {
    if (!recap) return;
    setSavingComment(true);
    const ok = await parentRecapService.submitFeedback(recap.id, feedback, comment.trim());
    setSavingComment(false);
    if (ok) {
      setCommentSaved(true);
      setTimeout(() => setCommentSaved(false), 2500);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 px-3.5 py-6 flex items-start justify-center">
        <div className="w-full max-w-md space-y-3 animate-pulse">
          <div className="h-36 rounded-3xl bg-slate-200" />
          <div className="h-44 rounded-3xl bg-white border border-slate-100" />
          <div className="h-56 rounded-3xl bg-white border border-slate-100" />
        </div>
      </div>
    );
  }

  if (!recap) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-12 flex items-center justify-center">
        <div className="max-w-sm w-full bg-white rounded-3xl border border-slate-200 p-6 text-center shadow-sm">
          <div className="text-4xl mb-2">📭</div>
          <h1 className="text-lg font-black text-slate-900">Tarjeta no encontrada</h1>
          <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">
            Este enlace puede haber expirado o estar incompleto. Pídele al profe que te lo envíe de nuevo.
          </p>
        </div>
      </div>
    );
  }

  const theme = ACCENT_STYLES[recap.accent_theme] || ACCENT_STYLES.indigo;
  const firstName = recap.student_name.split(' ')[0] || recap.student_name;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-white px-3 py-4 sm:py-6 font-sans">
      <div className="max-w-md mx-auto space-y-3">
        {/* 1. COMPACT HERO CARD */}
        <header className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${theme.heroBg} p-4 sm:p-5 text-white shadow-lg`}>
          <div className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-white/15 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 -left-10 w-32 h-32 rounded-full bg-black/10 blur-2xl" />

          <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-bold text-white/85 mb-2.5">
            <span className="inline-flex items-center gap-1.5 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              {brand.name || 'Maven English'}
            </span>
            <span>{formatSpanishDate(recap.created_at)}</span>
          </div>

          <div className="relative z-10 flex items-center gap-3.5">
            <div className="w-13 h-13 shrink-0 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/25 flex items-center justify-center text-3xl shadow-inner">
              {recap.emoji || '✨'}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-white/85">
                Resumen de clase · {recap.student_name}
              </p>
              <h1 className="text-lg sm:text-xl font-black leading-snug tracking-tight mt-0.5">
                {recap.class_title}
              </h1>
            </div>
          </div>

          {recap.tutor_badges && recap.tutor_badges.length > 0 && (
            <div className="relative z-10 flex flex-wrap gap-1.5 mt-3">
              {recap.tutor_badges.map((badge) => (
                <span
                  key={badge}
                  className="inline-flex items-center rounded-full bg-white/20 backdrop-blur-sm border border-white/25 px-2.5 py-0.5 text-[11px] font-bold text-white"
                >
                  {badge}
                </span>
              ))}
            </div>
          )}
        </header>

        {/* 2. WHAT WE SAW + KEY PHRASES */}
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-sm space-y-3">
          <div>
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5 mb-2">
              <span>📌</span> ¿Qué vimos hoy?
            </h2>
            <ul className="space-y-1.5">
              {recap.what_we_saw.map((point, idx) => (
                <li key={idx} className="flex items-start gap-2 text-[13px] text-slate-700 leading-snug">
                  <span className={`mt-0.5 w-4 h-4 rounded-full ${theme.badgeBg} flex items-center justify-center shrink-0`}>
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          {recap.tutor_note?.trim() && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200/80 px-3 py-2 text-[12.5px] text-amber-950 leading-snug">
              <span className="font-black">✏️ Profe: </span>
              <span>{recap.tutor_note}</span>
            </div>
          )}

          {recap.key_phrases && recap.key_phrases.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1">
                <Volume2 className="w-3.5 h-3.5" /> Toca para escuchar
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {recap.key_phrases.map((phrase, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => playAudio(phrase.en, 'en-US')}
                    className={`group rounded-2xl border px-2.5 py-2 text-left transition active:scale-[0.98] cursor-pointer ${theme.chipBg}`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className={`text-[12.5px] font-black leading-tight ${theme.chipText}`}>
                        {phrase.en}
                      </span>
                      <Volume2 className={`w-3.5 h-3.5 shrink-0 mt-0.5 opacity-60 group-hover:opacity-100 ${theme.chipText}`} />
                    </div>
                    <span className="block text-[11px] text-slate-600 mt-0.5 leading-tight">
                      {phrase.es}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 3. PREGÚNTALE EN CASA */}
        <section className="rounded-3xl bg-white border border-slate-200/80 p-4 shadow-sm space-y-2.5">
          <div>
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
              <span>💬</span> Pregúntale a {firstName} en casa
            </h2>
            <p className="text-[11.5px] text-slate-500 mt-0.5">
              No necesitas saber inglés: toca el audio y revela la respuesta.
            </p>
          </div>

          <div className="space-y-2.5">
            {recap.parent_questions.map((q, idx) => {
              const isOpen = Boolean(revealedIds[q.id]);
              const selected = feedback[q.id];

              return (
                <article
                  key={q.id}
                  className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <span className={`w-5 h-5 rounded-full ${theme.numBg} text-white text-[11px] font-black flex items-center justify-center shrink-0 mt-0.5`}>
                      {idx + 1}
                    </span>
                    <p className="text-[13px] font-bold text-slate-800 leading-snug">
                      {q.askEs}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pl-7">
                    {q.promptEn && (
                      <button
                        type="button"
                        onClick={() => playAudio(q.promptEn!, 'en-US')}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-2.5 py-1 text-[11.5px] font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 active:scale-95 transition cursor-pointer shadow-2xs"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
                        <span>“{q.promptEn}”</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleReveal(q.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-slate-900 text-white px-2.5 py-1 text-[11px] font-bold hover:bg-slate-800 active:scale-95 transition cursor-pointer"
                    >
                      {isOpen ? (
                        <>
                          <EyeOff className="w-3 h-3" /> Ocultar
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" /> Ver respuesta
                        </>
                      )}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="ml-7 rounded-xl bg-white border border-emerald-200/90 px-3 py-2 flex items-start justify-between gap-2 shadow-2xs">
                      <div>
                        <p className="text-[12.5px] font-black text-emerald-800 leading-snug">
                          “{q.expectedEn}”
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-tight">
                          {q.expectedEs}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => playAudio(q.expectedEn, 'en-US')}
                        className="shrink-0 w-7 h-7 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center cursor-pointer transition active:scale-95"
                        title="Escuchar respuesta"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Optional Feedback Row */}
                  <div className="flex items-center justify-between gap-1.5 pl-7 pt-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        disabled={savingFeedback === q.id}
                        onClick={() => handleFeedback(q.id, 'great')}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition cursor-pointer active:scale-95 ${
                          selected === 'great'
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-300 hover:text-emerald-700'
                        }`}
                      >
                        <span>✅</span> Lo dijo bien
                      </button>
                      <button
                        type="button"
                        disabled={savingFeedback === q.id}
                        onClick={() => handleFeedback(q.id, 'review')}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition cursor-pointer active:scale-95 ${
                          selected === 'review'
                            ? 'bg-amber-500 border-amber-500 text-white shadow-sm'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-700'
                        }`}
                      >
                        <span>🔁</span> Repasar
                      </button>
                    </div>
                    {savedNoticeId === q.id && (
                      <span className="text-[10.5px] font-bold text-emerald-600 shrink-0">✓ Guardado</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Optional Parent Comment */}
          <div className="pt-1">
            {!showCommentBox ? (
              <button
                type="button"
                onClick={() => setShowCommentBox(true)}
                className="w-full flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-300 py-2 text-[11.5px] font-bold text-slate-500 hover:text-indigo-600 hover:border-indigo-300 transition cursor-pointer"
              >
                <MessageSquareHeart className="w-3.5 h-3.5" />
                ¿Quieres dejarle una nota opcional al profe?
              </button>
            ) : (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                <label className="block text-[11px] font-bold text-slate-600">
                  Nota opcional para el profe:
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Ej: ¡Lo dijo todo feliz y rápido!"
                    className={`flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 ${theme.ring}`}
                    maxLength={220}
                  />
                  <button
                    type="button"
                    disabled={savingComment}
                    onClick={handleSaveComment}
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-bold transition cursor-pointer active:scale-95 disabled:opacity-50"
                  >
                    <Send className="w-3 h-3" />
                    {commentSaved ? '¡Lista!' : 'Enviar'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 4. COMPACT FOOTER */}
        <footer className="text-center py-1.5 text-[11.5px] font-semibold text-slate-400">
          5 minutos en casa multiplican su confianza 🚀
        </footer>
      </div>
    </div>
  );
}
