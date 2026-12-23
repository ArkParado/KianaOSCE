import { getReadyQuestions, isStationReady, type Station, type StationSet } from '../types';
import { shuffleArray } from './shuffle';

export const FULL_MIX_SET_ID = '__full_mix__';
export const FULL_MIX_SET_NAME = 'Trộn full — Tất cả bộ trạm';

/**
 * Gom toàn bộ các trạm sẵn sàng (đã có đáp án) từ tất cả các bộ trạm theo thứ tự ổn định.
 */
export function getFullMixReadyStations(
  sets: StationSet[],
  allStations: Station[],
): Station[] {
  const setOrder = new Map<string, number>();
  sets.forEach((s, idx) => setOrder.set(s.id, s.order ?? idx));

  return allStations
    .filter(isStationReady)
    .sort((a, b) => {
      const sa = setOrder.get(a.setId) ?? Number.MAX_SAFE_INTEGER;
      const sb = setOrder.get(b.setId) ?? Number.MAX_SAFE_INTEGER;
      if (sa !== sb) return sa - sb;
      return a.order - b.order;
    });
}

/**
 * Đếm tổng số câu hỏi hợp lệ (đã có đáp án) trong danh sách trạm.
 */
export function countReadyQuestions(stations: Station[]): number {
  return stations.reduce((sum, st) => sum + getReadyQuestions(st).length, 0);
}

/**
 * Xáo trộn toàn bộ trạm sẵn sàng từ tất cả các bộ (không lặp, không sót) và cắt theo số lượng yêu cầu.
 */
export function selectFullMixStations(
  sets: StationSet[],
  allStations: Station[],
  count: number,
  rng: () => number = Math.random,
): Station[] {
  const pool = getFullMixReadyStations(sets, allStations);
  if (pool.length === 0) return [];
  const shuffled = shuffleArray(pool, rng);
  const clamped = Math.max(1, Math.min(Math.floor(count), shuffled.length));
  return shuffled.slice(0, clamped);
}
