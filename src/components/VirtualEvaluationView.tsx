import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  CheckCircle,
  ArrowRight,
  ArrowLeft,
  Play,
  Square,
  BookOpen,
  Save,
  RefreshCw,
  AlertCircle,
  Headphones,
  FileText,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { getCurriculumForType } from '../data/curriculumSelector';
import { dbAdmin } from '../lib/db';
import { VirtualQuestion, CurriculumLevel } from '../types';
import { useBrand } from '../hooks/useBrand';
import { BrandWordmark } from './BrandWordmark';
import { playAudio, prepareAudio, stopAudio } from '../lib/audio';
import { getShuffledOptions, isVirtualAnswerCorrect } from '../lib/virtualEvaluationGrading';

interface Props {
  levelId: string;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const SKILL_META: Record<
  NonNullable<VirtualQuestion['skill']>,
  { label: string; badgeClass: string; barClass: string }
> = {
  grammar: {
    label: 'Gramática',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    barClass: 'bg-indigo-500',
  },
  vocabulary: {
    label: 'Vocabulario',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-200',
    barClass: 'bg-violet-500',
  },
  listening: {
    label: 'Listening',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    barClass: 'bg-sky-500',
  },
  reading: {
    label: 'Lectura',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    barClass: 'bg-teal-500',
  },
};

function inferSkill(q: VirtualQuestion): NonNullable<VirtualQuestion['skill']> {
  if (q.skill) return q.skill;
  if (q.type === 'listening') return 'listening';
  if (q.type === 'reading') return 'reading';
  return 'grammar';
}

function normalizeTrackType(raw: string | null): 'adulto' | 'adolescente' | 'niño' {
  if (raw === 'niño' || raw === 'adolescente' || raw === 'adulto') return raw;
  return 'adulto';
}

export function VirtualEvaluationView({ levelId }: Props) {
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const studentType = normalizeTrackType(initialParams.get('type'));
  const dashboardStudentId = initialParams.get('studentId');
  const dashboardUrl = dashboardStudentId
    ? `/?studentId=${encodeURIComponent(dashboardStudentId)}&finalizarNivel=${encodeURIComponent(levelId)}`
    : '/';

  const [level, setLevel] = useState<CurriculumLevel | undefined>(undefined);
  const [isLoadingLevel, setIsLoadingLevel] = useState(true);

  const [studentName, setStudentName] = useState(() => initialParams.get('student') || '');
  const [hasStarted, setHasStarted] = useState(false);
  const [currentQuestionIdx, setCurrentQuestionIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [inputValue, setInputValue] = useState('');
  const [isFinished, setIsFinished] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [finalScore, setFinalScore] = useState<{ score: number; total: number } | null>(null);
  const [isResultSynced, setIsResultSynced] = useState<boolean | null>(null);

  const [attempts, setAttempts] = useState(0);
  const [hasProgress, setHasProgress] = useState(false);
  const [isLoadingProgress, setIsLoadingProgress] = useState(true);

  const [audioStatus, setAudioStatus] = useState<'idle' | 'playing' | 'error'>('idle');
  const [playbackRate, setPlaybackRate] = useState<0.8 | 1.0>(1.0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const { brand } = useBrand();
  const displayBrandName =
    studentType === 'niño'
      ? 'Maven English for kids'
      : studentType === 'adolescente'
        ? 'Maven English for teens'
        : brand.name;

  // Load level respecting ?type= first so colliding IDs (e.g. kids vs adults basic-zero) resolve accurately.
  useEffect(() => {
    let active = true;
    const allTracks: Array<'adulto' | 'adolescente' | 'niño'> = ['adulto', 'adolescente', 'niño'];
    const orderedTracks = [studentType, ...allTracks.filter((t) => t !== studentType)];

    const loadLevel = async () => {
      setIsLoadingLevel(true);
      for (const track of orderedTracks) {
        const levels = await getCurriculumForType(track);
        const match = levels.find((l) => l.id === levelId);
        if (match) {
          if (active) {
            setLevel(match);
            setIsLoadingLevel(false);
          }
          return;
        }
      }
      if (active) {
        setLevel(undefined);
        setIsLoadingLevel(false);
      }
    };

    loadLevel();
    return () => {
      active = false;
    };
  }, [levelId, studentType]);

  const questions = useMemo(() => level?.virtualEvaluation || [], [level]);

  const stopAllAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    stopAudio();
    setAudioStatus('idle');
  };

  useEffect(() => {
    if (level) {
      document.title = `Evaluación: ${level.title}${studentName ? ` - ${studentName}` : ''}`;
    }
  }, [level, studentName]);

  useEffect(() => {
    stopAllAudio();
    return () => stopAllAudio();
  }, [currentQuestionIdx]);

  useEffect(() => {
    prepareAudio();
    return () => stopAllAudio();
  }, []);

  // Update playback rate in real time if an HTML5 audio element is playing.
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Always check saved progress and attempts AFTER level is loaded (fixes ?student= bypass bug).
  useEffect(() => {
    if (isLoadingLevel || !level) return;
    const trimmed = studentName.trim();
    if (!trimmed || hasStarted) {
      setIsLoadingProgress(false);
      return;
    }

    let active = true;
    setIsLoadingProgress(true);
    dbAdmin.getEvaluationProgress(levelId, trimmed).then((progress) => {
      if (!active) return;
      const currentQuestionIds = new Set(questions.map((question) => question.id));
      const savedAnswers = progress?.answers || {};
      const savedAnswerIds = Object.keys(savedAnswers).filter((id) => !id.startsWith('__'));
      const savedQuestionIndex = progress?.currentQuestionIdx || 0;
      const hasCompatibleProgress =
        savedAnswerIds.length > 0 &&
        savedAnswerIds.every((id) => currentQuestionIds.has(id)) &&
        savedQuestionIndex >= 0 &&
        savedQuestionIndex < questions.length;

      setHasProgress(hasCompatibleProgress);
      setAttempts(progress?.attempts || 0);
      setIsLoadingProgress(false);
    });

    return () => {
      active = false;
    };
  }, [isLoadingLevel, level, levelId, studentName, hasStarted, questions]);

  const activeQuestion = questions[currentQuestionIdx];

  const shuffledOptions = useMemo(() => {
    if (!activeQuestion) return [];
    const seed = `${studentName.toLowerCase().trim()}::${levelId}::${attempts}`;
    return getShuffledOptions(activeQuestion, seed);
  }, [activeQuestion, studentName, levelId, attempts]);

  if (isLoadingLevel) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate-600 font-bold">Cargando evaluación...</p>
        </div>
      </div>
    );
  }

  if (!level) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans">
        <div className="text-center p-8 bg-white rounded-3xl shadow-xl max-w-md w-full mx-4 border border-slate-100">
          <h1 className="text-2xl font-bold text-gray-800">Nivel no encontrado</h1>
          <a href="/" className="text-indigo-600 font-bold hover:underline mt-4 inline-block">
            Volver al inicio
          </a>
        </div>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans">
        <div className="text-center p-8 bg-white rounded-3xl shadow-xl max-w-md w-full mx-4 border border-indigo-50">
          <BookOpen className="w-16 h-16 text-indigo-200 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-800 mb-2">Evaluación en construcción</h1>
          <p className="text-gray-500 mb-6">Pronto estará disponible el examen virtual para este nivel.</p>
          <a
            href="/"
            className="inline-block bg-indigo-600 text-white font-bold px-6 py-3 rounded-full hover:bg-indigo-700 transition"
          >
            Volver
          </a>
        </div>
      </div>
    );
  }

  const handleStart = () => {
    const trimmed = studentName.trim();
    if (trimmed.length <= 1 || attempts >= 2) return;

    setIsLoadingProgress(true);
    dbAdmin.getEvaluationProgress(levelId, trimmed).then((progress) => {
      const latestAttempts = progress?.attempts || 0;
      setAttempts(latestAttempts);

      if (latestAttempts >= 2) {
        setIsLoadingProgress(false);
        return;
      }

      const currentQuestionIds = new Set(questions.map((question) => question.id));
      const savedAnswers = progress?.answers || {};
      const savedAnswerIds = Object.keys(savedAnswers).filter((id) => !id.startsWith('__'));
      const savedQuestionIndex = progress?.currentQuestionIdx || 0;
      const hasCompatibleProgress =
        savedAnswerIds.length > 0 &&
        savedAnswerIds.every((id) => currentQuestionIds.has(id)) &&
        savedQuestionIndex >= 0 &&
        savedQuestionIndex < questions.length;

      if (progress && hasCompatibleProgress) {
        setCurrentQuestionIdx(savedQuestionIndex);
        setAnswers(savedAnswers);
        setInputValue(savedAnswers[questions[savedQuestionIndex]?.id] || '');
      } else {
        setCurrentQuestionIdx(0);
        setAnswers({});
        setInputValue('');
      }
      setIsLoadingProgress(false);
      setHasStarted(true);
    });
  };

  const buildUpdatedAnswers = () => {
    const currentQ = questions[currentQuestionIdx];
    const value = inputValue.trim();
    if (!currentQ) return answers;
    if (!value) {
      const next = { ...answers };
      delete next[currentQ.id];
      return next;
    }
    return { ...answers, [currentQ.id]: value };
  };

  const persistProgress = (targetIdx: number, nextAnswers: Record<string, string>) => {
    return dbAdmin.saveEvaluationProgress(levelId, studentName, {
      currentQuestionIdx: targetIdx,
      answers: nextAnswers,
      attempts,
    });
  };

  const handlePrev = () => {
    if (currentQuestionIdx === 0) return;
    const newAnswers = buildUpdatedAnswers();
    const prevIdx = currentQuestionIdx - 1;
    setAnswers(newAnswers);
    persistProgress(prevIdx, newAnswers);
    setCurrentQuestionIdx(prevIdx);
    setInputValue(newAnswers[questions[prevIdx].id] || '');
  };

  const handleNext = () => {
    const newAnswers = buildUpdatedAnswers();
    setAnswers(newAnswers);

    if (currentQuestionIdx < questions.length - 1) {
      const nextIdx = currentQuestionIdx + 1;
      persistProgress(nextIdx, newAnswers);
      setCurrentQuestionIdx(nextIdx);
      setInputValue(newAnswers[questions[nextIdx].id] || '');
    } else {
      finishExam(newAnswers);
    }
  };

  const handleSaveAndExit = () => {
    const newAnswers = buildUpdatedAnswers();
    persistProgress(currentQuestionIdx, newAnswers).then(() => {
      window.location.href = dashboardUrl;
    });
  };

  const finishExam = async (finalAnswers: Record<string, string>) => {
    stopAllAudio();
    setIsSubmitting(true);

    let correctCount = 0;
    questions.forEach((q) => {
      if (isVirtualAnswerCorrect(q, finalAnswers[q.id])) {
        correctCount++;
      }
    });

    const percentage = Math.round((correctCount / questions.length) * 100);
    const newAttempts = attempts + 1;

    try {
      const savedRemotely = await dbAdmin.saveEvaluationScore(
        studentName.trim(),
        levelId,
        correctCount,
        questions.length,
        {
          ...finalAnswers,
          __examType: 'virtual',
          __passed: percentage >= 80,
          __percentage: percentage,
          __studentId: dashboardStudentId || undefined,
        },
      );
      setIsResultSynced(savedRemotely);
      setAnswers(finalAnswers);
      setFinalScore({ score: correctCount, total: questions.length });
      setAttempts(newAttempts);

      await dbAdmin.saveEvaluationProgress(levelId, studentName, {
        currentQuestionIdx: 0,
        answers: {},
        attempts: newAttempts,
      });
    } catch (e) {
      console.error(e);
      setIsResultSynced(false);
    }

    setIsSubmitting(false);
    setIsFinished(true);
  };

  const retryResultSync = async () => {
    if (!finalScore) return;
    setIsSubmitting(true);
    const percentage = Math.round((finalScore.score / finalScore.total) * 100);
    const savedRemotely = await dbAdmin.saveEvaluationScore(
      studentName.trim(),
      levelId,
      finalScore.score,
      finalScore.total,
      {
        ...answers,
        __examType: 'virtual',
        __passed: percentage >= 80,
        __percentage: percentage,
        __studentId: dashboardStudentId || undefined,
      },
    );
    setIsResultSynced(savedRemotely);
    setIsSubmitting(false);
  };

  const playTtsFallback = (text?: string) => {
    if (!text) {
      setAudioStatus('error');
      return;
    }
    setAudioStatus('playing');
    const started = playAudio(text, 'en-US', {
      rate: playbackRate,
      onEnd: () => setAudioStatus('idle'),
      onError: () => setAudioStatus('error'),
    });
    if (!started) setAudioStatus('error');
  };

  const playEvaluationAudio = (q: VirtualQuestion) => {
    if (audioStatus === 'playing') {
      stopAllAudio();
      return;
    }

    stopAllAudio();

    if (q.audioUrl) {
      const audio = new Audio(q.audioUrl);
      audio.playbackRate = playbackRate;
      audioRef.current = audio;
      setAudioStatus('playing');

      audio.onended = () => {
        if (audioRef.current === audio) audioRef.current = null;
        setAudioStatus('idle');
      };
      audio.onerror = () => {
        if (audioRef.current === audio) audioRef.current = null;
        playTtsFallback(q.audioText);
      };
      audio.play().catch(() => {
        if (audioRef.current === audio) audioRef.current = null;
        playTtsFallback(q.audioText);
      });
      return;
    }

    playTtsFallback(q.audioText);
  };

  // ── RESULTS SCREEN ──────────────────────────────────────────────────────────
  if (isFinished) {
    const computedScore =
      finalScore?.score ??
      questions.reduce((acc, q) => acc + (isVirtualAnswerCorrect(q, answers[q.id]) ? 1 : 0), 0);
    const totalQuestions = finalScore?.total || questions.length;
    const percentage = Math.round((computedScore / totalQuestions) * 100);
    const passed = percentage >= 80;
    const canRevealAnswers = passed || attempts >= 2;

    const missedQuestions = questions.filter((q) => !isVirtualAnswerCorrect(q, answers[q.id]));

    const skillStats = (['grammar', 'vocabulary', 'listening', 'reading'] as const)
      .map((skill) => {
        const subset = questions.filter((q) => inferSkill(q) === skill);
        if (!subset.length) return null;
        const ok = subset.filter((q) => isVirtualAnswerCorrect(q, answers[q.id])).length;
        return {
          skill,
          ...SKILL_META[skill],
          ok,
          total: subset.length,
          pct: Math.round((ok / subset.length) * 100),
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const topicsToReview = Array.from(
      new Set(
        missedQuestions.map((q) => q.classRef || SKILL_META[inferSkill(q)].label),
      ),
    );

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 font-sans p-4 py-10">
        <div className="bg-white rounded-3xl shadow-xl w-full max-w-2xl p-6 sm:p-10 border border-slate-100 text-center animate-fade-in relative overflow-hidden">
          {passed && (
            <div className="absolute top-0 right-0 p-8 w-64 h-64 bg-emerald-200/40 rounded-full blur-3xl -z-10" />
          )}
          {!passed && (
            <div className="absolute top-0 left-0 p-8 w-64 h-64 bg-amber-200/40 rounded-full blur-3xl -z-10" />
          )}

          <div
            className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-5 ${
              passed ? 'bg-emerald-100' : 'bg-amber-100'
            }`}
          >
            {passed ? (
              <CheckCircle className="w-10 h-10 text-emerald-600" />
            ) : (
              <AlertCircle className="w-10 h-10 text-amber-600" />
            )}
          </div>

          <h1 className="text-3xl font-extrabold text-gray-900 mb-2">
            {passed ? '¡Examen virtual aprobado!' : 'Has terminado tu intento'}
          </h1>
          <p className="text-lg text-gray-600 mb-6">
            {passed
              ? `Aprobaste el examen virtual de ${level.title}, `
              : `Completaste el examen de ${level.title}, `}
            <span className="font-bold">{studentName}</span>.
          </p>

          <div
            className={`border rounded-2xl p-6 mb-6 ${
              passed
                ? 'bg-emerald-50 border-emerald-100 text-emerald-900'
                : 'bg-amber-50 border-amber-100 text-amber-900'
            }`}
          >
            <div className="text-5xl font-black mb-1">
              {computedScore}/{totalQuestions}
            </div>
            <div className="text-2xl font-bold opacity-80">{percentage}%</div>
            <div className="mt-3 font-medium text-sm sm:text-base px-2">
              {passed
                ? '¡Excelente trabajo! Demostraste un gran dominio de los temas.'
                : attempts < 2
                  ? 'No alcanzaste el 80% necesario. Repasa los temas indicados abajo antes de tu segundo intento.'
                  : 'No alcanzaste el 80% y agotaste tus 2 intentos permitidos. Consulta con tu tutor para reforzar.'}
            </div>
          </div>

          {/* Skill breakdown */}
          {skillStats.length > 0 && (
            <div className="mb-6 text-left bg-slate-50 rounded-2xl p-5 border border-slate-200/70">
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-600 mb-3 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                Desglose por habilidad
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {skillStats.map((stat) => (
                  <div key={stat.skill} className="bg-white rounded-xl p-3 border border-slate-200/70">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-bold text-slate-800 text-sm">{stat.label}</span>
                      <span className="font-black text-slate-900 text-sm">
                        {stat.ok}/{stat.total} ({stat.pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${stat.barClass}`}
                        style={{ width: `${stat.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Anti-leak feedback: only reveal answer keys on pass or after final attempt */}
          {missedQuestions.length > 0 && !canRevealAnswers && (
            <div className="mb-6 text-left bg-indigo-50 rounded-2xl p-5 border border-indigo-200">
              <h2 className="text-base font-black text-indigo-950 mb-2">
                Temas a repasar antes de tu segundo intento
              </h2>
              <p className="text-sm text-indigo-800 mb-3 font-medium">
                Por seguridad pedagógica, las respuestas correctas se muestran cuando apruebas o al completar ambos intentos. Repasa estas clases:
              </p>
              <div className="flex flex-wrap gap-2">
                {topicsToReview.map((topic) => (
                  <span
                    key={topic}
                    className="inline-flex items-center rounded-xl bg-white border border-indigo-200 px-3 py-1.5 text-sm font-bold text-indigo-900"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          )}

          {missedQuestions.length > 0 && canRevealAnswers && (
            <div className="mb-6 text-left bg-slate-50 rounded-2xl p-5 border border-slate-200 max-h-[28rem] overflow-y-auto">
              <h2 className="text-base font-black text-slate-900 mb-3">
                Revisión detallada de errores ({missedQuestions.length})
              </h2>
              <div className="space-y-3">
                {missedQuestions.map((question, idx) => {
                  const meta = SKILL_META[inferSkill(question)];
                  return (
                    <div
                      key={question.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <span
                          className={`text-xs font-black px-2.5 py-0.5 rounded-full border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        {question.classRef && (
                          <span className="text-xs font-bold text-slate-500">
                            {question.classRef}
                          </span>
                        )}
                      </div>
                      <p className="font-black text-slate-900">
                        {idx + 1}. {question.question}
                      </p>
                      <p className="mt-2 font-semibold text-rose-700">
                        Tu respuesta: {answers[question.id] || 'Sin respuesta'}
                      </p>
                      <p className="mt-1 font-semibold text-emerald-700">
                        Respuesta correcta: {question.correctAnswer}
                      </p>
                      {question.explanation && (
                        <p className="mt-2 rounded-lg bg-slate-50 border border-slate-200/70 p-2.5 text-xs sm:text-sm text-slate-700 font-medium">
                          {question.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isResultSynced === false && (
            <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-left text-rose-900">
              <p className="font-black">
                El resultado quedó guardado en este dispositivo, pero todavía no llegó al panel del tutor.
              </p>
              <p className="mt-2 text-sm font-semibold">
                Comprueba la conexión a internet y vuelve a sincronizar antes de cerrar esta página.
              </p>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={retryResultSync}
                className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 font-black text-white disabled:opacity-60"
              >
                <RefreshCw className="h-5 w-5" />
                {isSubmitting ? 'Sincronizando...' : 'Reintentar sincronización'}
              </button>
            </div>
          )}

          {isResultSynced && (
            <p className="mb-6 rounded-xl bg-emerald-100 px-4 py-3 text-sm font-black text-emerald-800">
              Resultado sincronizado con el panel del tutor.
            </p>
          )}

          {passed && (
            <div className="mb-6 rounded-2xl border border-blue-200 bg-blue-50 p-5 text-left text-blue-950">
              <p className="text-lg font-black">El examen virtual está aprobado.</p>
              <p className="mt-1 font-semibold text-blue-800 text-sm sm:text-base">
                Regresa al panel. Si el examen oral también está aprobado, el tutor podrá completar el nivel y mostrar el certificado final.
              </p>
            </div>
          )}

          {!passed && attempts < 2 && (
            <button
              onClick={() => {
                setIsFinished(false);
                setCurrentQuestionIdx(0);
                setAnswers({});
                setFinalScore(null);
                setInputValue('');
                setHasProgress(false);
              }}
              className="w-full bg-amber-500 text-white font-bold text-lg py-4 rounded-xl shadow-md hover:bg-amber-600 transition-all mb-3 flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-5 h-5" />
              Volver a Intentarlo (Intento 2 de 2)
            </button>
          )}

          <button
            onClick={() => (window.location.href = dashboardUrl)}
            className={`w-full font-bold text-lg py-4 rounded-xl transition-all ${
              passed || attempts >= 2
                ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Volver al panel principal
          </button>

          <p className="text-gray-400 text-xs mt-5">Tus resultados han sido enviados a tu profesor.</p>
        </div>
      </div>
    );
  }

  // ── START SCREEN ────────────────────────────────────────────────────────────
  if (!hasStarted) {
    const listeningCount = questions.filter((q) => q.type === 'listening').length;
    const fillCount = questions.filter((q) => q.type === 'fill-in-the-blanks').length;
    const readingCount = questions.filter((q) => q.type === 'reading').length;

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 font-sans p-4 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-8 w-64 h-64 bg-indigo-200/50 rounded-full blur-3xl -z-10 mix-blend-multiply opacity-70" />
        <div className="absolute bottom-0 left-0 p-8 w-64 h-64 bg-emerald-200/50 rounded-full blur-3xl -z-10 mix-blend-multiply opacity-70" />

        <div className="bg-white rounded-[2rem] shadow-xl w-full max-w-md p-8 sm:p-10 border border-white/20 backdrop-blur-sm z-10 text-center">
          {brand.logoUrl ? (
            <img
              referrerPolicy="no-referrer"
              src={brand.logoUrl}
              alt={displayBrandName}
              className="w-20 h-20 object-contain rounded-2xl mx-auto mb-6 shadow-sm"
            />
          ) : (
            <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center mx-auto mb-6 transform rotate-3">
              <BookOpen className="w-8 h-8 text-indigo-600" />
            </div>
          )}
          <BrandWordmark
            name={displayBrandName.toUpperCase()}
            subtitle="Virtual Evaluation"
            centered
            compact
            className="mb-3"
          />
          <h1 className="text-2xl font-extrabold text-gray-900 mb-2">Evaluación Virtual</h1>
          <h2 className="text-lg text-indigo-600 font-bold mb-6">{level.title}</h2>

          {isLoadingProgress && studentName.trim() ? (
            <div className="py-8 flex flex-col items-center gap-3 text-slate-500 font-bold">
              <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              Verificando intentos y progreso...
            </div>
          ) : attempts >= 2 ? (
            <div className="mb-6 p-6 bg-red-50 text-red-800 rounded-2xl border border-red-100 text-sm font-medium">
              <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
              Has agotado tus 2 intentos para este examen. Por favor, consulta con tu tutor para continuar.
              <button
                onClick={() => (window.location.href = dashboardUrl)}
                className="mt-5 w-full bg-slate-800 text-white font-bold py-3 rounded-xl hover:bg-slate-900 transition"
              >
                Volver al panel
              </button>
            </div>
          ) : (
            <>
              <div className="mb-6 text-left space-y-4">
                <p className="text-gray-600 text-sm">
                  Este examen tiene <span className="font-bold">{questions.length} preguntas</span> y necesitas un{' '}
                  <span className="font-bold">80%</span> para aprobar. Tienes{' '}
                  <span className="font-bold text-indigo-600">{2 - attempts}</span> intento(s) disponible(s).
                </p>

                <div className="flex flex-wrap gap-2 text-xs font-bold">
                  {listeningCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200 px-3 py-1">
                      <Headphones className="w-3.5 h-3.5" /> {listeningCount} Audio
                    </span>
                  )}
                  {readingCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200 px-3 py-1">
                      <FileText className="w-3.5 h-3.5" /> {readingCount} Lectura
                    </span>
                  )}
                  {fillCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1">
                      <PenLine className="w-3.5 h-3.5" /> {fillCount} Completar
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-2">
                    Escribe tu nombre completo:
                  </label>
                  <input
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Ej. Juan Pérez"
                    className="w-full px-5 py-4 border-2 border-slate-100 rounded-xl focus:border-indigo-500 focus:ring-4 focus:ring-indigo-50 outline-none transition-all font-medium text-lg bg-slate-50 focus:bg-white"
                    onKeyDown={(e) => e.key === 'Enter' && handleStart()}
                  />
                </div>
                {hasProgress && studentName.trim().length > 1 && (
                  <div className="text-xs text-amber-700 bg-amber-50 p-3 rounded-lg flex items-start gap-2 border border-amber-200 font-medium">
                    <Save className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>Tienes un examen en progreso guardado. Al continuar, reanudarás donde lo dejaste.</span>
                  </div>
                )}
              </div>

              <button
                disabled={studentName.trim().length <= 1 || isLoadingProgress}
                onClick={handleStart}
                className="w-full bg-indigo-600 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-lg py-4 rounded-xl shadow-md hover:bg-indigo-700 hover:shadow-lg hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2"
              >
                {hasProgress ? 'Reanudar Evaluación' : 'Empezar Evaluación'}
                <ArrowRight className="w-5 h-5" />
              </button>
              <p className="text-xs text-gray-400 mt-4 font-medium">
                Puedes volver a preguntas anteriores y guardar tu progreso antes de enviar.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  // ── ACTIVE QUESTION SCREEN ──────────────────────────────────────────────────
  const q = activeQuestion;
  const skillMeta = SKILL_META[inferSkill(q)];
  const isLastQuestion = currentQuestionIdx === questions.length - 1;
  const hasAnswer = inputValue.trim() !== '';

  return (
    <div className="min-h-screen bg-slate-50 font-sans flex flex-col">
      {/* Header Progresion */}
      <header className="bg-white px-4 sm:px-6 py-4 border-b border-gray-100 flex flex-col md:flex-row items-center justify-between sticky top-0 z-10 shadow-sm gap-3">
        <div className="font-extrabold text-indigo-900 text-base sm:text-lg flex items-center justify-between w-full md:w-auto">
          <span className="truncate">{level.title}</span>
          <button
            onClick={handleSaveAndExit}
            title="Guardar progreso y salir"
            className="md:hidden p-2 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Save className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center md:items-end gap-1 w-full md:w-auto">
          <span className="text-sm sm:text-base font-black text-indigo-600">
            Pregunta {currentQuestionIdx + 1} de {questions.length}
          </span>
          <div className="w-full md:w-64 h-3 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-500 transition-all duration-500 ease-out"
              style={{ width: `${((currentQuestionIdx + 1) / questions.length) * 100}%` }}
            />
          </div>
        </div>

        <button
          onClick={handleSaveAndExit}
          className="hidden md:flex items-center gap-2 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors"
        >
          <Save className="w-4 h-4" />
          Guardar y salir
        </button>
      </header>

      {/* Question Area */}
      <main className="flex-1 flex flex-col justify-center items-center p-4 py-6 sm:py-10">
        <div className="max-w-3xl w-full mx-auto">
          <div className="bg-white rounded-[2rem] shadow-sm border border-gray-100 p-6 sm:p-10">
            {/* Skill & Class Tag */}
            <div className="flex flex-wrap items-center gap-2 mb-6">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-black border ${skillMeta.badgeClass}`}
              >
                {q.type === 'listening' && <Headphones className="w-3.5 h-3.5" />}
                {q.type === 'reading' && <FileText className="w-3.5 h-3.5" />}
                {q.type === 'fill-in-the-blanks' && <PenLine className="w-3.5 h-3.5" />}
                {skillMeta.label}
              </span>
              {q.classRef && (
                <span className="text-xs sm:text-sm font-bold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
                  {q.classRef}
                </span>
              )}
            </div>

            {/* Reading passage card */}
            {q.type === 'reading' && q.passage && (
              <div className="mb-8 rounded-2xl border-2 border-teal-200 bg-teal-50/60 p-5 sm:p-6">
                <div className="text-xs font-black uppercase tracking-wider text-teal-700 mb-2 flex items-center gap-1.5">
                  <FileText className="w-4 h-4" />
                  Lee el texto con atención
                </div>
                <p className="text-lg sm:text-xl leading-relaxed text-slate-800 font-medium whitespace-pre-line">
                  {q.passage}
                </p>
              </div>
            )}

            {/* Listening player */}
            {q.type === 'listening' && (
              <div className="mb-8 p-6 bg-sky-50/70 rounded-2xl flex flex-col items-center justify-center border-2 border-sky-200">
                <button
                  onClick={() => playEvaluationAudio(q)}
                  aria-label="Reproducir audio de la pregunta"
                  className={`w-20 h-20 rounded-full flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-all text-white ${
                    audioStatus === 'playing'
                      ? 'bg-rose-600 shadow-rose-200 hover:bg-rose-700'
                      : 'bg-indigo-600 shadow-indigo-200 hover:bg-indigo-700'
                  }`}
                >
                  {audioStatus === 'playing' ? (
                    <Square className="w-7 h-7" fill="currentColor" />
                  ) : (
                    <Play className="w-8 h-8 ml-1" fill="currentColor" />
                  )}
                </button>
                <p
                  className={`mt-4 font-bold tracking-wide uppercase text-xs sm:text-sm text-center ${
                    audioStatus === 'error' ? 'text-rose-600' : 'text-slate-600'
                  }`}
                >
                  {audioStatus === 'playing'
                    ? 'Reproduciendo... toca para detener'
                    : audioStatus === 'error'
                      ? 'No se pudo reproducir. Revisa el volumen y vuelve a tocar.'
                      : 'Toca para escuchar el audio'}
                </p>
                <div className="mt-4 flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 uppercase mr-1">Velocidad:</span>
                  {([0.8, 1.0] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-black border transition ${
                        playbackRate === rate
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-indigo-400'
                      }`}
                    >
                      {rate === 0.8 ? '0.8x Lento' : '1.0x Normal'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Question Prompt */}
            <h3 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mb-8 leading-tight">
              {q.question.split('___').map((part, i, arr) => (
                <React.Fragment key={i}>
                  {part}
                  {i < arr.length - 1 && (
                    <span className="inline-block mx-2 px-3 min-w-[4.5rem] border-b-4 border-indigo-400 text-indigo-700 text-center">
                      {q.type === 'fill-in-the-blanks' && inputValue.trim() ? inputValue.trim() : '\u00A0'}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </h3>

            {/* Options / Input */}
            {shuffledOptions.length > 0 ? (
              <div className="space-y-3.5">
                {shuffledOptions.map((opt, idx) => {
                  const selected = inputValue === opt;
                  return (
                    <button
                      key={`${q.id}-${idx}-${opt}`}
                      type="button"
                      onClick={() => setInputValue(opt)}
                      className={`w-full text-left p-4 sm:p-5 rounded-2xl border-2 transition-all font-bold text-base sm:text-lg flex items-center gap-4 group ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-950 shadow-md'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/30 hover:text-indigo-900'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-xl border-2 flex items-center justify-center shrink-0 font-black text-sm transition ${
                          selected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-300 bg-slate-50 text-slate-500 group-hover:border-indigo-400 group-hover:text-indigo-600'
                        }`}
                      >
                        {OPTION_LETTERS[idx] || idx + 1}
                      </div>
                      <span className="leading-snug">{opt}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div>
                <p className="text-sm font-bold text-slate-500 mb-3">
                  Escribe la palabra o frase exacta que completa el espacio:
                </p>
                <input
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="Escribe tu respuesta aquí..."
                  className="w-full px-6 py-5 border-2 border-slate-200 rounded-2xl focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100 outline-none transition-all font-bold text-xl text-center bg-slate-50 focus:bg-white placeholder-gray-400"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && hasAnswer && !isSubmitting) {
                      handleNext();
                    }
                  }}
                  autoFocus
                />
              </div>
            )}
          </div>

          {/* Footer Controls */}
          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentQuestionIdx === 0 || isSubmitting}
              onClick={handlePrev}
              className="bg-white border-2 border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 font-bold text-base sm:text-lg px-5 sm:px-7 py-4 rounded-2xl hover:bg-slate-100 transition-all flex items-center gap-2"
            >
              <ArrowLeft className="w-5 h-5" />
              Anterior
            </button>

            <button
              type="button"
              disabled={!hasAnswer || isSubmitting}
              onClick={handleNext}
              className="bg-indigo-900 disabled:bg-slate-300 disabled:text-slate-500 text-white font-extrabold text-base sm:text-lg px-6 sm:px-10 py-4 rounded-2xl shadow-lg hover:bg-indigo-800 hover:shadow-xl hover:-translate-y-0.5 transition-all flex items-center gap-2.5"
            >
              {isSubmitting
                ? 'Enviando...'
                : isLastQuestion
                  ? 'Terminar Evaluación'
                  : 'Siguiente'}
              {!isSubmitting && <ArrowRight className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
