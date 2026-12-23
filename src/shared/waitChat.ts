import {
  computeStationForSlotAtTick,
  getActiveParticipants,
  type StoredRoomState,
} from './conveyorEngine';
import { isValidClawdGifId } from './clawdGifCatalog';
import {
  WAIT_CHAT_MAX_HISTORY,
  WAIT_CHAT_MAX_TEXT_LENGTH,
  WAIT_CHAT_RATE_LIMIT_MS,
  type PlayerQueueState,
  type WaitChatMessage,
} from './onlineProtocol';

export interface WaitChatEligibility {
  eligible: boolean;
  slot: number;
  queueState: PlayerQueueState | null;
  name: string;
}

export type WaitChatSubmitResult =
  | { ok: true; message: WaitChatMessage }
  | {
      ok: false;
      code: 'WAIT_CHAT_FORBIDDEN' | 'RATE_LIMITED' | 'INVALID_GIF' | 'EMPTY_CHAT';
      message: string;
    };

export function sanitizeWaitChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const withoutControls = raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!withoutControls) return '';
  return Array.from(withoutControls).slice(0, WAIT_CHAT_MAX_TEXT_LENGTH).join('').trim();
}

export function getPlayerWaitChatEligibility(
  state: StoredRoomState,
  playerId: string,
): WaitChatEligibility {
  const player = state.players.find((p) => p.playerId === playerId);
  if (!player) {
    return { eligible: false, slot: -1, queueState: null, name: '' };
  }

  // Giám thị (slot === 0) luôn được xem và gửi chat khi phòng đang chạy trạm
  if (player.isHost && !state.settings.hostParticipates) {
    return {
      eligible: state.phase === 'running',
      slot: 0,
      queueState: 'proctor',
      name: player.name,
    };
  }

  const participants = getActiveParticipants(state);
  const idx = participants.findIndex((p) => p.playerId === playerId);
  if (idx < 0) {
    return { eligible: false, slot: -1, queueState: null, name: player.name };
  }
  const slot = idx + 1;

  if (state.phase !== 'running') {
    return {
      eligible: false,
      slot,
      queueState: state.phase === 'results' || state.phase === 'reveal_countdown' ? 'finished' : 'entry_queue',
      name: player.name,
    };
  }

  const pos = computeStationForSlotAtTick(slot, state.currentTick, state.stations.length);
  return {
    eligible: pos.queueState === 'post_wait',
    slot,
    queueState: pos.queueState,
    name: player.name,
  };
}

let fallbackMsgSeq = 0;
function defaultIdGen(): string {
  fallbackMsgSeq += 1;
  return `wc-${Date.now()}-${fallbackMsgSeq}`;
}

/**
 * Bộ nhớ RAM thuần túy cho Chat hàng chờ trong mỗi Durable Object.
 * Không ghi vào SQLite/Storage — tự xóa khi tạo phòng mới, bắt đầu lượt mới, abort_exam hoặc reset_lobby.
 */
export class WaitChatMemoryStore {
  private messages: WaitChatMessage[] = [];
  private lastSentByPlayer = new Map<string, number>();

  private pushMessage(msg: WaitChatMessage): void {
    this.messages.push(msg);
    if (this.messages.length > WAIT_CHAT_MAX_HISTORY) {
      this.messages.splice(0, this.messages.length - WAIT_CHAT_MAX_HISTORY);
    }
  }

  submitUserMessage(
    state: StoredRoomState,
    playerId: string,
    payload: { text?: unknown; gifId?: unknown },
    nowMs: number,
    idGenerator: () => string = defaultIdGen,
  ): WaitChatSubmitResult {
    const elig = getPlayerWaitChatEligibility(state, playerId);
    if (!elig.eligible) {
      return {
        ok: false,
        code: 'WAIT_CHAT_FORBIDDEN',
        message: 'Chỉ thí sinh đã hoàn thành trạm cuối hoặc Giám thị mới được chat.',
      };
    }

    const lastSent = this.lastSentByPlayer.get(playerId);
    if (lastSent !== undefined && nowMs - lastSent < WAIT_CHAT_RATE_LIMIT_MS) {
      return {
        ok: false,
        code: 'RATE_LIMITED',
        message: 'Bạn gửi hơi nhanh, chờ 1 chút nhé.',
      };
    }

    const text = sanitizeWaitChatText(payload.text);
    let gifId: string | undefined;
    if (payload.gifId !== undefined && payload.gifId !== null && payload.gifId !== '') {
      if (!isValidClawdGifId(payload.gifId)) {
        return {
          ok: false,
          code: 'INVALID_GIF',
          message: 'GIF không hợp lệ.',
        };
      }
      gifId = payload.gifId;
    }

    if (!text && !gifId) {
      return {
        ok: false,
        code: 'EMPTY_CHAT',
        message: 'Hãy nhập nội dung hoặc chọn một GIF.',
      };
    }

    const msg: WaitChatMessage = {
      id: idGenerator(),
      kind: 'user',
      senderSlot: elig.slot,
      senderName: elig.name,
      ...(text ? { text } : {}),
      ...(gifId ? { gifId } : {}),
      sentAtMs: nowMs,
    };

    this.pushMessage(msg);
    this.lastSentByPlayer.set(playerId, nowMs);
    return { ok: true, message: msg };
  }

  recordSurvivorsFromTickTransition(
    prevState: StoredRoomState,
    nextState: StoredRoomState,
    nowMs: number,
    idGenerator: () => string = defaultIdGen,
  ): { arrivals: WaitChatMessage[]; newlyEligiblePlayerIds: string[] } {
    if (prevState.phase !== 'running' || nextState.phase !== 'running') {
      return { arrivals: [], newlyEligiblePlayerIds: [] };
    }

    const totalStations = nextState.stations.length;
    const prevParticipants = getActiveParticipants(prevState);
    const nextParticipants = getActiveParticipants(nextState);
    const arrivals: WaitChatMessage[] = [];
    const newlyEligiblePlayerIds: string[] = [];

    for (let i = 0; i < nextParticipants.length; i++) {
      const player = nextParticipants[i];
      const prevIdx = prevParticipants.findIndex((p) => p.playerId === player.playerId);
      if (prevIdx < 0) continue;

      const prevPos = computeStationForSlotAtTick(
        prevIdx + 1,
        prevState.currentTick,
        prevState.stations.length,
      );
      const nextPos = computeStationForSlotAtTick(i + 1, nextState.currentTick, totalStations);

      if (prevPos.queueState === 'active' && nextPos.queueState === 'post_wait') {
        const slot = i + 1;
        const sysMsg: WaitChatMessage = {
          id: idGenerator(),
          kind: 'system',
          senderSlot: slot,
          senderName: player.name,
          text: `P${slot} đã sống sót qua Trạm ${totalStations}.`,
          sentAtMs: nowMs,
        };
        this.pushMessage(sysMsg);
        arrivals.push(sysMsg);
        newlyEligiblePlayerIds.push(player.playerId);
      }
    }

    return { arrivals, newlyEligiblePlayerIds };
  }

  getHistory(): WaitChatMessage[] {
    return this.messages.slice(-WAIT_CHAT_MAX_HISTORY);
  }

  getRecipientPlayerIds(
    state: StoredRoomState,
    excludePlayerIds?: ReadonlySet<string>,
  ): string[] {
    const out: string[] = [];
    for (const player of state.players) {
      if (excludePlayerIds?.has(player.playerId)) continue;
      if (getPlayerWaitChatEligibility(state, player.playerId).eligible) {
        out.push(player.playerId);
      }
    }
    return out;
  }

  clear(): void {
    this.messages = [];
    this.lastSentByPlayer.clear();
  }
}
