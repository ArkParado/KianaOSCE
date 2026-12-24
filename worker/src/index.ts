import { ExamRoomDO } from './examRoomDO';
import {
  INVITE_CODE_ALPHABET,
  isValidRoomCode,
  normalizeRoomCode,
  type CustomDeckUploadPayload,
} from '../../src/shared/onlineProtocol';
import {
  SlidingWindowRateLimiter,
  buildCorsHeaders,
  extractClientIp,
  isOriginAllowed,
} from './security';

export { ExamRoomDO };

const rateLimiter = new SlidingWindowRateLimiter(2000);

const CREATE_ROOM_LIMIT = 12; // tối đa 12 phòng / 5 phút / IP
const CREATE_ROOM_WINDOW_MS = 5 * 60 * 1000;
const CUSTOM_DECK_LIMIT = 20; // tối đa 20 lần tải bộ đề / 5 phút / IP
const CUSTOM_DECK_WINDOW_MS = 5 * 60 * 1000;
const ROOM_INFO_LIMIT = 60; // tối đa 60 lần tra mã phòng / phút / IP
const ROOM_INFO_WINDOW_MS = 60 * 1000;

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

    // Kiểm tra Origin hợp lệ cho mọi API mutating & WebSocket (trừ ảnh <img> GET không mang Origin)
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
} satisfies ExportedHandler<Env>;
