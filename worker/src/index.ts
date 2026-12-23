import { ExamRoomDO } from './examRoomDO';
import {
  INVITE_CODE_ALPHABET,
  isValidRoomCode,
  normalizeRoomCode,
  type CustomDeckUploadPayload,
} from '../../src/shared/onlineProtocol';

export { ExamRoomDO };

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(data: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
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
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (pathname === '/' || pathname === '/health') {
      return jsonResponse({
        ok: true,
        service: 'kiana-osce-room-worker',
        serverNowMs: Date.now(),
      });
    }

    // Tạo phòng mới: trả về mã mời 6 ký tự + token chủ phòng
    if (pathname === '/api/rooms' && request.method === 'POST') {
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
          );
        }
      }

      return jsonResponse(
        { error: 'Không thể khởi tạo mã phòng lúc này, vui lòng thử lại.' },
        503,
      );
    }

    // Bộ đề tự tạo cho phòng Online: tải lên & phục vụ ảnh tách biệt trong Durable Object SQLite
    const customDeckMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)\/custom-deck$/);
    if (customDeckMatch && request.method === 'POST') {
      const code = normalizeRoomCode(customDeckMatch[1]);
      if (!isValidRoomCode(code)) {
        return jsonResponse({ error: 'Mã phòng không hợp lệ (cần đúng 6 ký tự).' }, 400);
      }
      let payload: CustomDeckUploadPayload;
      try {
        payload = (await request.json()) as CustomDeckUploadPayload;
      } catch {
        return jsonResponse({ error: 'Dữ liệu bộ đề không đúng định dạng JSON.' }, 400);
      }
      const stub = env.EXAM_ROOMS.getByName(code);
      const res = await stub.uploadCustomDeck(payload);
      if (!res.ok) {
        return jsonResponse({ error: res.error }, res.status);
      }
      return jsonResponse({ ok: true, summary: res.summary }, 200);
    }

    const customImgMatch = pathname.match(
      /^\/api\/rooms\/([A-Za-z0-9]+)\/custom-images\/([A-Za-z0-9_-]+)$/,
    );
    if (customImgMatch && request.method === 'GET') {
      const code = normalizeRoomCode(customImgMatch[1]);
      if (!isValidRoomCode(code)) {
        return jsonResponse({ error: 'Mã phòng không hợp lệ.' }, 400);
      }
      const stub = env.EXAM_ROOMS.getByName(code);
      const img = await stub.getCustomImage(customImgMatch[2]);
      if (!img) {
        return jsonResponse({ error: 'Không tìm thấy ảnh trạm.' }, 404);
      }
      return new Response(img.data, {
        status: 200,
        headers: {
          'Content-Type': img.mimeType,
          'Cache-Control': 'private, max-age=3600',
          ...CORS_HEADERS,
        },
      });
    }

    // Kiểm tra thông tin phòng hoặc kết nối WebSocket: /api/rooms/:code(/ws)
    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)(\/ws)?$/);
    if (roomMatch) {
      const code = normalizeRoomCode(roomMatch[1]);
      if (!isValidRoomCode(code)) {
        return jsonResponse({ error: 'Mã phòng không hợp lệ (cần đúng 6 ký tự).' }, 400);
      }

      const stub = env.EXAM_ROOMS.getByName(code);
      const isWs = Boolean(roomMatch[2]);

      if (isWs) {
        const upgradeHeader = request.headers.get('Upgrade');
        if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
          return jsonResponse({ error: 'Yêu cầu kết nối WebSocket.' }, 426);
        }
        return stub.fetch(request);
      }

      if (request.method === 'GET') {
        const summary = await stub.getRoomSummary();
        if (!summary.exists) {
          return jsonResponse({ exists: false, error: 'Không tìm thấy phòng với mã mời này.' }, 404);
        }
        return jsonResponse(summary);
      }
    }

    return jsonResponse({ error: 'Không tìm thấy endpoint.' }, 404);
  },
} satisfies ExportedHandler<Env>;
