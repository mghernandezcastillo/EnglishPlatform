import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Mic2, Printer, Share, X } from 'lucide-react';
import { useCurriculum } from '../hooks/useCurriculum';
import { getOralQuestionBank } from '../data/oralQuestionBanks';
import { OralQuestion } from '../types';
import { safeEncodeURIComponent } from '../lib/safeUrl';

interface OralQuestionBankViewProps {
  levelId: string;
  studentType?: string;
  levelTitle?: string;
  studentName?: string;
  fallbackQuestions?: OralQuestion[];
  onClose?: () => void;
}

export function OralQuestionBankView({
  levelId,
  studentType,
  levelTitle,
  studentName,
  fallbackQuestions,
  onClose,
}: OralQuestionBankViewProps) {
  const [copied, setCopied] = useState(false);
  const resolvedStudentType = studentType || new URLSearchParams(window.location.search).get('type') || 'adulto';
  const { curriculumLevels, loading } = useCurriculum(resolvedStudentType);
  const level = curriculumLevels.find((item) => item.id === levelId);
  const resolvedTitle = levelTitle || level?.title || levelId;
  const bankQuestions = getOralQuestionBank(levelId, resolvedStudentType);
  const questions = bankQuestions.length > 0 ? bankQuestions : (fallbackQuestions || []);

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const isModal = Boolean(onClose);
  const qText = questions.map((q) => `*${q.topic}*: ${q.question}`).join('\n\n');
  const shareMessage = studentName?.trim()
    ? `¡Hola ${studentName.trim()}! Aquí están las preguntas para practicar tu examen oral de ${resolvedTitle}:\n\n${qText}`
    : `Hola, quiero practicar las preguntas del examen oral de ${resolvedTitle}:\n\n${qText}`;
  const whatsAppUrl = `https://wa.me/?text=${safeEncodeURIComponent(shareMessage)}`;
  const standaloneUrl = `${window.location.origin}/?preguntasOrales=${encodeURIComponent(levelId)}&type=${encodeURIComponent(resolvedStudentType)}`;

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareMessage);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = shareMessage;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  };

  const wrapperClass = isModal
    ? 'fixed inset-0 z-[130] overflow-y-auto bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-950 px-4 py-7 text-white sm:px-8 sm:py-10 print:static print:overflow-visible print:bg-white print:text-slate-950'
    : 'min-h-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-950 px-4 py-7 text-white sm:px-8 sm:py-10 print:bg-white print:text-slate-950';

  if (loading && !levelTitle && questions.length === 0) {
    return (
      <main
        role={isModal ? 'dialog' : undefined}
        aria-modal={isModal || undefined}
        className={`${isModal ? 'fixed inset-0 z-[130]' : 'min-h-screen'} flex items-center justify-center bg-slate-950 p-6 text-white`}
      >
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-cyan-400 border-t-transparent" />
          <p className="text-lg font-bold text-slate-200">Cargando banco de preguntas...</p>
        </div>
      </main>
    );
  }

  if (!loading && questions.length === 0) {
    return (
      <main
        role={isModal ? 'dialog' : undefined}
        aria-modal={isModal || undefined}
        className={`${isModal ? 'fixed inset-0 z-[130]' : 'min-h-screen'} flex items-center justify-center bg-slate-950 p-6 text-white`}
      >
        <div className="max-w-lg rounded-3xl bg-white/10 p-8 text-center ring-1 ring-white/15">
          <h1 className="text-3xl font-black">Banco de preguntas no encontrado</h1>
          <p className="mt-3 font-semibold text-slate-300">Revisa el nivel o el tipo de estudiante del enlace.</p>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-6 font-black text-slate-900 transition hover:bg-slate-100"
            >
              <X className="h-5 w-5" /> Cerrar
            </button>
          )}
        </div>
      </main>
    );
  }

  return (
    <main
      role={isModal ? 'dialog' : undefined}
      aria-modal={isModal || undefined}
      aria-label={`Banco de preguntas oral de ${resolvedTitle}`}
      className={wrapperClass}
    >
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 rounded-[2rem] border border-white/15 bg-white/10 p-6 shadow-2xl backdrop-blur-xl sm:p-9 print:border-slate-300 print:bg-white print:shadow-none">
          <div className="flex flex-col gap-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-2 rounded-full bg-cyan-300/15 px-4 py-2 text-sm font-black uppercase tracking-wider text-cyan-200 ring-1 ring-cyan-200/25 print:text-cyan-800">
                  <Mic2 className="h-5 w-5" /> Banco oral del tutor
                </span>
                <h1 className="mt-4 text-3xl font-black leading-tight sm:text-5xl">{resolvedTitle}</h1>
                <p className="mt-3 max-w-3xl text-lg font-semibold text-blue-100 print:text-slate-600">
                  Elige las preguntas más adecuadas para el estudiante. No es necesario usarlas todas ni mostrarlas simultáneamente durante el examen.
                </p>
              </div>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/25 transition hover:bg-white/25 print:hidden sm:h-14 sm:w-auto sm:gap-2 sm:px-5 sm:font-black"
                  aria-label="Cerrar banco de preguntas"
                >
                  <X className="h-6 w-6" />
                  <span className="hidden sm:inline">Cerrar</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 print:hidden">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 font-black text-white shadow-lg transition hover:bg-white/20"
              >
                {copied ? <Check className="h-5 w-5 text-emerald-300" /> : <Copy className="h-5 w-5" />}
                {copied ? '¡Copiado!' : 'Copiar preguntas'}
              </button>
              <a
                href={whatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleCopy}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 font-black text-white shadow-lg transition hover:bg-emerald-400 no-underline"
              >
                <Share className="h-5 w-5" /> WhatsApp
              </a>
              {isModal && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-cyan-300/40 bg-cyan-400/15 px-5 font-black text-cyan-100 shadow-lg transition hover:bg-cyan-400/25 no-underline"
                >
                  <ExternalLink className="h-5 w-5" /> Pestaña nueva
                </a>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-white px-5 font-black text-indigo-900 shadow-xl transition hover:-translate-y-0.5"
              >
                <Printer className="h-5 w-5" /> Imprimir / guardar PDF
              </button>
            </div>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-2 print:grid-cols-1">
          {questions.map((question, index) => (
            <article
              key={`${question.topic}-${index}`}
              className="flex min-h-52 flex-col rounded-[2rem] border border-white/15 bg-white p-6 text-slate-950 shadow-xl sm:p-8 print:min-h-0 print:border-slate-300 print:shadow-none"
            >
              <div className="flex items-start justify-between gap-4">
                <span className="rounded-full bg-indigo-100 px-4 py-2 text-xs font-black uppercase tracking-[0.16em] text-indigo-700">
                  {question.topic}
                </span>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 text-lg font-black text-white">
                  {index + 1}
                </span>
              </div>
              <p className="mt-6 text-2xl font-black leading-snug sm:text-3xl">{question.question}</p>
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}
