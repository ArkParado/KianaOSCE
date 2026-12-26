import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { ChayTramDatabase } from '../db/database';
import { saveOnlineSessionToHistory } from '../online/saveOnlineHistory';
import {
  SlidingWindowRateLimiter,
  buildCorsHeaders,
  isOriginAllowed,
} from '../../worker/src/security';
import { validateAndDecodeCustomDeck } from '../../worker/src/customDeckStorage';
import {
  ROOM_TTL_MS,
  advanceRoomPhase,
  buildSnapshotForViewer,
  computeHardestItems,
  computeStationForSlotAtTick,
  createInitialRoomState,
  isRoomExpired,
  recordPlayerAnswer,
  resetRoomToLobby,
  sanitizeRoomSettings,
  skipRevealCountdown,
  startOnlineExam,
  type StoredRoomState,
} from '../shared/conveyorEngine';
import { getOnlineDeckSummaries, getReadySpecsForDeck } from '../shared/defaultCatalog';
import {
  buildMcqChoices,
  classifyStructureCategory,
  getStructureFilterTagForAnswer,
  isTypedAnswerCorrect,
  matchesStructureFilter,
  normalizeCompareText,
  type CatalogAnswerPoolEntry,
} from '../shared/grading';
import {
  REVEAL_COUNTDOWN_DURATION_SEC,
  WAIT_CHAT_MAX_HISTORY,
  WAIT_CHAT_MAX_TEXT_LENGTH,
  WAIT_CHAT_RATE_LIMIT_MS,
} from '../shared/onlineProtocol';
import {
  CLAWD_GIFS,
  getClawdGifPublicPath,
  getSlotClawdGif,
  isValidClawdGifId,
} from '../shared/clawdGifCatalog';
import { WaitChatMemoryStore } from '../shared/waitChat';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createRoomWithPlayers(count: number, hostParticipates = true): StoredRoomState {
  const room = createInitialRoomState('K7M4P9', 1_000_000);
  room.settings = sanitizeRoomSettings(room.settings, {
    deckId: 'full_mix',
    mode: 'mcq',
    stationCount: 10,
    stationDurationSec: 45,
    hostParticipates,
  });
  for (let i = 0; i < count; i++) {
    room.players.push({
      playerId: `player-${i + 1}`,
      playerToken: `token-${i + 1}`,
      name: `Thí sinh ${i + 1}`,
      isHost: i === 0,
      connected: true,
      order: i,
    });
  }
  return room;
}

describe('Chế độ Thi đấu Online — Động cơ băng chuyền 20 người × 10 trạm', () => {
  it('công bố đủ 4 bộ đề online (Trộn full 36 hình không trùng lặp, Bộ 1 22 hình, Bộ 2 19 hình, Bộ 3 7 hình)', () => {
    const decks = getOnlineDeckSummaries();
    expect(decks.find((d) => d.id === 'full_mix')?.readyStationCount).toBe(36);
    expect(decks.find((d) => d.id === 'set1')?.readyStationCount).toBe(22);
    expect(decks.find((d) => d.id === 'set1')?.totalDetailCount).toBe(315);
    expect(decks.find((d) => d.id === 'set2')?.readyStationCount).toBe(19);
    expect(decks.find((d) => d.id === 'set3')?.readyStationCount).toBe(7);
  });

  it('mô phỏng đầy đủ 20 người × 10 trạm (29 nhịp): ẩn trạm tới khi P1 mở, ảnh cố định, random chi tiết từng người, hàng chờ sau trạm 10', () => {
    const initial = createRoomWithPlayers(20, true);
    const rng = makeSeededRng(20261223);
    const started = startOnlineExam(initial, 1_000_000, rng);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    let state = started.state;
    expect(state.phase).toBe('countdown');
    expect(state.stations).toHaveLength(10);
    expect(state.totalTicks).toBe(29);

    // Ở pha countdown, cả 10 trạm đều đang ẩn
    const snapCountdown = buildSnapshotForViewer(state, 'player-1', 1_001_000);
    expect(snapCountdown.conveyor.every((c) => !c.revealed)).toBe(true);
    expect(snapCountdown.activeStation).toBeNull();
    expect(snapCountdown.results).toBeUndefined();

    // Lưu cố định đường dẫn ảnh 10 trạm để kiểm chứng KHÔNG BAO GIỜ bị đổi trong suốt buổi thi
    const fixedImages = state.stations.map((s) => s.imagePath);

    // Kiểm chứng random số hiệu chi tiết: 2 người đứng kề nhau không bị trùng số hiệu trên cùng 1 trạm
    for (let sNum = 1; sNum <= 10; sNum++) {
      for (let i = 1; i < 20; i++) {
        const prev = state.assignments[`player-${i}`][sNum - 1];
        const curr = state.assignments[`player-${i + 1}`][sNum - 1];
        expect(prev.detailNumber).not.toBe(curr.detailNumber);
      }
    }

    // Vào Tick 1 (running): P1 lật mở Trạm 1; Trạm 2..10 vẫn ẩn; P2..P20 ở hàng chờ đầu
    state = advanceRoomPhase(state, 1_003_000);
    expect(state.phase).toBe('running');
    expect(state.currentTick).toBe(1);

    const p1Tick1 = buildSnapshotForViewer(state, 'player-1', 1_003_500);
    expect(p1Tick1.you.slot).toBe(1);
    expect(p1Tick1.you.queueState).toBe('active');
    expect(p1Tick1.activeStation?.stationNumber).toBe(1);
    expect(p1Tick1.activeStation?.imagePath).toBe(fixedImages[0]);
    expect(p1Tick1.activeStation?.choices).toHaveLength(4);
    expect(p1Tick1.conveyor[0].revealed).toBe(true);
    expect(p1Tick1.conveyor.slice(1).every((c) => !c.revealed)).toBe(true);

    const p20Tick1 = buildSnapshotForViewer(state, 'player-20', 1_003_500);
    expect(p20Tick1.you.slot).toBe(20);
    expect(p20Tick1.you.queueState).toBe('entry_queue');
    expect(p20Tick1.you.ticksUntilEntry).toBe(19);
    expect(p20Tick1.activeStation).toBeNull();

    // Chạy hết toàn bộ 29 nhịp và cho mỗi người trả lời (P1 trả lời đúng 10/10, P2 đúng 5/10, còn lại bỏ trống)
    for (let tick = 1; tick <= 29; tick++) {
      expect(state.currentTick).toBe(tick);

      // Kiểm tra đúng số trạm đã lật mở theo P1
      const expectedRevealed = Math.min(10, tick);
      const viewerSnap = buildSnapshotForViewer(state, 'player-1', 1_003_000 + tick * 45_000);
      expect(viewerSnap.conveyor.filter((c) => c.revealed)).toHaveLength(expectedRevealed);

      // P1 trả lời đúng ở mọi trạm đang đứng
      const p1Pos = computeStationForSlotAtTick(1, tick, 10);
      if (p1Pos.queueState === 'active' && p1Pos.stationNumber !== null) {
        const assign = state.assignments['player-1'][p1Pos.stationNumber - 1];
        state = recordPlayerAnswer(
          state,
          'player-1',
          p1Pos.stationNumber,
          assign.correctAnswer,
          true,
        ).state;
      }

      // P2 trả lời đúng 5 trạm đầu
      const p2Pos = computeStationForSlotAtTick(2, tick, 10);
      if (p2Pos.queueState === 'active' && p2Pos.stationNumber !== null && p2Pos.stationNumber <= 5) {
        const assign = state.assignments['player-2'][p2Pos.stationNumber - 1];
        state = recordPlayerAnswer(
          state,
          'player-2',
          p2Pos.stationNumber,
          assign.correctAnswer,
          true,
        ).state;
      }

      // Kiểm chứng ở Tick 11: P1 đã xong trạm 10 và ở hàng chờ cuối (post_wait), KHÔNG lộ đáp án!
      if (tick === 11) {
        const p1Post = buildSnapshotForViewer(state, 'player-1', 1_003_000 + tick * 45_000);
        expect(p1Post.you.queueState).toBe('post_wait');
        expect(p1Post.activeStation).toBeNull();
        expect(p1Post.results).toBeUndefined();
        expect(p1Post.personalReview).toBeUndefined();
      }

      // Kiểm chứng ở Tick 29: P20 đang ở Trạm 10 với đúng ảnh cố định ban đầu
      if (tick === 29) {
        const p20Last = buildSnapshotForViewer(state, 'player-20', 1_003_000 + tick * 45_000);
        expect(p20Last.you.queueState).toBe('active');
        expect(p20Last.activeStation?.stationNumber).toBe(10);
        expect(p20Last.activeStation?.imagePath).toBe(fixedImages[9]);
      }

      state = advanceRoomPhase(state, 1_003_000 + tick * 45_000);
    }

    // Sau khi P20 xong Trạm 10 -> vào đếm ngược 30 giây công bố điểm
    expect(state.phase).toBe('reveal_countdown');
    expect(state.phaseEndsAtMs).toBe(
      (state.phaseStartedAtMs ?? 0) + REVEAL_COUNTDOWN_DURATION_SEC * 1000,
    );
    const snapReveal = buildSnapshotForViewer(state, 'player-1', (state.phaseStartedAtMs ?? 0) + 5_000);
    expect(snapReveal.results).toBeUndefined();

    // Host bấm Skip -> công bố điểm ngay theo đúng thứ tự danh sách P1 -> P20
    state = skipRevealCountdown(state, (state.phaseStartedAtMs ?? 0) + 6_000);
    expect(state.phase).toBe('results');

    const finalSnapP1 = buildSnapshotForViewer(state, 'player-1', (state.phaseStartedAtMs ?? 0) + 7_000);
    expect(finalSnapP1.results).toHaveLength(20);
    expect(finalSnapP1.results?.map((r) => r.slot)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    expect(finalSnapP1.results?.[0].correctCount).toBe(10);
    expect(finalSnapP1.results?.[0].score10).toBe(10);
    expect(finalSnapP1.results?.[0].rank).toBe(1);
    expect(finalSnapP1.results?.[1].correctCount).toBe(5);
    expect(finalSnapP1.results?.[1].score10).toBe(5);
    expect(finalSnapP1.results?.[1].rank).toBe(2);
    expect(finalSnapP1.personalReview).toHaveLength(10);
    expect(finalSnapP1.personalReview?.every((r) => r.isCorrect)).toBe(true);

    // Tạo lượt thi mới giữ nguyên phòng & danh sách người chơi
    const reset = resetRoomToLobby(state);
    expect(reset.phase).toBe('lobby');
    expect(reset.players).toHaveLength(20);
    expect(reset.stations).toHaveLength(0);
  });

  it('hỗ trợ chế độ Host chỉ làm Giám thị (hostParticipates = false) và chấm gõ tay ngữ nghĩa', () => {
    const room = createRoomWithPlayers(3, false);
    room.settings = sanitizeRoomSettings(room.settings, {
      mode: 'typing',
      stationCount: 5,
      hostParticipates: false,
    });

    const started = startOnlineExam(room, 2_000_000, makeSeededRng(99));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    let state = advanceRoomPhase(started.state, 2_003_000); // Tick 1
    // Host không vào dây chuyền (slot 0), 2 người còn lại là P1 và P2 -> 5 + 2 - 1 = 6 ticks
    expect(state.totalTicks).toBe(6);

    const hostSnap = buildSnapshotForViewer(state, 'player-1', 2_004_000);
    expect(hostSnap.you.slot).toBe(0);
    expect(hostSnap.you.queueState).toBe('proctor');
    expect(hostSnap.proctorStations).toHaveLength(5);
    // Trạm 1 đã mở nên Giám thị thấy ảnh, trạm 2..5 đang ẩn nên imagePath = null
    expect(hostSnap.proctorStations?.[0].imagePath).toBeTruthy();
    expect(hostSnap.proctorStations?.[1].imagePath).toBeNull();

    // P1 (player-2) gõ đáp án không dấu
    const p1Assign1 = state.assignments['player-2'][0];
    const noAccent = p1Assign1.correctAnswer
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
    state = recordPlayerAnswer(state, 'player-2', 1, noAccent, true).state;

    // Tua nhanh qua hết 6 nhịp + reveal
    for (let i = 0; i < 6; i++) {
      state = advanceRoomPhase(state, 2_003_000 + (i + 1) * 45_000);
    }
    state = advanceRoomPhase(state, 3_000_000);
    expect(state.phase).toBe('results');

    const resSnap = buildSnapshotForViewer(state, 'player-2', 3_001_000);
    expect(resSnap.results).toHaveLength(2);
    expect(resSnap.results?.[0].correctCount).toBeGreaterThanOrEqual(1);
    expect(resSnap.personalReview?.[0].isCorrect).toBe(true);
  });

  it('không bao giờ sinh đáp án nhiễu đồng nghĩa hai chiều trên toàn bộ 472 chi tiết full_mix', () => {
    const specs = getReadySpecsForDeck('full_mix');
    const pool: CatalogAnswerPoolEntry[] = [];
    for (const spec of specs) {
      for (const item of spec.items) {
        pool.push({
          answer: item.answer,
          acceptedAnswers: item.accepted ?? [],
          stationKey: spec.imagePath,
          category: classifyStructureCategory(item.answer),
        });
      }
    }

    const rng = makeSeededRng(777);
    let checked = 0;
    for (const spec of specs) {
      for (const item of spec.items) {
        const choices = buildMcqChoices(
          item.answer,
          item.accepted ?? [],
          spec.imagePath,
          pool,
          rng,
        );
        expect(choices).toHaveLength(4);
        const others = choices.filter(
          (c) => normalizeCompareText(c) !== normalizeCompareText(item.answer),
        );
        expect(others).toHaveLength(3);
        for (const dist of others) {
          expect(isTypedAnswerCorrect(dist, item.answer, item.accepted ?? [])).toBe(false);
          // Kiểm tra thêm chiều ngược lại theo tập alias của nhiễu trong pool
          const matchedEntries = pool.filter(
            (e) => normalizeCompareText(e.answer) === normalizeCompareText(dist),
          );
          for (const entry of matchedEntries) {
            expect(isTypedAnswerCorrect(item.answer, entry.answer, entry.acceptedAnswers ?? [])).toBe(
              false,
            );
          }
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(440);
  });

  it('chấm gõ tay công bằng cả sinh viên gõ ẩu/viết tắt/typo lẫn sinh viên học chuẩn sách giáo khoa', () => {
    // Gõ ẩu, đảo phím (Damerau), typo trong từ khóa giải phẫu
    expect(isTypedAnswerCorrect('dm cannh trong', 'Động mạch cảnh trong')).toBe(true);
    expect(isTypedAnswerCorrect('co cann', 'Cơ cắn')).toBe(true);
    expect(isTypedAnswerCorrect('tk ham duio', 'Thần kinh hàm dưới')).toBe(true);
    expect(isTypedAnswerCorrect('dong mahc mat', 'Động mạch mặt')).toBe(true);
    expect(isTypedAnswerCorrect('dong mahc goc', 'Động mạch góc')).toBe(true);
    expect(isTypedAnswerCorrect('x. ham duoi', 'Xương hàm dưới')).toBe(true);
    expect(isTypedAnswerCorrect('dc buom ham', 'Dây chằng bướm-hàm')).toBe(true);
    expect(isTypedAnswerCorrect('tk 7', 'Thần kinh mặt (VII)')).toBe(true);
    expect(isTypedAnswerCorrect('tk vii', 'Thần kinh mặt (VII)')).toBe(true);
    expect(
      isTypedAnswerCorrect(
        'nhanh bo ham duoi tk vii',
        'Nhánh bờ hàm dưới của thần kinh mặt (VII)',
      ),
    ).toBe(true);
    expect(isTypedAnswerCorrect('tk 12', 'Thần kinh hạ thiệt (XII)')).toBe(true);

    // Học chuẩn sách giáo khoa có ngoặc đơn, từ đệm giải phẫu, bổ ngữ xương chủ
    expect(isTypedAnswerCorrect('Thần kinh mặt (VII)', 'Thần kinh mặt')).toBe(true);
    expect(isTypedAnswerCorrect('Thần kinh mắt (V1)', 'Thần kinh mắt')).toBe(true);
    expect(isTypedAnswerCorrect('Động mạch cảnh ngoài (nhánh tận)', 'Động mạch cảnh ngoài')).toBe(
      true,
    );
    expect(isTypedAnswerCorrect('Dây thần kinh lưỡi', 'Thần kinh lưỡi')).toBe(true);
    expect(isTypedAnswerCorrect('Đám rối thần kinh cổ', 'Đám rối cổ')).toBe(true);
    expect(isTypedAnswerCorrect('Tuyến nước bọt mang tai', 'Tuyến mang tai')).toBe(true);
    expect(isTypedAnswerCorrect('Mỏm vẹt của xương hàm dưới', 'Mỏm vẹt')).toBe(true);
    expect(isTypedAnswerCorrect('Mỏm trâm xương thái dương', 'Mỏm trâm')).toBe(true);
    expect(isTypedAnswerCorrect('Lỗ cằm của xương hàm dưới', 'Lỗ cằm')).toBe(true);
    expect(isTypedAnswerCorrect('Dây thần kinh sọ số VII', 'Thần kinh VII')).toBe(true);
    expect(isTypedAnswerCorrect('TK 7', 'Thần kinh mặt')).toBe(true);
    expect(isTypedAnswerCorrect('TK VII', 'Thần kinh mặt')).toBe(true);
    expect(
      isTypedAnswerCorrect('Thần kinh V1', 'Thần kinh mắt', ['TK mắt', 'V1', 'TK V1', 'Thần kinh V1']),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('TK V2', 'Thần kinh hàm trên', ['TK hàm trên', 'V2', 'TK V2', 'Thần kinh V2']),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('TK V3', 'Thần kinh hàm dưới', ['TK hàm dưới', 'V3', 'TK V3', 'Thần kinh V3']),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('Ống Wharton', 'Ống tuyến nước bọt dưới hàm', [
        'Ống Wharton',
        'Ống tuyến dưới hàm',
      ]),
    ).toBe(true);

    // Vẫn PHẢI chặn tuyệt đối các cặp đối lập thật hoặc sai dây thần kinh
    expect(isTypedAnswerCorrect('Động mạch cảnh trong', 'Động mạch cảnh ngoài')).toBe(false);
    expect(isTypedAnswerCorrect('Tĩnh mạch mặt', 'Động mạch mặt')).toBe(false);
    expect(isTypedAnswerCorrect('Thần kinh mặt (XII)', 'Thần kinh mặt (VII)')).toBe(false);
    expect(isTypedAnswerCorrect('Thần kinh hàm trên (V2)', 'Thần kinh hàm dưới (V3)')).toBe(false);
    expect(isTypedAnswerCorrect('TK X', 'Xương hàm dưới')).toBe(false);
    expect(isTypedAnswerCorrect('TK XII', 'Thần kinh mặt')).toBe(false);
  });

  it('khóa cứng đáp án sau khi chốt (không cho ghi đè) và không cho chốt đáp án rỗng', () => {
    const initial = createRoomWithPlayers(2, true);
    initial.settings = sanitizeRoomSettings(initial.settings, {
      mode: 'typing',
      stationCount: 3,
      earlyAdvanceWhenAllSubmitted: true,
    });
    const started = startOnlineExam(initial, 1_000_000, makeSeededRng(42));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    let state = advanceRoomPhase(started.state, 1_003_000); // Tick 1 (P1 ở Trạm 1)

    // Chốt chuỗi rỗng / khoảng trắng bị từ chối khóa
    const emptyRes = recordPlayerAnswer(state, 'player-1', 1, '   ', true);
    expect(emptyRes.allActiveLocked).toBe(false);
    expect(emptyRes.state.assignments['player-1'][0].locked).toBe(false);
    expect(emptyRes.state.assignments['player-1'][0].submittedAnswer).toBeNull();

    // Chốt đáp án thật -> khóa cứng
    const lockRes = recordPlayerAnswer(state, 'player-1', 1, 'Động mạch cảnh ngoài', true);
    expect(lockRes.allActiveLocked).toBe(true);
    state = lockRes.state;

    // Cố tình gửi gói ghi đè sau khi đã locked -> bị từ chối (rejectedLocked = true)
    const overwriteRes = recordPlayerAnswer(state, 'player-1', 1, 'Động mạch mặt', false);
    expect(overwriteRes.rejectedLocked).toBe(true);
    expect(overwriteRes.state.assignments['player-1'][0].submittedAnswer).toBe(
      'Động mạch cảnh ngoài',
    );
  });

  it('bộ set3 khi chạy thi MCQ dùng kho dự phòng cùng loại nên không rơi sang nhiễu khác loại', () => {
    const initial = createRoomWithPlayers(2, true);
    initial.settings = sanitizeRoomSettings(initial.settings, {
      deckId: 'set3',
      mode: 'mcq',
      stationCount: 7,
    });
    const started = startOnlineExam(initial, 1_000_000, makeSeededRng(333));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    for (const assign of started.state.assignments['player-1']) {
      expect(assign.choices).toHaveLength(4);
      const targetCat = classifyStructureCategory(assign.correctAnswer);
      for (const choice of assign.choices ?? []) {
        expect(classifyStructureCategory(choice)).toBe(targetCat);
      }
    }
  });
});

describe('Chat hàng chờ (Wait Room Chat — Disco Elysium + 400 Clawd GIFs)', () => {
  it('đủ 400 GIF Clawd hợp lệ và chặn gifId rác / URL ngoài / path traversal', () => {
    expect(CLAWD_GIFS).toHaveLength(400);
    expect(isValidClawdGifId(CLAWD_GIFS[0].id)).toBe(true);
    expect(getClawdGifPublicPath(CLAWD_GIFS[0].id)).toBe(`clawd-gifs/${CLAWD_GIFS[0].file}`);
    expect(isValidClawdGifId('https://evil.example/a.gif')).toBe(false);
    expect(isValidClawdGifId('../clawd-gifs/001_cook_veggies')).toBe(false);
    expect(isValidClawdGifId('999_not_found')).toBe(false);
    expect(isValidClawdGifId('')).toBe(false);
    expect(getClawdGifPublicPath('invalid_id')).toBeNull();
  });

  it('ánh xạ avatar GIF Clawd ngẫu nhiên không trùng lặp theo (roomCode, slot 0..20)', () => {
    const idsRoomA = Array.from({ length: 21 }, (_, slot) => getSlotClawdGif('AB12CD', slot).id);
    expect(new Set(idsRoomA).size).toBe(21);

    // Ổn định giữa các lần gọi / giữa các client (không phân biệt hoa/thường)
    const idsRoomARepeat = Array.from(
      { length: 21 },
      (_, slot) => getSlotClawdGif('ab12cd', slot).id,
    );
    expect(idsRoomARepeat).toEqual(idsRoomA);

    // Đổi theo roomCode khác nhau
    const idsRoomB = Array.from({ length: 21 }, (_, slot) => getSlotClawdGif('ZX98QP', slot).id);
    expect(new Set(idsRoomB).size).toBe(21);
    expect(idsRoomB).not.toEqual(idsRoomA);
  });

  it('chặn người đang thi / hàng chờ đầu gửi & nhận chat, chỉ cho phép post_wait và Giám thị', () => {
    // 1 Host Giám thị (player-1, slot 0) + 3 thí sinh (player-2 = P1, player-3 = P2, player-4 = P3)
    const room = createRoomWithPlayers(4, false);
    room.settings = sanitizeRoomSettings(room.settings, {
      stationCount: 2,
      hostParticipates: false,
      mode: 'mcq',
    });

    const started = startOnlineExam(room, 1_000_000, makeSeededRng(7));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const chat = new WaitChatMemoryStore();
    let state = advanceRoomPhase(started.state, 1_003_000); // Tick 1: P1 active, P2/P3 entry_queue, Host proctor

    // Thí sinh đang thi (P1) và đang chờ vào trạm 1 (P2) đều bị chặn gửi
    expect(
      chat.submitUserMessage(state, 'player-2', { text: 'Lộ đề?' }, 1_004_000).ok,
    ).toBe(false);
    const p2Deny = chat.submitUserMessage(state, 'player-3', { text: 'Hello' }, 1_004_000);
    expect(p2Deny.ok).toBe(false);
    if (!p2Deny.ok) expect(p2Deny.code).toBe('WAIT_CHAT_FORBIDDEN');

    // Chỉ Giám thị nằm trong danh sách nhận tin ở Tick 1
    expect(chat.getRecipientPlayerIds(state)).toEqual(['player-1']);

    // Tiến tới Tick 3: P1 sang post_wait, P2 đang active ở Trạm 2, P3 đang active ở Trạm 1
    const tick2 = advanceRoomPhase(state, 1_048_000);
    const tick3 = advanceRoomPhase(tick2, 1_093_000);
    const transition = chat.recordSurvivorsFromTickTransition(tick2, tick3, 1_093_000);
    expect(transition.newlyEligiblePlayerIds).toEqual(['player-2']);
    expect(transition.arrivals).toHaveLength(1);
    expect(transition.arrivals[0].kind).toBe('system');
    expect(transition.arrivals[0].text).toBe('P1 đã sống sót qua Trạm 2.');

    state = tick3;
    // Chỉ Giám thị (player-1) và P1 (player-2) được nhận tin — P2 (player-3) & P3 (player-4) TUYỆT ĐỐI KHÔNG!
    const recipients = chat.getRecipientPlayerIds(state);
    expect(recipients).toContain('player-1');
    expect(recipients).toContain('player-2');
    expect(recipients).not.toContain('player-3');
    expect(recipients).not.toContain('player-4');

    // P1 gửi text hợp lệ -> PASS
    const sent = chat.submitUserMessage(state, 'player-2', { text: '  Trạm này khoai vãi  ' }, 1_094_000);
    expect(sent.ok).toBe(true);
    if (sent.ok) {
      expect(sent.message.text).toBe('Trạm này khoai vãi');
      expect(sent.message.senderSlot).toBe(1);
    }

    // Rate-limit 800ms
    const tooFast = chat.submitUserMessage(state, 'player-2', { text: 'Spam' }, 1_094_000 + WAIT_CHAT_RATE_LIMIT_MS - 100);
    expect(tooFast.ok).toBe(false);
    if (!tooFast.ok) expect(tooFast.code).toBe('RATE_LIMITED');

    // Sau 800ms gửi GIF hợp lệ (chỉ GIF không text) -> PASS
    const gifId = CLAWD_GIFS[1].id;
    const gifOk = chat.submitUserMessage(state, 'player-2', { gifId }, 1_094_000 + WAIT_CHAT_RATE_LIMIT_MS + 50);
    expect(gifOk.ok).toBe(true);
    if (gifOk.ok) expect(gifOk.message.gifId).toBe(gifId);

    // Chặn gifId rác / URL ngoài
    const badGif = chat.submitUserMessage(
      state,
      'player-1',
      { gifId: 'https://evil.test/hack.gif' },
      1_096_000,
    );
    expect(badGif.ok).toBe(false);
    if (!badGif.ok) expect(badGif.code).toBe('INVALID_GIF');

    // Chặn tin rỗng
    const empty = chat.submitUserMessage(state, 'player-1', { text: '   ' }, 1_097_000);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe('EMPTY_CHAT');

    // Cắt giới hạn 120 ký tự
    const longText = 'A'.repeat(WAIT_CHAT_MAX_TEXT_LENGTH + 35);
    const longRes = chat.submitUserMessage(state, 'player-1', { text: longText }, 1_098_000);
    expect(longRes.ok).toBe(true);
    if (longRes.ok) expect(Array.from(longRes.message.text ?? '').length).toBe(WAIT_CHAT_MAX_TEXT_LENGTH);

    // Giữ tối đa 50 tin gần nhất trong RAM
    for (let i = 0; i < WAIT_CHAT_MAX_HISTORY + 10; i++) {
      chat.submitUserMessage(state, 'player-1', { text: `Tin ${i}` }, 1_100_000 + i * 1_000);
    }
    expect(chat.getHistory()).toHaveLength(WAIT_CHAT_MAX_HISTORY);
    expect(chat.getHistory()[WAIT_CHAT_MAX_HISTORY - 1].text).toBe(`Tin ${WAIT_CHAT_MAX_HISTORY + 9}`);

    // Reset vòng mới xóa sạch lịch sử chat RAM
    chat.clear();
    expect(chat.getHistory()).toHaveLength(0);
  });
});

describe('Nâng cấp lọc cấu trúc, Câu tử thần, Bộ đề tự tạo & Room TTL', () => {
  it('phân loại đúng 4 nhóm cấu trúc lọc nhanh', () => {
    expect(getStructureFilterTagForAnswer('Động mạch cảnh ngoài')).toBe('vascular');
    expect(getStructureFilterTagForAnswer('Tĩnh mạch cảnh trong')).toBe('vascular');
    expect(getStructureFilterTagForAnswer('Thần kinh mặt (VII)')).toBe('nerve');
    expect(getStructureFilterTagForAnswer('Xương hàm dưới')).toBe('bone');
    expect(getStructureFilterTagForAnswer('Gãy Le Fort II')).toBe('bone');
    expect(getStructureFilterTagForAnswer('Mỏm vẹt')).toBe('bone');
    expect(getStructureFilterTagForAnswer('Cơ cắn')).toBe('muscle_gland');
    expect(getStructureFilterTagForAnswer('Tuyến mang tai')).toBe('muscle_gland');

    expect(matchesStructureFilter('ĐM mặt', 'vascular')).toBe(true);
    expect(matchesStructureFilter('ĐM mặt', 'nerve')).toBe(false);
    expect(matchesStructureFilter('ĐM mặt', 'all')).toBe(true);
  });

  it('lọc structureFilter trong startOnlineExam chỉ bốc câu thuộc nhóm đã chọn', () => {
    const room = createRoomWithPlayers(2, true);
    room.settings = sanitizeRoomSettings(room.settings, {
      deckId: 'full_mix',
      structureFilter: 'nerve',
      mode: 'mcq',
      stationCount: 5,
    });
    const started = startOnlineExam(room, 1_000_000, makeSeededRng(101));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    for (const assign of started.state.assignments['player-1']) {
      expect(getStructureFilterTagForAnswer(assign.correctAnswer)).toBe('nerve');
    }
    for (const assign of started.state.assignments['player-2']) {
      expect(getStructureFilterTagForAnswer(assign.correctAnswer)).toBe('nerve');
    }
  });

  it('computeHardestItems thống kê đúng câu sai nhiều nhất và không lộ trước pha results', () => {
    const room = createRoomWithPlayers(3, true);
    room.settings = sanitizeRoomSettings(room.settings, {
      deckId: 'full_mix',
      mode: 'typing',
      stationCount: 2,
    });
    const started = startOnlineExam(room, 1_000_000, makeSeededRng(55));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    // Ép cả 3 người ở trạm 1 cùng nhận chi tiết số 99 để kiểm chứng gom nhóm chính xác
    let state = started.state;
    for (const pid of ['player-1', 'player-2', 'player-3']) {
      state.assignments[pid][0] = {
        ...state.assignments[pid][0],
        detailNumber: 99,
        correctAnswer: 'Động mạch mặt',
        acceptedAnswers: ['ĐM mặt'],
        submittedAnswer: pid === 'player-3' ? 'Động mạch mặt' : 'Tĩnh mạch mặt',
      };
      state.assignments[pid][1] = {
        ...state.assignments[pid][1],
        detailNumber: 88,
        correctAnswer: 'Cơ cắn',
        acceptedAnswers: [],
        submittedAnswer: 'Cơ cắn',
      };
    }

    // Trước pha results tuyệt đối không trả hardestItems
    const runningSnap = buildSnapshotForViewer(
      advanceRoomPhase(state, 1_003_000),
      'player-1',
      1_004_000,
    );
    expect(runningSnap.hardestItems).toBeUndefined();

    // Sang pha results -> trạm 1 (#99) đứng đầu với 2/3 sai (67%)
    state.phase = 'results';
    const hardest = computeHardestItems(state);
    expect(hardest).toHaveLength(1);
    expect(hardest[0].stationNumber).toBe(1);
    expect(hardest[0].detailNumber).toBe(99);
    expect(hardest[0].wrongCount).toBe(2);
    expect(hardest[0].totalAttempted).toBe(3);
    expect(hardest[0].wrongRatePercent).toBe(67);
    expect(hardest[0].topWrongAnswers[0]).toEqual({ answer: 'Tĩnh mạch mặt', count: 2 });

    const finalSnap = buildSnapshotForViewer(state, 'player-1', 2_000_000);
    expect(finalSnap.hardestItems).toHaveLength(1);
  });

  it('hỗ trợ bộ đề tự tạo (custom deck) giữ đúng imagePath API và ưu tiên đáp án nhiễu thủ công', () => {
    const room = createRoomWithPlayers(2, true);
    room.customDeck = {
      title: 'Đề Mô Phôi Lớp Y2',
      specs: [
        {
          imagePath: '/api/rooms/K7M4P9/custom-images/cs1',
          title: 'Tiêu bản gan',
          items: [
            {
              num: 1,
              prompt: 'Cấu trúc số (1) ở trung tâm tiểu thùy gan?',
              answer: 'Tĩnh mạch trung tâm tiểu thùy',
              accepted: ['TM trung tâm tiểu thùy'],
              distractors: ['Tĩnh mạch cửa', 'Ống mật', 'Động mạch gan'],
            },
          ],
        },
      ],
    };
    room.settings = sanitizeRoomSettings(
      room.settings,
      { deckId: 'custom', mode: 'mcq', stationCount: 5 },
      room.customDeck,
    );
    expect(room.settings.deckId).toBe('custom');
    expect(room.settings.stationCount).toBe(1);

    const lobbySnap = buildSnapshotForViewer(room, 'player-1', 1_000_000);
    expect(lobbySnap.customDeckSummary).toEqual({
      title: 'Đề Mô Phôi Lớp Y2',
      stationCount: 1,
      totalDetailCount: 1,
    });
    expect(lobbySnap.effectiveStationCount).toBe(1);

    const started = startOnlineExam(room, 1_001_000, makeSeededRng(12));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const tick1 = advanceRoomPhase(started.state, 1_004_000);
    const p1Snap = buildSnapshotForViewer(tick1, 'player-1', 1_005_000);
    expect(p1Snap.activeStation?.imagePath).toBe('/api/rooms/K7M4P9/custom-images/cs1');
    expect(p1Snap.activeStation?.prompt).toBe('Cấu trúc số (1) ở trung tâm tiểu thùy gan?');
    expect(p1Snap.activeStation?.choices).toHaveLength(4);
    expect(p1Snap.activeStation?.choices).toContain('Tĩnh mạch cửa');
    expect(p1Snap.activeStation?.choices).toContain('Ống mật');
    expect(p1Snap.activeStation?.choices).toContain('Động mạch gan');
  });

  it('xác định chính xác trạng thái hết hạn phòng theo TTL 24 giờ', () => {
    const room = createInitialRoomState('TTL123', 1_000_000);
    expect(isRoomExpired(room, 1_000_000 + ROOM_TTL_MS - 1)).toBe(false);
    expect(isRoomExpired(room, 1_000_000 + ROOM_TTL_MS)).toBe(true);

    room.lastActivityMs = 5_000_000;
    expect(isRoomExpired(room, 1_000_000 + ROOM_TTL_MS)).toBe(false);
    expect(isRoomExpired(room, 5_000_000 + ROOM_TTL_MS)).toBe(true);
  });

  it('kiểm soát CORS allowlist và rate limit theo IP trong Worker security', () => {
    expect(isOriginAllowed('https://arkparado.github.io')).toBe(true);
    expect(isOriginAllowed('http://localhost:4173')).toBe(true);
    expect(isOriginAllowed('http://127.0.0.1:5173')).toBe(true);
    expect(isOriginAllowed('https://evil.example.com')).toBe(false);
    expect(isOriginAllowed('https://custom.edu.vn', 'https://custom.edu.vn')).toBe(true);
    expect(isOriginAllowed(null)).toBe(true);

    const corsOk = buildCorsHeaders('https://arkparado.github.io');
    expect(corsOk['Access-Control-Allow-Origin']).toBe('https://arkparado.github.io');
    expect(corsOk.Vary).toBe('Origin');

    const corsBlocked = buildCorsHeaders('https://evil.example.com');
    expect(corsBlocked['Access-Control-Allow-Origin']).toBeUndefined();

    const rl = new SlidingWindowRateLimiter(50);
    expect(rl.check('create:1.2.3.4', 2, 10_000, 1_000).allowed).toBe(true);
    expect(rl.check('create:1.2.3.4', 2, 10_000, 2_000).allowed).toBe(true);
    const blocked = rl.check('create:1.2.3.4', 2, 10_000, 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(8);
    // Hết cửa sổ 10s được phép lại
    expect(rl.check('create:1.2.3.4', 2, 10_000, 11_500).allowed).toBe(true);
  });

  it('validateAndDecodeCustomDeck kiểm tra ảnh hợp lệ và chặn payload lỗi', () => {
    const tinyPngB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const valid = validateAndDecodeCustomDeck('QR1234', {
      playerToken: 'tok',
      title: 'Bộ đề tự tạo',
      stations: [
        {
          id: 'st-1',
          title: 'Trạm gan',
          imageDataUrl: `data:image/png;base64,${tinyPngB64}`,
          items: [{ num: 1, answer: 'Tĩnh mạch cửa' }],
        },
      ],
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.specs[0].imagePath).toBe('/api/rooms/QR1234/custom-images/cs1');
      expect(valid.preparedImages[0].bytes.length).toBeGreaterThan(10);
    }

    const badImg = validateAndDecodeCustomDeck('QR1234', {
      playerToken: 'tok',
      title: 'Lỗi ảnh',
      stations: [
        {
          id: 'st-err',
          title: 'Trạm lỗi',
          imageDataUrl: 'https://evil.example.com/a.png',
          items: [{ num: 1, answer: 'Cơ nhị đầu' }],
        },
      ],
    });
    expect(badImg.ok).toBe(false);
    if (!badImg.ok) {
      expect(badImg.status).toBe(400);
    }
  });

  it('tự động lưu lịch sử Thi đấu Online vào Dexie và chống trùng lặp khi gọi lại', async () => {
    const room = createRoomWithPlayers(1, true);
    room.settings = sanitizeRoomSettings(room.settings, {
      deckId: 'set1',
      mode: 'typing',
      stationCount: 2,
      stationDurationSec: 45,
    });
    const started = startOnlineExam(room, 1_000_000, makeSeededRng(7));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    let st = advanceRoomPhase(started.state, 1_004_000); // Tick 1
    const a1 = st.assignments['player-1'][0].correctAnswer;
    st = recordPlayerAnswer(st, 'player-1', 1, a1, true).state;
    st = advanceRoomPhase(st, 1_050_000); // Tick 2
    st = recordPlayerAnswer(st, 'player-1', 2, 'Đáp án sai', true).state;
    st = advanceRoomPhase(st, 1_100_000); // reveal_countdown
    st = skipRevealCountdown(st, 1_101_000); // results

    const snap = buildSnapshotForViewer(st, 'player-1', 1_102_000);
    const testDb = new ChayTramDatabase(`test-online-hist-${Date.now()}`);
    try {
      const first = await saveOnlineSessionToHistory(snap, 'http://127.0.0.1:8787', testDb);
      expect(first.saved).toBe(true);
      expect(first.alreadyExists).toBe(false);

      // Gọi lại lần 2 cho cùng vòng thi -> không tạo bản ghi trùng
      const second = await saveOnlineSessionToHistory(snap, 'http://127.0.0.1:8787', testDb);
      expect(second.saved).toBe(false);
      expect(second.alreadyExists).toBe(true);
      expect(second.sessionId).toBe(first.sessionId);

      const savedSessions = await testDb.examSessions.toArray();
      expect(savedSessions).toHaveLength(1);
      expect(savedSessions[0].isOnlineSession).toBe(true);
      expect(savedSessions[0].roomCode).toBe(snap.roomCode);
      expect(savedSessions[0].correctCount).toBe(1);
      expect(savedSessions[0].totalQuestions).toBe(2);
      expect(savedSessions[0].stationResults[0].imageUrl).toContain('default-stations/');
    } finally {
      await testDb.delete();
    }
  });
});
