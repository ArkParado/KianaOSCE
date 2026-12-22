export interface StationReviewState {
  needsReview: boolean;
  consecutiveCorrect: number;
}

/**
 * Quy tắc "Ôn lại trạm sai":
 * - Nếu trạm có ít nhất 1 câu sai -> đưa vào danh sách sai (needsReview = true, consecutiveCorrect = 0).
 * - Nếu trạm đang trong danh sách sai và làm đúng toàn bộ câu trong lượt -> tăng consecutiveCorrect lên 1.
 *   Khi đạt 2 lượt liên tiếp đúng toàn bộ -> rời danh sách sai (needsReview = false, consecutiveCorrect = 0).
 * - Nếu trạm không nằm trong danh sách sai và làm đúng toàn bộ -> giữ nguyên trạng thái.
 */
export function computeNextReviewState(
  current: StationReviewState,
  allQuestionsCorrect: boolean,
): StationReviewState {
  if (!allQuestionsCorrect) {
    return {
      needsReview: true,
      consecutiveCorrect: 0,
    };
  }

  if (!current.needsReview) {
    return {
      needsReview: false,
      consecutiveCorrect: 0,
    };
  }

  const nextStreak = current.consecutiveCorrect + 1;
  if (nextStreak >= 2) {
    return {
      needsReview: false,
      consecutiveCorrect: 0,
    };
  }

  return {
    needsReview: true,
    consecutiveCorrect: nextStreak,
  };
}
