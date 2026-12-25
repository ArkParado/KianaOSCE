import type { ExamSession } from '../types';
import { getStructureFilterTagForAnswer } from '../shared/grading';

export type BadgeRarity = 'common' | 'rare' | 'epic';

export interface ClawdBadgeStatus {
  id: string;
  title: string;
  description: string;
  gifId: string;
  rarity: BadgeRarity;
  unlocked: boolean;
  progress: number;
  target: number;
}

export interface StudyDayActivity {
  dateKey: string;
  dayLabel: string;
  sessionsCount: number;
  isToday: boolean;
}

export interface StudyProfile {
  currentStreak: number;
  longestStreak: number;
  studiedToday: boolean;
  last7Days: StudyDayActivity[];
  totalSessions: number;
  totalStations: number;
  totalQuestions: number;
  totalCorrect: number;
  accuracyPct: number;
  onlineSessionsCount: number;
  perfectRunsCount: number;
  badges: ClawdBadgeStatus[];
  unlockedCount: number;
  totalBadges: number;
}

const VI_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/**
 * Chuyển mốc thời gian sang chuỗi ngày địa phương YYYY-MM-DD để tính chuỗi ngày chính xác theo múi giờ người dùng.
 */
export function toLocalDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysToLocalDate(baseMs: number, deltaDays: number): Date {
  const d = new Date(baseMs);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + deltaDays);
  return d;
}

function parseDateKeyToMiddayMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0).getTime();
}

function isLateNightTimestamp(ms: number): boolean {
  const d = new Date(ms);
  const hour = d.getHours();
  return hour >= 23 || hour < 4 || (hour === 4 && d.getMinutes() === 0);
}

/**
 * Tính toán toàn bộ thống kê chuỗi ngày ôn thi (Study Streak) và 10 huy hiệu Clawd từ danh sách lượt thi.
 */
export function computeStudyProfile(
  sessions: ExamSession[],
  nowMs: number = Date.now(),
): StudyProfile {
  const dayCounts = new Map<string, number>();

  let totalStations = 0;
  let totalQuestions = 0;
  let totalCorrect = 0;
  let onlineSessionsCount = 0;
  let perfectRunsCount = 0;
  let nightOwlCount = 0;
  let typingMasterCount = 0;
  let vascularCorrect = 0;
  let nerveCorrect = 0;

  for (const s of sessions) {
    const key = toLocalDateKey(s.completedAt);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);

    totalStations += s.stationOrder.length;
    totalQuestions += s.totalQuestions;
    totalCorrect += s.correctCount;

    if (s.isOnlineSession) {
      onlineSessionsCount += 1;
    }
    if (s.totalQuestions >= 5 && s.correctCount === s.totalQuestions) {
      perfectRunsCount += 1;
    }
    if (isLateNightTimestamp(s.completedAt)) {
      nightOwlCount += 1;
    }
    if (
      s.mode === 'typing' &&
      s.totalQuestions >= 5 &&
      s.correctCount / s.totalQuestions >= 0.8
    ) {
      typingMasterCount += 1;
    }

    for (const sr of s.stationResults) {
      for (const qr of sr.questionResults) {
        if (!qr.isCorrect) continue;
        const tag = getStructureFilterTagForAnswer(qr.correctAnswer);
        if (tag === 'vascular') vascularCorrect += 1;
        if (tag === 'nerve') nerveCorrect += 1;
      }
    }
  }

  // Tính chuỗi ngày dài nhất (longestStreak) trên toàn bộ lịch sử
  const sortedDayKeys = Array.from(dayCounts.keys()).sort();
  let longestStreak = 0;
  let runningStreak = 0;
  let prevDayMs: number | null = null;

  for (const key of sortedDayKeys) {
    const curMs = parseDateKeyToMiddayMs(key);
    if (prevDayMs !== null) {
      const diffDays = Math.round((curMs - prevDayMs) / (24 * 60 * 60 * 1000));
      runningStreak = diffDays === 1 ? runningStreak + 1 : 1;
    } else {
      runningStreak = 1;
    }
    if (runningStreak > longestStreak) longestStreak = runningStreak;
    prevDayMs = curMs;
  }

  // Tính chuỗi hiện tại (currentStreak): cho phép tiếp nối nếu đã học hôm nay HOẶC hôm qua
  const todayKey = toLocalDateKey(nowMs);
  const studiedToday = (dayCounts.get(todayKey) ?? 0) > 0;
  let currentStreak = 0;
  let cursorOffset = studiedToday ? 0 : -1;

  while (true) {
    const d = addDaysToLocalDate(nowMs, cursorOffset);
    const k = toLocalDateKey(d.getTime());
    if ((dayCounts.get(k) ?? 0) > 0) {
      currentStreak += 1;
      cursorOffset -= 1;
    } else {
      break;
    }
  }

  // 7 ngày gần nhất (từ 6 ngày trước đến hôm nay)
  const last7Days: StudyDayActivity[] = [];
  for (let offset = -6; offset <= 0; offset++) {
    const d = addDaysToLocalDate(nowMs, offset);
    const key = toLocalDateKey(d.getTime());
    last7Days.push({
      dateKey: key,
      dayLabel: VI_WEEKDAYS[d.getDay()],
      sessionsCount: dayCounts.get(key) ?? 0,
      isToday: offset === 0,
    });
  }

  const accuracyPct =
    totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

  const badgeDefs: Array<Omit<ClawdBadgeStatus, 'unlocked'>> = [
    {
      id: 'first_run',
      title: 'Tân binh Chạy trạm',
      description: 'Hoàn thành lượt chạy trạm đầu tiên',
      gifId: '283_sport_sprint_start',
      rarity: 'common',
      progress: Math.min(1, sessions.length),
      target: 1,
    },
    {
      id: 'perfect_score',
      title: 'Bác sĩ 10 điểm',
      description: 'Đạt 100% điểm tuyệt đối (tối thiểu 5 câu)',
      gifId: '276_sport_podium',
      rarity: 'epic',
      progress: Math.min(1, perfectRunsCount),
      target: 1,
    },
    {
      id: 'night_owl',
      title: 'Cú đêm St. Freya',
      description: 'Hoàn thành 1 lượt ôn trong khung 23:00 – 04:00',
      gifId: '390_sea_day_night',
      rarity: 'rare',
      progress: Math.min(1, nightOwlCount),
      target: 1,
    },
    {
      id: 'streak_3',
      title: 'Chuỗi lửa 3 ngày',
      description: 'Duy trì ôn thi 3 ngày liên tiếp',
      gifId: '344_cos_dragon_fire',
      rarity: 'common',
      progress: Math.min(3, longestStreak),
      target: 3,
    },
    {
      id: 'streak_7',
      title: 'Kỷ luật Thép',
      description: 'Duy trì chuỗi ôn thi 7 ngày liên tiếp',
      gifId: '295_cos_knight_shield',
      rarity: 'epic',
      progress: Math.min(7, longestStreak),
      target: 7,
    },
    {
      id: 'typing_master',
      title: 'Bậc thầy Gõ tay',
      description: 'Đạt từ 80% trở lên ở chế độ Gõ tay (≥ 5 câu)',
      gifId: '018_desk_typing',
      rarity: 'rare',
      progress: Math.min(1, typingMasterCount),
      target: 1,
    },
    {
      id: 'online_gladiator',
      title: 'Đấu sĩ Phòng thi',
      description: 'Hoàn thành ít nhất 1 trận Thi đấu Online',
      gifId: '247_sport_fencing',
      rarity: 'rare',
      progress: Math.min(1, onlineSessionsCount),
      target: 1,
    },
    {
      id: 'vascular_ace',
      title: 'Sát thủ Mạch máu',
      description: 'Trả lời đúng tích lũy 25 chi tiết Mạch máu',
      gifId: '310_cos_doctor_stethoscope',
      rarity: 'rare',
      progress: Math.min(25, vascularCorrect),
      target: 25,
    },
    {
      id: 'nerve_ace',
      title: 'Chuyên gia Thần kinh',
      description: 'Trả lời đúng tích lũy 20 chi tiết Thần kinh',
      gifId: '313_cos_mad_lightning',
      rarity: 'rare',
      progress: Math.min(20, nerveCorrect),
      target: 20,
    },
    {
      id: 'century_stations',
      title: 'Cựu chiến binh 100 Trạm',
      description: 'Vượt qua tổng cộng 100 trạm thi tích lũy',
      gifId: '304_cos_royal_knighting',
      rarity: 'epic',
      progress: Math.min(100, totalStations),
      target: 100,
    },
  ];

  const badges: ClawdBadgeStatus[] = badgeDefs.map((b) => ({
    ...b,
    unlocked: b.progress >= b.target,
  }));

  const unlockedCount = badges.filter((b) => b.unlocked).length;

  return {
    currentStreak,
    longestStreak,
    studiedToday,
    last7Days,
    totalSessions: sessions.length,
    totalStations,
    totalQuestions,
    totalCorrect,
    accuracyPct,
    onlineSessionsCount,
    perfectRunsCount,
    badges,
    unlockedCount,
    totalBadges: badges.length,
  };
}

/**
 * Tìm các huy hiệu vừa mới được mở khóa sau khi thêm lượt thi mới.
 */
export function findNewlyUnlockedBadges(
  prevSessions: ExamSession[],
  nextSessions: ExamSession[],
  nowMs: number = Date.now(),
): ClawdBadgeStatus[] {
  const before = computeStudyProfile(prevSessions, nowMs);
  const after = computeStudyProfile(nextSessions, nowMs);
  const unlockedBefore = new Set(before.badges.filter((b) => b.unlocked).map((b) => b.id));
  return after.badges.filter((b) => b.unlocked && !unlockedBefore.has(b.id));
}
