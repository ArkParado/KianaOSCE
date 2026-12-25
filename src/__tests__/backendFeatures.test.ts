// @vitest-environment node
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { ChayTramDatabase } from '../db/database';
import {
  ROOM_TTL_MS,
  advanceRoomPhase,
  buildSnapshotForViewer,
  computeStationStats,
  createInitialRoomState,
  extractBuiltInGradedItems,
  isRoomExpired,
  recordPlayerAnswer,
  sanitizeRoomSettings,
  skipRevealCountdown,
  startOnlineExam,
  type StoredRoomState,
} from '../shared/conveyorEngine';
import {
  DAILY_QUESTION_COUNT,
  generateDailyChallengeSet,
  getVietnamDateKey,
  gradeDailySubmission,
  toPublicDailyChallenge,
} from '../shared/dailyChallenge';
import {
  formatSyncCode,
  isValidDeckCode,
  isValidSyncCode,
  normalizeDeckCode,
  normalizeSyncCode,
} from '../shared/onlineProtocol';
import { buildRoomResultsCsv, escapeCsvCell } from '../shared/resultsCsv';
import { buildProgressSyncPayload, mergeProgressSyncPayload } from '../utils/progressSync';
import type { ExamSession, Station } from '../types';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeRoom(playerCount = 2): StoredRoomState {
  const room = createInitialRoomState('T9K4M2', 1_000_000);
  room.settings = sanitizeRoomSettings(room.settings, {
    deckId: 'set1',
    mode: 'mcq',
    stationCount: 3,
    stationDurationSec: 45,
    hostParticipates: true,
    isPublic: true,
  });
  for (let i = 0; i < playerCount; i++) {
    room.players.push({
      playerId: `p-${i + 1}`,
      playerToken: `tok-${i + 1}`,
      name: i === 0 ? '=SUM(A1:A2)' : `Sinh viên ${i + 1}`,
      isHost: i === 0,
      connected: true,
      order: i,
    });
  }
  room.spectators = [
    {
      playerId: 'spec-1',
      playerToken: 'spec-tok-1',
      name: 'Khán giả lớp trưởng',
      connected: true,
    },
  ];
  return room;
}

describe('Backend Features (#2 -> #8)', () => {
  it('#2 Spectator không chiếm slot, không nhận ảnh/đáp án khi đang thi & thấy bảng điểm khi kết thúc', () => {
    const started = startOnlineExam(makeRoom(2), 1_000_000, makeSeededRng(42));
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    let st = advanceRoomPhase(started.state, 1_003_000);
    expect(st.totalTicks).toBe(4); // 3 trạm + 2 thí sinh - 1 (spectator KHÔNG làm tăng totalTicks)

    const specSnap = buildSnapshotForViewer(st, 'spec-1', 1_005_000);
    expect(specSnap.you.isSpectator).toBe(true);
    expect(specSnap.you.queueState).toBe('spectator');
    expect(specSnap.you.slot).toBe(0);
    expect(specSnap.spectatorCount).toBe(1);
    expect(specSnap.activeStation).toBeNull();
    expect(specSnap.proctorStations).toBeUndefined();
    expect(specSnap.results).toBeUndefined();
    expect(specSnap.personalReview).toBeUndefined();

    // Cho P1 trả lời đúng trạm 1
    const p1Assign = st.assignments['p-1'][0];
    st = recordPlayerAnswer(st, 'p-1', 1, p1Assign.correctAnswer, true).state;

    // Tua qua hết 4 nhịp -> reveal_countdown -> skip -> results
    for (let t = 0; t < 4; t++) {
      st = advanceRoomPhase(st, 1_050_000 + t * 45_000);
    }
    expect(st.phase).toBe('reveal_countdown');
    st = skipRevealCountdown(st, 1_300_000);
    expect(st.phase).toBe('results');

    const endSpecSnap = buildSnapshotForViewer(st, 'spec-1', 1_300_000);
    expect(endSpecSnap.results).toHaveLength(2);
    expect(endSpecSnap.personalReview).toBeUndefined();
    expect(endSpecSnap.stationStats).toHaveLength(3);

    // #2 CSV export có BOM UTF-8 & chặn formula injection
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    const csv = buildRoomResultsCsv(st);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain('Trạm 1');
    expect(csv).toContain('Trạm 3');
    expect(csv).toContain('| Đúng');
  });

  it('#3 TTL dọn phòng là 4 giờ & computeStationStats tính chính xác %', () => {
    expect(ROOM_TTL_MS).toBe(4 * 60 * 60 * 1000);
    const room = makeRoom(1);
    expect(isRoomExpired(room, 1_000_000 + ROOM_TTL_MS - 1)).toBe(false);
    expect(isRoomExpired(room, 1_000_000 + ROOM_TTL_MS)).toBe(true);

    const started = startOnlineExam(room, 1_000_000, makeSeededRng(7));
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    let st = advanceRoomPhase(started.state, 1_003_000);
    const ans1 = st.assignments['p-1'][0].correctAnswer;
    st = recordPlayerAnswer(st, 'p-1', 1, ans1, true).state;
    const stats = computeStationStats(st);
    expect(stats[0].accuracyPercent).toBe(100);
    expect(stats[1].accuracyPercent).toBe(0);
  });

  it('#4 Daily OSCE Challenge deterministic theo ngày VN, không lộ đáp án & chấm cả MCQ/Typing', () => {
    // 2026-12-25 18:00 UTC == 2026-12-26 01:00 VN
    const lateUtc = Date.UTC(2026, 11, 25, 18, 0, 0);
    expect(getVietnamDateKey(lateUtc)).toBe('2026-12-26');

    const dayA1 = generateDailyChallengeSet('2026-12-25', 'mcq');
    const dayA2 = generateDailyChallengeSet('2026-12-25', 'mcq');
    const dayB = generateDailyChallengeSet('2026-12-26', 'mcq');

    expect(dayA1.questions).toHaveLength(DAILY_QUESTION_COUNT);
    expect(dayA1.questions.map((q) => `${q.imagePath}#${q.detailNumber}`)).toEqual(
      dayA2.questions.map((q) => `${q.imagePath}#${q.detailNumber}`),
    );
    expect(dayA1.questions.map((q) => `${q.imagePath}#${q.detailNumber}`)).not.toEqual(
      dayB.questions.map((q) => `${q.imagePath}#${q.detailNumber}`),
    );

    const pub = toPublicDailyChallenge(dayA1);
    expect(pub.questions[0]).not.toHaveProperty('correctAnswer');
    expect(pub.questions[0]).not.toHaveProperty('acceptedAnswers');
    expect(pub.questions[0]).not.toHaveProperty('stationTitle');

    const allRightAnswers: Record<string, string> = {};
    dayA1.questions.forEach((q) => {
      allRightAnswers[String(q.stationNumber)] = q.correctAnswer;
    });
    const graded = gradeDailySubmission(dayA1, allRightAnswers);
    expect(graded.correctCount).toBe(DAILY_QUESTION_COUNT);
    expect(graded.score10).toBe(10);
    expect(graded.gradedCrowdItems).toHaveLength(DAILY_QUESTION_COUNT);

    // Kiểm tra chế độ typing dùng cùng bộ câu hỏi và chấm chuẩn không dấu
    const typingSet = generateDailyChallengeSet('2026-12-25', 'typing');
    expect(typingSet.questions.map((q) => `${q.imagePath}#${q.detailNumber}`)).toEqual(
      dayA1.questions.map((q) => `${q.imagePath}#${q.detailNumber}`),
    );
    const typedAns: Record<string, string> = {
      '1': typingSet.questions[0].correctAnswer
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase(),
    };
    const typedGraded = gradeDailySubmission(typingSet, typedAns);
    expect(typedGraded.review[0].isCorrect).toBe(true);
  });

  it('#5 extractBuiltInGradedItems bỏ qua bộ đề tự tạo (custom)', () => {
    const customRoom = createInitialRoomState('CST123', 1_000_000);
    customRoom.customDeck = {
      title: 'Tự tạo',
      specs: [
        {
          imagePath: '/api/rooms/CST123/custom-images/cs1',
          title: 'Hình riêng',
          items: [{ num: 1, answer: 'Cấu trúc riêng' }],
        },
      ],
    };
    customRoom.settings = sanitizeRoomSettings(
      customRoom.settings,
      { deckId: 'custom', stationCount: 1 },
      customRoom.customDeck,
    );
    customRoom.players.push({
      playerId: 'p-1',
      playerToken: 't-1',
      name: 'Host',
      isHost: true,
      connected: true,
      order: 0,
    });
    const started = startOnlineExam(customRoom, 1_000_000, makeSeededRng(1));
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(extractBuiltInGradedItems(started.state)).toEqual([]);
  });

  it('#6 sanitizeRoomSettings mặc định isPublic=false và bật/tắt sạch', () => {
    const room = createInitialRoomState('PUB123', 1_000_000);
    expect(room.settings.isPublic).toBe(false);
    const on = sanitizeRoomSettings(room.settings, { isPublic: true });
    expect(on.isPublic).toBe(true);
    const off = sanitizeRoomSettings(on, { isPublic: false });
    expect(off.isPublic).toBe(false);
  });

  it('#7 normalizeDeckCode & #8 sync code helpers chuẩn xác', () => {
    expect(normalizeDeckCode('deck-8k2p9m')).toBe('8K2P9M');
    expect(isValidDeckCode(normalizeDeckCode('DK 8K2P9M'))).toBe(true);
    expect(isValidDeckCode('123')).toBe(false);

    expect(normalizeSyncCode('abcd-2345')).toBe('ABCD2345');
    expect(formatSyncCode('abcd2345')).toBe('ABCD-2345');
    expect(isValidSyncCode('ABCD2345')).toBe(true);
    expect(isValidSyncCode('ABCD')).toBe(false);
  });

  it('#8 buildProgressSyncPayload bỏ imageId & mergeProgressSyncPayload gộp an toàn chống trùng', async () => {
    const srcDb = new ChayTramDatabase('SyncSrcTestDB');
    const dstDb = new ChayTramDatabase('SyncDstTestDB');

    try {
      const sampleStation: Station = {
        id: 'st-local-1',
        setId: 'set-1',
        order: 0,
        title: 'Hình 1: Mạch máu lớn vùng cổ',
        imageId: 'img-blob-123',
        annotations: [],
        questions: [],
        explanation: '',
        needsReview: true,
        consecutiveCorrect: 1,
        createdAt: 100,
        updatedAt: 5000,
      };
      const session1: ExamSession = {
        id: 'ses-1',
        setId: 'set-1',
        setName: 'Bộ 1',
        mode: 'mcq',
        isReviewSession: false,
        startedAt: 1000,
        completedAt: 2000,
        stationOrder: ['st-local-1'],
        stationResults: [
          {
            stationId: 'st-local-1',
            stationTitle: 'Hình 1: Mạch máu lớn vùng cổ',
            imageId: 'img-blob-123',
            annotations: [],
            explanation: '',
            questionResults: [],
          },
        ],
        correctCount: 8,
        totalQuestions: 10,
        score: 0.8,
      };

      await srcDb.stations.add(sampleStation);
      await srcDb.examSessions.add(session1);

      const dstStation: Station = {
        ...sampleStation,
        id: 'st-dst-1',
        imageId: 'img-dst-999',
        needsReview: false,
        consecutiveCorrect: 0,
        updatedAt: 1000,
      };
      await dstDb.stations.add(dstStation);

      const payload = await buildProgressSyncPayload(srcDb);
      const firstSession = payload.sessions[0] as ExamSession;
      expect(firstSession.stationResults[0].imageId).toBeNull();
      expect(payload.reviewStatuses).toHaveLength(1);

      const firstMerge = await mergeProgressSyncPayload(payload, dstDb);
      expect(firstMerge.addedSessions).toBe(1);
      expect(firstMerge.skippedSessions).toBe(0);
      expect(firstMerge.updatedReviewStations).toBe(1);

      const updatedDstStation = await dstDb.stations.get('st-dst-1');
      expect(updatedDstStation?.needsReview).toBe(true);
      expect(updatedDstStation?.consecutiveCorrect).toBe(1);

      // Gộp lại lần 2 phải bỏ qua session trùng
      const secondMerge = await mergeProgressSyncPayload(payload, dstDb);
      expect(secondMerge.addedSessions).toBe(0);
      expect(secondMerge.skippedSessions).toBe(1);
    } finally {
      await srcDb.delete();
      await dstDb.delete();
    }
  });
});
