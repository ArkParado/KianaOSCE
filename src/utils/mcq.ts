import {
  getReadyQuestions,
  type PreparedExamQuestion,
  type PreparedExamStation,
  type Question,
  type Station,
} from '../types';
import { shuffleArray } from './shuffle';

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

export type StructureCategory = 'artery' | 'vein' | 'nerve' | 'other';

function normalizeAnswer(text: string): string {
  return text.trim().toLocaleLowerCase('vi-VN');
}

/**
 * Phân loại nhóm cấu trúc giải phẫu để tạo đáp án nhiễu cùng loại (tăng độ khó):
 * - Động mạch chỉ nhiễu bằng Động mạch
 * - Tĩnh mạch chỉ nhiễu bằng Tĩnh mạch
 * - Thần kinh / hạch / thừng nhĩ chỉ nhiễu bằng Thần kinh
 */
export function classifyStructureCategory(answer: string): StructureCategory {
  const norm = normalizeAnswer(answer);
  if (
    norm.includes('động mạch') ||
    norm.startsWith('đm ') ||
    norm.includes('thân động mạch')
  ) {
    return 'artery';
  }
  if (
    norm.includes('tĩnh mạch') ||
    norm.startsWith('tm ') ||
    norm.includes('đám rối tĩnh mạch')
  ) {
    return 'vein';
  }
  if (
    norm.includes('thần kinh') ||
    norm.startsWith('tk ') ||
    norm.includes('hạch ') ||
    norm.includes('thừng nhĩ') ||
    norm.includes('rễ vận động')
  ) {
    return 'nerve';
  }
  return 'other';
}

interface PoolEntry {
  answer: string;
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
    normalizeAnswer(question.correctAnswer),
    ...question.acceptedAnswers.map(normalizeAnswer),
  ]);

  const chosen: string[] = [];
  const chosenNorms = new Set<string>();

  const tryAdd = (candidate: string): boolean => {
    const trimmed = candidate.trim();
    const norm = normalizeAnswer(trimmed);
    if (!norm || forbidden.has(norm) || chosenNorms.has(norm)) return false;
    chosenNorms.add(norm);
    chosen.push(trimmed);
    return chosen.length === 3;
  };

  // 1. Ưu tiên đáp án nhiễu người dùng đã nhập sẵn
  for (const d of question.distractors) {
    if (tryAdd(d)) return chosen;
  }

  const targetCategory = classifyStructureCategory(question.correctAnswer);

  // 2. Độ khó cao nhất: cùng hình (cùng trạm) VÀ cùng loại cấu trúc (VD: cùng là Động mạch trên hình đó)
  const sameStationSameCat = shuffleArray(
    poolEntries.filter((e) => e.stationId === stationId && e.category === targetCategory),
    rng,
  );
  for (const e of sameStationSameCat) {
    if (tryAdd(e.answer)) return chosen;
  }

  // 3. Độ khó cao: cùng loại cấu trúc từ các hình khác trong cùng bộ (không trộn Động mạch với Tĩnh mạch/Thần kinh)
  const sameCatOtherStations = shuffleArray(
    poolEntries.filter((e) => e.stationId !== stationId && e.category === targetCategory),
    rng,
  );
  for (const e of sameCatOtherStations) {
    if (tryAdd(e.answer)) return chosen;
  }

  // 4. Dự phòng: chỉ lấy khác loại nếu toàn bộ không đủ 3 cấu trúc cùng loại
  const fallbackOthers = shuffleArray(
    poolEntries.filter((e) => e.category !== targetCategory),
    rng,
  );
  for (const e of fallbackOthers) {
    if (tryAdd(e.answer)) return chosen;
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
