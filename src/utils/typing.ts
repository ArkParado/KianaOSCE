import type { PreparedExamStation } from '../types';
import {
  isTypedAnswerCorrect,
  normalizeTypedAnswer,
  stripVietnameseDiacritics,
} from '../shared/grading';

export { isTypedAnswerCorrect, normalizeTypedAnswer, stripVietnameseDiacritics };

/**
 * Với mỗi trạm, chọn ngẫu nhiên đúng 1 câu hỏi (1 chi tiết đánh số trên hình).
 */
export function pickOneRandomQuestionPerStation(
  stations: PreparedExamStation[],
  rng: () => number = Math.random,
): PreparedExamStation[] {
  return stations
    .filter((ps) => ps.questions.length > 0)
    .map((ps) => {
      const idx = Math.floor(rng() * ps.questions.length);
      return {
        station: ps.station,
        questions: [ps.questions[idx]],
      };
    });
}
