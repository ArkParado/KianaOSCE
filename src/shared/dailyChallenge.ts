import { getReadySpecsForDeck, type DefaultStationSpec } from './defaultCatalog';
import {
  buildMcqChoices,
  classifyStructureCategory,
  isMcqAnswerCorrect,
  isTypedAnswerCorrect,
  shuffleWithRng,
  type CatalogAnswerPoolEntry,
} from './grading';
import {
  DEFAULT_ONLINE_STATION_DURATION_SEC,
  type DailyChallengeQuestion,
  type OnlineExamMode,
  type PersonalStationReview,
} from './onlineProtocol';
import type { GradedCrowdStatItem } from './conveyorEngine';

export const DAILY_QUESTION_COUNT = 10;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface DailyInternalQuestion {
  stationNumber: number;
  stationTitle: string;
  imagePath: string;
  detailNumber: number;
  prompt: string;
  correctAnswer: string;
  acceptedAnswers: string[];
  choices?: string[];
}

export interface DailyInternalSet {
  dayKey: string;
  mode: OnlineExamMode;
  stationDurationSec: number;
  nextResetAtMs: number;
  questions: DailyInternalQuestion[];
}

export function getVietnamDateKey(nowMs: number = Date.now()): string {
  const vn = new Date(nowMs + VN_OFFSET_MS);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getVietnamNextMidnightMs(nowMs: number = Date.now()): number {
  const vn = new Date(nowMs + VN_OFFSET_MS);
  const nextMidnightVnUtc = Date.UTC(
    vn.getUTCFullYear(),
    vn.getUTCMonth(),
    vn.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  );
  return nextMidnightVnUtc - VN_OFFSET_MS;
}

export function isValidDayKey(raw: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(raw);
}

function hashSeedString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dayKeyToMiddayMs(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1, 5, 0, 0, 0); // 12:00 giờ VN
}

/**
 * Sinh đề Thử thách Hằng Ngày cố định (deterministic) theo ngày Việt Nam (YYYY-MM-DD).
 * Hai chế độ mcq / typing dùng cùng bộ 10 trạm & 10 số hiệu chi tiết trong ngày đó để công bằng.
 */
export function generateDailyChallengeSet(
  dayKey: string,
  mode: OnlineExamMode,
): DailyInternalSet {
  const safeDay = isValidDayKey(dayKey) ? dayKey : getVietnamDateKey();
  const baseRng = createMulberry32(hashSeedString(`kiana-osce-daily-v1:${safeDay}`));
  const allSpecs: DefaultStationSpec[] = getReadySpecsForDeck('full_mix');

  const count = Math.min(DAILY_QUESTION_COUNT, allSpecs.length);
  const pickedSpecs = shuffleWithRng(allSpecs, baseRng).slice(0, count);

  const poolEntries: CatalogAnswerPoolEntry[] = [];
  for (const spec of allSpecs) {
    for (const item of spec.items) {
      poolEntries.push({
        answer: item.answer,
        acceptedAnswers: item.accepted ?? [],
        stationKey: spec.imagePath,
        category: classifyStructureCategory(item.answer),
      });
    }
  }

  const questions: DailyInternalQuestion[] = pickedSpecs.map((spec, idx) => {
    const itemIdx = Math.floor(baseRng() * spec.items.length);
    const item = spec.items[itemIdx];
    const stationNumber = idx + 1;

    let choices: string[] | undefined;
    if (mode === 'mcq') {
      const choiceRng = createMulberry32(
        hashSeedString(`kiana-osce-daily-mcq:${safeDay}:${stationNumber}:${item.num}`),
      );
      choices = buildMcqChoices(
        item.answer,
        item.accepted ?? [],
        spec.imagePath,
        poolEntries,
        choiceRng,
      );
    }

    return {
      stationNumber,
      stationTitle: spec.title,
      imagePath: spec.imagePath,
      detailNumber: item.num,
      prompt:
        item.prompt && item.prompt.trim().length > 0
          ? item.prompt.trim()
          : `Chi tiết số (${item.num}) là cấu trúc nào?`,
      correctAnswer: item.answer,
      acceptedAnswers: item.accepted ?? [],
      ...(choices ? { choices } : {}),
    };
  });

  return {
    dayKey: safeDay,
    mode,
    stationDurationSec: DEFAULT_ONLINE_STATION_DURATION_SEC,
    nextResetAtMs: getVietnamNextMidnightMs(dayKeyToMiddayMs(safeDay)),
    questions,
  };
}

/**
 * Loại bỏ hoàn toàn đáp án đúng & tiêu đề trạm trước khi gửi đề về trình duyệt.
 */
export function toPublicDailyChallenge(internal: DailyInternalSet): {
  dayKey: string;
  mode: OnlineExamMode;
  stationDurationSec: number;
  nextResetAtMs: number;
  questions: DailyChallengeQuestion[];
} {
  return {
    dayKey: internal.dayKey,
    mode: internal.mode,
    stationDurationSec: internal.stationDurationSec,
    nextResetAtMs: internal.nextResetAtMs,
    questions: internal.questions.map((q) => ({
      stationNumber: q.stationNumber,
      imagePath: q.imagePath,
      detailNumber: q.detailNumber,
      prompt: q.prompt,
      ...(q.choices ? { choices: q.choices } : {}),
    })),
  };
}

export interface DailyGradeResult {
  correctCount: number;
  totalQuestions: number;
  score10: number;
  review: PersonalStationReview[];
  gradedCrowdItems: GradedCrowdStatItem[];
}

export function gradeDailySubmission(
  internal: DailyInternalSet,
  submittedAnswers: Record<string, string | null | undefined>,
): DailyGradeResult {
  let correctCount = 0;
  const review: PersonalStationReview[] = [];
  const gradedCrowdItems: GradedCrowdStatItem[] = [];

  for (const q of internal.questions) {
    const raw =
      submittedAnswers[String(q.stationNumber)] ??
      submittedAnswers[`q${q.stationNumber}`] ??
      null;
    const answerText = typeof raw === 'string' ? raw.trim().slice(0, 200) : '';
    const yourAnswer = answerText.length > 0 ? answerText : null;

    const isCorrect =
      internal.mode === 'mcq'
        ? isMcqAnswerCorrect(yourAnswer, q.correctAnswer)
        : isTypedAnswerCorrect(yourAnswer, q.correctAnswer, q.acceptedAnswers);

    if (isCorrect) correctCount++;

    review.push({
      stationNumber: q.stationNumber,
      stationTitle: q.stationTitle,
      imagePath: q.imagePath,
      detailNumber: q.detailNumber,
      prompt: q.prompt,
      correctAnswer: q.correctAnswer,
      acceptedAnswers: q.acceptedAnswers,
      yourAnswer,
      ...(q.choices ? { choices: q.choices } : {}),
      isCorrect,
    });

    gradedCrowdItems.push({
      itemKey: `${q.imagePath}#${q.detailNumber}`,
      imagePath: q.imagePath,
      detailNum: q.detailNumber,
      stationTitle: q.stationTitle,
      correctAnswer: q.correctAnswer,
      isCorrect,
    });
  }

  const totalQuestions = internal.questions.length;
  const score10 =
    totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 10).toFixed(2)) : 0;

  return {
    correctCount,
    totalQuestions,
    score10,
    review,
    gradedCrowdItems,
  };
}
