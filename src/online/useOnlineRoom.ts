import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isValidRoomCode,
  normalizeRoomCode,
  WAIT_CHAT_MAX_HISTORY,
  WS_CLOSE_ROOM_EXPIRED,
  type ClientToServerMessage,
  type OnlineRoomSnapshot,
  type PersonalStationReview,
  type PlayerResultSummary,
  type RoomSettings,
  type ServerToClientMessage,
  type WaitChatMessage,
} from '../shared/onlineProtocol';
import { listStationsBySet, listStationSets } from '../db/repository';
import { prepareCustomDeckUploadPayload } from './customDeckUpload';
import {
  getSavedWorkerHttpUrl,
  saveDisplayName,
  saveWorkerHttpUrl,
  syncRoomCodeToUrl,
  toWebSocketRoomUrl,
} from './onlineConfig';

export type OnlineConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface OnlineRoundArchive {
  roomCode: string;
  finishedAtMs: number;
  mode: RoomSettings['mode'];
  results: PlayerResultSummary[];
  personalReview: PersonalStationReview[];
  myPlayerId: string;
  mySlot: number;
  myName: string;
}

interface StoredSessionAuth {
  roomCode: string;
  playerToken: string;
  playerId: string;
  name: string;
  serverUrl: string;
  savedAtMs: number;
}

const AUTH_TTL_MS = 6 * 60 * 60 * 1000; // 6 giờ
const LAST_ACTIVE_ROOM_KEY = 'kianaosce_last_active_room_v1';

function getAuthStorageKey(roomCode: string): string {
  return `kianaosce_room_auth_${roomCode}`;
}

function loadSavedAuth(roomCode: string): StoredSessionAuth | null {
  if (typeof window === 'undefined') return null;
  const key = getAuthStorageKey(roomCode);
  for (const store of [window.localStorage, window.sessionStorage]) {
    try {
      const raw = store.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as StoredSessionAuth;
      if (parsed.savedAtMs && Date.now() - parsed.savedAtMs > AUTH_TTL_MS) {
        store.removeItem(key);
        continue;
      }
      return parsed;
    } catch {
      // ignore storage errors
    }
  }
  return null;
}

function persistAuth(auth: StoredSessionAuth): void {
  if (typeof window === 'undefined') return;
  const payload = JSON.stringify(auth);
  const key = getAuthStorageKey(auth.roomCode);
  try {
    window.localStorage.setItem(key, payload);
    window.localStorage.setItem(LAST_ACTIVE_ROOM_KEY, auth.roomCode);
  } catch {
    // ignore quota errors
  }
  try {
    window.sessionStorage.setItem(key, payload);
  } catch {
    // ignore
  }
}

function clearSavedAuth(roomCode: string): void {
  if (typeof window === 'undefined') return;
  const key = getAuthStorageKey(roomCode);
  try {
    window.localStorage.removeItem(key);
    if (window.localStorage.getItem(LAST_ACTIVE_ROOM_KEY) === roomCode) {
      window.localStorage.removeItem(LAST_ACTIVE_ROOM_KEY);
    }
  } catch {
    // ignore
  }
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function formatDurationMinutesSec(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `~${sec} giây`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `~${m} phút ${s} giây` : `~${m} phút`;
}

export interface UseOnlineRoomResult {
  serverUrl: string;
  setServerUrl: (url: string) => void;
  status: OnlineConnectionStatus;
  error: string | null;
  clearError: () => void;
  snapshot: OnlineRoomSnapshot | null;
  sessionToken: string | null;
  lastJoinBlockedRoomCode: string | null;
  lastRoundArchive: OnlineRoundArchive | null;
  waitChatMessages: WaitChatMessage[];
  waitChatError: string | null;
  clockOffsetMs: number;
  createRoom: (hostName: string, overrideServerUrl?: string) => Promise<boolean>;
  joinRoom: (rawCode: string, displayName: string, overrideServerUrl?: string) => Promise<boolean>;
  joinRoomAsSpectator: (
    rawCode: string,
    displayName: string,
    overrideServerUrl?: string,
  ) => Promise<boolean>;
  reconnectNow: () => void;
  leaveRoom: () => void;
  updateSettings: (patch: Partial<RoomSettings>) => void;
  reorderPlayer: (playerId: string, direction: 'up' | 'down') => void;
  shufflePlayers: () => void;
  kickPlayer: (playerId: string) => void;
  startExam: () => void;
  abortExam: () => void;
  submitAnswer: (stationNumber: number, answer: string, lock?: boolean) => void;
  sendWaitChat: (payload: { text?: string; gifId?: string }) => void;
  uploadCustomDeck: (setId: string) => Promise<{ ok: boolean; message: string }>;
  skipReveal: () => void;
  resetLobby: () => void;
}

export function useOnlineRoom(initialRoomCode: string = ''): UseOnlineRoomResult {
  const [serverUrl, setServerUrlState] = useState<string>(() => getSavedWorkerHttpUrl());
  const [status, setStatus] = useState<OnlineConnectionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<OnlineRoomSnapshot | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [lastJoinBlockedRoomCode, setLastJoinBlockedRoomCode] = useState<string | null>(null);
  const [lastRoundArchive, setLastRoundArchive] = useState<OnlineRoundArchive | null>(null);
  const [waitChatMessages, setWaitChatMessages] = useState<WaitChatMessage[]>([]);
  const [waitChatError, setWaitChatError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const waitChatErrTimerRef = useRef<number | null>(null);

  const showWaitChatError = useCallback((message: string) => {
    setWaitChatError(message);
    if (waitChatErrTimerRef.current !== null) {
      window.clearTimeout(waitChatErrTimerRef.current);
    }
    waitChatErrTimerRef.current = window.setTimeout(() => {
      setWaitChatError(null);
      waitChatErrTimerRef.current = null;
    }, 2600);
  }, []);

  const wsRef = useRef<WebSocket | null>(null);
  const authRef = useRef<{
    roomCode: string;
    name: string;
    playerToken?: string;
    serverUrl: string;
    role?: 'participant' | 'spectator';
  } | null>(null);
  const intentionalCloseRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const hasPongSyncRef = useRef(false);
  const pendingAnswerRef = useRef<{
    stationNumber: number;
    answer: string;
    lock: boolean;
  } | null>(null);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
  }, []);

  const closeSocketOnly = useCallback(() => {
    clearTimers();
    if (wsRef.current) {
      try {
        wsRef.current.close(1000, 'Client closed');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  }, [clearTimers]);

  const sendMessage = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      // Hàng đợi giữ lại đáp án mới nhất khi đang rớt mạng để tự flush ngay khi reconnect
      if (msg.type === 'submit_answer') {
        pendingAnswerRef.current = {
          stationNumber: msg.stationNumber,
          answer: msg.answer,
          lock: Boolean(msg.lock),
        };
      }
      return;
    }
    ws.send(JSON.stringify(msg));
  }, []);

  const openWebSocket = useCallback(
    (
      roomCode: string,
      name: string,
      targetServerUrl: string,
      playerToken?: string,
      role?: 'participant' | 'spectator',
    ) => {
      closeSocketOnly();
      intentionalCloseRef.current = false;
      authRef.current = { roomCode, name, playerToken, serverUrl: targetServerUrl, role };

      const wsUrl = toWebSocketRoomUrl(targetServerUrl, roomCode);
      setStatus(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        const currentAuth = authRef.current;
        ws.send(
          JSON.stringify({
            type: 'join',
            name: currentAuth?.name ?? name,
            playerToken: currentAuth?.playerToken,
            ...(currentAuth?.role ? { role: currentAuth.role } : {}),
          } satisfies ClientToServerMessage),
        );
        ws.send(
          JSON.stringify({
            type: 'ping',
            clientSentMs: Date.now(),
          } satisfies ClientToServerMessage),
        );

        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ping',
                clientSentMs: Date.now(),
              } satisfies ClientToServerMessage),
            );
          }
        }, 15_000);
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(event.data) as ServerToClientMessage;
        } catch {
          return;
        }

        if (msg.type === 'pong') {
          const rtt = Date.now() - msg.clientSentMs;
          const estimatedServerNow = msg.serverNowMs + rtt / 2;
          hasPongSyncRef.current = true;
          setClockOffsetMs(estimatedServerNow - Date.now());
          return;
        }

        if (msg.type === 'welcome') {
          reconnectAttemptRef.current = 0;
          const nextAuth: StoredSessionAuth = {
            roomCode: msg.snapshot.roomCode,
            playerId: msg.playerId,
            playerToken: msg.playerToken,
            name: msg.snapshot.you.name || name,
            serverUrl: targetServerUrl,
            savedAtMs: Date.now(),
          };
          persistAuth(nextAuth);
          syncRoomCodeToUrl(msg.snapshot.roomCode);
          if (authRef.current) {
            authRef.current.playerToken = msg.playerToken;
          }
          setSessionToken(msg.playerToken);
          setLastJoinBlockedRoomCode(null);
          if (!hasPongSyncRef.current) {
            setClockOffsetMs(msg.snapshot.serverNowMs - Date.now());
          }
          setSnapshot(msg.snapshot);
          if (msg.snapshot.phase === 'lobby' || msg.snapshot.phase === 'countdown') {
            setWaitChatMessages([]);
            setWaitChatError(null);
          }
          setStatus('connected');
          setError(null);

          // Flush bản nháp đáp án còn kẹt khi vừa mất mạng 4G nếu vẫn đang ở đúng trạm đó
          const pending = pendingAnswerRef.current;
          if (
            pending &&
            msg.snapshot.phase === 'running' &&
            msg.snapshot.activeStation &&
            msg.snapshot.activeStation.stationNumber === pending.stationNumber &&
            !msg.snapshot.activeStation.locked &&
            ws.readyState === WebSocket.OPEN
          ) {
            ws.send(
              JSON.stringify({
                type: 'submit_answer',
                stationNumber: pending.stationNumber,
                answer: pending.answer,
                lock: pending.lock,
              } satisfies ClientToServerMessage),
            );
          }
          pendingAnswerRef.current = null;

          // Lưu bản chụp bài chữa cá nhân để xem lại sau khi Host về Lobby (lưu lịch sử do OnlineRevealPage đảm nhiệm 1 lần duy nhất)
          if (msg.snapshot.phase === 'results' && msg.snapshot.results && msg.snapshot.you.slot > 0) {
            setLastRoundArchive({
              roomCode: msg.snapshot.roomCode,
              finishedAtMs: Date.now(),
              mode: msg.snapshot.settings.mode,
              results: msg.snapshot.results,
              personalReview: msg.snapshot.personalReview ?? [],
              myPlayerId: msg.snapshot.you.playerId,
              mySlot: msg.snapshot.you.slot,
              myName: msg.snapshot.you.name,
            });
          }
          return;
        }

        if (msg.type === 'state') {
          // Chỉ cập nhật thô clockOffsetMs nếu chưa có pong bù RTT
          if (!hasPongSyncRef.current) {
            setClockOffsetMs(msg.snapshot.serverNowMs - Date.now());
          }
          setSnapshot(msg.snapshot);
          if (msg.snapshot.phase === 'lobby' || msg.snapshot.phase === 'countdown') {
            setWaitChatMessages([]);
            setWaitChatError(null);
          }
          setStatus('connected');

          if (msg.snapshot.phase === 'results' && msg.snapshot.results && msg.snapshot.you.slot > 0) {
            setLastRoundArchive({
              roomCode: msg.snapshot.roomCode,
              finishedAtMs: Date.now(),
              mode: msg.snapshot.settings.mode,
              results: msg.snapshot.results,
              personalReview: msg.snapshot.personalReview ?? [],
              myPlayerId: msg.snapshot.you.playerId,
              mySlot: msg.snapshot.you.slot,
              myName: msg.snapshot.you.name,
            });
          }
          return;
        }

        if (msg.type === 'wait_chat_history') {
          setWaitChatMessages(msg.messages.slice(-WAIT_CHAT_MAX_HISTORY));
          return;
        }

        if (msg.type === 'wait_chat_msg') {
          const incoming: WaitChatMessage = {
            id: msg.id,
            kind: msg.kind,
            senderSlot: msg.senderSlot,
            senderName: msg.senderName,
            text: msg.text,
            gifId: msg.gifId,
            sentAtMs: msg.sentAtMs,
          };
          setWaitChatMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming].slice(-WAIT_CHAT_MAX_HISTORY);
          });
          return;
        }

        if (msg.type === 'kicked') {
          intentionalCloseRef.current = true;
          clearSavedAuth(roomCode);
          syncRoomCodeToUrl(null);
          closeSocketOnly();
          setSnapshot(null);
          setStatus('idle');
          setError(msg.reason || 'Bạn đã bị mời ra khỏi phòng.');
          return;
        }

        if (msg.type === 'error') {
          if (
            msg.code === 'WAIT_CHAT_FORBIDDEN' ||
            msg.code === 'RATE_LIMITED' ||
            msg.code === 'INVALID_GIF' ||
            msg.code === 'EMPTY_CHAT' ||
            msg.code === 'SPECTATOR_READ_ONLY'
          ) {
            showWaitChatError(msg.message);
            return;
          }
          if (msg.code === 'ROOM_NOT_FOUND') {
            intentionalCloseRef.current = true;
            clearSavedAuth(roomCode);
            syncRoomCodeToUrl(null);
            closeSocketOnly();
            setSnapshot(null);
            setSessionToken(null);
            setStatus('error');
            setError('Phòng đã hết hạn hoặc không còn tồn tại.');
            return;
          }
          setError(msg.message);
          if (
            msg.code === 'EXAM_IN_PROGRESS' ||
            msg.code === 'ROOM_REVEALING' ||
            msg.code === 'ROOM_RESULTS' ||
            msg.code === 'ROOM_FULL' ||
            msg.code === 'KICKED_RECENTLY' ||
            msg.code === 'SPECTATOR_FULL'
          ) {
            if (msg.code !== 'KICKED_RECENTLY' && msg.code !== 'SPECTATOR_FULL') {
              setLastJoinBlockedRoomCode(roomCode);
            }
            intentionalCloseRef.current = true;
            closeSocketOnly();
            setStatus('error');
          }
        }
      };

      ws.onerror = () => {
        // Không hiện lỗi đỏ sớm nếu đang trong chu kỳ tự reconnect
        if (!intentionalCloseRef.current && reconnectAttemptRef.current === 0 && !authRef.current?.playerToken) {
          setError('Không thể kết nối máy chủ phòng thi đấu. Hãy kiểm tra địa chỉ Worker hoặc mạng.');
        }
      };

      ws.onclose = (ev) => {
        clearTimers();
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (ev.code === 4002 || ev.code === WS_CLOSE_ROOM_EXPIRED) {
          intentionalCloseRef.current = true;
          clearSavedAuth(roomCode);
          syncRoomCodeToUrl(null);
          setSnapshot(null);
          setSessionToken(null);
          setStatus('error');
          setError('Phòng đã hết hạn hoặc đã được tự động dọn dẹp.');
          return;
        }
        if (intentionalCloseRef.current || ev.code === 4000 || ev.code === 4001) {
          return;
        }
        const auth = authRef.current;
        if (!auth || reconnectAttemptRef.current >= 6) {
          setStatus('error');
          setError('Mất kết nối với phòng thi. Hãy bấm "Kết nối lại ngay".');
          return;
        }
        reconnectAttemptRef.current += 1;
        setStatus('reconnecting');
        const delayMs = Math.min(5000, 700 * Math.pow(1.6, reconnectAttemptRef.current - 1));
        reconnectTimerRef.current = window.setTimeout(() => {
          openWebSocket(auth.roomCode, auth.name, auth.serverUrl, auth.playerToken, auth.role);
        }, delayMs);
      };
    },
    [clearTimers, closeSocketOnly],
  );

  // Tự động nối lại phòng đang tham gia sau khi F5 hoặc mở lại đúng link ?room=XXXXXX
  const autoReconnectRanRef = useRef(false);
  useEffect(() => {
    if (autoReconnectRanRef.current) return;
    autoReconnectRanRef.current = true;
    const normalizedInit = normalizeRoomCode(initialRoomCode);
    const savedLastCode =
      typeof window !== 'undefined'
        ? normalizeRoomCode(window.localStorage.getItem(LAST_ACTIVE_ROOM_KEY) ?? '')
        : '';
    const candidateCode = isValidRoomCode(normalizedInit) ? normalizedInit : savedLastCode;
    if (!isValidRoomCode(candidateCode)) return;

    const saved = loadSavedAuth(candidateCode);
    if (!saved || !saved.playerToken) return;
    const targetUrl = saved.serverUrl || serverUrl;
    if (!targetUrl) return;

    void (async () => {
      try {
        const res = await fetch(`${targetUrl}/api/rooms/${encodeURIComponent(candidateCode)}`);
        if (!res.ok) {
          clearSavedAuth(candidateCode);
          return;
        }
        openWebSocket(candidateCode, saved.name, targetUrl, saved.playerToken);
      } catch {
        // Máy chủ chưa sẵn sàng -> để người dùng chủ động bấm ở Hub
      }
    })();
  }, [initialRoomCode, openWebSocket, serverUrl]);

  useEffect(() => {
    return () => {
      intentionalCloseRef.current = true;
      closeSocketOnly();
    };
  }, [closeSocketOnly]);

  const setServerUrl = useCallback((url: string) => {
    const saved = saveWorkerHttpUrl(url);
    setServerUrlState(saved);
  }, []);

  const createRoom = useCallback(
    async (hostName: string, overrideServerUrl?: string): Promise<boolean> => {
      const targetUrl = (overrideServerUrl ?? serverUrl).trim().replace(/\/+$/, '');
      if (!targetUrl) {
        setError('Chưa cấu hình địa chỉ máy chủ phòng (Cloudflare Worker URL).');
        return false;
      }

      const trimmedName = hostName.trim() || 'Chủ phòng';
      saveDisplayName(trimmedName);
      setError(null);
      setStatus('connecting');

      try {
        const res = await fetch(`${targetUrl}/api/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostName: trimmedName }),
        });

        const data = (await res.json()) as {
          roomCode?: string;
          playerId?: string;
          playerToken?: string;
          error?: string;
        };

        if (!res.ok || !data.roomCode || !data.playerToken || !data.playerId) {
          setStatus('error');
          setError(data.error || 'Không thể tạo phòng mới lúc này.');
          return false;
        }

        persistAuth({
          roomCode: data.roomCode,
          playerId: data.playerId,
          playerToken: data.playerToken,
          name: trimmedName,
          serverUrl: targetUrl,
          savedAtMs: Date.now(),
        });

        openWebSocket(data.roomCode, trimmedName, targetUrl, data.playerToken);
        return true;
      } catch {
        setStatus('error');
        setError(
          `Không kết nối được máy chủ phòng tại ${targetUrl}. Nếu đang chạy local, hãy bật "npm run dev" trong thư mục worker/.`,
        );
        return false;
      }
    },
    [openWebSocket, serverUrl],
  );

  const joinRoom = useCallback(
    async (rawCode: string, displayName: string, overrideServerUrl?: string): Promise<boolean> => {
      const targetUrl = (overrideServerUrl ?? serverUrl).trim().replace(/\/+$/, '');
      if (!targetUrl) {
        setError('Chưa cấu hình địa chỉ máy chủ phòng (Cloudflare Worker URL).');
        return false;
      }

      const code = normalizeRoomCode(rawCode);
      if (!isValidRoomCode(code)) {
        setError('Mã mời phòng cần đúng 6 ký tự (chữ và số).');
        return false;
      }

      const trimmedName = displayName.trim();
      if (!trimmedName) {
        setError('Vui lòng nhập tên hiển thị của bạn trước khi vào phòng.');
        return false;
      }
      saveDisplayName(trimmedName);

      setError(null);
      setStatus('connecting');

      const savedAuth = loadSavedAuth(code);

      try {
        const res = await fetch(`${targetUrl}/api/rooms/${encodeURIComponent(code)}`);
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setStatus('error');
          setError(data.error || 'Không tìm thấy phòng với mã mời này.');
          return false;
        }

        // Kiểm tra trước trạng thái phòng cho người vào mới (không có token cũ) để tránh mở WS thừa và báo đúng ngữ cảnh
        if (!savedAuth?.playerToken) {
          const summary = (await res.json().catch(() => null)) as {
            phase?: OnlineRoomSnapshot['phase'];
            participantCount?: number;
            maxPlayers?: number;
            currentTick?: number;
            totalTicks?: number;
            phaseEndsAtMs?: number | null;
            stationDurationSec?: number;
          } | null;

          if (summary && summary.phase && summary.phase !== 'lobby') {
            setStatus('error');
            setLastJoinBlockedRoomCode(code);
            if (summary.phase === 'reveal_countdown') {
              setError(
                'Phòng vừa chạy xong và đang đếm ngược 30 giây công bố điểm — bạn có thể vào xem trực tiếp dưới vai trò Khán giả hoặc đợi Vòng 2!',
              );
            } else if (summary.phase === 'results') {
              setError(
                'Phòng vừa kết thúc lượt thi và đang xem bảng điểm — bạn có thể vào xem bảng điểm dưới vai trò Khán giả hoặc chờ Vòng 2!',
              );
            } else {
              const tick = summary.currentTick ?? 0;
              const total = summary.totalTicks ?? 0;
              const dur = summary.stationDurationSec ?? 45;
              const currentLeftSec =
                typeof summary.phaseEndsAtMs === 'number' && summary.phaseEndsAtMs > 0
                  ? Math.max(0, Math.ceil((summary.phaseEndsAtMs - Date.now()) / 1000))
                  : dur;
              const futureTicks = tick > 0 ? Math.max(0, total - tick) : total;
              const estTotalSec = currentLeftSec + futureTicks * dur;
              const estText =
                total > 0
                  ? ` (đang ở lượt ${tick}/${total}, còn khoảng ${formatDurationMinutesSec(estTotalSec)})`
                  : '';
              setError(
                `Phòng đang chạy trạm${estText}, không thể thêm thí sinh mới giữa chừng. Bạn có thể vào làm Khán giả xem trực tiếp tiến độ!`,
              );
            }
            return false;
          }

          if (
            summary &&
            typeof summary.participantCount === 'number' &&
            typeof summary.maxPlayers === 'number' &&
            summary.participantCount >= summary.maxPlayers
          ) {
            setStatus('error');
            setLastJoinBlockedRoomCode(code);
            setError(
              `Phòng đã đủ tối đa ${summary.maxPlayers} thí sinh. Bạn vẫn có thể vào làm Khán giả xem trực tiếp!`,
            );
            return false;
          }
        }
      } catch {
        setStatus('error');
        setError(`Không kết nối được máy chủ phòng tại ${targetUrl}.`);
        return false;
      }

      setLastJoinBlockedRoomCode(null);
      openWebSocket(code, trimmedName, targetUrl, savedAuth?.playerToken, 'participant');
      return true;
    },
    [openWebSocket, serverUrl],
  );

  const joinRoomAsSpectator = useCallback(
    async (rawCode: string, displayName: string, overrideServerUrl?: string): Promise<boolean> => {
      const targetUrl = (overrideServerUrl ?? serverUrl).trim().replace(/\/+$/, '');
      if (!targetUrl) {
        setError('Chưa cấu hình địa chỉ máy chủ phòng (Cloudflare Worker URL).');
        return false;
      }
      const code = normalizeRoomCode(rawCode);
      if (!isValidRoomCode(code)) {
        setError('Mã mời phòng cần đúng 6 ký tự (chữ và số).');
        return false;
      }
      const trimmedName = displayName.trim() || 'Khán giả';
      saveDisplayName(trimmedName);
      setError(null);
      setStatus('connecting');
      setLastJoinBlockedRoomCode(null);

      try {
        const res = await fetch(`${targetUrl}/api/rooms/${encodeURIComponent(code)}`);
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setStatus('error');
          setError(data.error || 'Không tìm thấy phòng với mã mời này.');
          return false;
        }
      } catch {
        setStatus('error');
        setError(`Không kết nối được máy chủ phòng tại ${targetUrl}.`);
        return false;
      }

      openWebSocket(code, trimmedName, targetUrl, undefined, 'spectator');
      return true;
    },
    [openWebSocket, serverUrl],
  );

  const reconnectNow = useCallback(() => {
    const auth = authRef.current;
    if (!auth) return;
    reconnectAttemptRef.current = 0;
    setError(null);
    openWebSocket(auth.roomCode, auth.name, auth.serverUrl, auth.playerToken, auth.role);
  }, [openWebSocket]);

  const leaveRoom = useCallback(() => {
    intentionalCloseRef.current = true;
    const code = authRef.current?.roomCode;
    if (code) {
      clearSavedAuth(code);
    }
    syncRoomCodeToUrl(null);
    authRef.current = null;
    pendingAnswerRef.current = null;
    closeSocketOnly();
    setSnapshot(null);
    setSessionToken(null);
    setLastJoinBlockedRoomCode(null);
    setWaitChatMessages([]);
    setWaitChatError(null);
    setStatus('idle');
    setError(null);
  }, [closeSocketOnly]);

  const uploadCustomDeck = useCallback(
    async (setId: string): Promise<{ ok: boolean; message: string }> => {
      const auth = authRef.current;
      if (!auth || !auth.playerToken) {
        return { ok: false, message: 'Bạn chưa kết nối vào phòng chờ.' };
      }
      try {
        const [sets, stations] = await Promise.all([
          listStationSets(),
          listStationsBySet(setId),
        ]);
        const targetSet = sets.find((s) => s.id === setId);
        if (!targetSet) {
          return { ok: false, message: 'Không tìm thấy bộ trạm đã chọn trong máy.' };
        }
        const payload = await prepareCustomDeckUploadPayload(
          targetSet,
          stations,
          auth.playerToken,
        );
        const res = await fetch(
          `${auth.serverUrl}/api/rooms/${encodeURIComponent(auth.roomCode)}/custom-deck`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          summary?: { title: string; stationCount: number; totalDetailCount: number };
        };
        if (!res.ok || !data.ok) {
          return {
            ok: false,
            message: data.error || 'Không thể nạp bộ đề tự tạo lên phòng thi.',
          };
        }
        return {
          ok: true,
          message: `Đã nạp "${data.summary?.title ?? targetSet.name}" (${data.summary?.stationCount ?? payload.stations.length} hình • ${data.summary?.totalDetailCount ?? 0} chi tiết)!`,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error ? err.message : 'Có lỗi khi nén và tải bộ đề tự tạo.',
        };
      }
    },
    [],
  );

  return {
    serverUrl,
    setServerUrl,
    status,
    error,
    clearError: () => setError(null),
    snapshot,
    sessionToken,
    lastJoinBlockedRoomCode,
    lastRoundArchive,
    waitChatMessages,
    waitChatError,
    clockOffsetMs,
    createRoom,
    joinRoom,
    joinRoomAsSpectator,
    reconnectNow,
    leaveRoom,
    updateSettings: (settings) => sendMessage({ type: 'update_settings', settings }),
    reorderPlayer: (playerId, direction) =>
      sendMessage({ type: 'reorder_player', playerId, direction }),
    shufflePlayers: () => sendMessage({ type: 'shuffle_players' }),
    kickPlayer: (playerId) => sendMessage({ type: 'kick_player', playerId }),
    startExam: () => sendMessage({ type: 'start_exam' }),
    abortExam: () => sendMessage({ type: 'abort_exam' }),
    submitAnswer: (stationNumber, answer, lock = false) =>
      sendMessage({ type: 'submit_answer', stationNumber, answer, lock }),
    sendWaitChat: (payload) =>
      sendMessage({
        type: 'wait_chat',
        ...(payload.text !== undefined ? { text: payload.text } : {}),
        ...(payload.gifId !== undefined ? { gifId: payload.gifId } : {}),
      }),
    uploadCustomDeck,
    skipReveal: () => sendMessage({ type: 'skip_reveal' }),
    resetLobby: () => sendMessage({ type: 'reset_lobby' }),
  };
}

/**
 * Đếm ngược mượt đồng bộ theo đồng hồ máy chủ (UTC + clockOffsetMs).
 */
export function useServerRemainingMs(
  phaseEndsAtMs: number | null,
  clockOffsetMs: number,
): number {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (phaseEndsAtMs === null) return 0;
    return Math.max(0, phaseEndsAtMs - (Date.now() + clockOffsetMs));
  });

  useEffect(() => {
    if (phaseEndsAtMs === null) {
      setRemainingMs(0);
      return;
    }

    const update = () => {
      const serverNow = Date.now() + clockOffsetMs;
      setRemainingMs(Math.max(0, phaseEndsAtMs - serverNow));
    };

    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [phaseEndsAtMs, clockOffsetMs]);

  return remainingMs;
}
