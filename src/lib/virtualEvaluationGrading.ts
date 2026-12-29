import { VirtualQuestion } from '../types';

export function normalizeEvaluationAnswer(value: unknown, stripEndPunctuation = false): string {
  let normalized = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ');

  if (stripEndPunctuation) {
    normalized = normalized.replace(/[.!?]+$/g, '').trim();
  }

  return normalized;
}

export function isVirtualAnswerCorrect(question: VirtualQuestion, userAnswer: unknown): boolean {
  const stripEndPunctuation = question.type === 'fill-in-the-blanks';
  const normalizedUser = normalizeEvaluationAnswer(userAnswer, stripEndPunctuation);
  if (!normalizedUser) return false;

  const validAnswers = [question.correctAnswer, ...(question.acceptedAnswers || [])];
  return validAnswers.some(
    (candidate) => normalizeEvaluationAnswer(candidate, stripEndPunctuation) === normalizedUser,
  );
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getShuffledOptions(question: VirtualQuestion, seedKey: string): string[] {
  if (!question.options?.length) return [];

  const copy = [...question.options];
  const rand = createSeededRandom(hashSeed(`${seedKey}::${question.id}`));

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}
