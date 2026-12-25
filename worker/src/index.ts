import { ExamRoomDO } from './examRoomDO';
import {
  INVITE_CODE_ALPHABET,
  isValidRoomCode,
  normalizeRoomCode,
  type CustomDeckUploadPayload,
  type PublicRoomListing,
} from '../../src/shared/onlineProtocol';
import { queryCrowdTraps } from './d1Analytics';
import {
  handleGetDailyChallenge,
  handleGetDailyLeaderboard,
  handleSubmitDailyChallenge,
} from './dailyHandler';
import { handlePullProgressSync, handlePushProgressSync } from './progressSyncHandler';
import {
  SlidingWindowRateLimiter,
  buildCorsHeaders,
  extractClientIp,
  isOriginAllowed,
} from './security';
import {
  handleGetSharedDeck,
  handleGetSharedDeckImage,
  handleShareDeck,
} from './sharedDecksHandler';

export { ExamRoomDO };

const rateLimiter = new SlidingWindowRateLimiter(3000);

const CREATE_ROOM_LIMIT = 12; // tối đa 12 phòng / 5 phút / IP
const CREATE_ROOM_WINDOW_MS = 5 * 60 * 1000;
const CUSTOM_DECK_LIMIT = 20; // tối đa 20 lần tải bộ đề / 5 phút / IP
const CUSTOM_DECK_WINDOW_MS = 5 * 60 * 1000;
const ROOM_INFO_LIMIT = 60; // tối đa 60 lần tra mã phòng / phút / IP
const ROOM_INFO_WINDOW_MS = 60 * 1000;
const DAILY_SUBMIT_LIMIT = 10; // tối đa 10 lượt nộp thử thách ngày / 10 phút / IP
const DAILY_SUBMIT_WINDOW_MS = 10 * 60 * 1000;
const SHARE_DECK_LIMIT = 8; // tối đa 8 bộ đề chia sẻ / 10 phút / IP
const SHARE_DECK_WINDOW_MS = 10 * 60 * 1000;
const SYNC_PUSH_LIMIT = 10; // tối đa 10 lần tạo mã đồng bộ / 10 phút / IP
const SYNC_PUSH_WINDOW_MS = 10 * 60 * 1000;
const SYNC_PULL_LIMIT = 30; // tối đa 30 lần tra mã đồng bộ / phút / IP
const SYNC_PULL_WINDOW_MS = 60 * 1000;

function getExtraAllowedOrigins(env: Env): string | undefined {
  const maybe = (env as unknown as { ALLOWED_ORIGINS?: unknown }).ALLOWED_ORIGINS;
  return typeof maybe === 'string' ? maybe : undefined;
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
      ...(extraHeaders ?? {}),
    },
  });
}

function generateInviteCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += INVITE_CODE_ALPHABET[bytes[i] % INVITE_CODE_ALPHABET.length];
  }
  return code;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const extraOrigins = getExtraAllowedOrigins(env);
    const corsHeaders = buildCorsHeaders(origin, extraOrigins);

    if (request.method === 'OPTIONS') {
      if (!isOriginAllowed(origin, extraOrigins)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/' || pathname === '/health') {
      return jsonResponse(
        {
          ok: true,
          service: 'kiana-osce-room-worker',
          serverNowMs: Date.now(),
        },
        200,
        buildCorsHeaders(origin, extraOrigins, { allowAnyOrigin: true }),
      );
    }

    // Ảnh chia sẻ & ảnh phòng tự tạo: đặt TRƯỚC bước kiểm tra Origin để thẻ <img> không mang Origin vẫn load được
    const sharedDeckImgMatch = pathname.match(
      /^\/api\/decks\/([A-Za-z0-9-]+)\/images\/([A-Za-z0-9_-]+)$/,
    );
    if (sharedDeckImgMatch && request.method === 'GET') {
      return handleGetSharedDeckImage(
        sharedDeckImgMatch[1],
        sharedDeckImgMatch[2],
        origin,
        extraOrigins,
        env,
      );
    }

    const customImgMatch = pathname.match(
      /^\/api\/rooms\/([A-Za-z0-9]+)\/custom-images\/([A-Za-z0-9_-]+)$/,
    );
    if (customImgMatch && request.method === 'GET') {
      const code = normalizeRoomCode(customImgMatch[1]);
      if (!isValidRoomCode(code)) {
        return jsonResponse({ error: 'Mã phòng không hợp lệ.' }, 400, corsHeaders);
      }
      const stub = env.EXAM_ROOMS.getByName(code);
      const img = await stub.getCustomImage(customImgMatch[2]);
      if (!img) {
        return jsonResponse({ error: 'Không tìm thấy ảnh trạm.' }, 404, corsHeaders);
      }
      return new Response(img.data, {
        status: 200,
        headers: {
          'Content-Type': img.mimeType,
          'Cache-Control': 'private, max-age=3600',
          ...buildCorsHeaders(origin, extraOrigins, { crossOriginResource: true }),
        },
      });
    }

    if (origin && !isOriginAllowed(origin, extraOrigins)) {
      return jsonResponse(
        { error: 'Nguồn truy cập (Origin) không được phép kết nối máy chủ phòng thi.' },
        403,
        corsHeaders,
      );
    }

    const clientIp = extractClientIp(request);

    // Tạo phòng mới: trả về mã mời 6 ký tự + token chủ phòng
    if (pathname === '/api/rooms' && request.method === 'POST') {
      const rl = rateLimiter.check(
        `create:${clientIp}`,
        CREATE_ROOM_LIMIT,
        CREATE_ROOM_WINDOW_MS,
      );
      if (!rl.allowed) {
        return jsonResponse(
          {
            error: `Bạn đang tạo phòng quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSec} giây.`,
          },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }

      let hostName = 'Chủ phòng';
      try {
        const body = (await request.json()) as { hostName?: string };
        if (body && typeof body.hostName === 'string' && body.hostName.trim()) {
          hostName = Array.from(body.hostName.trim().replace(/\s+/g, ' '))
            .slice(0, 32)
            .join('')
            .trim();
        }
      } catch {
        // Cho phép body trống
      }

      for (let attempt = 0; attempt < 6; attempt++) {
        const roomCode = generateInviteCode();
        const stub = env.EXAM_ROOMS.getByName(roomCode);
        const created = await stub.createRoom(roomCode, hostName);
        if (created.ok) {
          return jsonResponse(
            {
              roomCode,
              playerId: created.playerId,
              playerToken: created.playerToken,
            },
            201,
            corsHeaders,
          );
        }
      }

      return jsonResponse(
        { error: 'Không thể khởi tạo mã phòng lúc này, vui lòng thử lại.' },
        503,
        corsHeaders,
      );
    }

    // Sảnh Phòng Công Khai (ĐẶT TRƯỚC regex /api/rooms/:code vì "PUBLIC" cũng dài 6 ký tự!)
    if (pathname === '/api/rooms/public' && request.method === 'GET') {
      const rl = rateLimiter.check(`pub:${clientIp}`, ROOM_INFO_LIMIT, ROOM_INFO_WINDOW_MS);
      if (!rl.allowed) {
        return jsonResponse(
          { error: `Quá nhiều lượt tải sảnh. Thử lại sau ${rl.retryAfterSec} giây.` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }
      const now = Date.now();
      const rows = await env.DB.prepare(
        `SELECT room_code, host_name, deck_id, deck_label, mode,
                station_count, station_duration_sec, participant_count, max_players,
                phase, updated_at
         FROM public_rooms
         WHERE expires_at > ?
         ORDER BY
           CASE phase WHEN 'lobby' THEN 0 WHEN 'countdown' THEN 1 ELSE 2 END,
           updated_at DESC
         LIMIT 30`,
      )
        .bind(now)
        .all<{
          room_code: string;
          host_name: string;
          deck_id: PublicRoomListing['deckId'];
          deck_label: string;
          mode: PublicRoomListing['mode'];
          station_count: number;
          station_duration_sec: number;
          participant_count: number;
          max_players: number;
          phase: PublicRoomListing['phase'];
          updated_at: number;
        }>();
      const rooms: PublicRoomListing[] = (rows.results ?? []).map((r) => ({
        roomCode: r.room_code,
        hostName: r.host_name,
        deckId: r.deck_id,
        deckLabel: r.deck_label,
        mode: r.mode,
        stationCount: r.station_count,
        stationDurationSec: r.station_duration_sec,
        participantCount: r.participant_count,
        maxPlayers: r.max_players,
        phase: r.phase,
        updatedAt: r.updated_at,
      }));
      return jsonResponse({ rooms, serverNowMs: now }, 200, corsHeaders);
    }

    // Xuất bảng điểm tổng hợp CSV (có BOM UTF-8 cho Excel Windows)
    const resultsCsvMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/results\.csv$/);
    if (resultsCsvMatch && request.method === 'GET') {
      const code = normalizeRoomCode(resultsCsvMatch[1]);
      if (!isValidRoomCode(code)) {
        return jsonResponse({ error: 'Mã phòng không hợp lệ.' }, 400, corsHeaders);
      }
      const token = url.searchParams.get('token') ?? '';
      const stub = env.EXAM_ROOMS.getByName(code);
      const res = await stub.exportResultsCsv(token);
      if (!res.ok) {
        return jsonResponse({ error: res.error }, res.status, corsHeaders);
      }
      return new Response(res.csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="KianaOSCE_KetQua_${res.roomCode}.csv"`,
          'Cache-Control': 'no-store',
          ...corsHeaders,
        },
      });
    }

    // Thử thách Hằng Ngày (Daily OSCE Challenge)
    if (pathname === '/api/daily' && request.method === 'GET') {
      return handleGetDailyChallenge(url, env, corsHeaders);
    }
    if (pathname === '/api/daily/leaderboard' && request.method === 'GET') {
      return handleGetDailyLeaderboard(url, env, corsHeaders);
    }
    if (pathname === '/api/daily/submit' && request.method === 'POST') {
      const rl = rateLimiter.check(
        `daily:${clientIp}`,
        DAILY_SUBMIT_LIMIT,
        DAILY_SUBMIT_WINDOW_MS,
      );
      if (!rl.allowed) {
        return jsonResponse(
          { error: `Bạn nộp bài quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSec} giây.` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }
      return handleSubmitDailyChallenge(request, env, corsHeaders);
    }

    // Bản đồ chi tiết hay sai toàn cộng đồng (Crowd Difficulty Analytics)
    if (pathname === '/api/analytics/traps' && request.method === 'GET') {
      const rl = rateLimiter.check(`traps:${clientIp}`, ROOM_INFO_LIMIT, ROOM_INFO_WINDOW_MS);
      if (!rl.allowed) {
        return jsonResponse(
          { error: `Quá nhiều lượt truy vấn. Thử lại sau ${rl.retryAfterSec} giây.` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }
      const limitParam = Number.parseInt(url.searchParams.get('limit') ?? '20', 10);
      const minParam = Number.parseInt(url.searchParams.get('minAttempts') ?? '2', 10);
      const data = await queryCrowdTraps(
        env.DB,
        Number.isFinite(limitParam) ? limitParam : 20,
        Number.isFinite(minParam) ? minParam : 2,
      );
      return jsonResponse(data, 200, corsHeaders);
    }

    // Kho Chia Sẻ Bộ Đề Bằng Mã Link (D1)
    if (pathname === '/api/decks/share' && request.method === 'POST') {
      const rl = rateLimiter.check(`share:${clientIp}`, SHARE_DECK_LIMIT, SHARE_DECK_WINDOW_MS);
      if (!rl.allowed) {
        return jsonResponse(
          { error: `Bạn chia sẻ bộ đề quá nhanh. Vui lòng chờ ${rl.retryAfterSec} giây.` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }
      return handleShareDeck(request, env, corsHeaders);
    }
    const sharedDeckMatch = pathname.match(/^\/api\/decks\/([A-Za-z0-9-]+)$/);
    if (sharedDeckMatch && request.method === 'GET') {
      const rl = rateLimiter.check(`deckget:${clientIp}`, ROOM_INFO_LIMIT, ROOM_INFO_WINDOW_MS);
      if (!rl.allowed) {
        return jsonResponse(
          { error: `Quá nhiều lượt tải bộ đề. Thử lại sau ${rl.retryAfterSec} giây.` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }
      return handleGetSharedDeck(sharedDeckMatch[1], url, env, corsHeaders);
    }

    // Mã Đồng Bộ Tiến Độ 1-Click (Laptop <-> Điện thoại)
    if (pathname === '/api/sync/push' && request.method === 'POST') {
      const rl = rateLimiter.check(`syncpush:${clientIp}`, SYNC_PUSH_LIMIT, SYNC_PUSH_WINDOW_MS);
      if (!rl.allowed) {
        return jsonResponse(
          { error: `Bạn tạo mã đồng bộ quá nhanh. Thử lại sau ${rl.retryAfterSec} giây.` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }
      return handlePushProgressSync(request, env, corsHeaders);
    }
    const syncPullMatch = pathname.match(/^\/api\/sync\/([A-Za-z0-9-]+)$/);
    if (syncPullMatch && request.method === 'GET') {
      const rl = rateLimiter.check(`syncpull:${clientIp}`, SYNC_PULL_LIMIT, SYNC_PULL_WINDOW_MS);
      if (!rl.allowed) {
        return jsonResponse(
          { error: `Quá nhiều lượt tra mã đồng bộ. Thử lại sau ${rl.retryAfterSec} giây.` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }
      return handlePullProgressSync(syncPullMatch[1], env, corsHeaders);
    }

    // Bộ đề tự tạo cho phòng Online: tải lên & phục vụ ảnh tách biệt trong Durable Object SQLite
    const customDeckMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/custom-deck$/);
    if (customDeckMatch && request.method === 'POST') {
      const rl = rateLimiter.check(
        `deck:${clientIp}`,
        CUSTOM_DECK_LIMIT,
        CUSTOM_DECK_WINDOW_MS,
      );
      if (!rl.allowed) {
        return jsonResponse(
          {
            error: `Bạn tải bộ đề lên quá nhiều lần. Vui lòng chờ ${rl.retryAfterSec} giây.`,
          },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) },
        );
      }

      const code = normalizeRoomCode(customDeckMatch[1]);
      if (!isValidRoomCode(code)) {
        return jsonResponse(
          { error: 'Mã phòng không hợp lệ (cần đúng 6 ký tự).' },
          400,
          corsHeaders,
        );
      }
      let payload: CustomDeckUploadPayload;
      try {
        payload = (await request.json()) as CustomDeckUploadPayload;
      } catch {
        return jsonResponse(
          { error: 'Dữ liệu bộ đề không đúng định dạng JSON.' },
          400,
          corsHeaders,
        );
      }
      const stub = env.EXAM_ROOMS.getByName(code);
      const res = await stub.uploadCustomDeck(payload);
      if (!res.ok) {
        return jsonResponse({ error: res.error }, res.status, corsHeaders);
      }
      return jsonResponse({ ok: true, summary: res.summary }, 200, corsHeaders);
    }

    // Kiểm tra thông tin phòng hoặc kết nối WebSocket: /api/rooms/:code(/ws)
    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)(\/ws)?$/);
    if (roomMatch) {
      const code = normalizeRoomCode(roomMatch[1]);
      if (!isValidRoomCode(code)) {
        return jsonResponse(
          { error: 'Mã phòng không hợp lệ (cần đúng 6 ký tự).' },
          400,
          corsHeaders,
        );
      }

      const stub = env.EXAM_ROOMS.getByName(code);
      const isWs = Boolean(roomMatch[2]);

      if (isWs) {
        const upgradeHeader = request.headers.get('Upgrade');
        if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
          return jsonResponse({ error: 'Yêu cầu kết nối WebSocket.' }, 426, corsHeaders);
        }
        return stub.fetch(request);
      }

      if (request.method === 'GET') {
        const rl = rateLimiter.check(
          `info:${clientIp}`,
          ROOM_INFO_LIMIT,
          ROOM_INFO_WINDOW_MS,
        );
        if (!rl.allowed) {
          return jsonResponse(
            { error: `Quá nhiều lượt kiểm tra mã phòng. Thử lại sau ${rl.retryAfterSec} giây.` },
            429,
            corsHeaders,
            { 'Retry-After': String(rl.retryAfterSec) },
          );
        }
        const summary = await stub.getRoomSummary();
        if (!summary.exists) {
          return jsonResponse(
            { exists: false, error: 'Không tìm thấy phòng với mã mời này.' },
            404,
            corsHeaders,
          );
        }
        return jsonResponse(summary, 200, corsHeaders);
      }
    }

    return jsonResponse({ error: 'Không tìm thấy endpoint.' }, 404, corsHeaders);
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const now = Date.now();
    try {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM public_rooms WHERE expires_at <= ?').bind(now),
        env.DB.prepare(
          'DELETE FROM shared_deck_images WHERE deck_code IN (SELECT deck_code FROM shared_decks WHERE expires_at <= ?)',
        ).bind(now),
        env.DB.prepare('DELETE FROM shared_decks WHERE expires_at <= ?').bind(now),
        env.DB.prepare('DELETE FROM progress_sync_snapshots WHERE expires_at <= ?').bind(now),
      ]);
    } catch {
      // Cron cleanup best-effort
    }
  },
} satisfies ExportedHandler<Env>;
