import {
  INVITE_CODE_ALPHABET,
  isValidSyncCode,
  normalizeSyncCode,
  type ProgressSyncPayload,
} from '../../src/shared/onlineProtocol';

const SYNC_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 ngày
const MAX_SYNC_PAYLOAD_BYTES = 512 * 1024; // 512 KB
const MAX_SYNC_SESSIONS = 200;

function jsonRes(data: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

function generateSyncCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += INVITE_CODE_ALPHABET[bytes[i] % INVITE_CODE_ALPHABET.length];
  }
  return code;
}

export async function handlePushProgressSync(
  request: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const rawText = await request.text();
  if (rawText.length > MAX_SYNC_PAYLOAD_BYTES) {
    return jsonRes(
      { error: 'Dữ liệu đồng bộ vượt quá giới hạn 512 KB.' },
      413,
      corsHeaders,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return jsonRes({ error: 'Dữ liệu đồng bộ không đúng định dạng JSON.' }, 400, corsHeaders);
  }

  if (!parsed || typeof parsed !== 'object') {
    return jsonRes({ error: 'Dữ liệu đồng bộ không hợp lệ.' }, 400, corsHeaders);
  }

  const obj = parsed as Partial<ProgressSyncPayload>;
  if (obj.app !== 'kianaosce-sync' || obj.version !== 1) {
    return jsonRes(
      { error: 'Phiên bản gói đồng bộ không được hỗ trợ.' },
      400,
      corsHeaders,
    );
  }

  const sessions = Array.isArray(obj.sessions) ? obj.sessions.slice(0, MAX_SYNC_SESSIONS) : [];
  const reviewStatuses = Array.isArray(obj.reviewStatuses)
    ? obj.reviewStatuses.slice(0, 500)
    : [];

  const sanitized: ProgressSyncPayload = {
    app: 'kianaosce-sync',
    version: 1,
    exportedAt:
      typeof obj.exportedAt === 'number' && Number.isFinite(obj.exportedAt)
        ? obj.exportedAt
        : Date.now(),
    sessions,
    reviewStatuses,
    ...(obj.preferences && typeof obj.preferences === 'object'
      ? { preferences: obj.preferences }
      : {}),
  };

  const now = Date.now();
  let syncCode = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateSyncCode();
    const existing = await env.DB.prepare(
      'SELECT expires_at FROM progress_sync_snapshots WHERE sync_code = ?',
    )
      .bind(candidate)
      .first<{ expires_at: number }>();
    if (!existing || existing.expires_at <= now) {
      syncCode = candidate;
      break;
    }
  }

  if (!syncCode) {
    return jsonRes(
      { error: 'Không thể tạo mã đồng bộ lúc này, vui lòng thử lại.' },
      503,
      corsHeaders,
    );
  }

  const expiresAt = now + SYNC_TTL_MS;
  const serialized = JSON.stringify(sanitized);
  if (serialized.length > MAX_SYNC_PAYLOAD_BYTES) {
    return jsonRes(
      { error: 'Dữ liệu đồng bộ vượt quá giới hạn 512 KB.' },
      413,
      corsHeaders,
    );
  }

  await env.DB.prepare(
    `INSERT OR REPLACE INTO progress_sync_snapshots (
      sync_code, payload_json, session_count, review_count, created_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      syncCode,
      serialized,
      sanitized.sessions.length,
      sanitized.reviewStatuses.length,
      now,
      expiresAt,
    )
    .run();

  return jsonRes(
    {
      ok: true,
      syncCode,
      sessionCount: sanitized.sessions.length,
      reviewCount: sanitized.reviewStatuses.length,
      expiresAt,
    },
    201,
    corsHeaders,
  );
}

interface RawSyncRow {
  sync_code: string;
  payload_json: string;
  session_count: number;
  review_count: number;
  created_at: number;
  expires_at: number;
}

export async function handlePullProgressSync(
  rawCode: string,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const code = normalizeSyncCode(rawCode);
  if (!isValidSyncCode(code)) {
    return jsonRes(
      { error: 'Mã đồng bộ không hợp lệ (cần đúng 8 ký tự chữ và số).' },
      400,
      corsHeaders,
    );
  }

  const row = await env.DB.prepare(
    `SELECT sync_code, payload_json, session_count, review_count, created_at, expires_at
     FROM progress_sync_snapshots WHERE sync_code = ?`,
  )
    .bind(code)
    .first<RawSyncRow>();

  if (!row || row.expires_at <= Date.now()) {
    return jsonRes(
      { error: 'Không tìm thấy mã đồng bộ hoặc mã đã hết hạn (quá 30 ngày).' },
      404,
      corsHeaders,
    );
  }

  let payload: ProgressSyncPayload;
  try {
    payload = JSON.parse(row.payload_json) as ProgressSyncPayload;
  } catch {
    return jsonRes({ error: 'Dữ liệu đồng bộ bị hỏng.' }, 500, corsHeaders);
  }

  return jsonRes(
    {
      ok: true,
      syncCode: row.sync_code,
      sessionCount: row.session_count,
      reviewCount: row.review_count,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      payload,
    },
    200,
    corsHeaders,
  );
}
