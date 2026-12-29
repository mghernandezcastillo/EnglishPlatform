import { supabase } from './supabase';
import { safeEncodeURIComponent } from './safeUrl';
import {
  ParentClassRecapRecord,
  ParentQuestionFeedbackValue,
  ParentRecapAccent,
  ParentRecapPhrase,
  ParentRecapQuestion,
} from '../types';

const LOCAL_CACHE_KEY = 'maven_parent_recaps_cache';

export const normalizeWhatsAppPhone = (raw?: string): string => {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('3')) {
    return `57${digits}`;
  }
  return digits.length >= 10 ? digits : '';
};

export const buildParentWhatsAppUrl = (message: string, rawPhone?: string): string => {
  const phone = normalizeWhatsAppPhone(rawPhone);
  const encoded = safeEncodeURIComponent(message);
  return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
};

export const buildParentLinkMessage = (params: {
  studentName: string;
  parentName?: string;
  classTitleEs: string;
  emoji?: string;
  recapUrl: string;
  tutorNote?: string;
}): string => {
  const greeting = params.parentName?.trim()
    ? `¡Hola ${params.parentName.trim()}! 👋`
    : '¡Hola! 👋';
  const noteLine = params.tutorNote?.trim()
    ? `\n💬 *Profe:* ${params.tutorNote.trim()}\n`
    : '';
  return [
    greeting,
    `Hoy en clase con *${params.studentName}* vimos: *${params.emoji ? `${params.emoji} ` : ''}${params.classTitleEs}*.`,
    noteLine ? noteLine.trimEnd() : '',
    '',
    'Aquí tienes su *tarjeta resumen* con 3 preguntas cortas para repasar juntos en casa (con audio y respuestas):',
    params.recapUrl,
    '',
    '¡Gracias por apoyar su proceso! 🚀',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
};

export const buildParentPlainTextMessage = (params: {
  studentName: string;
  parentName?: string;
  classTitleEs: string;
  emoji?: string;
  whatWeSaw: string[];
  keyPhrases: ParentRecapPhrase[];
  questions: ParentRecapQuestion[];
  tutorBadges?: string[];
  tutorNote?: string;
}): string => {
  const greeting = params.parentName?.trim()
    ? `¡Hola ${params.parentName.trim()}! 👋`
    : '¡Hola! 👋';

  const lines: string[] = [
    greeting,
    `*Resumen de clase · ${params.studentName}*`,
    `${params.emoji || '✨'} *Tema:* ${params.classTitleEs}`,
  ];

  if (params.tutorBadges && params.tutorBadges.length > 0) {
    lines.push(params.tutorBadges.join(' · '));
  }

  if (params.whatWeSaw.length > 0) {
    lines.push('', '*📌 ¿Qué vimos hoy?*');
    params.whatWeSaw.forEach((item) => {
      if (item.trim()) lines.push(`• ${item.trim()}`);
    });
  }

  if (params.keyPhrases.length > 0) {
    lines.push('', '*🗣️ Frases clave:*');
    params.keyPhrases.forEach((p) => {
      if (p.en.trim()) lines.push(`• *${p.en.trim()}* — ${p.es.trim()}`);
    });
  }

  if (params.questions.length > 0) {
    lines.push('', `*💬 Pregúntale a ${params.studentName} en casa:*`);
    params.questions.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${q.askEs}`);
      if (q.expectedEn) {
        lines.push(`   ↳ _Respuesta:_ "${q.expectedEn}" (${q.expectedEs})`);
      }
    });
  }

  if (params.tutorNote?.trim()) {
    lines.push('', `✏️ *Nota del profe:* ${params.tutorNote.trim()}`);
  }

  lines.push('', '¡5 minutos de práctica en casa hacen la diferencia! 🚀');
  return lines.join('\n');
};

const readLocalCache = (): ParentClassRecapRecord[] => {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeLocalCache = (records: ParentClassRecapRecord[]) => {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(records.slice(0, 50)));
  } catch {
    // ignore storage quota errors
  }
};

export interface CreateParentRecapInput {
  student_id: string;
  student_name: string;
  class_id: string;
  class_title: string;
  level_label?: string;
  emoji?: string;
  accent_theme?: ParentRecapAccent;
  what_we_saw: string[];
  key_phrases: ParentRecapPhrase[];
  parent_questions: ParentRecapQuestion[];
  tutor_badges: string[];
  tutor_note?: string;
}

export const parentRecapService = {
  createRecap: async (input: CreateParentRecapInput): Promise<ParentClassRecapRecord> => {
    const payload = {
      student_id: input.student_id,
      student_name: input.student_name,
      class_id: input.class_id,
      class_title: input.class_title,
      level_label: input.level_label || '',
      emoji: input.emoji || '✨',
      accent_theme: input.accent_theme || 'indigo',
      what_we_saw: input.what_we_saw,
      key_phrases: input.key_phrases,
      parent_questions: input.parent_questions,
      tutor_badges: input.tutor_badges,
      tutor_note: input.tutor_note || '',
      parent_feedback: {},
      parent_comment: '',
    };

    const { data, error } = await supabase
      .from('parent_class_recaps')
      .insert([payload])
      .select('*')
      .single();

    if (error || !data) {
      console.error('Error creating parent recap in Supabase:', error);
      const fallback: ParentClassRecapRecord = {
        ...payload,
        id: crypto.randomUUID(),
        viewed_at: null,
        created_at: new Date().toISOString(),
      };
      const existing = readLocalCache();
      writeLocalCache([fallback, ...existing]);
      throw new Error(error?.message || 'No se pudo guardar el reporte en Supabase.');
    }

    const record = data as ParentClassRecapRecord;
    const existing = readLocalCache().filter((r) => r.id !== record.id);
    writeLocalCache([record, ...existing]);
    return record;
  },

  getRecapById: async (id: string): Promise<ParentClassRecapRecord | null> => {
    const { data, error } = await supabase
      .from('parent_class_recaps')
      .select('*')
      .eq('id', id)
      .single();

    if (!error && data) {
      return data as ParentClassRecapRecord;
    }

    const cached = readLocalCache().find((r) => r.id === id);
    return cached || null;
  },

  getRecapsForStudent: async (studentId: string): Promise<ParentClassRecapRecord[]> => {
    const { data, error } = await supabase
      .from('parent_class_recaps')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      console.warn('Error fetching parent recaps:', error);
      return readLocalCache().filter((r) => r.student_id === studentId);
    }

    const rows = (data || []) as ParentClassRecapRecord[];
    return rows;
  },

  markViewed: async (id: string): Promise<void> => {
    const { error } = await supabase.rpc('mark_parent_recap_viewed', { p_recap_id: id });
    if (error) {
      console.warn('Could not mark parent recap viewed:', error);
    }
  },

  submitFeedback: async (
    id: string,
    feedback: Record<string, ParentQuestionFeedbackValue>,
    comment?: string
  ): Promise<boolean> => {
    const { error } = await supabase.rpc('submit_parent_recap_feedback', {
      p_recap_id: id,
      p_feedback: feedback,
      p_comment: comment ?? null,
    });
    if (error) {
      console.error('Could not submit parent recap feedback:', error);
      return false;
    }
    return true;
  },
};
