import { useEffect, useState } from 'react';
import {
  X,
  MessageCircle,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  Pencil,
  Save,
  Sparkles,
  FileText,
} from 'lucide-react';
import {
  ParentClassRecapRecord,
  ParentRecapAccent,
  ParentRecapPhrase,
  ParentRecapQuestion,
} from '../types';
import { loadParentRecapTemplate } from '../data/parentRecaps';
import {
  buildParentLinkMessage,
  buildParentPlainTextMessage,
  buildParentWhatsAppUrl,
  parentRecapService,
} from '../lib/parentRecapService';
import { dbAdmin } from '../lib/db';

interface ParentRecapModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: {
    id: string;
    name: string;
    type?: string;
    parent_name?: string;
    parent_whatsapp?: string;
  };
  cls: {
    id: string;
    title: string;
    levelLabel?: string;
  };
  onStudentParentUpdated?: (updates: { parent_name?: string; parent_whatsapp?: string }) => void;
  onRecapCreated?: (recap: ParentClassRecapRecord) => void;
}

const TUTOR_BADGE_OPTIONS = [
  '🌟 Excelente participación',
  '🗣️ Buena pronunciación',
  '🚀 Dominó el tema',
  '💪 Repasar en casa',
];

const cleanClassTitle = (title: string): string => {
  const parts = title.split('/').map((s) => s.trim()).filter(Boolean);
  const picked = parts.length > 1 ? parts[1] : parts[0] || title;
  return picked.replace(/^(Class|Clase)\s+\d+:\s*/i, '').trim();
};

const copyTextSafe = async (text: string): Promise<void> => {
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // fallback below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
};

export function ParentRecapModal({
  isOpen,
  onClose,
  student,
  cls,
  onStudentParentUpdated,
  onRecapCreated,
}: ParentRecapModalProps) {
  const [loading, setLoading] = useState(true);
  const [hasTemplate, setHasTemplate] = useState(false);

  const [emoji, setEmoji] = useState('✨');
  const [accent, setAccent] = useState<ParentRecapAccent>('indigo');
  const [topicTitleEs, setTopicTitleEs] = useState('');
  const [whatWeSaw, setWhatWeSaw] = useState<string[]>(['', '', '']);
  const [keyPhrases, setKeyPhrases] = useState<ParentRecapPhrase[]>([]);
  const [questions, setQuestions] = useState<ParentRecapQuestion[]>([]);

  const [selectedBadges, setSelectedBadges] = useState<string[]>(['🌟 Excelente participación']);
  const [tutorNote, setTutorNote] = useState('');
  const [showEditor, setShowEditor] = useState(false);

  const [parentName, setParentName] = useState(student.parent_name || '');
  const [parentWhatsapp, setParentWhatsapp] = useState(student.parent_whatsapp || '');
  const [editingPhone, setEditingPhone] = useState(!student.parent_whatsapp?.trim());
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneSaved, setPhoneSaved] = useState(false);

  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdRecapUrl, setCreatedRecapUrl] = useState('');
  const [copiedMode, setCopiedMode] = useState<'none' | 'text' | 'link'>('none');

  useEffect(() => {
    if (!isOpen) return;
    setParentName(student.parent_name || '');
    setParentWhatsapp(student.parent_whatsapp || '');
    setEditingPhone(!student.parent_whatsapp?.trim());
    setErrorMsg('');
    setCreatedRecapUrl('');
    setCopiedMode('none');
    setPhoneSaved(false);
    setTutorNote('');
    setSelectedBadges(['🌟 Excelente participación']);
    setLoading(true);

    let cancelled = false;
    loadParentRecapTemplate(cls.id, student.type)
      .then((tpl) => {
        if (cancelled) return;
        if (tpl) {
          setHasTemplate(true);
          setEmoji(tpl.emoji);
          setAccent(tpl.accent);
          setTopicTitleEs(tpl.topicTitleEs);
          setWhatWeSaw([...tpl.whatWeSaw]);
          setKeyPhrases(tpl.keyPhrases.map((p) => ({ ...p })));
          setQuestions(tpl.questions.map((q) => ({ ...q })));
          setShowEditor(false);
        } else {
          setHasTemplate(false);
          setEmoji('✨');
          setAccent('indigo');
          setTopicTitleEs(cleanClassTitle(cls.title));
          setWhatWeSaw(['', '', '']);
          setKeyPhrases([
            { en: '', es: '' },
            { en: '', es: '' },
          ]);
          setQuestions([
            { id: 'q1', askEs: '', promptEn: '', expectedEn: '', expectedEs: '' },
            { id: 'q2', askEs: '', promptEn: '', expectedEn: '', expectedEs: '' },
          ]);
          setShowEditor(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, cls.id, cls.title, student.type, student.parent_name, student.parent_whatsapp]);

  if (!isOpen) return null;

  const toggleBadge = (badge: string) => {
    setSelectedBadges((prev) =>
      prev.includes(badge) ? prev.filter((b) => b !== badge) : [...prev, badge]
    );
  };

  const persistGuardianIfNeeded = async () => {
    const cleanName = parentName.trim();
    const cleanPhone = parentWhatsapp.trim();
    if (
      cleanName === (student.parent_name || '').trim() &&
      cleanPhone === (student.parent_whatsapp || '').trim()
    ) {
      return true;
    }
    setSavingPhone(true);
    const ok = await dbAdmin.updateStudent(student.id, {
      parent_name: cleanName,
      parent_whatsapp: cleanPhone,
    });
    setSavingPhone(false);
    if (ok) {
      onStudentParentUpdated?.({ parent_name: cleanName, parent_whatsapp: cleanPhone });
      setPhoneSaved(true);
      setEditingPhone(false);
      setTimeout(() => setPhoneSaved(false), 2500);
    }
    return ok;
  };

  const sanitizedData = () => ({
    what_we_saw: whatWeSaw.map((w) => w.trim()).filter(Boolean),
    key_phrases: keyPhrases.filter((p) => p.en.trim()),
    parent_questions: questions
      .filter((q) => q.askEs.trim())
      .map((q, i) => ({
        ...q,
        id: q.id || `q${i + 1}`,
        askEs: q.askEs.trim(),
        promptEn: q.promptEn?.trim() || undefined,
        expectedEn: q.expectedEn.trim(),
        expectedEs: q.expectedEs.trim(),
      })),
  });

  const handleSendInteractiveCard = async () => {
    setErrorMsg('');
    const data = sanitizedData();
    if (!topicTitleEs.trim()) {
      setErrorMsg('Escribe el título del tema.');
      return;
    }
    setCreating(true);
    try {
      if (parentWhatsapp.trim() || parentName.trim()) {
        await persistGuardianIfNeeded();
      }
      const created = await parentRecapService.createRecap({
        student_id: student.id,
        student_name: student.name,
        class_id: cls.id,
        class_title: topicTitleEs.trim(),
        level_label: cls.levelLabel || '',
        emoji,
        accent_theme: accent,
        what_we_saw: data.what_we_saw,
        key_phrases: data.key_phrases,
        parent_questions: data.parent_questions,
        tutor_badges: selectedBadges,
        tutor_note: tutorNote.trim(),
      });
      onRecapCreated?.(created);

      const url = `${window.location.origin}/?parentRecap=${created.id}`;
      setCreatedRecapUrl(url);

      const msg = buildParentLinkMessage({
        studentName: student.name,
        parentName,
        classTitleEs: topicTitleEs.trim(),
        emoji,
        recapUrl: url,
        tutorNote: tutorNote.trim(),
      });
      await copyTextSafe(msg);
      const waUrl = buildParentWhatsAppUrl(msg, parentWhatsapp);
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al crear la tarjeta.');
    } finally {
      setCreating(false);
    }
  };

  const handleSendPlainText = async () => {
    setErrorMsg('');
    const data = sanitizedData();
    if (parentWhatsapp.trim() || parentName.trim()) {
      await persistGuardianIfNeeded();
    }
    const msg = buildParentPlainTextMessage({
      studentName: student.name,
      parentName,
      classTitleEs: topicTitleEs.trim(),
      emoji,
      whatWeSaw: data.what_we_saw,
      keyPhrases: data.key_phrases,
      questions: data.parent_questions,
      tutorBadges: selectedBadges,
      tutorNote: tutorNote.trim(),
    });
    await copyTextSafe(msg);
    setCopiedMode('text');
    setTimeout(() => setCopiedMode('none'), 2500);
    const waUrl = buildParentWhatsAppUrl(msg, parentWhatsapp);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyPlainText = async () => {
    const data = sanitizedData();
    const msg = buildParentPlainTextMessage({
      studentName: student.name,
      parentName,
      classTitleEs: topicTitleEs.trim(),
      emoji,
      whatWeSaw: data.what_we_saw,
      keyPhrases: data.key_phrases,
      questions: data.parent_questions,
      tutorBadges: selectedBadges,
      tutorNote: tutorNote.trim(),
    });
    await copyTextSafe(msg);
    setCopiedMode('text');
    setTimeout(() => setCopiedMode('none'), 2500);
  };

  const handleCopyLink = async () => {
    if (!createdRecapUrl) return;
    await copyTextSafe(createdRecapUrl);
    setCopiedMode('link');
    setTimeout(() => setCopiedMode('none'), 2500);
  };

  return (
    <div
      className="fixed inset-0 z-[320] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200 flex flex-col text-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-700 text-white shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-100 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> Reporte para Padres · {student.name}
            </p>
            <h2 className="text-base sm:text-lg font-black truncate mt-0.5">
              {emoji} {topicTitleEs || cleanClassTitle(cls.title)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
          {/* Guardian WhatsApp Strip */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            {!editingPhone && parentWhatsapp.trim() ? (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-800">
                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700">
                    <MessageCircle className="w-3.5 h-3.5" />
                  </span>
                  <span>
                    {parentName.trim() ? `${parentName.trim()} · ` : 'Acudiente · '}
                    <strong className="text-emerald-900">{parentWhatsapp}</strong>
                  </span>
                  {phoneSaved && <span className="text-[11px] text-emerald-600 font-black">✓ Guardado</span>}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingPhone(true)}
                  className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil className="w-3 h-3" /> Editar
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11.5px] font-bold text-slate-600">
                  📲 WhatsApp del acudiente (se guarda en el perfil de {student.name.split(' ')[0]}):
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                  <input
                    type="text"
                    value={parentName}
                    onChange={(e) => setParentName(e.target.value)}
                    placeholder="Nombre (ej. Mamá / Carlos)"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  <input
                    type="tel"
                    value={parentWhatsapp}
                    onChange={(e) => setParentWhatsapp(e.target.value)}
                    placeholder="Ej. 300 123 4567"
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  <button
                    type="button"
                    disabled={savingPhone || (!parentWhatsapp.trim() && !parentName.trim())}
                    onClick={persistGuardianIfNeeded}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-3 py-1.5 text-xs font-bold cursor-pointer transition"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingPhone ? '...' : 'Guardar'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm font-semibold text-slate-400">
              Cargando tarjeta personalizada de la clase…
            </div>
          ) : (
            <>
              {/* Compact Preview Card */}
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
                    {hasTemplate ? '✨ Tarjeta personalizada lista' : '✏️ Clase sin tarjeta — complétala aquí'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowEditor((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-bold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                  >
                    {showEditor ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" /> Ocultar editor
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" /> Personalizar texto
                      </>
                    )}
                  </button>
                </div>

                {!showEditor ? (
                  <div className="space-y-2 text-xs">
                    <div>
                      <p className="font-black text-slate-700 mb-1">📌 Qué vimos hoy:</p>
                      <ul className="space-y-0.5 text-slate-600 pl-1">
                        {whatWeSaw.filter(Boolean).map((item, i) => (
                          <li key={i}>• {item}</li>
                        ))}
                      </ul>
                    </div>

                    {keyPhrases.filter((p) => p.en.trim()).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {keyPhrases
                          .filter((p) => p.en.trim())
                          .map((p, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1 rounded-full bg-white border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-900"
                            >
                              {p.en}
                              <span className="font-normal text-slate-500">· {p.es}</span>
                            </span>
                          ))}
                      </div>
                    )}

                    <div>
                      <p className="font-black text-slate-700 mb-1">💬 Preguntas para casa ({questions.length}):</p>
                      <ol className="space-y-0.5 text-slate-600 pl-1">
                        {questions.filter((q) => q.askEs.trim()).map((q, i) => (
                          <li key={q.id || i}>
                            <strong className="text-slate-800">{i + 1}.</strong> {q.askEs}
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">Título para los padres</label>
                      <input
                        type="text"
                        value={topicTitleEs}
                        onChange={(e) => setTopicTitleEs(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">¿Qué vimos hoy? (3 puntos)</label>
                      <div className="space-y-1.5">
                        {whatWeSaw.map((item, i) => (
                          <input
                            key={i}
                            type="text"
                            value={item}
                            onChange={(e) => {
                              const next = [...whatWeSaw];
                              next[i] = e.target.value;
                              setWhatWeSaw(next);
                            }}
                            placeholder={`Punto ${i + 1}`}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                          />
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">Preguntas para hacer en casa</label>
                      <div className="space-y-2">
                        {questions.map((q, i) => (
                          <div key={q.id || i} className="rounded-xl border border-slate-200 bg-white p-2 space-y-1.5">
                            <input
                              type="text"
                              value={q.askEs}
                              onChange={(e) => {
                                const next = [...questions];
                                next[i] = { ...next[i], askEs: e.target.value };
                                setQuestions(next);
                              }}
                              placeholder={`Pregunta ${i + 1} (en español para los padres)`}
                              className="w-full rounded-lg border border-slate-200 px-2.5 py-1"
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={q.expectedEn}
                                onChange={(e) => {
                                  const next = [...questions];
                                  next[i] = { ...next[i], expectedEn: e.target.value };
                                  setQuestions(next);
                                }}
                                placeholder="Respuesta en inglés"
                                className="rounded-lg border border-slate-200 px-2.5 py-1"
                              />
                              <input
                                type="text"
                                value={q.expectedEs}
                                onChange={(e) => {
                                  const next = [...questions];
                                  next[i] = { ...next[i], expectedEs: e.target.value };
                                  setQuestions(next);
                                }}
                                placeholder="Significado en español"
                                className="rounded-lg border border-slate-200 px-2.5 py-1"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick Badges */}
              <div>
                <p className="text-[11.5px] font-bold text-slate-600 mb-1.5">Logros rápidos (1 clic):</p>
                <div className="flex flex-wrap gap-1.5">
                  {TUTOR_BADGE_OPTIONS.map((badge) => {
                    const active = selectedBadges.includes(badge);
                    return (
                      <button
                        key={badge}
                        type="button"
                        onClick={() => toggleBadge(badge)}
                        className={`rounded-full border px-2.5 py-1 text-[11.5px] font-bold transition cursor-pointer ${
                          active
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-300'
                        }`}
                      >
                        {badge}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Tutor Note */}
              <div>
                <label className="block text-[11.5px] font-bold text-slate-600 mb-1">
                  Nota breve del profe (opcional):
                </label>
                <input
                  type="text"
                  value={tutorNote}
                  onChange={(e) => setTutorNote(e.target.value)}
                  placeholder={`Ej: ¡Hoy ${student.name.split(' ')[0]} habló con muchísima seguridad!`}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  maxLength={220}
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">
                  {errorMsg}
                </div>
              )}

              {createdRecapUrl && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-xs font-bold text-emerald-900 truncate max-w-[260px]">
                    ✅ Tarjeta creada y abriendo WhatsApp
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1 rounded-lg bg-white border border-emerald-300 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                    >
                      {copiedMode === 'link' ? <Check className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                      {copiedMode === 'link' ? 'Copiado' : 'Copiar link'}
                    </button>
                    <a
                      href={`${createdRecapUrl}&preview=1`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold hover:bg-emerald-700 no-underline"
                    >
                      <ExternalLink className="w-3 h-3" /> Ver tarjeta
                    </a>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Share Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col gap-2 shrink-0">
          <button
            type="button"
            disabled={loading || creating}
            onClick={handleSendInteractiveCard}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-sm shadow-md shadow-emerald-500/25 flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-50 cursor-pointer"
          >
            <MessageCircle className="w-4 h-4 fill-current" />
            {creating ? 'Generando tarjeta…' : 'Enviar Tarjeta Interactiva (WhatsApp)'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleSendPlainText}
              className="py-2 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-600" />
              Solo Texto (WhatsApp)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleCopyPlainText}
              className="py-2 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              {copiedMode === 'text' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" /> ¡Texto copiado!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-indigo-600" /> Copiar texto
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
