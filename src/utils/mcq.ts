import {
  getReadyQuestions,
  type PreparedExamQuestion,
  type PreparedExamStation,
  type Question,
  type Station,
} from '../types';
import {
  classifyStructureCategory,
  isTypedAnswerCorrect,
  normalizeCompareText,
  type StructureCategory,
} from '../shared/grading';
import { shuffleArray } from './shuffle';

export { classifyStructureCategory, type StructureCategory };

export interface ExcludedMcqQuestion {
  stationId: string;
  stationTitle: string;
  questionId: string;
  questionPrompt: string;
  availableDistractors: number;
}

export interface McqPreparationResult {
  preparedStations: PreparedExamStation[];
  excludedQuestions: ExcludedMcqQuestion[];
}

interface PoolEntry {
  answer: string;
  acceptedAnswers: string[];
  stationId: string;
  category: StructureCategory;
}

/**
 * Chuẩn bị danh sách câu hỏi và 4 lựa chọn cho chế độ Trắc nghiệm.
 * Ưu tiên đáp án nhiễu khó (cùng trạm & cùng loại cấu trúc -> cùng loại trong bộ -> các câu khác).
 * Nếu vẫn không đủ 3 đáp án nhiễu khác nhau -> ghi nhận để báo trước khi thi và loại câu đó.
 */
export function prepareMcqStations(
  selectedStations: Station[],
  allSetStations: Station[],
  rng: () => number = Math.random,
): McqPreparationResult {
  const poolEntries: PoolEntry[] = [];
  for (const st of allSetStations) {
    for (const q of getReadyQuestions(st)) {
      const ans = q.correctAnswer.trim();
      if (!ans) continue;
      poolEntries.push({
        answer: ans,
        acceptedAnswers: q.acceptedAnswers ?? [],
        stationId: st.id,
        category: classifyStructureCategory(ans),
      });
    }
  }

  const preparedStations: PreparedExamStation[] = [];
  const excludedQuestions: ExcludedMcqQuestion[] = [];

  for (const station of selectedStations) {
    const readyQuestions = getReadyQuestions(station);
    const preparedQuestions: PreparedExamQuestion[] = [];

    for (const q of readyQuestions) {
      const choices = buildChoicesForQuestion(q, station.id, poolEntries, rng);
      if (!choices) {
        excludedQuestions.push({
          stationId: station.id,
          stationTitle: station.title,
          questionId: q.id,
          questionPrompt: q.prompt || '(Câu hỏi không có nội dung)',
          availableDistractors: collectDistractors(q, station.id, poolEntries, () => 0.5).length,
        });
      } else {
        preparedQuestions.push({
          question: q,
          choices,
        });
      }
    }

    if (preparedQuestions.length > 0) {
      preparedStations.push({
        station,
        questions: preparedQuestions,
      });
    }
  }

  return {
    preparedStations,
    excludedQuestions,
  };
}

function collectDistractors(
  question: Question,
  stationId: string,
  poolEntries: PoolEntry[],
  rng: () => number,
): string[] {
  const forbidden = new Set<string>([
    normalizeCompareText(question.correctAnswer),
    ...question.acceptedAnswers.map(normalizeCompareText),
  ]);

  const chosen: string[] = [];
  const chosenNorms = new Set<string>();

  const tryAdd = (candidate: string, candidateAccepted: string[] = []): boolean => {
    const trimmed = candidate.trim();
    const norm = normalizeCompareText(trimmed);
    if (!norm || forbidden.has(norm) || chosenNorms.has(norm)) return false;
    if (candidateAccepted.some((alias) => forbidden.has(normalizeCompareText(alias)))) return false;
    if (isTypedAnswerCorrect(trimmed, question.correctAnswer, question.acceptedAnswers)) {
      return false;
    }
    if (isTypedAnswerCorrect(question.correctAnswer, trimmed, candidateAccepted)) {
      return false;
    }
    chosenNorms.add(norm);
    chosen.push(trimmed);
    return chosen.length === 3;
  };

  for (const d of question.distractors) {
    if (tryAdd(d)) return chosen;
  }

  const targetCategory = classifyStructureCategory(question.correctAnswer);

  const sameStationSameCat = shuffleArray(
    poolEntries.filter((e) => e.stationId === stationId && e.category === targetCategory),
    rng,
  );
  for (const e of sameStationSameCat) {
    if (tryAdd(e.answer, e.acceptedAnswers)) return chosen;
  }

  const sameCatOtherStations = shuffleArray(
    poolEntries.filter((e) => e.stationId !== stationId && e.category === targetCategory),
    rng,
  );
  for (const e of sameCatOtherStations) {
    if (tryAdd(e.answer, e.acceptedAnswers)) return chosen;
  }

  const fallbackOthers = shuffleArray(
    poolEntries.filter((e) => e.category !== targetCategory),
    rng,
  );
  for (const e of fallbackOthers) {
    if (tryAdd(e.answer, e.acceptedAnswers)) return chosen;
  }

  return chosen;
}

function buildChoicesForQuestion(
  question: Question,
  stationId: string,
  poolEntries: PoolEntry[],
  rng: () => number,
): string[] | null {
  const distractors = collectDistractors(question, stationId, poolEntries, rng);
  if (distractors.length < 3) {
    return null;
  }
  return shuffleArray([question.correctAnswer.trim(), ...distractors], rng);
}
