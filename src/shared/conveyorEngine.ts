import {
  getReadySpecsForDeck,
  type DefaultStationItem,
  type DefaultStationSpec,
} from './defaultCatalog';
import {
  buildMcqChoices,
  classifyStructureCategory,
  isMcqAnswerCorrect,
  isTypedAnswerCorrect,
  shuffleWithRng,
  type CatalogAnswerPoolEntry,
} from './grading';
import {
  DEFAULT_ROOM_SETTINGS,
  MAX_ONLINE_PLAYERS,
  PRE_EXAM_COUNTDOWN_SEC,
  REVEAL_COUNTDOWN_DURATION_SEC,
  type ActiveStationPayload,
  type ConveyorStationState,
  type OnlineRoomSnapshot,
  type PersonalStationReview,
  type PlayerQueueState,
  type PlayerResultSummary,
  type ProctorStationSnapshot,
  type PublicPlayerInfo,
  type RoomPhase,
  type RoomSettings,
} from './onlineProtocol';

export interface StoredPlayer {
  playerId: string;
  playerToken: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  /** Thứ tự đứng hàng trong phòng chờ (0..N-1). Chỉ tính slot 1..N cho người tham gia thi. */
  order: number;
}

export interface StoredStationAssignment {
  stationNumber: number; // 1..S
  detailNumber: number;
  prompt: string;
  correctAnswer: string;
  acceptedAnswers: string[];
  choices?: string[];
  submittedAnswer: string | null;
  locked: boolean;
}

export interface StoredStationDeckEntry {
  stationNumber: number; // 1..S
  title: string;
  imagePath: string;
}

export interface StoredRoomState {
  roomCode: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: StoredPlayer[];
  /** Bộ S trạm cố định cho lượt thi hiện tại (ẩn tới khi P1 lật mở, không đổi ảnh suốt buổi thi) */
  stations: StoredStationDeckEntry[];
  /** Map playerId -> danh sách phân bổ câu hỏi cho trạm 1..S */
  assignments: Record<string, StoredStationAssignment[]>;
  /** Nhịp chạy trạm hiện tại: 0 (chưa chạy) hoặc 1..totalTicks */
  currentTick: number;
  totalTicks: number;
  phaseStartedAtMs: number | null;
  phaseEndsAtMs: number | null;
  createdAtMs: number;
}

export function createInitialRoomState(roomCode: string, nowMs: number = Date.now()): StoredRoomState {
  return {
    roomCode,
    phase: 'lobby',
    settings: { ...DEFAULT_ROOM_SETTINGS },
    players: [],
    stations: [],
    assignments: {},
    currentTick: 0,
    totalTicks: 0,
    phaseStartedAtMs: null,
    phaseEndsAtMs: null,
    createdAtMs: nowMs,
  };
}

export function sanitizeRoomSettings(
  current: RoomSettings,
  patch: Partial<RoomSettings>,
): RoomSettings {
  const deckId = patch.deckId ?? current.deckId;
  const availableCount = getReadySpecsForDeck(deckId).length;
  const requestedStations =
    typeof patch.stationCount === 'number' && Number.isFinite(patch.stationCount)
      ? Math.round(patch.stationCount)
      : current.stationCount;
  const stationCount = Math.max(1, Math.min(Math.max(1, availableCount), Math.min(20, requestedStations)));

  const requestedDuration =
    typeof patch.stationDurationSec === 'number' && Number.isFinite(patch.stationDurationSec)
      ? Math.round(patch.stationDurationSec)
      : current.stationDurationSec;
  const stationDurationSec = Math.max(10, Math.min(180, requestedDuration));

  return {
    deckId,
    mode: patch.mode === 'typing' || patch.mode === 'mcq' ? patch.mode : current.mode,
    stationCount,
    stationDurationSec,
    hostParticipates:
      typeof patch.hostParticipates === 'boolean'
        ? patch.hostParticipates
        : current.hostParticipates,
    earlyAdvanceWhenAllSubmitted:
      typeof patch.earlyAdvanceWhenAllSubmitted === 'boolean'
        ? patch.earlyAdvanceWhenAllSubmitted
        : current.earlyAdvanceWhenAllSubmitted,
  };
}

/**
 * Danh sách thí sinh thực sự chạy trạm (được gán P1..PN theo đúng thứ tự).
 * Nếu Host bật "Chỉ làm Giám thị" (hostParticipates === false), Host sẽ không nằm trong danh sách này (slot = 0).
 */
export function getActiveParticipants(state: StoredRoomState): StoredPlayer[] {
  const sorted = [...state.players].sort((a, b) => a.order - b.order);
  return sorted.filter((p) => !(p.isHost && !state.settings.hostParticipates));
}

export function getPlayerSlot(state: StoredRoomState, playerId: string): number {
  const participants = getActiveParticipants(state);
  const idx = participants.findIndex((p) => p.playerId === playerId);
  return idx >= 0 ? idx + 1 : 0;
}

/**
 * Công thức băng chuyền chạy trạm:
 * Tại tick t (1..totalTicks), thí sinh thứ slot (1..N) đang đứng tại trạm:
 *   stationNumber = t - slot + 1
 */
export function computeStationForSlotAtTick(
  slot: number,
  tick: number,
  stationCount: number,
): {
  stationNumber: number | null;
  queueState: PlayerQueueState;
  completedStations: number;
  ticksUntilEntry: number;
} {
  if (slot <= 0) {
    return {
      stationNumber: null,
      queueState: 'proctor',
      completedStations: 0,
      ticksUntilEntry: 0,
    };
  }
  if (tick <= 0) {
    return {
      stationNumber: null,
      queueState: 'entry_queue',
      completedStations: 0,
      ticksUntilEntry: slot,
    };
  }
  const s = tick - slot + 1;
  if (s < 1) {
    return {
      stationNumber: null,
      queueState: 'entry_queue',
      completedStations: 0,
      ticksUntilEntry: 1 - s,
    };
  }
  if (s <= stationCount) {
    return {
      stationNumber: s,
      queueState: 'active',
      completedStations: s - 1,
      ticksUntilEntry: 0,
    };
  }
  return {
    stationNumber: null,
    queueState: 'post_wait',
    completedStations: stationCount,
    ticksUntilEntry: 0,
  };
}

export function isStationRevealed(
  phase: RoomPhase,
  currentTick: number,
  stationNumber: number,
): boolean {
  if (phase === 'reveal_countdown' || phase === 'results') return true;
  if (phase !== 'running') return false;
  // P1 đứng tại trạm = currentTick -> trạm s được lật mở ngay khi P1 chạm tới (currentTick >= s)
  return currentTick >= stationNumber;
}

function pickRandomDetailForPlayer(
  items: DefaultStationItem[],
  prevDetailNum: number | null,
  rng: () => number,
): DefaultStationItem {
  if (items.length <= 1) return items[0];
  const filtered =
    prevDetailNum !== null ? items.filter((item) => item.num !== prevDetailNum) : items;
  const candidates = filtered.length > 0 ? filtered : items;
  const idx = Math.floor(rng() * candidates.length);
  return candidates[idx];
}

/**
 * Chuẩn bị 10 trạm cố định (hoặc số trạm đã chọn) + random số hiệu câu hỏi cho từng người chơi P1..PN.
 * Chuyển phòng sang pha 'countdown' (3 giây chuẩn bị).
 */
export function startOnlineExam(
  state: StoredRoomState,
  nowMs: number,
  rng: () => number = Math.random,
): { ok: true; state: StoredRoomState } | { ok: false; error: string } {
  if (state.phase !== 'lobby') {
    return { ok: false, error: 'Phòng đang không ở trạng thái chờ.' };
  }

  const participants = getActiveParticipants(state);
  if (participants.length === 0) {
    return {
      ok: false,
      error: 'Cần ít nhất 1 thí sinh tham gia chạy trạm (hoặc bật "Host cùng thi").',
    };
  }
  if (participants.length > MAX_ONLINE_PLAYERS) {
    return { ok: false, error: `Tối đa ${MAX_ONLINE_PLAYERS} người chơi trong một phòng.` };
  }

  const readySpecs = getReadySpecsForDeck(state.settings.deckId);
  if (readySpecs.length === 0) {
    return { ok: false, error: 'Bộ đề đã chọn không có trạm hợp lệ.' };
  }

  const effectiveStationCount = Math.min(state.settings.stationCount, readySpecs.length);
  const pickedSpecs: DefaultStationSpec[] = shuffleWithRng(readySpecs, rng).slice(
    0,
    effectiveStationCount,
  );

  // Tập đáp án cho bộ sinh nhiễu trắc nghiệm cùng loại cấu trúc.
  // Bổ sung kho full_mix dự phòng để bộ lẻ (như set3 ít xương/tuyến) không bị rơi sang nhiễu khác loại dễ đoán.
  const allSpecs = getReadySpecsForDeck('full_mix');
  const poolSpecs =
    state.settings.deckId === 'full_mix'
      ? readySpecs
      : [...readySpecs, ...allSpecs.filter((s) => !readySpecs.some((r) => r.imagePath === s.imagePath))];
  const poolEntries: CatalogAnswerPoolEntry[] = [];
  for (const spec of poolSpecs) {
    for (const item of spec.items) {
      poolEntries.push({
        answer: item.answer,
        acceptedAnswers: item.accepted ?? [],
        stationKey: spec.imagePath,
        category: classifyStructureCategory(item.answer),
      });
    }
  }

  const stations: StoredStationDeckEntry[] = pickedSpecs.map((spec, idx) => ({
    stationNumber: idx + 1,
    title: spec.title,
    imagePath: spec.imagePath,
  }));

  // Random số hiệu chi tiết cho từng thí sinh ở mỗi trạm, ưu tiên không trùng với người đứng ngay trước
  const assignments: Record<string, StoredStationAssignment[]> = {};
  for (const p of participants) {
    assignments[p.playerId] = [];
  }

  for (let sIdx = 0; sIdx < pickedSpecs.length; sIdx++) {
    const spec = pickedSpecs[sIdx];
    const stationNumber = sIdx + 1;
    let prevNum: number | null = null;

    for (const p of participants) {
      const pickedItem = pickRandomDetailForPlayer(spec.items, prevNum, rng);
      prevNum = pickedItem.num;

      const choices =
        state.settings.mode === 'mcq'
          ? buildMcqChoices(
              pickedItem.answer,
              pickedItem.accepted ?? [],
              spec.imagePath,
              poolEntries,
              rng,
            )
          : undefined;

      assignments[p.playerId].push({
        stationNumber,
        detailNumber: pickedItem.num,
        prompt: `Chi tiết số (${pickedItem.num}) là cấu trúc nào?`,
        correctAnswer: pickedItem.answer,
        acceptedAnswers: pickedItem.accepted ?? [],
        choices,
        submittedAnswer: null,
        locked: false,
      });
    }
  }

  const totalTicks = effectiveStationCount + participants.length - 1;

  return {
    ok: true,
    state: {
      ...state,
      phase: 'countdown',
      stations,
      assignments,
      currentTick: 0,
      totalTicks,
      phaseStartedAtMs: nowMs,
      phaseEndsAtMs: nowMs + PRE_EXAM_COUNTDOWN_SEC * 1000,
    },
  };
}

/**
 * Chuyển nhịp phòng thi theo đồng hồ máy chủ (alarm) hoặc khi tất cả đã chốt (nếu bật earlyAdvance).
 */
export function advanceRoomPhase(state: StoredRoomState, nowMs: number): StoredRoomState {
  if (state.phase === 'countdown') {
    const durationMs = state.settings.stationDurationSec * 1000;
    return {
      ...state,
      phase: 'running',
      currentTick: 1,
      phaseStartedAtMs: nowMs,
      phaseEndsAtMs: nowMs + durationMs,
    };
  }

  if (state.phase === 'running') {
    if (state.currentTick < state.totalTicks) {
      const durationMs = state.settings.stationDurationSec * 1000;
      return {
        ...state,
        currentTick: state.currentTick + 1,
        phaseStartedAtMs: nowMs,
        phaseEndsAtMs: nowMs + durationMs,
      };
    }
    // Người cuối cùng (PN) vừa hoàn thành Trạm cuối -> vào 30s đếm ngược công bố điểm (có thể skip)
    return {
      ...state,
      phase: 'reveal_countdown',
      phaseStartedAtMs: nowMs,
      phaseEndsAtMs: nowMs + REVEAL_COUNTDOWN_DURATION_SEC * 1000,
    };
  }

  if (state.phase === 'reveal_countdown') {
    return {
      ...state,
      phase: 'results',
      phaseStartedAtMs: nowMs,
      phaseEndsAtMs: null,
    };
  }

  return state;
}

export function skipRevealCountdown(state: StoredRoomState, nowMs: number): StoredRoomState {
  if (state.phase !== 'reveal_countdown') return state;
  return {
    ...state,
    phase: 'results',
    phaseStartedAtMs: nowMs,
    phaseEndsAtMs: null,
  };
}

export function resetRoomToLobby(state: StoredRoomState): StoredRoomState {
  return {
    ...state,
    phase: 'lobby',
    stations: [],
    assignments: {},
    currentTick: 0,
    totalTicks: 0,
    phaseStartedAtMs: null,
    phaseEndsAtMs: null,
  };
}

export function recordPlayerAnswer(
  state: StoredRoomState,
  playerId: string,
  stationNumber: number,
  answer: string,
  lock: boolean = false,
): { state: StoredRoomState; allActiveLocked: boolean; rejectedLocked?: boolean } {
  if (state.phase !== 'running') {
    return { state, allActiveLocked: false };
  }
  const slot = getPlayerSlot(state, playerId);
  const pos = computeStationForSlotAtTick(slot, state.currentTick, state.stations.length);
  if (pos.queueState !== 'active' || pos.stationNumber !== stationNumber) {
    // Chỉ cho phép ghi đáp án cho đúng trạm người chơi đang đứng
    return { state, allActiveLocked: false };
  }

  const list = state.assignments[playerId];
  if (!list) return { state, allActiveLocked: false };

  const currentAssign = list.find((a) => a.stationNumber === stationNumber);
  if (!currentAssign) return { state, allActiveLocked: false };
  // Không cho phép sửa đè sau khi đã chốt khóa (cả UI lẫn gói WS trực tiếp)
  if (currentAssign.locked) {
    return { state, allActiveLocked: false, rejectedLocked: true };
  }

  // Không cho phép chốt khóa một đáp án rỗng / toàn khoảng trắng
  const effectiveLock = Boolean(lock && answer.trim().length > 0);
  const storedAnswer = answer.trim().length > 0 ? answer : null;

  const updatedList = list.map((a) =>
    a.stationNumber === stationNumber
      ? {
          ...a,
          submittedAnswer: storedAnswer,
          locked: effectiveLock,
        }
      : a,
  );

  const nextState: StoredRoomState = {
    ...state,
    assignments: {
      ...state.assignments,
      [playerId]: updatedList,
    },
  };

  // Kiểm tra xem tất cả thí sinh ĐANG ĐỨNG ở 1 trạm trong tick này đã bấm khóa/chốt chưa
  const participants = getActiveParticipants(nextState);
  let activeCount = 0;
  let lockedCount = 0;
  for (let i = 0; i < participants.length; i++) {
    const p = participants[i];
    const pPos = computeStationForSlotAtTick(i + 1, nextState.currentTick, nextState.stations.length);
    if (pPos.queueState === 'active' && pPos.stationNumber !== null) {
      activeCount++;
      const pAssign = nextState.assignments[p.playerId]?.find(
        (x) => x.stationNumber === pPos.stationNumber,
      );
      if (pAssign?.locked) {
        lockedCount++;
      }
    }
  }

  return {
    state: nextState,
    allActiveLocked: activeCount > 0 && lockedCount === activeCount,
  };
}

function gradeAssignment(
  mode: RoomSettings['mode'],
  assignment: StoredStationAssignment,
): boolean {
  if (mode === 'mcq') {
    return isMcqAnswerCorrect(assignment.submittedAnswer, assignment.correctAnswer);
  }
  return isTypedAnswerCorrect(
    assignment.submittedAnswer,
    assignment.correctAnswer,
    assignment.acceptedAnswers,
  );
}

/**
 * Tính bảng điểm tổng kết theo đúng thứ tự danh sách thí sinh (P1 -> PN), kèm thứ hạng.
 */
export function computeRoomResults(state: StoredRoomState): PlayerResultSummary[] {
  const participants = getActiveParticipants(state);
  const raw = participants.map((p, idx) => {
    const list = state.assignments[p.playerId] ?? [];
    const totalQuestions = list.length || state.stations.length;
    let correctCount = 0;
    let answeredCount = 0;
    const detailSequence: number[] = [];

    for (const a of list) {
      detailSequence.push(a.detailNumber);
      if (a.submittedAnswer && a.submittedAnswer.trim().length > 0) {
        answeredCount++;
      }
      if (gradeAssignment(state.settings.mode, a)) {
        correctCount++;
      }
    }

    const score10 =
      totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 10).toFixed(2)) : 0;

    return {
      playerId: p.playerId,
      slot: idx + 1,
      name: p.name,
      isHost: p.isHost,
      connected: p.connected,
      answeredCount,
      correctCount,
      totalQuestions,
      score10,
      rank: 1,
      detailSequence,
    };
  });

  // Tính thứ hạng cạnh tranh (đồng điểm cùng hạng) nhưng vẫn giữ nguyên thứ tự P1 -> PN trong mảng trả về
  const sortedScores = [...raw].map((r) => r.correctCount).sort((a, b) => b - a);
  return raw.map((item) => ({
    ...item,
    rank: sortedScores.indexOf(item.correctCount) + 1,
  }));
}

export function buildPersonalReview(
  state: StoredRoomState,
  playerId: string,
): PersonalStationReview[] {
  const list = state.assignments[playerId] ?? [];
  return list.map((a) => {
    const stationMeta = state.stations.find((s) => s.stationNumber === a.stationNumber);
    return {
      stationNumber: a.stationNumber,
      stationTitle: stationMeta?.title ?? `Trạm ${a.stationNumber}`,
      imagePath: stationMeta?.imagePath ?? '',
      detailNumber: a.detailNumber,
      prompt: a.prompt,
      correctAnswer: a.correctAnswer,
      acceptedAnswers: a.acceptedAnswers,
      yourAnswer: a.submittedAnswer,
      choices: a.choices,
      isCorrect: gradeAssignment(state.settings.mode, a),
    };
  });
}

/**
 * Tạo snapshot cá nhân hóa cho từng người xem — đảm bảo KHÔNG BAO GIỜ rò rỉ đáp án hay trạm chưa mở.
 */
export function buildSnapshotForViewer(
  state: StoredRoomState,
  viewerPlayerId: string,
  serverNowMs: number,
): OnlineRoomSnapshot {
  const sortedPlayers = [...state.players].sort((a, b) => a.order - b.order);
  const participants = getActiveParticipants(state);
  const effectiveStationCount =
    state.stations.length > 0
      ? state.stations.length
      : Math.min(state.settings.stationCount, getReadySpecsForDeck(state.settings.deckId).length);

  const totalTicks =
    state.totalTicks > 0
      ? state.totalTicks
      : effectiveStationCount + Math.max(1, participants.length) - 1;

  const slotById = new Map<string, number>();
  participants.forEach((p, idx) => slotById.set(p.playerId, idx + 1));

  const occupantByStation = new Map<
    number,
    {
      slot: number;
      name: string;
      playerId: string;
      submitted: boolean;
      locked: boolean;
      detailNumber: number | null;
    }
  >();

  const publicPlayers: PublicPlayerInfo[] = sortedPlayers.map((p) => {
    const slot = slotById.get(p.playerId) ?? 0;
    if (slot === 0) {
      return {
        playerId: p.playerId,
        name: p.name,
        slot: 0,
        isHost: p.isHost,
        connected: p.connected,
        submittedCurrentTick: false,
        lockedCurrentTick: false,
        currentStation: null,
        queueState: 'proctor',
        completedStations: 0,
      };
    }

    if (state.phase === 'lobby' || state.phase === 'countdown') {
      return {
        playerId: p.playerId,
        name: p.name,
        slot,
        isHost: p.isHost,
        connected: p.connected,
        submittedCurrentTick: false,
        lockedCurrentTick: false,
        currentStation: null,
        queueState: 'entry_queue',
        completedStations: 0,
      };
    }

    if (state.phase === 'reveal_countdown' || state.phase === 'results') {
      return {
        playerId: p.playerId,
        name: p.name,
        slot,
        isHost: p.isHost,
        connected: p.connected,
        submittedCurrentTick: true,
        lockedCurrentTick: true,
        currentStation: null,
        queueState: 'finished',
        completedStations: effectiveStationCount,
      };
    }

    const pos = computeStationForSlotAtTick(slot, state.currentTick, effectiveStationCount);
    let submittedCurrentTick = false;
    let lockedCurrentTick = false;
    if (pos.queueState === 'active' && pos.stationNumber !== null) {
      const assign = state.assignments[p.playerId]?.find(
        (x) => x.stationNumber === pos.stationNumber,
      );
      lockedCurrentTick = Boolean(assign?.locked);
      submittedCurrentTick = Boolean(
        assign && (assign.locked || (assign.submittedAnswer && assign.submittedAnswer.trim().length > 0)),
      );
      occupantByStation.set(pos.stationNumber, {
        slot,
        name: p.name,
        playerId: p.playerId,
        submitted: submittedCurrentTick,
        locked: lockedCurrentTick,
        detailNumber: assign?.detailNumber ?? null,
      });
    }

    return {
      playerId: p.playerId,
      name: p.name,
      slot,
      isHost: p.isHost,
      connected: p.connected,
      submittedCurrentTick,
      lockedCurrentTick,
      currentStation: pos.stationNumber,
      queueState: pos.queueState,
      completedStations: pos.completedStations,
    };
  });

  const conveyor: ConveyorStationState[] = Array.from({ length: effectiveStationCount }, (_, idx) => {
    const stationNumber = idx + 1;
    const revealed = isStationRevealed(state.phase, state.currentTick, stationNumber);
    const occupant = occupantByStation.get(stationNumber) ?? null;
    const deckEntry = state.stations[idx];
    return {
      stationNumber,
      revealed,
      // Chỉ hiện tên giải phẫu sau khi thi xong hoàn toàn (results) để không gợi ý
      title: state.phase === 'results' && deckEntry ? deckEntry.title : null,
      occupantSlot: occupant?.slot ?? null,
      occupantName: occupant?.name ?? null,
      occupantSubmitted: occupant?.submitted ?? false,
      occupantLocked: occupant?.locked ?? false,
    };
  });

  const viewer = publicPlayers.find((p) => p.playerId === viewerPlayerId);
  const viewerSlot = viewer?.slot ?? 0;
  const viewerPos =
    state.phase === 'running'
      ? computeStationForSlotAtTick(viewerSlot, state.currentTick, effectiveStationCount)
      : null;

  let activeStation: ActiveStationPayload | null = null;
  if (
    state.phase === 'running' &&
    viewer &&
    viewer.queueState === 'active' &&
    viewer.currentStation !== null
  ) {
    const stationMeta = state.stations.find((s) => s.stationNumber === viewer.currentStation);
    const assign = state.assignments[viewer.playerId]?.find(
      (a) => a.stationNumber === viewer.currentStation,
    );
    if (stationMeta && assign) {
      activeStation = {
        stationNumber: assign.stationNumber,
        totalStations: effectiveStationCount,
        imagePath: stationMeta.imagePath,
        detailNumber: assign.detailNumber,
        prompt: assign.prompt,
        choices: assign.choices,
        submittedAnswer: assign.submittedAnswer,
        locked: assign.locked,
      };
    }
  }

  let proctorStations: ProctorStationSnapshot[] | undefined;
  if (viewer?.isHost && !state.settings.hostParticipates && state.phase === 'running') {
    proctorStations = conveyor.map((c, idx) => {
      const deckEntry = state.stations[idx];
      const occ = occupantByStation.get(c.stationNumber);
      return {
        stationNumber: c.stationNumber,
        revealed: c.revealed,
        imagePath: c.revealed && deckEntry ? deckEntry.imagePath : null,
        occupantSlot: occ?.slot ?? null,
        occupantName: occ?.name ?? null,
        detailNumber: occ?.detailNumber ?? null,
        submitted: occ?.submitted ?? false,
      };
    });
  }

  const ticksUntilRoomFinish =
    state.phase === 'running' ? Math.max(0, totalTicks - state.currentTick + 1) : 0;

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    serverNowMs,
    phaseEndsAtMs: state.phaseEndsAtMs,
    settings: state.settings,
    effectiveStationCount,
    currentTick: state.currentTick,
    totalTicks,
    you: {
      playerId: viewer?.playerId ?? viewerPlayerId,
      slot: viewerSlot,
      isHost: viewer?.isHost ?? false,
      name: viewer?.name ?? '',
      queueState: viewer?.queueState ?? 'entry_queue',
      ticksUntilEntry: viewerPos?.ticksUntilEntry ?? 0,
      ticksUntilRoomFinish,
    },
    players: publicPlayers,
    conveyor,
    activeStation,
    proctorStations,
    results: state.phase === 'results' ? computeRoomResults(state) : undefined,
    personalReview:
      state.phase === 'results' && viewerSlot > 0
        ? buildPersonalReview(state, viewerPlayerId)
        : undefined,
  };
}
