import { DurableObject } from 'cloudflare:workers';
import {
  ROOM_TTL_MS,
  advanceRoomPhase,
  buildSnapshotForViewer,
  createInitialRoomState,
  getActiveParticipants,
  getCustomDeckSummary,
  isRoomExpired,
  recordPlayerAnswer,
  resetRoomToLobby,
  sanitizeRoomSettings,
  skipRevealCountdown,
  startOnlineExam,
  type StoredPlayer,
  type StoredRoomState,
} from '../../src/shared/conveyorEngine';
import type { DefaultStationSpec } from '../../src/shared/defaultCatalog';
import {
  MAX_ONLINE_PLAYERS,
  type ClientToServerMessage,
  type CustomDeckSummary,
  type CustomDeckUploadPayload,
  type ServerToClientMessage,
  type WaitChatMessage,
} from '../../src/shared/onlineProtocol';
import {
  WaitChatMemoryStore,
  getPlayerWaitChatEligibility,
} from '../../src/shared/waitChat';

interface WsAttachment {
  playerId: string | null;
}

export interface RoomSummaryResponse {
  exists: boolean;
  roomCode?: string;
  phase?: StoredRoomState['phase'];
  participantCount?: number;
  maxPlayers?: number;
  mode?: StoredRoomState['settings']['mode'];
  deckId?: StoredRoomState['settings']['deckId'];
  currentTick?: number;
  totalTicks?: number;
  phaseEndsAtMs?: number | null;
  stationDurationSec?: number;
  effectiveStationCount?: number;
}

export interface CreateRoomRpcResult {
  ok: boolean;
  playerId?: string;
  playerToken?: string;
}

const STALE_ROOM_MS = 6 * 60 * 60 * 1000; // 6 giờ
const KICK_BAN_MS = 10 * 60 * 1000; // Chặn người vừa bị kick 10 phút
const HOST_MIGRATION_DELAY_MS = 15_000; // 15 giây chờ Host reconnect trước khi chuyển quyền
const MAX_CUSTOM_STATIONS = 20;
const MAX_CUSTOM_ITEMS_PER_STATION = 60;
const MAX_CUSTOM_IMAGE_B64_CHARS = 550_000; // ~400 KB sau decode
const MAX_CUSTOM_TOTAL_B64_CHARS = 6_000_000; // ~4.5 MB tổng
const CUSTOM_DATA_URL_RE = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/;
const CUSTOM_STATION_ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export type UploadCustomDeckRpcResult =
  | { ok: true; summary: CustomDeckSummary }
  | { ok: false; status: number; error: string };

export interface CustomImageRpcResult {
  mimeType: string;
  data: ArrayBuffer;
}

function sanitizePlayerName(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  const safe = Array.from(cleaned).slice(0, 32).join('').trim();
  return safe || fallback;
}

function normalizeNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function makeUniquePlayerName(desired: string, existingPlayers: StoredPlayer[]): string {
  const used = new Set(existingPlayers.map((p) => normalizeNameKey(p.name)));
  if (!used.has(normalizeNameKey(desired))) return desired;
  for (let suffix = 2; suffix <= 99; suffix++) {
    const tag = ` (${suffix})`;
    const base = Array.from(desired)
      .slice(0, Math.max(1, 32 - tag.length))
      .join('')
      .trim();
    const candidate = `${base}${tag}`;
    if (!used.has(normalizeNameKey(candidate))) return candidate;
  }
  return desired;
}

export class ExamRoomDO extends DurableObject<Env> {
  private stateCache: StoredRoomState | null = null;
  // Chat hàng chờ chỉ lưu RAM (tối đa 50 tin), KHÔNG ghi SQLite/Storage
  private readonly waitChat = new WaitChatMemoryStore();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ensureTables();
      this.stateCache = this.loadStateFromSql();
    });
  }

  private ensureTables(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        json TEXT NOT NULL
      )
    `);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS kicked_names (
        norm_name TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
      )
    `);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS custom_images (
        station_id TEXT PRIMARY KEY,
        mime_type TEXT NOT NULL,
        data BLOB NOT NULL
      )
    `);
  }

  private loadStateFromSql(): StoredRoomState | null {
    this.ensureTables();
    const rows = this.ctx.storage.sql
      .exec<{ json: string }>('SELECT json FROM room_state WHERE id = 1')
      .toArray();
    if (rows.length === 0) return null;
    try {
      return JSON.parse(rows[0].json) as StoredRoomState;
    } catch {
      return null;
    }
  }

  private getState(): StoredRoomState | null {
    if (!this.stateCache) {
      this.stateCache = this.loadStateFromSql();
    }
    return this.stateCache;
  }

  private saveState(next: StoredRoomState): void {
    this.ensureTables();
    // Persist trước, cập nhật cache sau (đúng nguyên tắc Durable Objects)
    const stamped: StoredRoomState = { ...next, lastActivityMs: Date.now() };
    const serialized = JSON.stringify(stamped);
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO room_state (id, json) VALUES (1, ?)',
      serialized,
    );
    this.stateCache = stamped;
  }

  private async scheduleIdleAlarm(
    state: StoredRoomState,
    now: number = Date.now(),
  ): Promise<void> {
    if (state.phase !== 'lobby' && state.phase !== 'results') return;
    const host = state.players.find((p) => p.isHost);
    const hasOtherConnected = state.players.some(
      (p) => p.connected && (!host || p.playerId !== host.playerId),
    );
    if (host && !host.connected && hasOtherConnected) {
      await this.ctx.storage.setAlarm(now + HOST_MIGRATION_DELAY_MS);
      return;
    }
    const lastActive =
      typeof state.lastActivityMs === 'number' && Number.isFinite(state.lastActivityMs)
        ? state.lastActivityMs
        : now;
    await this.ctx.storage.setAlarm(lastActive + ROOM_TTL_MS);
  }

  async createRoom(roomCode: string, hostName: string): Promise<CreateRoomRpcResult> {
    this.ensureTables();
    const existing = this.getState();
    const now = Date.now();
    if (existing && now - existing.createdAtMs < STALE_ROOM_MS && existing.players.length > 0) {
      return { ok: false };
    }

    const playerId = crypto.randomUUID();
    const playerToken = crypto.randomUUID();
    const initial = createInitialRoomState(roomCode, now);
    initial.players.push({
      playerId,
      playerToken,
      name: sanitizePlayerName(hostName, 'Chủ phòng'),
      isHost: true,
      connected: false,
      order: 0,
    });

    await this.ctx.storage.deleteAlarm();
    this.ctx.storage.sql.exec('DELETE FROM kicked_names');
    this.ctx.storage.sql.exec('DELETE FROM custom_images');
    this.waitChat.clear();
    this.saveState(initial);
    await this.scheduleIdleAlarm(this.stateCache ?? initial, now);

    return {
      ok: true,
      playerId,
      playerToken,
    };
  }

  async uploadCustomDeck(payload: CustomDeckUploadPayload): Promise<UploadCustomDeckRpcResult> {
    this.ensureTables();
    const state = this.getState();
    if (!state) {
      return { ok: false, status: 404, error: 'Phòng không tồn tại hoặc đã hết hạn.' };
    }
    if (state.phase !== 'lobby') {
      return {
        ok: false,
        status: 409,
        error: 'Chỉ có thể nạp bộ đề tự tạo khi phòng đang ở sảnh chờ.',
      };
    }

    const token = typeof payload?.playerToken === 'string' ? payload.playerToken : '';
    const sender = token ? state.players.find((p) => p.playerToken === token) : undefined;
    if (!sender || !sender.isHost) {
      return {
        ok: false,
        status: 403,
        error: 'Chỉ chủ phòng mới có quyền nạp bộ đề tự tạo.',
      };
    }

    const title = sanitizePlayerName(
      typeof payload.title === 'string' ? payload.title : '',
      'Bộ đề tự tạo',
    );
    const rawStations = Array.isArray(payload.stations) ? payload.stations : [];
    if (rawStations.length < 1 || rawStations.length > MAX_CUSTOM_STATIONS) {
      return {
        ok: false,
        status: 400,
        error: `Số lượng trạm phải từ 1 đến ${MAX_CUSTOM_STATIONS} hình.`,
      };
    }

    let totalB64Chars = 0;
    const preparedImages: Array<{ stationId: string; mimeType: string; bytes: Uint8Array }> = [];
    const specs: DefaultStationSpec[] = [];

    for (let i = 0; i < rawStations.length; i++) {
      const st = rawStations[i];
      if (!st || typeof st !== 'object') {
        return { ok: false, status: 400, error: `Trạm thứ ${i + 1} không hợp lệ.` };
      }

      const rawItems = Array.isArray(st.items) ? st.items : [];
      if (rawItems.length < 1 || rawItems.length > MAX_CUSTOM_ITEMS_PER_STATION) {
        return {
          ok: false,
          status: 400,
          error: `Trạm thứ ${i + 1} cần có từ 1 đến ${MAX_CUSTOM_ITEMS_PER_STATION} câu hỏi hợp lệ.`,
        };
      }

      const items = rawItems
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
        return {
          ok: false,
          status: 400,
          error: `Trạm thứ ${i + 1} chưa có đáp án nào hợp lệ.`,
        };
      }

      const dataUrl = typeof st.imageDataUrl === 'string' ? st.imageDataUrl.trim() : '';
      const match = dataUrl.match(CUSTOM_DATA_URL_RE);
      if (!match) {
        return {
          ok: false,
          status: 400,
          error: `Ảnh của trạm thứ ${i + 1} không đúng định dạng WebP/JPEG/PNG base64.`,
        };
      }

      const mimeType = match[1];
      const b64 = match[2];
      if (b64.length > MAX_CUSTOM_IMAGE_B64_CHARS) {
        return {
          ok: false,
          status: 413,
          error: `Ảnh trạm thứ ${i + 1} vượt giới hạn dung lượng (~400 KB). Hãy thử nén nhỏ hơn.`,
        };
      }
      totalB64Chars += b64.length;
      if (totalB64Chars > MAX_CUSTOM_TOTAL_B64_CHARS) {
        return {
          ok: false,
          status: 413,
          error: 'Tổng dung lượng ảnh bộ đề vượt giới hạn (~4.5 MB). Hãy giảm bớt số hình.',
        };
      }

      let bytes: Uint8Array;
      try {
        bytes = decodeBase64ToBytes(b64);
      } catch {
        return { ok: false, status: 400, error: `Không thể giải mã ảnh trạm thứ ${i + 1}.` };
      }

      const stationId = `cs${i + 1}`;
      preparedImages.push({ stationId, mimeType, bytes });

      const stTitle =
        typeof st.title === 'string' && st.title.trim().length > 0
          ? st.title.trim().slice(0, 80)
          : `Trạm tự tạo ${i + 1}`;

      specs.push({
        imagePath: `/api/rooms/${state.roomCode}/custom-images/${stationId}`,
        title: stTitle,
        items,
      });
    }

    // Thay thế toàn bộ ảnh cũ bằng bộ ảnh mới trong SQLite tách rời khỏi room_state
    this.ctx.storage.sql.exec('DELETE FROM custom_images');
    for (const img of preparedImages) {
      this.ctx.storage.sql.exec(
        'INSERT OR REPLACE INTO custom_images (station_id, mime_type, data) VALUES (?, ?, ?)',
        img.stationId,
        img.mimeType,
        img.bytes,
      );
    }

    const customDeck = { title, specs };
    const nextSettings = sanitizeRoomSettings(
      state.settings,
      {
        deckId: 'custom',
        structureFilter: 'all',
        stationCount: Math.min(state.settings.stationCount, specs.length),
      },
      customDeck,
    );

    const nextState: StoredRoomState = {
      ...state,
      customDeck,
      settings: nextSettings,
    };
    this.saveState(nextState);
    await this.scheduleIdleAlarm(this.stateCache ?? nextState);
    this.broadcastSnapshots();

    const summary = getCustomDeckSummary(customDeck)!;
    return { ok: true, summary };
  }

  async getCustomImage(stationId: string): Promise<CustomImageRpcResult | null> {
    if (!CUSTOM_STATION_ID_RE.test(stationId)) return null;
    this.ensureTables();
    const rows = this.ctx.storage.sql
      .exec<{ mime_type: string; data: ArrayBuffer | Uint8Array }>(
        'SELECT mime_type, data FROM custom_images WHERE station_id = ?',
        stationId,
      )
      .toArray();
    if (rows.length === 0) return null;
    const raw = rows[0].data;
    const buffer =
      raw instanceof ArrayBuffer
        ? raw
        : raw instanceof Uint8Array
          ? raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
          : new Uint8Array(raw as ArrayLike<number>).buffer;
    return {
      mimeType: rows[0].mime_type,
      data: buffer as ArrayBuffer,
    };
  }

  async getRoomSummary(): Promise<RoomSummaryResponse> {
    const state = this.getState();
    if (!state) return { exists: false };
    return {
      exists: true,
      roomCode: state.roomCode,
      phase: state.phase,
      participantCount: getActiveParticipants(state).length,
      maxPlayers: MAX_ONLINE_PLAYERS,
      mode: state.settings.mode,
      deckId: state.settings.deckId,
      currentTick: state.currentTick,
      totalTicks: state.totalTicks,
      phaseEndsAtMs: state.phaseEndsAtMs,
      stationDurationSec: state.settings.stationDurationSec,
      effectiveStationCount: state.stations.length || state.settings.stationCount,
    };
  }

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ playerId: null } satisfies WsAttachment);

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') return;

    let parsed: ClientToServerMessage;
    try {
      parsed = JSON.parse(message) as ClientToServerMessage;
    } catch {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'BAD_JSON',
        message: 'Gói tin không hợp lệ.',
      });
      return;
    }

    if (parsed.type === 'ping') {
      this.sendToSocket(ws, {
        type: 'pong',
        clientSentMs: parsed.clientSentMs,
        serverNowMs: Date.now(),
      });
      return;
    }

    const state = this.getState();
    if (!state) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'ROOM_NOT_FOUND',
        message: 'Phòng không tồn tại hoặc đã hết hạn.',
      });
      return;
    }

    if (parsed.type === 'join') {
      await this.handleJoin(ws, state, parsed.name, parsed.playerToken);
      return;
    }

    const attachment = (ws.deserializeAttachment() as WsAttachment | null) ?? { playerId: null };
    const senderId = attachment.playerId;
    if (!senderId) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'NOT_JOINED',
        message: 'Bạn chưa tham gia phòng.',
      });
      return;
    }

    const sender = state.players.find((p) => p.playerId === senderId);
    if (!sender) {
      this.sendToSocket(ws, {
        type: 'error',
        code: 'PLAYER_NOT_FOUND',
        message: 'Không tìm thấy thông tin người chơi trong phòng.',
      });
      return;
    }

    switch (parsed.type) {
      case 'update_settings': {
        if (!sender.isHost) {
          this.sendError(ws, 'FORBIDDEN', 'Chỉ chủ phòng mới được chỉnh cài đặt.');
          return;
        }
        if (state.phase !== 'lobby') {
          this.sendError(ws, 'INVALID_PHASE', 'Chỉ chỉnh cài đặt được khi đang ở phòng chờ.');
          return;
        }
        const nextSettings = sanitizeRoomSettings(
          state.settings,
          parsed.settings,
          state.customDeck,
        );
        const nextState: StoredRoomState = { ...state, settings: nextSettings };
        // Kiểm tra giới hạn 20 thí sinh khi bật Host cùng thi
        if (getActiveParticipants(nextState).length > MAX_ONLINE_PLAYERS) {
          this.sendError(
            ws,
            'ROOM_FULL',
            `Phòng đã đủ ${MAX_ONLINE_PLAYERS} thí sinh, không thể thêm vị trí thi.`,
          );
          return;
        }
        this.saveState(nextState);
        await this.scheduleIdleAlarm(this.stateCache ?? nextState);
        this.broadcastSnapshots();
        return;
      }

      case 'reorder_player': {
        if (!sender.isHost || state.phase !== 'lobby') return;
        // Chỉ sắp xếp trên danh sách thí sinh tham gia (slot > 0) để không tráo nhầm với Giám thị ẩn (slot = 0)
        const proctors = state.players
          .filter((p) => p.isHost && !state.settings.hostParticipates)
          .sort((a, b) => a.order - b.order);
        const participants = getActiveParticipants(state);
        const idx = participants.findIndex((p) => p.playerId === parsed.playerId);
        if (idx < 0) return;
        const targetIdx = parsed.direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= participants.length) return;
        const swapped = [...participants];
        const tmp = swapped[idx];
        swapped[idx] = swapped[targetIdx];
        swapped[targetIdx] = tmp;
        const reordered = [...proctors, ...swapped].map((p, i) => ({ ...p, order: i }));
        this.saveState({ ...state, players: reordered });
        this.broadcastSnapshots();
        return;
      }

      case 'shuffle_players': {
        if (!sender.isHost || state.phase !== 'lobby') return;
        const proctors = state.players
          .filter((p) => p.isHost && !state.settings.hostParticipates)
          .sort((a, b) => a.order - b.order);
        const participants = [...getActiveParticipants(state)];
        if (participants.length <= 1) return;
        for (let i = participants.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = participants[i];
          participants[i] = participants[j];
          participants[j] = tmp;
        }
        const reordered = [...proctors, ...participants].map((p, i) => ({ ...p, order: i }));
        this.saveState({ ...state, players: reordered });
        this.broadcastSnapshots();
        return;
      }

      case 'kick_player': {
        if (!sender.isHost || state.phase !== 'lobby') return;
        if (parsed.playerId === sender.playerId) return;
        const targetPlayer = state.players.find((p) => p.playerId === parsed.playerId);
        if (targetPlayer) {
          this.ctx.storage.sql.exec(
            'INSERT OR REPLACE INTO kicked_names (norm_name, expires_at) VALUES (?, ?)',
            normalizeNameKey(targetPlayer.name),
            Date.now() + KICK_BAN_MS,
          );
        }
        const remaining = state.players
          .filter((p) => p.playerId !== parsed.playerId)
          .sort((a, b) => a.order - b.order)
          .map((p, i) => ({ ...p, order: i }));

        // Đóng WebSocket của người bị mời ra
        for (const sock of this.ctx.getWebSockets()) {
          const att = sock.deserializeAttachment() as WsAttachment | null;
          if (att?.playerId === parsed.playerId) {
            this.sendToSocket(sock, {
              type: 'kicked',
              reason: 'Chủ phòng đã mời bạn ra khỏi phòng.',
            });
            try {
              sock.close(4001, 'Kicked by host');
            } catch {
              // ignore
            }
          }
        }

        this.saveState({ ...state, players: remaining });
        this.broadcastSnapshots();
        return;
      }

      case 'start_exam': {
        if (!sender.isHost) {
          this.sendError(ws, 'FORBIDDEN', 'Chỉ chủ phòng mới được bắt đầu lượt thi.');
          return;
        }
        const now = Date.now();
        const started = startOnlineExam(state, now);
        if (!started.ok) {
          this.sendError(ws, 'CANNOT_START', started.error);
          return;
        }
        this.waitChat.clear();
        this.saveState(started.state);
        if (started.state.phaseEndsAtMs !== null) {
          await this.ctx.storage.setAlarm(started.state.phaseEndsAtMs);
        }
        this.broadcastSnapshots();
        return;
      }

      case 'abort_exam': {
        if (!sender.isHost) {
          this.sendError(ws, 'FORBIDDEN', 'Chỉ chủ phòng mới có thể dừng lượt thi.');
          return;
        }
        if (state.phase === 'lobby') return;
        this.waitChat.clear();
        const nextState = resetRoomToLobby(state);
        this.saveState(nextState);
        await this.scheduleIdleAlarm(this.stateCache ?? nextState);
        this.broadcastSnapshots();
        return;
      }

      case 'submit_answer': {
        if (state.phase !== 'running') return;
        const answerText = typeof parsed.answer === 'string' ? parsed.answer.slice(0, 200) : '';
        const {
          state: updated,
          allActiveLocked,
          rejectedLocked,
        } = recordPlayerAnswer(
          state,
          sender.playerId,
          parsed.stationNumber,
          answerText,
          Boolean(parsed.lock),
        );

        if (rejectedLocked) {
          this.sendError(
            ws,
            'ALREADY_LOCKED',
            'Đáp án trạm này đã chốt khóa, không thể thay đổi.',
          );
          return;
        }

        if (updated.settings.earlyAdvanceWhenAllSubmitted && allActiveLocked) {
          const now = Date.now();
          const advanced = advanceRoomPhase(updated, now);
          this.saveState(advanced);
          if (advanced.phaseEndsAtMs !== null) {
            await this.ctx.storage.setAlarm(advanced.phaseEndsAtMs);
          } else {
            await this.ctx.storage.deleteAlarm();
          }
          this.broadcastSnapshots();
          this.syncWaitChatAfterAdvance(state, advanced, now);
          return;
        }

        this.saveState(updated);
        this.broadcastSnapshots();
        return;
      }

      case 'wait_chat': {
        const res = this.waitChat.submitUserMessage(
          state,
          sender.playerId,
          { text: parsed.text, gifId: parsed.gifId },
          Date.now(),
          () => crypto.randomUUID(),
        );
        if (!res.ok) {
          this.sendError(ws, res.code, res.message);
          return;
        }
        this.broadcastWaitChatMessage(state, res.message);
        return;
      }

      case 'skip_reveal': {
        if (!sender.isHost) {
          this.sendError(ws, 'FORBIDDEN', 'Chỉ chủ phòng mới có thể bỏ qua đếm ngược.');
          return;
        }
        if (state.phase !== 'reveal_countdown') return;
        const nextState = skipRevealCountdown(state, Date.now());
        this.saveState(nextState);
        await this.scheduleIdleAlarm(this.stateCache ?? nextState);
        this.broadcastSnapshots();
        return;
      }

      case 'reset_lobby': {
        if (!sender.isHost) {
          this.sendError(ws, 'FORBIDDEN', 'Chỉ chủ phòng mới có thể tạo lượt thi mới.');
          return;
        }
        if (state.phase !== 'results') return;
        this.waitChat.clear();
        const nextState = resetRoomToLobby(state);
        this.saveState(nextState);
        await this.scheduleIdleAlarm(this.stateCache ?? nextState);
        this.broadcastSnapshots();
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.handleDisconnect(ws);
  }

  async alarm(): Promise<void> {
    const state = this.getState();
    if (!state) return;

    const now = Date.now();

    // Ở phòng chờ / bảng điểm: ưu tiên chuyển quyền Host mất kết nối 15s, hoặc tự dọn phòng quá TTL 24h
    if (state.phase === 'lobby' || state.phase === 'results') {
      const currentHost = state.players.find((p) => p.isHost);
      if (currentHost && !currentHost.connected) {
        const nextHost = [...state.players]
          .sort((a, b) => a.order - b.order)
          .find((p) => p.connected && p.playerId !== currentHost.playerId);
        if (nextHost) {
          const migratedPlayers = state.players.map((p) => ({
            ...p,
            isHost: p.playerId === nextHost.playerId,
          }));
          // Nếu phòng đang tắt hostParticipates mà chuyển quyền sang thí sinh đang thi thì bật lại hostParticipates ở lobby để không mất slot
          const nextSettings =
            state.phase === 'lobby' && !state.settings.hostParticipates
              ? { ...state.settings, hostParticipates: true }
              : state.settings;
          const updatedState: StoredRoomState = {
            ...state,
            players: migratedPlayers,
            settings: nextSettings,
          };
          this.saveState(updatedState);
          await this.scheduleIdleAlarm(this.stateCache ?? updatedState, now);
          this.broadcastSnapshots();
          return;
        }
      }

      if (isRoomExpired(state, now)) {
        for (const sock of this.ctx.getWebSockets()) {
          try {
            sock.close(4002, 'Room expired');
          } catch {
            // ignore
          }
        }
        this.waitChat.clear();
        this.stateCache = null;
        await this.ctx.storage.deleteAll();
        return;
      }

      await this.scheduleIdleAlarm(state, now);
      return;
    }

    // Nếu đồng hồ alarm kích hoạt sớm hơn mốc kết thúc, hẹn lại sát mốc (sai số <= 10ms)
    if (state.phaseEndsAtMs !== null && now + 10 < state.phaseEndsAtMs) {
      await this.ctx.storage.setAlarm(state.phaseEndsAtMs);
      return;
    }

    const nextState = advanceRoomPhase(state, now);
    this.saveState(nextState);

    if (nextState.phaseEndsAtMs !== null) {
      await this.ctx.storage.setAlarm(nextState.phaseEndsAtMs);
    } else {
      await this.scheduleIdleAlarm(this.stateCache ?? nextState, now);
    }

    this.broadcastSnapshots();
    this.syncWaitChatAfterAdvance(state, nextState, now);
  }

  private async handleJoin(
    ws: WebSocket,
    state: StoredRoomState,
    rawName: string,
    playerToken?: string,
  ): Promise<void> {
    const now = Date.now();

    // 1. Khôi phục kết nối bằng playerToken (Host hoặc người chơi bị rớt mạng/F5)
    if (playerToken) {
      const existing = state.players.find((p) => p.playerToken === playerToken);
      if (existing) {
        const updatedName = rawName.trim()
          ? sanitizePlayerName(rawName, existing.name)
          : existing.name;
        const nextPlayers = state.players.map((p) =>
          p.playerId === existing.playerId
            ? { ...p, connected: true, name: state.phase === 'lobby' ? updatedName : p.name }
            : p,
        );
        const nextState: StoredRoomState = { ...state, players: nextPlayers };
        this.saveState(nextState);

        // Gắn playerId cho socket mới, ngắt socket cũ nếu cùng playerId
        for (const sock of this.ctx.getWebSockets()) {
          if (sock === ws) continue;
          const att = sock.deserializeAttachment() as WsAttachment | null;
          if (att?.playerId === existing.playerId) {
            sock.serializeAttachment({ playerId: null } satisfies WsAttachment);
            try {
              sock.close(4000, 'Replaced by newer connection');
            } catch {
              // ignore
            }
          }
        }
        ws.serializeAttachment({ playerId: existing.playerId } satisfies WsAttachment);

        this.sendToSocket(ws, {
          type: 'welcome',
          playerId: existing.playerId,
          playerToken: existing.playerToken,
          snapshot: buildSnapshotForViewer(nextState, existing.playerId, now),
        });
        if (getPlayerWaitChatEligibility(nextState, existing.playerId).eligible) {
          const history = this.waitChat.getHistory();
          if (history.length > 0) {
            this.sendToSocket(ws, { type: 'wait_chat_history', messages: history });
          }
        }
        this.broadcastSnapshots(existing.playerId);
        return;
      }
    }

    // 2. Người chơi mới chỉ được vào khi đang ở phòng chờ
    if (state.phase !== 'lobby') {
      if (state.phase === 'reveal_countdown') {
        this.sendError(
          ws,
          'ROOM_REVEALING',
          'Phòng vừa thi xong và đang đếm ngược công bố điểm — hãy đợi vài giây để vào Vòng 2!',
        );
        return;
      }
      if (state.phase === 'results') {
        this.sendError(
          ws,
          'ROOM_RESULTS',
          'Phòng vừa kết thúc lượt thi và đang xem bảng điểm — hãy chờ Chủ phòng mở lượt mới để vào Vòng 2!',
        );
        return;
      }
      const progressText =
        state.phase === 'running' && state.totalTicks > 0
          ? ` (đang ở lượt ${state.currentTick}/${state.totalTicks})`
          : '';
      this.sendError(
        ws,
        'EXAM_IN_PROGRESS',
        `Phòng đã bắt đầu chạy trạm${progressText}, không thể thêm thí sinh mới giữa chừng.`,
      );
      return;
    }

    const currentParticipants = getActiveParticipants(state).length;
    if (currentParticipants >= MAX_ONLINE_PLAYERS) {
      this.sendError(
        ws,
        'ROOM_FULL',
        `Phòng đã đủ tối đa ${MAX_ONLINE_PLAYERS} người chơi.`,
      );
      return;
    }

    const baseName = sanitizePlayerName(rawName, `Thí sinh ${currentParticipants + 1}`);
    const kickedRow = this.ctx.storage.sql
      .exec<{ expires_at: number }>(
        'SELECT expires_at FROM kicked_names WHERE norm_name = ?',
        normalizeNameKey(baseName),
      )
      .toArray();
    if (kickedRow.length > 0 && kickedRow[0].expires_at > now) {
      this.sendError(
        ws,
        'KICKED_RECENTLY',
        'Bạn vừa bị chủ phòng mời ra khỏi phòng chờ. Vui lòng liên hệ chủ phòng trước khi vào lại.',
      );
      return;
    }

    const uniqueName = makeUniquePlayerName(baseName, state.players);
    const nextOrder =
      state.players.length > 0 ? Math.max(...state.players.map((p) => p.order)) + 1 : 0;
    const newPlayer: StoredPlayer = {
      playerId: crypto.randomUUID(),
      playerToken: crypto.randomUUID(),
      name: uniqueName,
      isHost: false,
      connected: true,
      order: nextOrder,
    };

    const nextState: StoredRoomState = {
      ...state,
      players: [...state.players, newPlayer],
    };
    this.saveState(nextState);
    await this.scheduleIdleAlarm(this.stateCache ?? nextState, now);

    ws.serializeAttachment({ playerId: newPlayer.playerId } satisfies WsAttachment);

    this.sendToSocket(ws, {
      type: 'welcome',
      playerId: newPlayer.playerId,
      playerToken: newPlayer.playerToken,
      snapshot: buildSnapshotForViewer(nextState, newPlayer.playerId, now),
    });
    this.broadcastSnapshots(newPlayer.playerId);
  }

  private handleDisconnect(ws: WebSocket): void {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att?.playerId) return;
    const state = this.getState();
    if (!state) return;

    // Kiểm tra xem người chơi còn socket nào khác đang mở không
    const stillConnected = this.ctx.getWebSockets().some((sock) => {
      if (sock === ws) return false;
      const otherAtt = sock.deserializeAttachment() as WsAttachment | null;
      return otherAtt?.playerId === att.playerId;
    });
    if (stillConnected) return;

    const nextPlayers = state.players.map((p) =>
      p.playerId === att.playerId ? { ...p, connected: false } : p,
    );
    const nextState: StoredRoomState = { ...state, players: nextPlayers };
    this.saveState(nextState);

    // Ở Lobby hoặc Results: lên lịch chuyển quyền Host sau 15s hoặc gia hạn TTL 24h
    if (nextState.phase === 'lobby' || nextState.phase === 'results') {
      void this.scheduleIdleAlarm(this.stateCache ?? nextState);
    }

    this.broadcastSnapshots();
  }

  private broadcastSnapshots(skipPlayerId?: string): void {
    const state = this.getState();
    if (!state) return;
    const now = Date.now();

    for (const sock of this.ctx.getWebSockets()) {
      const att = sock.deserializeAttachment() as WsAttachment | null;
      if (!att?.playerId) continue;
      if (skipPlayerId && att.playerId === skipPlayerId) continue;
      const snapshot = buildSnapshotForViewer(state, att.playerId, now);
      this.sendToSocket(sock, { type: 'state', snapshot });
    }
  }

  private syncWaitChatAfterAdvance(
    prevState: StoredRoomState,
    nextState: StoredRoomState,
    now: number,
  ): void {
    if (nextState.phase !== 'running') return;
    const { arrivals, newlyEligiblePlayerIds } = this.waitChat.recordSurvivorsFromTickTransition(
      prevState,
      nextState,
      now,
      () => crypto.randomUUID(),
    );
    if (newlyEligiblePlayerIds.length === 0 && arrivals.length === 0) return;

    const newSet = new Set(newlyEligiblePlayerIds);
    const history = this.waitChat.getHistory();

    // Người vừa về đích nhận trọn lịch sử tối đa 50 tin (đã gồm dòng hệ thống của chính mình)
    for (const sock of this.ctx.getWebSockets()) {
      const att = sock.deserializeAttachment() as WsAttachment | null;
      if (!att?.playerId) continue;
      if (newSet.has(att.playerId)) {
        this.sendToSocket(sock, { type: 'wait_chat_history', messages: history });
      }
    }

    // Các thành viên đã ở post_wait / proctor trước đó nhận từng tin hệ thống mới
    for (const arrival of arrivals) {
      this.broadcastWaitChatMessage(nextState, arrival, newSet);
    }
  }

  private broadcastWaitChatMessage(
    state: StoredRoomState,
    msg: WaitChatMessage,
    excludePlayerIds?: ReadonlySet<string>,
  ): void {
    const allowedIds = new Set(this.waitChat.getRecipientPlayerIds(state, excludePlayerIds));
    if (allowedIds.size === 0) return;
    const packet: ServerToClientMessage = {
      type: 'wait_chat_msg',
      id: msg.id,
      ...(msg.kind ? { kind: msg.kind } : {}),
      senderSlot: msg.senderSlot,
      senderName: msg.senderName,
      ...(msg.text ? { text: msg.text } : {}),
      ...(msg.gifId ? { gifId: msg.gifId } : {}),
      sentAtMs: msg.sentAtMs,
    };
    for (const sock of this.ctx.getWebSockets()) {
      const att = sock.deserializeAttachment() as WsAttachment | null;
      if (!att?.playerId || !allowedIds.has(att.playerId)) continue;
      this.sendToSocket(sock, packet);
    }
  }

  private sendError(ws: WebSocket, code: string, message: string): void {
    this.sendToSocket(ws, { type: 'error', code, message });
  }

  private sendToSocket(ws: WebSocket, payload: ServerToClientMessage): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Socket đã đóng
    }
  }
}
