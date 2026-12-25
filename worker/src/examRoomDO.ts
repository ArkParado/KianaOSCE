import { DurableObject } from 'cloudflare:workers';
import {
  ROOM_TTL_MS,
  advanceRoomPhase,
  buildSnapshotForViewer,
  createInitialRoomState,
  extractBuiltInGradedItems,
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
  type StoredSpectator,
} from '../../src/shared/conveyorEngine';
import { getOnlineDeckSummaries } from '../../src/shared/defaultCatalog';
import {
  MAX_ONLINE_PLAYERS,
  MAX_SPECTATORS,
  WS_CLOSE_ROOM_EXPIRED,
  type ClientToServerMessage,
  type CustomDeckSummary,
  type CustomDeckUploadPayload,
  type ServerToClientMessage,
  type WaitChatMessage,
} from '../../src/shared/onlineProtocol';
import { buildRoomResultsCsv } from '../../src/shared/resultsCsv';
import {
  WaitChatMemoryStore,
  getPlayerWaitChatEligibility,
} from '../../src/shared/waitChat';
import {
  CUSTOM_STATION_ID_RE,
  validateAndDecodeCustomDeck,
} from './customDeckStorage';
import { recordCrowdItemsToD1 } from './d1Analytics';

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

const STALE_ROOM_MS = 4 * 60 * 60 * 1000; // 4 giờ
const PUBLIC_ROOM_TTL_MS = 15 * 60 * 1000; // TTL mỗi lần đồng bộ lên sảnh công khai
const KICK_BAN_MS = 10 * 60 * 1000; // Chặn người vừa bị kick 10 phút
const HOST_MIGRATION_DELAY_MS = 15_000; // 15 giây chờ Host reconnect trước khi chuyển quyền

export type UploadCustomDeckRpcResult =
  | { ok: true; summary: CustomDeckSummary }
  | { ok: false; status: number; error: string };

export interface CustomImageRpcResult {
  mimeType: string;
  data: ArrayBuffer;
}

export type ExportCsvRpcResult =
  | { ok: true; csv: string; roomCode: string }
  | { ok: false; status: number; error: string };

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

  private getDeckLabel(state: StoredRoomState): string {
    if (state.settings.deckId === 'custom') {
      return state.customDeck?.title || 'Bộ đề tự tạo';
    }
    const found = getOnlineDeckSummaries().find((d) => d.id === state.settings.deckId);
    return found?.shortLabel ?? 'Trộn Full (3 bộ)';
  }

  private async syncPublicRoomListing(
    state: StoredRoomState,
    now: number = Date.now(),
  ): Promise<void> {
    if (!this.env?.DB) return;
    try {
      const shouldShow =
        Boolean(state.settings.isPublic) &&
        (state.phase === 'lobby' || state.phase === 'countdown' || state.phase === 'running');
      if (!shouldShow) {
        await this.env.DB.prepare('DELETE FROM public_rooms WHERE room_code = ?')
          .bind(state.roomCode)
          .run();
        return;
      }
      const host = state.players.find((p) => p.isHost);
      const participantCount = getActiveParticipants(state).length;
      const stationCount = state.stations.length || state.settings.stationCount;
      await this.env.DB.prepare(
        `INSERT OR REPLACE INTO public_rooms (
          room_code, host_name, deck_id, deck_label, mode,
          station_count, station_duration_sec, participant_count, max_players,
          phase, updated_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          state.roomCode,
          host?.name ?? 'Chủ phòng',
          state.settings.deckId,
          this.getDeckLabel(state),
          state.settings.mode,
          stationCount,
          state.settings.stationDurationSec,
          participantCount,
          MAX_ONLINE_PLAYERS,
          state.phase,
          now,
          now + PUBLIC_ROOM_TTL_MS,
        )
        .run();
    } catch {
      // Lỗi D1 không được phép làm gián đoạn phòng thi đang chạy
    }
  }

  private async removePublicRoomListing(roomCode: string): Promise<void> {
    if (!this.env?.DB) return;
    try {
      await this.env.DB.prepare('DELETE FROM public_rooms WHERE room_code = ?')
        .bind(roomCode)
        .run();
    } catch {
      // ignore
    }
  }

  private async recordRoomCrowdStatsIfNeeded(state: StoredRoomState): Promise<StoredRoomState> {
    if (state.phase !== 'results' || state.crowdStatsRecorded) return state;
    const items = extractBuiltInGradedItems(state);
    if (items.length === 0 || !this.env?.DB) {
      const marked = { ...state, crowdStatsRecorded: true };
      this.saveState(marked);
      return marked;
    }
    try {
      await recordCrowdItemsToD1(this.env.DB, items, Date.now());
    } catch {
      // ignore analytics error
    }
    const marked = { ...state, crowdStatsRecorded: true };
    this.saveState(marked);
    return marked;
  }

  async exportResultsCsv(token: string): Promise<ExportCsvRpcResult> {
    const state = this.getState();
    if (!state) {
      return { ok: false, status: 404, error: 'Phòng không tồn tại hoặc đã hết hạn.' };
    }
    const cleanToken = typeof token === 'string' ? token.trim() : '';
    const isPlayer = cleanToken && state.players.some((p) => p.playerToken === cleanToken);
    const isSpectator =
      cleanToken && (state.spectators ?? []).some((s) => s.playerToken === cleanToken);
    if (!isPlayer && !isSpectator) {
      return { ok: false, status: 403, error: 'Không có quyền tải bảng điểm của phòng này.' };
    }
    if (state.phase !== 'results') {
      return {
        ok: false,
        status: 409,
        error: 'Bảng điểm chỉ sẵn sàng sau khi kết thúc lượt thi.',
      };
    }
    return {
      ok: true,
      csv: buildRoomResultsCsv(state),
      roomCode: state.roomCode,
    };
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
    await this.removePublicRoomListing(roomCode);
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

    const parsed = validateAndDecodeCustomDeck(state.roomCode, payload);
    if (!parsed.ok) {
      return parsed;
    }
    const { title, preparedImages, specs } = parsed;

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
    await this.syncPublicRoomListing(this.stateCache ?? nextState);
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
      try {
        ws.close(WS_CLOSE_ROOM_EXPIRED, 'ROOM_NOT_FOUND');
      } catch {
        // ignore
      }
      return;
    }

    if (parsed.type === 'join') {
      await this.handleJoin(ws, state, parsed.name, parsed.playerToken, parsed.role);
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
      const isSpec = (state.spectators ?? []).some((s) => s.playerId === senderId);
      this.sendToSocket(ws, {
        type: 'error',
        code: isSpec ? 'SPECTATOR_READ_ONLY' : 'PLAYER_NOT_FOUND',
        message: isSpec
          ? 'Khán giả chỉ có quyền xem trực tiếp, không thể thao tác trong phòng thi.'
          : 'Không tìm thấy thông tin người chơi trong phòng.',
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
        await this.syncPublicRoomListing(this.stateCache ?? nextState);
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

        const nextAfterKick: StoredRoomState = { ...state, players: remaining };
        this.saveState(nextAfterKick);
        await this.syncPublicRoomListing(this.stateCache ?? nextAfterKick);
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
        await this.syncPublicRoomListing(this.stateCache ?? started.state, now);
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
        await this.syncPublicRoomListing(this.stateCache ?? nextState);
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
        const rawNext = skipRevealCountdown(state, Date.now());
        this.saveState(rawNext);
        const nextState = await this.recordRoomCrowdStatsIfNeeded(this.stateCache ?? rawNext);
        await this.removePublicRoomListing(state.roomCode);
        await this.scheduleIdleAlarm(nextState);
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
        await this.syncPublicRoomListing(this.stateCache ?? nextState);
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
            sock.close(WS_CLOSE_ROOM_EXPIRED, 'ROOM_EXPIRED');
          } catch {
            // ignore
          }
        }
        await this.removePublicRoomListing(state.roomCode);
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

    const rawNextState = advanceRoomPhase(state, now);
    this.saveState(rawNextState);

    let finalState = this.stateCache ?? rawNextState;
    if (finalState.phase === 'results') {
      finalState = await this.recordRoomCrowdStatsIfNeeded(finalState);
      await this.removePublicRoomListing(state.roomCode);
    } else if (finalState.phase !== state.phase) {
      await this.syncPublicRoomListing(finalState, now);
    }

    if (finalState.phaseEndsAtMs !== null) {
      await this.ctx.storage.setAlarm(finalState.phaseEndsAtMs);
    } else {
      await this.scheduleIdleAlarm(finalState, now);
    }

    this.broadcastSnapshots();
    this.syncWaitChatAfterAdvance(state, finalState, now);
  }

  private async handleJoin(
    ws: WebSocket,
    state: StoredRoomState,
    rawName: string,
    playerToken?: string,
    role?: 'participant' | 'spectator',
  ): Promise<void> {
    const now = Date.now();
    const spectators = state.spectators ?? [];

    // 1. Khôi phục kết nối bằng playerToken (Thí sinh hoặc Khán giả bị rớt mạng/F5)
    if (playerToken) {
      const existingSpec = spectators.find((s) => s.playerToken === playerToken);
      if (existingSpec) {
        const updatedName = rawName.trim()
          ? sanitizePlayerName(rawName, existingSpec.name)
          : existingSpec.name;
        const nextSpectators = spectators.map((s) =>
          s.playerId === existingSpec.playerId
            ? { ...s, connected: true, name: updatedName }
            : s,
        );
        const nextState: StoredRoomState = { ...state, spectators: nextSpectators };
        this.saveState(nextState);
        for (const sock of this.ctx.getWebSockets()) {
          if (sock === ws) continue;
          const att = sock.deserializeAttachment() as WsAttachment | null;
          if (att?.playerId === existingSpec.playerId) {
            sock.serializeAttachment({ playerId: null } satisfies WsAttachment);
            try {
              sock.close(4000, 'Replaced by newer connection');
            } catch {
              // ignore
            }
          }
        }
        ws.serializeAttachment({ playerId: existingSpec.playerId } satisfies WsAttachment);
        this.sendToSocket(ws, {
          type: 'welcome',
          playerId: existingSpec.playerId,
          playerToken: existingSpec.playerToken,
          snapshot: buildSnapshotForViewer(nextState, existingSpec.playerId, now),
        });
        this.broadcastSnapshots(existingSpec.playerId);
        return;
      }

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

    // 1b. Khán giả (Spectator): vào được ở mọi pha, không chiếm 20 slot thi, không nhận đề/đáp án
    if (role === 'spectator') {
      const connectedSpecs = spectators.filter((s) => s.connected).length;
      if (connectedSpecs >= MAX_SPECTATORS) {
        this.sendError(
          ws,
          'SPECTATOR_FULL',
          `Phòng đã đạt giới hạn tối đa ${MAX_SPECTATORS} khán giả cùng xem.`,
        );
        return;
      }
      const newSpec: StoredSpectator = {
        playerId: crypto.randomUUID(),
        playerToken: crypto.randomUUID(),
        name: sanitizePlayerName(rawName, `Khán giả ${connectedSpecs + 1}`),
        connected: true,
      };
      const trimmedOld =
        spectators.length >= 60 ? spectators.filter((s) => s.connected) : spectators;
      const nextState: StoredRoomState = {
        ...state,
        spectators: [...trimmedOld, newSpec],
      };
      this.saveState(nextState);
      ws.serializeAttachment({ playerId: newSpec.playerId } satisfies WsAttachment);
      this.sendToSocket(ws, {
        type: 'welcome',
        playerId: newSpec.playerId,
        playerToken: newSpec.playerToken,
        snapshot: buildSnapshotForViewer(nextState, newSpec.playerId, now),
      });
      this.broadcastSnapshots(newSpec.playerId);
      return;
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
    await this.syncPublicRoomListing(this.stateCache ?? nextState, now);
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

    const isSpectator = (state.spectators ?? []).some((s) => s.playerId === att.playerId);
    if (isSpectator) {
      const nextSpectators = (state.spectators ?? []).map((s) =>
        s.playerId === att.playerId ? { ...s, connected: false } : s,
      );
      this.saveState({ ...state, spectators: nextSpectators });
      this.broadcastSnapshots();
      return;
    }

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
