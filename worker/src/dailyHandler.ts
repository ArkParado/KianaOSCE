import { isValidClawdGifId } from '../../src/shared/clawdGifCatalog';
import {
  generateDailyChallengeSet,
  getVietnamDateKey,
  gradeDailySubmission,
  isValidDayKey,
  toPublicDailyChallenge,
} from '../../src/shared/dailyChallenge';
import type {
  DailyChallengePayload,
  DailyLeaderboardEntry,
  DailySubmitResponse,
  OnlineExamMode,
} from '../../src/shared/onlineProtocol';
import { recordCrowdItemsToD1 } from './d1Analytics';

interface RawDailyAttemptRow {
  id: string;
  player_name: string;
  avatar_gif_id: string | null;
  correct_count: number;
  total_questions: number;
  score10: number;
  duration_sec: number;
  submitted_at: number;
}

function jsonRes(data: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

function sanitizeDailyName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  return Array.from(cleaned).slice(0, 32).join('').trim();
}

function parseMode(raw: string | null): OnlineExamMode {
  return raw === 'typing' ? 'typing' : 'mcq';
}

async function fetchLeaderboard(
  db: D1Database,
  dayKey: string,
  mode: OnlineExamMode,
  limit: number = 50,
): Promise<{ entries: DailyLeaderboardEntry[]; totalEntries: number }> {
  const countRow = await db
    .prepare('SELECT COUNT(*) AS cnt FROM daily_attempts WHERE day_key = ? AND mode = ?')
    .bind(dayKey, mode)
    .first<{ cnt: number }>();

  const rowsRes = await db
    .prepare(
      `SELECT id, player_name, avatar_gif_id, correct_count, total_questions,
              score10, duration_sec, submitted_at
       FROM daily_attempts
       WHERE day_key = ? AND mode = ?
       ORDER BY correct_count DESC, duration_sec ASC, submitted_at ASC
       LIMIT ?`,
    )
    .bind(dayKey, mode, limit)
    .all<RawDailyAttemptRow>();

  const rawRows = rowsRes.results ?? [];
  const entries: DailyLeaderboardEntry[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const prev = i > 0 ? rawRows[i - 1] : null;
    const rank =
      prev &&
      prev.correct_count === r.correct_count &&
      prev.duration_sec === r.duration_sec
        ? entries[i - 1].rank
        : i + 1;
    entries.push({
      id: r.id,
      rank,
      playerName: r.player_name,
      avatarGifId: r.avatar_gif_id,
      correctCount: r.correct_count,
      totalQuestions: r.total_questions,
      score10: r.score10,
      durationSec: r.duration_sec,
      submittedAt: r.submitted_at,
    });
  }

  return {
    entries,
    totalEntries: Number(countRow?.cnt ?? entries.length),
  };
}

export async function handleGetDailyChallenge(
  url: URL,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const mode = parseMode(url.searchParams.get('mode'));
  const dayKey = getVietnamDateKey(Date.now());
  const internal = generateDailyChallengeSet(dayKey, mode);
  const publicSet = toPublicDailyChallenge(internal);
  const { entries, totalEntries } = await fetchLeaderboard(env.DB, dayKey, mode, 50);

  const payload: DailyChallengePayload = {
    ...publicSet,
    leaderboard: entries,
    totalEntries,
  };
  return jsonRes(payload, 200, corsHeaders);
}

export async function handleGetDailyLeaderboard(
  url: URL,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const mode = parseMode(url.searchParams.get('mode'));
  const reqDay = url.searchParams.get('day') ?? '';
  const dayKey = isValidDayKey(reqDay) ? reqDay : getVietnamDateKey(Date.now());
  const { entries, totalEntries } = await fetchLeaderboard(env.DB, dayKey, mode, 50);
  return jsonRes({ dayKey, mode, leaderboard: entries, totalEntries }, 200, corsHeaders);
}

export async function handleSubmitDailyChallenge(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  let body: {
    dayKey?: unknown;
    mode?: unknown;
    playerName?: unknown;
    avatarGifId?: unknown;
    durationSec?: unknown;
    answers?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonRes({ error: 'Dữ liệu nộp bài không đúng định dạng JSON.' }, 400, corsHeaders);
  }

  const todayKey = getVietnamDateKey(Date.now());
  const reqDay = typeof body.dayKey === 'string' ? body.dayKey.trim() : '';
  if (reqDay !== todayKey) {
    return jsonRes(
      {
        error: `Đề thử thách ngày ${reqDay || '(trống)'} đã hết hạn. Vui lòng tải lại đề hôm nay (${todayKey}).`,
        code: 'DAILY_DAY_EXPIRED',
      },
      409,
      corsHeaders,
    );
  }

  const mode: OnlineExamMode = body.mode === 'typing' ? 'typing' : 'mcq';
  const playerName = sanitizeDailyName(body.playerName);
  if (!playerName) {
    return jsonRes({ error: 'Vui lòng nhập biệt danh trước khi nộp bài.' }, 400, corsHeaders);
  }

  const avatarGifId =
    typeof body.avatarGifId === 'string' && isValidClawdGifId(body.avatarGifId)
      ? body.avatarGifId
      : null;

  const rawDuration =
    typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
      ? Math.round(body.durationSec)
      : 450;
  const durationSec = Math.max(5, Math.min(900, rawDuration));

  const answers: Record<string, string | null | undefined> = {};
  if (body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)) {
    for (const [k, v] of Object.entries(body.answers as Record<string, unknown>)) {
      if (typeof v === 'string') {
        answers[k] = v.slice(0, 200);
      } else if (v === null) {
        answers[k] = null;
      }
    }
  }

  const internal = generateDailyChallengeSet(todayKey, mode);
  const graded = gradeDailySubmission(internal, answers);
  const attemptId = crypto.randomUUID();
  const submittedAt = Date.now();

  await env.DB.prepare(
    `INSERT INTO daily_attempts (
      id, day_key, mode, player_name, avatar_gif_id,
      correct_count, total_questions, score10, duration_sec, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      attemptId,
      todayKey,
      mode,
      playerName,
      avatarGifId,
      graded.correctCount,
      graded.totalQuestions,
      graded.score10,
      durationSec,
      submittedAt,
    )
    .run();

  // Ghi nhận thống kê độ khó cộng đồng ẩn danh (không chặn nếu lỗi)
  try {
    await recordCrowdItemsToD1(env.DB, graded.gradedCrowdItems, submittedAt);
  } catch {
    // ignore analytics error
  }

  const aheadRow = await env.DB.prepare(
    `SELECT COUNT(*) AS ahead
     FROM daily_attempts
     WHERE day_key = ? AND mode = ?
       AND (
         correct_count > ?
         OR (correct_count = ? AND duration_sec < ?)
       )`,
  )
    .bind(todayKey, mode, graded.correctCount, graded.correctCount, durationSec)
    .first<{ ahead: number }>();
  const rank = Number(aheadRow?.ahead ?? 0) + 1;

  const { entries, totalEntries } = await fetchLeaderboard(env.DB, todayKey, mode, 50);

  const responsePayload: DailySubmitResponse = {
    ok: true,
    attemptId,
    dayKey: todayKey,
    mode,
    rank,
    totalEntries,
    correctCount: graded.correctCount,
    totalQuestions: graded.totalQuestions,
    score10: graded.score10,
    durationSec,
    review: graded.review,
    leaderboard: entries,
  };
  return jsonRes(responsePayload, 200, corsHeaders);
}
