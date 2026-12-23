import type { OnlineDeckId } from './defaultCatalog';
import type { StructureFilterTag } from './grading';

export const MAX_ONLINE_PLAYERS = 20;
export const DEFAULT_ONLINE_STATION_COUNT = 10;
export const DEFAULT_ONLINE_STATION_DURATION_SEC = 45;
export const REVEAL_COUNTDOWN_DURATION_SEC = 30;
export const PRE_EXAM_COUNTDOWN_SEC = 3;
export const WAIT_CHAT_MAX_TEXT_LENGTH = 120;
export const WAIT_CHAT_MAX_HISTORY = 50;
export const WAIT_CHAT_RATE_LIMIT_MS = 800;

export type OnlineExamMode = 'mcq' | 'typing';

export type RoomPhase = 'lobby' | 'countdown' | 'running' | 'reveal_countdown' | 'results';

export type PlayerQueueState = 'proctor' | 'entry_queue' | 'active' | 'post_wait' | 'finished';

export interface CustomDeckSummary {
  title: string;
  stationCount: number;
  totalDetailCount: number;
}

export interface CustomDeckUploadItem {
  num: number;
  answer: string;
  accepted?: string[];
  prompt?: string;
  distractors?: string[];
}

export interface CustomDeckUploadStation {
  id: string;
  title: string;
  imageDataUrl: string;
  items: CustomDeckUploadItem[];
}

export interface CustomDeckUploadPayload {
  playerToken: string;
  title: string;
  stations: CustomDeckUploadStation[];
}

export interface HardestItemSummary {
  stationNumber: number;
  stationTitle: string;
  imagePath: string;
  detailNumber: number;
  prompt: string;
  correctAnswer: string;
  acceptedAnswers: string[];
  wrongCount: number;
  totalAttempted: number;
  wrongRatePercent: number;
  topWrongAnswers: Array<{ answer: string; count: number }>;
}

export interface RoomSettings {
  deckId: OnlineDeckId;
  structureFilter: StructureFilterTag;
  mode: OnlineExamMode;
  stationCount: number;
  stationDurationSec: number;
  /** Mặc định true: Host vừa điều khiển phòng vừa thi ở vị trí P1. Nếu false: Host chỉ làm Giám thị. */
  hostParticipates: boolean;
  /** Mặc định false: Giữ cứng đủ 45s/lượt như thi thật. Nếu true: tự qua lượt khi tất cả thí sinh đang thi đã chốt đáp án. */
  earlyAdvanceWhenAllSubmitted: boolean;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  deckId: 'full_mix',
  structureFilter: 'all',
  mode: 'mcq',
  stationCount: DEFAULT_ONLINE_STATION_COUNT,
  stationDurationSec: DEFAULT_ONLINE_STATION_DURATION_SEC,
  hostParticipates: true,
  earlyAdvanceWhenAllSubmitted: false,
};

export interface PublicPlayerInfo {
  playerId: string;
  name: string;
  /** 1..20 cho thí sinh tham gia chạy trạm, 0 cho Host khi chọn chế độ Chỉ làm Giám thị */
  slot: number;
  isHost: boolean;
  connected: boolean;
  submittedCurrentTick: boolean;
  lockedCurrentTick: boolean;
  currentStation: number | null;
  queueState: PlayerQueueState;
  completedStations: number;
}

export interface ConveyorStationState {
  stationNumber: number; // 1..effectiveStationCount
  /** Ẩn cho tới khi P1 chạm tới trạm này, sau đó mở vĩnh viễn trong suốt buổi thi */
  revealed: boolean;
  /** Chỉ hiện khi đã vào giai đoạn results để không lộ đáp án/tên cấu trúc */
  title: string | null;
  occupantSlot: number | null;
  occupantName: string | null;
  occupantSubmitted: boolean;
  occupantLocked: boolean;
}

export interface ActiveStationPayload {
  stationNumber: number;
  totalStations: number;
  imagePath: string;
  detailNumber: number;
  prompt: string;
  choices?: string[];
  submittedAnswer: string | null;
  locked: boolean;
}

export interface ProctorStationSnapshot {
  stationNumber: number;
  revealed: boolean;
  imagePath: string | null;
  occupantSlot: number | null;
  occupantName: string | null;
  detailNumber: number | null;
  submitted: boolean;
}

export interface PlayerResultSummary {
  playerId: string;
  slot: number; // 1..N (thứ tự danh sách P1 -> PN)
  name: string;
  isHost: boolean;
  connected: boolean;
  answeredCount: number;
  correctCount: number;
  totalQuestions: number;
  score10: number;
  rank: number;
  /** Chuỗi số hiệu chi tiết đã bốc ở các trạm 1..10, VD: [1, 4, 8, 2, ...] */
  detailSequence: number[];
}

export interface PersonalStationReview {
  stationNumber: number;
  stationTitle: string;
  imagePath: string;
  detailNumber: number;
  prompt: string;
  correctAnswer: string;
  acceptedAnswers: string[];
  yourAnswer: string | null;
  choices?: string[];
  isCorrect: boolean;
}

export interface OnlineRoomSnapshot {
  roomCode: string;
  phase: RoomPhase;
  serverNowMs: number;
  phaseEndsAtMs: number | null;
  settings: RoomSettings;
  effectiveStationCount: number;
  currentTick: number;
  totalTicks: number;
  you: {
    playerId: string;
    slot: number;
    isHost: boolean;
    name: string;
    queueState: PlayerQueueState;
    /** Số lượt nữa mới bước vào Trạm 1 (khi đang ở hàng chờ đầu) */
    ticksUntilEntry: number;
    /** Số lượt còn lại tới khi thí sinh cuối cùng hoàn thành Trạm cuối (khi đang chờ sau Trạm 10) */
    ticksUntilRoomFinish: number;
  };
  players: PublicPlayerInfo[];
  conveyor: ConveyorStationState[];
  activeStation: ActiveStationPayload | null;
  proctorStations?: ProctorStationSnapshot[];
  customDeckSummary?: CustomDeckSummary | null;
  hardestItems?: HardestItemSummary[];
  results?: PlayerResultSummary[];
  personalReview?: PersonalStationReview[];
}

export interface WaitChatMessage {
  id: string;
  kind?: 'user' | 'system';
  senderSlot: number; // 0 = Giám thị, 1..20 = thí sinh
  senderName: string;
  text?: string;
  gifId?: string;
  sentAtMs: number;
}

export type ClientToServerMessage =
  | { type: 'join'; name: string; playerToken?: string }
  | { type: 'update_settings'; settings: Partial<RoomSettings> }
  | { type: 'reorder_player'; playerId: string; direction: 'up' | 'down' }
  | { type: 'shuffle_players' }
  | { type: 'kick_player'; playerId: string }
  | { type: 'start_exam' }
  | { type: 'abort_exam' }
  | { type: 'submit_answer'; stationNumber: number; answer: string; lock?: boolean }
  | { type: 'wait_chat'; text?: string; gifId?: string }
  | { type: 'skip_reveal' }
  | { type: 'reset_lobby' }
  | { type: 'ping'; clientSentMs: number };

export type ServerToClientMessage =
  | { type: 'welcome'; playerId: string; playerToken: string; snapshot: OnlineRoomSnapshot }
  | { type: 'state'; snapshot: OnlineRoomSnapshot }
  | {
      type: 'wait_chat_msg';
      id: string;
      kind?: 'user' | 'system';
      senderSlot: number;
      senderName: string;
      text?: string;
      gifId?: string;
      sentAtMs: number;
    }
  | { type: 'wait_chat_history'; messages: WaitChatMessage[] }
  | { type: 'pong'; clientSentMs: number; serverNowMs: number }
  | { type: 'error'; code: string; message: string }
  | { type: 'kicked'; reason: string };

export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
}
