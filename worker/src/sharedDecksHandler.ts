import {
  INVITE_CODE_ALPHABET,
  isValidDeckCode,
  normalizeDeckCode,
  type CustomDeckUploadItem,
  type SharedDeckMetadata,
  type SharedDeckStationMetadata,
} from '../../src/shared/onlineProtocol';
import {
  CUSTOM_DATA_URL_RE,
  CUSTOM_STATION_ID_RE,
  MAX_CUSTOM_IMAGE_B64_CHARS,
  MAX_CUSTOM_ITEMS_PER_STATION,
  MAX_CUSTOM_STATIONS,
  MAX_CUSTOM_TOTAL_B64_CHARS,
  decodeBase64ToBytes,
} from './customDeckStorage';
import { buildCorsHeaders } from './security';

const SHARED_DECK_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 ngày
const SHARED_DECK_RENEW_THRESHOLD_MS = 30 * 24 * 60 * 60 * 1000;

interface ShareDeckStationInput {
  title?: unknown;
  imageDataUrl?: unknown;
  explanation?: unknown;
  annotations?: unknown;
  items?: unknown;
}

interface ShareDeckPayloadInput {
  title?: unknown;
  authorName?: unknown;
  stations?: unknown;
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

function generateDeckCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += INVITE_CODE_ALPHABET[bytes[i] % INVITE_CODE_ALPHABET.length];
  }
  return code;
}

function sanitizeText(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  const safe = Array.from(cleaned).slice(0, maxLen).join('').trim();
  return safe || fallback;
}

function sanitizeAnnotations(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  const safe: unknown[] = [];
  for (const a of raw.slice(0, 60)) {
    if (!a || typeof a !== 'object') continue;
    const obj = a as Record<string, unknown>;
    if (obj.type === 'pin' && typeof obj.x === 'number' && typeof obj.y === 'number') {
      safe.push({
        id: typeof obj.id === 'string' ? obj.id.slice(0, 48) : `pin-${safe.length + 1}`,
        type: 'pin',
        x: Math.max(0, Math.min(1, obj.x)),
        y: Math.max(0, Math.min(1, obj.y)),
        number:
          typeof obj.number === 'number' && Number.isFinite(obj.number)
            ? Math.round(obj.number)
            : safe.length + 1,
      });
    } else if (
      obj.type === 'arrow' &&
      typeof obj.x1 === 'number' &&
      typeof obj.y1 === 'number' &&
      typeof obj.x2 === 'number' &&
      typeof obj.y2 === 'number'
    ) {
      safe.push({
        id: typeof obj.id === 'string' ? obj.id.slice(0, 48) : `arrow-${safe.length + 1}`,
        type: 'arrow',
        x1: Math.max(0, Math.min(1, obj.x1)),
        y1: Math.max(0, Math.min(1, obj.y1)),
        x2: Math.max(0, Math.min(1, obj.x2)),
        y2: Math.max(0, Math.min(1, obj.y2)),
      });
    } else if (
      obj.type === 'mask' &&
      typeof obj.x === 'number' &&
      typeof obj.y === 'number' &&
      typeof obj.width === 'number' &&
      typeof obj.height === 'number'
    ) {
      safe.push({
        id: typeof obj.id === 'string' ? obj.id.slice(0, 48) : `mask-${safe.length + 1}`,
        type: 'mask',
        x: Math.max(0, Math.min(1, obj.x)),
        y: Math.max(0, Math.min(1, obj.y)),
        width: Math.max(0.01, Math.min(1, obj.width)),
        height: Math.max(0.01, Math.min(1, obj.height)),
      });
    }
  }
  return safe;
}

export async function handleShareDeck(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  let payload: ShareDeckPayloadInput;
  try {
    payload = (await request.json()) as ShareDeckPayloadInput;
  } catch {
    return jsonRes({ error: 'Dữ liệu bộ đề không đúng định dạng JSON.' }, 400, corsHeaders);
  }

  const title = sanitizeText(payload?.title, 64, 'Bộ trạm chia sẻ');
  const authorName = sanitizeText(payload?.authorName, 32, 'Ẩn danh');
  const rawStations = Array.isArray(payload?.stations)
    ? (payload.stations as ShareDeckStationInput[])
    : [];

  if (rawStations.length < 1 || rawStations.length > MAX_CUSTOM_STATIONS) {
    return jsonRes(
      { error: `Số lượng trạm chia sẻ phải từ 1 đến ${MAX_CUSTOM_STATIONS} hình.` },
      400,
      corsHeaders,
    );
  }

  // Tạo mã phòng không trùng
  const now = Date.now();
  let deckCode = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateDeckCode();
    const existing = await env.DB.prepare(
      'SELECT expires_at FROM shared_decks WHERE deck_code = ?',
    )
      .bind(candidate)
      .first<{ expires_at: number }>();
    if (!existing || existing.expires_at <= now) {
      deckCode = candidate;
      break;
    }
  }
  if (!deckCode) {
    return jsonRes(
      { error: 'Không thể khởi tạo mã chia sẻ lúc này, vui lòng thử lại.' },
      503,
      corsHeaders,
    );
  }

  let totalB64Chars = 0;
  let totalDetailCount = 0;
  const stationMeta: SharedDeckStationMetadata[] = [];
  const imageRows: Array<{ stationId: string; mimeType: string; b64: string }> = [];

  for (let i = 0; i < rawStations.length; i++) {
    const st = rawStations[i];
    if (!st || typeof st !== 'object') {
      return jsonRes({ error: `Trạm thứ ${i + 1} không hợp lệ.` }, 400, corsHeaders);
    }

    const rawItems = Array.isArray(st.items) ? (st.items as CustomDeckUploadItem[]) : [];
    if (rawItems.length < 1 || rawItems.length > MAX_CUSTOM_ITEMS_PER_STATION) {
      return jsonRes(
        {
          error: `Trạm thứ ${i + 1} cần có từ 1 đến ${MAX_CUSTOM_ITEMS_PER_STATION} câu hỏi hợp lệ.`,
        },
        400,
        corsHeaders,
      );
    }

    const items: CustomDeckUploadItem[] = rawItems
      .map((item, qIdx) => {
        const answer = typeof item?.answer === 'string' ? item.answer.trim().slice(0, 140) : '';
        const num =
          typeof item?.num === 'number' && Number.isFinite(item.num) && item.num > 0
            ? Math.round(item.num)
            : qIdx + 1;
        const prompt =
          typeof item?.prompt === 'string' && item.prompt.trim().length > 0
            ? item.prompt.trim().slice(0, 200)
            : undefined;
        const accepted = Array.isArray(item?.accepted)
          ? item.accepted
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 140))
              .slice(0, 12)
          : [];
        const distractors = Array.isArray(item?.distractors)
          ? item.distractors
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 140))
              .slice(0, 8)
          : [];
        return {
          num,
          answer,
          ...(prompt ? { prompt } : {}),
          ...(accepted.length > 0 ? { accepted } : {}),
          ...(distractors.length > 0 ? { distractors } : {}),
        };
      })
      .filter((it) => it.answer.length > 0);

    if (items.length === 0) {
      return jsonRes(
        { error: `Trạm thứ ${i + 1} chưa có đáp án nào hợp lệ.` },
        400,
        corsHeaders,
      );
    }

    const dataUrl = typeof st.imageDataUrl === 'string' ? st.imageDataUrl.trim() : '';
    const match = dataUrl.match(CUSTOM_DATA_URL_RE);
    if (!match) {
      return jsonRes(
        { error: `Ảnh trạm thứ ${i + 1} không đúng định dạng WebP/JPEG/PNG base64.` },
        400,
        corsHeaders,
      );
    }
    const mimeType = match[1];
    const b64 = match[2];
    if (b64.length > MAX_CUSTOM_IMAGE_B64_CHARS) {
      return jsonRes(
        { error: `Ảnh trạm thứ ${i + 1} vượt giới hạn ~400 KB. Hãy nén nhỏ hơn.` },
        413,
        corsHeaders,
      );
    }
    totalB64Chars += b64.length;
    if (totalB64Chars > MAX_CUSTOM_TOTAL_B64_CHARS) {
      return jsonRes(
        { error: 'Tổng dung lượng ảnh bộ đề vượt giới hạn ~4.5 MB. Hãy giảm số hình.' },
        413,
        corsHeaders,
      );
    }

    const stationId = `s${i + 1}`;
    const explanation =
      typeof st.explanation === 'string' && st.explanation.trim().length > 0
        ? st.explanation.trim().slice(0, 1000)
        : undefined;
    const annotations = sanitizeAnnotations(st.annotations);

    stationMeta.push({
      stationId,
      title: sanitizeText(st.title, 80, `Trạm ${i + 1}`),
      imagePath: `/api/decks/${deckCode}/images/${stationId}`,
      ...(explanation ? { explanation } : {}),
      ...(annotations.length > 0 ? { annotations } : {}),
      items,
    });
    imageRows.push({ stationId, mimeType, b64 });
    totalDetailCount += items.length;
  }

  const expiresAt = now + SHARED_DECK_TTL_MS;

  // Dọn ảnh cũ nếu tái sử dụng mã đã hết hạn
  await env.DB.prepare('DELETE FROM shared_deck_images WHERE deck_code = ?')
    .bind(deckCode)
    .run();

  await env.DB.prepare(
    `INSERT OR REPLACE INTO shared_decks (
      deck_code, title, author_name, station_count, total_detail_count,
      metadata_json, downloads, created_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  )
    .bind(
      deckCode,
      title,
      authorName,
      stationMeta.length,
      totalDetailCount,
      JSON.stringify(stationMeta),
      now,
      expiresAt,
    )
    .run();

  // Ghi ảnh theo từng câu lệnh để tránh vượt giới hạn kích thước request/batch D1
  for (const img of imageRows) {
    await env.DB.prepare(
      `INSERT OR REPLACE INTO shared_deck_images (deck_code, station_id, mime_type, data_b64)
       VALUES (?, ?, ?, ?)`,
    )
      .bind(deckCode, img.stationId, img.mimeType, img.b64)
      .run();
  }

  return jsonRes(
    {
      ok: true,
      deckCode,
      title,
      authorName,
      stationCount: stationMeta.length,
      totalDetailCount,
      expiresAt,
    },
    201,
    corsHeaders,
  );
}

interface RawSharedDeckRow {
  deck_code: string;
  title: string;
  author_name: string;
  station_count: number;
  total_detail_count: number;
  metadata_json: string;
  downloads: number;
  created_at: number;
  expires_at: number;
}

export async function handleGetSharedDeck(
  rawCode: string,
  url: URL,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const code = normalizeDeckCode(rawCode);
  if (!isValidDeckCode(code)) {
    return jsonRes(
      { error: 'Mã bộ đề không hợp lệ (cần đúng 6 ký tự chữ và số).' },
      400,
      corsHeaders,
    );
  }

  const row = await env.DB.prepare(
    `SELECT deck_code, title, author_name, station_count, total_detail_count,
            metadata_json, downloads, created_at, expires_at
     FROM shared_decks WHERE deck_code = ?`,
  )
    .bind(code)
    .first<RawSharedDeckRow>();

  const now = Date.now();
  if (!row || row.expires_at <= now) {
    return jsonRes(
      { error: 'Không tìm thấy bộ đề chia sẻ hoặc mã đã hết hạn.' },
      404,
      corsHeaders,
    );
  }

  let downloads = row.downloads;
  let expiresAt = row.expires_at;
  if (url.searchParams.get('download') === '1') {
    downloads += 1;
    const renewedExpiresAt =
      expiresAt - now < SHARED_DECK_RENEW_THRESHOLD_MS
        ? now + SHARED_DECK_TTL_MS
        : expiresAt;
    expiresAt = renewedExpiresAt;
    await env.DB.prepare(
      'UPDATE shared_decks SET downloads = downloads + 1, expires_at = ? WHERE deck_code = ?',
    )
      .bind(renewedExpiresAt, code)
      .run();
  }

  let stations: SharedDeckStationMetadata[] = [];
  try {
    stations = JSON.parse(row.metadata_json) as SharedDeckStationMetadata[];
  } catch {
    return jsonRes({ error: 'Dữ liệu metadata bộ đề bị hỏng.' }, 500, corsHeaders);
  }

  const metadata: SharedDeckMetadata = {
    deckCode: row.deck_code,
    title: row.title,
    authorName: row.author_name,
    stationCount: row.station_count,
    totalDetailCount: row.total_detail_count,
    downloads,
    createdAt: row.created_at,
    expiresAt,
    stations,
  };
  return jsonRes(metadata, 200, corsHeaders);
}

export async function handleGetSharedDeckImage(
  rawCode: string,
  stationId: string,
  origin: string | null,
  extraOrigins: string | undefined,
  env: Env,
): Promise<Response> {
  const code = normalizeDeckCode(rawCode);
  const corsHeaders = buildCorsHeaders(origin, extraOrigins, { crossOriginResource: true });
  if (!isValidDeckCode(code) || !CUSTOM_STATION_ID_RE.test(stationId)) {
    return jsonRes({ error: 'Đường dẫn ảnh không hợp lệ.' }, 400, corsHeaders);
  }

  const meta = await env.DB.prepare('SELECT expires_at FROM shared_decks WHERE deck_code = ?')
    .bind(code)
    .first<{ expires_at: number }>();
  if (!meta || meta.expires_at <= Date.now()) {
    return jsonRes({ error: 'Bộ đề đã hết hạn hoặc không tồn tại.' }, 404, corsHeaders);
  }

  const row = await env.DB.prepare(
    'SELECT mime_type, data_b64 FROM shared_deck_images WHERE deck_code = ? AND station_id = ?',
  )
    .bind(code, stationId)
    .first<{ mime_type: string; data_b64: string }>();

  if (!row) {
    return jsonRes({ error: 'Không tìm thấy ảnh trạm.' }, 404, corsHeaders);
  }

  let bytes: Uint8Array;
  try {
    bytes = decodeBase64ToBytes(row.data_b64);
  } catch {
    return jsonRes({ error: 'Không thể giải mã ảnh trạm.' }, 500, corsHeaders);
  }

  return new Response(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), {
    status: 200,
    headers: {
      'Content-Type': row.mime_type,
      'Cache-Control': 'public, max-age=86400',
      ...corsHeaders,
    },
  });
}
