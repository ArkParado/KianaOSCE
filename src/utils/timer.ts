export const COUNTDOWN_DURATION_MS = 3_000;
export const STATION_DURATION_MS = 45_000;
export const TRANSITION_DURATION_MS = 800;
export const WARNING_THRESHOLD_MS = 10_000;

export type ExamTimelinePhase = 'countdown' | 'station' | 'transition' | 'finished';

export interface ExamTimelineState {
  phase: ExamTimelinePhase;
  countdownSeconds: number;
  stationIndex: number;
  nextStationIndex: number | null;
  remainingMs: number;
  progress: number; // 0..1 elapsed progress for current station
  isWarning: boolean;
  /** Số lần chuông cần đã kêu tính tới mốc thời gian hiện tại (0..totalStations) */
  bellCount: number;
}

export interface ExamTimelineConfig {
  countdownStartMs: number;
  totalStations: number;
  reducedMotion: boolean;
  stationDurationMs?: number;
  transitionDurationMs?: number;
  countdownDurationMs?: number;
}

/**
 * Tính trạng thái chính xác của lượt chạy trạm tại mốc thời gian thực `nowMs`.
 * Không cộng dồn setInterval nên không bị lệch khi chuyển tab hoặc máy ngủ.
 * Nếu quay lại tab trễ, tự động nhảy đúng số trạm đã trôi qua.
 */
export function computeExamTimeline(
  nowMs: number,
  config: ExamTimelineConfig,
): ExamTimelineState {
  const stationDuration = config.stationDurationMs ?? STATION_DURATION_MS;
  const transitionDuration = config.reducedMotion
    ? 0
    : (config.transitionDurationMs ?? TRANSITION_DURATION_MS);
  const countdownDuration = config.countdownDurationMs ?? COUNTDOWN_DURATION_MS;
  const totalStations = Math.max(0, config.totalStations);

  if (totalStations === 0) {
    return {
      phase: 'finished',
      countdownSeconds: 0,
      stationIndex: 0,
      nextStationIndex: null,
      remainingMs: 0,
      progress: 1,
      isWarning: false,
      bellCount: 0,
    };
  }

  const examStartMs = config.countdownStartMs + countdownDuration;

  if (nowMs < examStartMs) {
    const remainingCountdownMs = Math.max(0, examStartMs - nowMs);
    return {
      phase: 'countdown',
      countdownSeconds: Math.max(1, Math.ceil(remainingCountdownMs / 1000)),
      stationIndex: 0,
      nextStationIndex: null,
      remainingMs: stationDuration,
      progress: 0,
      isWarning: false,
      bellCount: 0,
    };
  }

  const elapsed = nowMs - examStartMs;
  const cycleDuration = stationDuration + transitionDuration;
  const totalExamDuration = (totalStations - 1) * cycleDuration + stationDuration;

  if (elapsed >= totalExamDuration) {
    return {
      phase: 'finished',
      countdownSeconds: 0,
      stationIndex: totalStations - 1,
      nextStationIndex: null,
      remainingMs: 0,
      progress: 1,
      isWarning: false,
      bellCount: totalStations,
    };
  }

  const stationIndex = Math.min(totalStations - 1, Math.floor(elapsed / cycleDuration));
  const offsetInCycle = elapsed - stationIndex * cycleDuration;

  if (offsetInCycle < stationDuration) {
    const remainingMs = Math.max(0, stationDuration - offsetInCycle);
    const progress = Math.min(1, Math.max(0, offsetInCycle / stationDuration));
    return {
      phase: 'station',
      countdownSeconds: 0,
      stationIndex,
      nextStationIndex: null,
      remainingMs,
      progress,
      isWarning: remainingMs <= WARNING_THRESHOLD_MS,
      bellCount: stationIndex,
    };
  }

  // Đang trong animation trượt ngang 0,8 giây sang trạm tiếp theo.
  // Đồng hồ trạm mới chưa bắt đầu chạy cho đến khi animation kết thúc.
  return {
    phase: 'transition',
    countdownSeconds: 0,
    stationIndex,
    nextStationIndex: Math.min(totalStations - 1, stationIndex + 1),
    remainingMs: stationDuration,
    progress: 0,
    isWarning: false,
    bellCount: stationIndex + 1,
  };
}

export function formatRemainingSeconds(remainingMs: number): string {
  const sec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins > 0) {
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  }
  return `${sec}s`;
}
