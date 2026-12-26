// @vitest-environment node
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import emptyObsidianLibRaw from '../../my-obsidian-library.excalidrawlib?raw';
import {
  computeExamTimeline,
  COUNTDOWN_DURATION_MS,
  STATION_DURATION_MS,
  TRANSITION_DURATION_MS,
} from '../utils/timer';
import { shuffleArray } from '../utils/shuffle';
import {
  countReadyQuestions,
  getFullMixReadyStations,
  selectFullMixStations,
} from '../utils/fullMix';
import { classifyStructureCategory, prepareMcqStations } from '../utils/mcq';
import { isTypedAnswerCorrect, pickOneRandomQuestionPerStation } from '../utils/typing';
import { getSnakeTransitionDirection } from '../utils/snakePath';
import { playUrgentTick } from '../utils/bell';
import { computeStudyProfile, findNewlyUnlockedBadges } from '../utils/achievements';
import { isValidClawdGifId } from '../shared/clawdGifCatalog';
import { computeNextReviewState } from '../utils/reviewStatus';
import { parseExcalidrawJson } from '../utils/excalidrawImport';
import { ChayTramDatabase } from '../db/database';
import { seedSampleDataIfEmpty } from '../db/seed';
import { exportAllData, importAllData } from '../db/backup';
import { saveCompletedExamSession } from '../db/repository';
import type { ExamSession, Station } from '../types';

describe('Đồng hồ chạy trạm theo mốc thời gian thực (timer)', () => {
  const start = 1_000_000;

  it('đếm ngược 3 giây trước khi vào trạm 1', () => {
    const s0 = computeExamTimeline(start + 100, {
      countdownStartMs: start,
      totalStations: 3,
      reducedMotion: false,
    });
    expect(s0.phase).toBe('countdown');
    expect(s0.countdownSeconds).toBe(3);

    const s2 = computeExamTimeline(start + 2_500, {
      countdownStartMs: start,
      totalStations: 3,
      reducedMotion: false,
    });
    expect(s2.phase).toBe('countdown');
    expect(s2.countdownSeconds).toBe(1);
  });

  it('mỗi trạm kéo dài đúng 45 giây, 10 giây cuối bật cảnh báo', () => {
    const examStart = start + COUNTDOWN_DURATION_MS;

    const atStart = computeExamTimeline(examStart, {
      countdownStartMs: start,
      totalStations: 3,
      reducedMotion: false,
    });
    expect(atStart.phase).toBe('station');
    expect(atStart.stationIndex).toBe(0);
    expect(atStart.remainingMs).toBe(45_000);
    expect(atStart.isWarning).toBe(false);

    const at35s = computeExamTimeline(examStart + 35_000, {
      countdownStartMs: start,
      totalStations: 3,
      reducedMotion: false,
    });
    expect(at35s.remainingMs).toBe(10_000);
    expect(at35s.isWarning).toBe(true);

    const at44999 = computeExamTimeline(examStart + 44_999, {
      countdownStartMs: start,
      totalStations: 3,
      reducedMotion: false,
    });
    expect(at44999.phase).toBe('station');
    expect(at44999.stationIndex).toBe(0);
  });

  it('animation chuyển trạm 0,8s và đồng hồ trạm mới chỉ chạy sau khi animation xong', () => {
    const examStart = start + COUNTDOWN_DURATION_MS;

    // Đúng 45_000ms -> vào giai đoạn chuyển trạm, chuông đã reo 1 lần
    const inTransition = computeExamTimeline(examStart + STATION_DURATION_MS + 400, {
      countdownStartMs: start,
      totalStations: 3,
      reducedMotion: false,
    });
    expect(inTransition.phase).toBe('transition');
    expect(inTransition.stationIndex).toBe(0);
    expect(inTransition.nextStationIndex).toBe(1);
    expect(inTransition.remainingMs).toBe(45_000);
    expect(inTransition.bellCount).toBe(1);

    // Sau 45_000 + 800ms -> trạm 2 bắt đầu với đủ 45_000ms
    const station2Start = computeExamTimeline(
      examStart + STATION_DURATION_MS + TRANSITION_DURATION_MS,
      {
        countdownStartMs: start,
        totalStations: 3,
        reducedMotion: false,
      },
    );
    expect(station2Start.phase).toBe('station');
    expect(station2Start.stationIndex).toBe(1);
    expect(station2Start.remainingMs).toBe(45_000);
  });

  it('tôn trọng prefers-reduced-motion (bỏ qua 0,8s trượt)', () => {
    const examStart = start + COUNTDOWN_DURATION_MS;
    const at45s = computeExamTimeline(examStart + STATION_DURATION_MS, {
      countdownStartMs: start,
      totalStations: 3,
      reducedMotion: true,
    });
    expect(at45s.phase).toBe('station');
    expect(at45s.stationIndex).toBe(1);
    expect(at45s.remainingMs).toBe(45_000);
  });

  it('quay lại tab trễ tự động nhảy đúng số trạm đã trôi qua', () => {
    const examStart = start + COUNTDOWN_DURATION_MS;
    // Trễ 100 giây -> đã qua trạm 1 (45.8s) và trạm 2 (45.8s = 91.6s), đang ở trạm 3 còn 36.6s
    const lateReturn = computeExamTimeline(examStart + 100_000, {
      countdownStartMs: start,
      totalStations: 4,
      reducedMotion: false,
    });
    expect(lateReturn.phase).toBe('station');
    expect(lateReturn.stationIndex).toBe(2);
    expect(lateReturn.remainingMs).toBe(45_000 - (100_000 - 2 * 45_800));

    // Trễ quá tổng thời gian -> kết thúc lượt
    const wayTooLate = computeExamTimeline(examStart + 300_000, {
      countdownStartMs: start,
      totalStations: 4,
      reducedMotion: false,
    });
    expect(wayTooLate.phase).toBe('finished');
    expect(wayTooLate.bellCount).toBe(4);
  });
});

describe('Xáo trộn trạm (shuffle)', () => {
  it('không lặp, không sót và không làm thay đổi mảng gốc', () => {
    const original = Array.from({ length: 30 }, (_, i) => `station-${i}`);
    for (let trial = 0; trial < 20; trial++) {
      const shuffled = shuffleArray(original);
      expect(shuffled).toHaveLength(original.length);
      expect(new Set(shuffled).size).toBe(original.length);
      expect([...shuffled].sort()).toEqual([...original].sort());
    }
    expect(original[0]).toBe('station-0');
  });
});

describe('Trắc nghiệm & bù đáp án nhiễu (mcq)', () => {
  const makeStation = (id: string, answer: string, distractors: string[] = []): Station => ({
    id,
    setId: 'set-1',
    order: 0,
    title: `Trạm ${id}`,
    imageId: null,
    annotations: [],
    questions: [
      {
        id: `q-${id}`,
        prompt: `Hỏi ${id}`,
        correctAnswer: answer,
        acceptedAnswers: [],
        distractors,
      },
    ],
    explanation: '',
    needsReview: false,
    consecutiveCorrect: 0,
    createdAt: 0,
    updatedAt: 0,
  });

  it('tự động bù đáp án nhiễu từ các câu khác trong bộ', () => {
    const stations = [
      makeStation('1', 'A', ['X']),
      makeStation('2', 'B'),
      makeStation('3', 'C'),
      makeStation('4', 'D'),
    ];
    const res = prepareMcqStations(stations, stations);
    expect(res.excludedQuestions).toHaveLength(0);
    expect(res.preparedStations).toHaveLength(4);
    for (const ps of res.preparedStations) {
      const choices = ps.questions[0].choices!;
      expect(choices).toHaveLength(4);
      expect(new Set(choices).size).toBe(4);
      expect(choices).toContain(ps.questions[0].question.correctAnswer);
    }
  });

  it('báo và loại câu không đủ 3 đáp án nhiễu khác nhau', () => {
    const stations = [makeStation('1', 'A', ['B']), makeStation('2', 'B')];
    const res = prepareMcqStations(stations, stations);
    expect(res.preparedStations).toHaveLength(0);
    expect(res.excludedQuestions).toHaveLength(2);
  });

  it('tăng độ khó: câu Động mạch chỉ lấy đáp án nhiễu là Động mạch, không trộn Tĩnh mạch hay Thần kinh', () => {
    const stations = [
      makeStation('a1', 'Động mạch cảnh chung'),
      makeStation('a2', 'Động mạch giáp trên'),
      makeStation('a3', 'Động mạch lưỡi'),
      makeStation('a4', 'Động mạch mặt'),
      makeStation('v1', 'Tĩnh mạch cảnh trong'),
      makeStation('v2', 'Tĩnh mạch cảnh ngoài'),
      makeStation('n1', 'Thần kinh hàm dưới'),
      makeStation('n2', 'Thần kinh mắt'),
    ];
    const res = prepareMcqStations([stations[0]], stations);
    const choices = res.preparedStations[0].questions[0].choices!;
    expect(choices).toHaveLength(4);
    for (const c of choices) {
      expect(c).toMatch(/Động mạch/);
    }
  });
});

describe('Quy tắc Ôn lại trạm sai (reviewStatus)', () => {
  it('chỉ rời danh sách sai khi đúng toàn bộ 2 lượt liên tiếp', () => {
    let state = { needsReview: false, consecutiveCorrect: 0 };

    // Làm sai -> vào danh sách sai
    state = computeNextReviewState(state, false);
    expect(state).toEqual({ needsReview: true, consecutiveCorrect: 0 });

    // Đúng lượt 1 -> vẫn trong danh sách sai, chuỗi = 1
    state = computeNextReviewState(state, true);
    expect(state).toEqual({ needsReview: true, consecutiveCorrect: 1 });

    // Lại làm sai -> reset chuỗi về 0
    state = computeNextReviewState(state, false);
    expect(state).toEqual({ needsReview: true, consecutiveCorrect: 0 });

    // Đúng lượt 1
    state = computeNextReviewState(state, true);
    expect(state).toEqual({ needsReview: true, consecutiveCorrect: 1 });

    // Đúng lượt 2 liên tiếp -> rời danh sách sai
    state = computeNextReviewState(state, true);
    expect(state).toEqual({ needsReview: false, consecutiveCorrect: 0 });
  });
});

describe('Xuất và nhập toàn bộ dữ liệu (backup)', () => {
  it('xuất rồi nhập lại vào DB mới cho dữ liệu giống hệt ban đầu', async () => {
    const db1 = new ChayTramDatabase(`test-backup-1-${Date.now()}`);
    await seedSampleDataIfEmpty(db1);

    const sets1 = await db1.stationSets.toArray();
    const stations1 = await db1.stations.orderBy('order').toArray();

    // Lưu thêm 1 lượt thi mẫu
    const sampleSession: ExamSession = {
      id: 'sess-1',
      setId: sets1[0].id,
      setName: sets1[0].name,
      mode: 'paper',
      isReviewSession: false,
      startedAt: 1000,
      completedAt: 2000,
      stationOrder: [stations1[0].id],
      stationResults: [
        {
          stationId: stations1[0].id,
          stationTitle: stations1[0].title,
          imageId: stations1[0].imageId,
          annotations: stations1[0].annotations,
          explanation: stations1[0].explanation,
          questionResults: [
            {
              questionId: stations1[0].questions[0].id,
              prompt: stations1[0].questions[0].prompt,
              correctAnswer: stations1[0].questions[0].correctAnswer,
              acceptedAnswers: stations1[0].questions[0].acceptedAnswers,
              isCorrect: false,
            },
          ],
        },
      ],
      correctCount: 0,
      totalQuestions: 1,
      score: 0,
    };
    await saveCompletedExamSession(sampleSession, db1);

    const exported = await exportAllData(db1);
    const json = JSON.stringify(exported);

    const db2 = new ChayTramDatabase(`test-backup-2-${Date.now()}`);
    const stats = await importAllData(json, db2);

    expect(stats.setsCount).toBe(3);
    expect(stats.stationsCount).toBe(53);
    expect(stats.imagesCount).toBe(53);
    expect(stats.sessionsCount).toBe(1);

    expect(await db2.stationSets.toArray()).toEqual(await db1.stationSets.toArray());
    expect(await db2.stations.orderBy('order').toArray()).toEqual(
      await db1.stations.orderBy('order').toArray(),
    );
    expect(await db2.examSessions.toArray()).toEqual(await db1.examSessions.toArray());

    const img1 = await db1.images.get(stations1[0].imageId!);
    const img2 = await db2.images.get(stations1[0].imageId!);
    expect(img2?.mimeType).toBe(img1?.mimeType);
    expect(img2?.blob.size).toBe(img1?.blob.size);

    await db1.delete();
    await db2.delete();
  });
});

describe('Nhập file .excalidraw và .excalidrawlib', () => {
  it('báo lỗi rõ ràng với file my-obsidian-library.excalidrawlib rỗng (không crash)', () => {
    expect(() =>
      parseExcalidrawJson(emptyObsidianLibRaw, 'my-obsidian-library.excalidrawlib'),
    ).toThrow(/rỗng/i);
  });

  it('báo lỗi rõ ràng với JSON hỏng', () => {
    expect(() => parseExcalidrawJson('{ invalid json', 'broken.excalidraw')).toThrow(
      /lỗi cú pháp JSON/i,
    );
  });

  it('tách mỗi frame trong .excalidraw thành một nhóm và cảnh báo nếu thiếu ảnh', () => {
    const raw = JSON.stringify({
      type: 'excalidraw',
      version: 2,
      elements: [
        { id: 'f1', type: 'frame', name: 'Trạm A' },
        { id: 'r1', type: 'rectangle', frameId: 'f1' },
        { id: 'img1', type: 'image', frameId: 'f1', fileId: 'missing-file-id' },
        { id: 'f2', type: 'frame', name: 'Trạm B' },
        { id: 'e2', type: 'ellipse', frameId: 'f2' },
      ],
      files: {},
    });

    const parsed = parseExcalidrawJson(raw, 'test.excalidraw');
    expect(parsed.groups).toHaveLength(2);
    expect(parsed.groups[0].title).toBe('Trạm A');
    expect(parsed.groups[0].missingImageCount).toBe(1);
    expect(parsed.groups[1].title).toBe('Trạm B');
    expect(parsed.warnings.some((w) => w.includes('thiếu dữ liệu'))).toBe(true);
  });
});

describe('Chế độ Gõ tay & chọn ngẫu nhiên 1 chi tiết mỗi trạm', () => {
  it('so khớp đáp án gõ tay theo ngữ nghĩa (không cần từng chữ, nhưng đúng ý nghĩa)', () => {
    // Khớp không dấu, viết tắt, bỏ từ đệm "bên", sai chính tả nhẹ
    expect(
      isTypedAnswerCorrect('  động   mạch giáp trên ', 'Động mạch giáp trên', ['ĐM giáp trên']),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('dong mach giap tren', 'Động mạch giáp trên'),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('tm canh ngoai phai', 'Tĩnh mạch cảnh ngoài bên phải'),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('tk huyet rang duoi', 'Thần kinh huyệt răng dưới'),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('hach chan buom khau cai', 'Hạch chân bướm khẩu cái'),
    ).toBe(true);
    expect(
      isTypedAnswerCorrect('ống Stenon', 'Động mạch ngang mặt / ống Stenon'),
    ).toBe(true);
    expect(isTypedAnswerCorrect('Lồi cầu XHD', 'Lồi cầu xương hàm dưới')).toBe(true);
    expect(isTypedAnswerCorrect('góc hàm xhd', 'Góc hàm xương hàm dưới')).toBe(true);
    expect(isTypedAnswerCorrect('Mảnh ngang', 'Mảnh thẳng')).toBe(false);
    expect(isTypedAnswerCorrect('Thần kinh IX', 'Thần kinh thiệt hầu (IX)', ['Thần kinh IX'])).toBe(true);
    expect(isTypedAnswerCorrect('Thần kinh X', 'Thần kinh thiệt hầu (IX)', ['Thần kinh IX'])).toBe(false);
    expect(isTypedAnswerCorrect('Thần kinh XI', 'Thần kinh lang thang (X)', ['Thần kinh X'])).toBe(false);

    // Chặt chẽ với các từ khóa giải phẫu đối lập (trên/dưới, trái/phải, ĐM/TM)
    expect(isTypedAnswerCorrect('', 'Động mạch giáp trên')).toBe(false);
    expect(isTypedAnswerCorrect('Động mạch môi dưới', 'Động mạch môi trên')).toBe(false);
    expect(
      isTypedAnswerCorrect('Tĩnh mạch cảnh ngoài bên trái', 'Tĩnh mạch cảnh ngoài bên phải'),
    ).toBe(false);
    expect(isTypedAnswerCorrect('Tĩnh mạch lưỡi', 'Động mạch lưỡi')).toBe(false);
    expect(isTypedAnswerCorrect('Động mạch khẩu cái bé', 'Động mạch khẩu cái lớn')).toBe(false);
  });

  it('mỗi trạm chỉ chọn ngẫu nhiên đúng 1 câu hỏi (10 trạm = tổng 10 câu hỏi)', () => {
    const fakeStations = Array.from({ length: 10 }, (_, i) => ({
      station: {
        id: `st-${i}`,
        setId: 'set-1',
        order: i,
        title: `Trạm ${i + 1}`,
        imageId: null,
        annotations: [],
        questions: [],
        explanation: '',
        needsReview: false,
        consecutiveCorrect: 0,
        createdAt: 0,
        updatedAt: 0,
      },
      questions: Array.from({ length: 7 }, (_, q) => ({
        question: {
          id: `st-${i}-q-${q}`,
          prompt: `Chi tiết số (${q + 1})`,
          correctAnswer: `Đáp án ${q + 1}`,
          acceptedAnswers: [],
          distractors: [],
        },
      })),
    }));

    const picked = pickOneRandomQuestionPerStation(fakeStations);
    expect(picked).toHaveLength(10);
    const totalQuestions = picked.reduce((sum, ps) => sum + ps.questions.length, 0);
    expect(totalQuestions).toBe(10);
    for (const ps of picked) {
      expect(ps.questions).toHaveLength(1);
    }
  });
});

describe('Hướng animation đồng bộ theo sơ đồ đường rắn (snakePath)', () => {
  it('trả đúng hướng trái / xuống / phải cho 10 trạm', () => {
    // Hàng 1 (phải -> trái): 1->2, 2->3, 3->4 đi sang trái
    expect(getSnakeTransitionDirection(0, 1, 10)).toBe('left');
    expect(getSnakeTransitionDirection(1, 2, 10)).toBe('left');
    expect(getSnakeTransitionDirection(2, 3, 10)).toBe('left');
    // 4->5 đi xuống hàng 2
    expect(getSnakeTransitionDirection(3, 4, 10)).toBe('down');
    // Hàng 2 (trái -> phải): 5->6, 6->7, 7->8 đi sang phải
    expect(getSnakeTransitionDirection(4, 5, 10)).toBe('right');
    expect(getSnakeTransitionDirection(5, 6, 10)).toBe('right');
    expect(getSnakeTransitionDirection(6, 7, 10)).toBe('right');
    // 8->9 đi xuống hàng 3
    expect(getSnakeTransitionDirection(7, 8, 10)).toBe('down');
    // Hàng 3 (phải -> trái): 9->10 đi sang trái
    expect(getSnakeTransitionDirection(8, 9, 10)).toBe('left');
  });
});

describe('Bộ đề 3 (FA Quiz Đề 2) & Chế độ trộn full', () => {
  it('gom đủ 48 trạm sẵn sàng từ cả 3 bộ, bỏ qua 5 trạm nháp và trộn không lặp', async () => {
    const testDb = new ChayTramDatabase(`test-fullmix-${Date.now()}`);
    await seedSampleDataIfEmpty(testDb);

    const sets = await testDb.stationSets.orderBy('order').toArray();
    const stations = await testDb.stations.toArray();

    expect(sets).toHaveLength(3);
    expect(stations).toHaveLength(53);

    // Bộ 1 có 22 hình đã đánh số (315 chi tiết) và 5 hình nháp còn lại
    const set1Stations = stations.filter((s) => s.setId === sets[0].id);
    expect(set1Stations).toHaveLength(27);
    expect(set1Stations.filter((s) => s.questions.length > 0)).toHaveLength(22);
    expect(countReadyQuestions(set1Stations)).toBe(315);

    // Bộ 3 (Đề 2 FA Quiz) có 7 hình và 177 câu hỏi (bao gồm Q21 Tĩnh mạch đầu & Q80 Cơ nâng vai)
    const set3Stations = stations.filter((s) => s.setId === sets[2].id);
    expect(set3Stations).toHaveLength(7);
    expect(countReadyQuestions(set3Stations)).toBe(177);

    const readyPool = getFullMixReadyStations(sets, stations);
    // 22 (Bộ 1) + 19 (Bộ 2) + 7 (Bộ 3) = 48 trạm sẵn sàng
    expect(readyPool).toHaveLength(48);
    expect(new Set(readyPool.map((s) => s.setId)).size).toBe(3);

    // Trộn full 48 trạm: không lặp, không sót
    const fullRun = selectFullMixStations(sets, stations, 48);
    expect(fullRun).toHaveLength(48);
    expect(new Set(fullRun.map((s) => s.id)).size).toBe(48);

    // Phân loại nhóm cấu trúc cho các chi tiết mới của Bộ 3
    expect(classifyStructureCategory('Đám rối cổ')).toBe('nerve');
    expect(classifyStructureCategory('Các nhánh gò má')).toBe('nerve');
    expect(classifyStructureCategory('Ống tuyến mang tai')).toBe('gland');
    expect(classifyStructureCategory('Tuyến dưới hàm')).toBe('gland');

    await testDb.delete();
  });

  it('tự động nâng cấp 8 trạm trống của Bộ 1 cũ và không ghi đè trạm người dùng đã tự sửa', async () => {
    const testDb = new ChayTramDatabase(`test-set1-patch-v2-${Date.now()}`);
    const now = Date.now();
    const setId = 'existing-set-1';
    await testDb.stationSets.add({
      id: setId,
      name: 'Ôn tập thực hành lâm sàng - Giải phẫu Đầu Mặt Cổ (27 hình)',
      order: 0,
      isSample: false,
      createdAt: now,
      updatedAt: now,
    });

    const patchOrders = [1, 3, 13, 17, 18, 19, 20, 21];
    const expectedCounts: Record<number, number> = {
      1: 12,
      3: 38,
      13: 18,
      17: 11,
      18: 38,
      19: 22,
      20: 22,
      21: 42,
    };

    for (const order of patchOrders) {
      const isUserEdited = order === 13;
      await testDb.stations.add({
        id: `old-st-${order}`,
        setId,
        order,
        title: isUserEdited ? 'Trạm người dùng tự sửa' : `Trạm nháp cũ ${order}`,
        imageId: null,
        annotations: [],
        questions: isUserEdited
          ? [
              {
                id: 'custom-q-1',
                prompt: 'Câu tự thêm',
                correctAnswer: 'Đáp án riêng',
                acceptedAnswers: [],
                distractors: [],
              },
            ]
          : [],
        explanation: '',
        needsReview: false,
        consecutiveCorrect: 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    await seedSampleDataIfEmpty(testDb);

    for (const order of patchOrders) {
      const updated = await testDb.stations.get(`old-st-${order}`);
      expect(updated).toBeDefined();
      if (order === 13) {
        expect(updated?.title).toBe('Trạm người dùng tự sửa');
        expect(updated?.questions).toHaveLength(1);
        expect(updated?.questions[0].correctAnswer).toBe('Đáp án riêng');
      } else {
        expect(updated?.questions).toHaveLength(expectedCounts[order]);
        expect(updated?.imageId).not.toBeNull();
        expect(updated?.title).not.toContain('Chưa đánh số');
      }
    }

    await testDb.delete();
  });
});

describe('Chuỗi ngày ôn thi, Huy hiệu Clawd & Tích-tắc 10s cuối', () => {
  const makeSession = (
    id: string,
    completedAt: number,
    opts?: {
      mode?: 'paper' | 'typing' | 'mcq';
      correctCount?: number;
      totalQuestions?: number;
      stationCount?: number;
      isOnlineSession?: boolean;
      answers?: string[];
    },
  ): ExamSession => {
    const totalQuestions = opts?.totalQuestions ?? 10;
    const correctCount = opts?.correctCount ?? 8;
    const stationCount = opts?.stationCount ?? 10;
    const answers = opts?.answers ?? [];
    return {
      id,
      setId: 'set-1',
      setName: 'Bộ giải phẫu test',
      mode: opts?.mode ?? 'mcq',
      isReviewSession: false,
      isOnlineSession: opts?.isOnlineSession ?? false,
      startedAt: completedAt - 60_000,
      completedAt,
      stationOrder: Array.from({ length: stationCount }, (_, i) => `st-${i + 1}`),
      stationResults: [
        {
          stationId: 'st-1',
          stationTitle: 'Trạm 1',
          imageId: null,
          annotations: [],
          explanation: '',
          questionResults: answers.map((ans, idx) => ({
            questionId: `q-${idx}`,
            prompt: `Chi tiết (${idx + 1})`,
            correctAnswer: ans,
            acceptedAnswers: [],
            isCorrect: true,
          })),
        },
      ],
      correctCount,
      totalQuestions,
      score: totalQuestions > 0 ? correctCount / totalQuestions : 0,
    };
  };

  it('tính chính xác currentStreak, longestStreak, lịch 7 ngày và mở khóa đúng huy hiệu Clawd', () => {
    const day0 = new Date(2026, 11, 25, 14, 0, 0).getTime(); // 25/12/2026 14:00
    const dayMinus1 = new Date(2026, 11, 24, 23, 30, 0).getTime(); // 24/12/2026 23:30 (Cú đêm!)
    const dayMinus2 = new Date(2026, 11, 23, 10, 0, 0).getTime(); // 23/12/2026 10:00

    const s1 = makeSession('s1', dayMinus2, {
      mode: 'typing',
      correctCount: 9,
      totalQuestions: 10,
      stationCount: 10,
      answers: Array.from({ length: 25 }, () => 'Động mạch cảnh ngoài'),
    });
    const s2 = makeSession('s2', dayMinus1, {
      mode: 'mcq',
      correctCount: 10,
      totalQuestions: 10,
      stationCount: 10,
      isOnlineSession: true,
      answers: Array.from({ length: 20 }, () => 'Thần kinh mặt'),
    });
    const s3 = makeSession('s3', day0, {
      mode: 'paper',
      correctCount: 7,
      totalQuestions: 10,
      stationCount: 80,
    });

    const profile = computeStudyProfile([s1, s2, s3], day0);

    expect(profile.currentStreak).toBe(3);
    expect(profile.longestStreak).toBe(3);
    expect(profile.studiedToday).toBe(true);
    expect(profile.last7Days).toHaveLength(7);
    expect(profile.last7Days[6].isToday).toBe(true);
    expect(profile.last7Days[6].sessionsCount).toBe(1);
    expect(profile.totalStations).toBe(100);

    expect(profile.badges).toHaveLength(10);
    for (const b of profile.badges) {
      expect(isValidClawdGifId(b.gifId)).toBe(true);
    }

    const byId = new Map(profile.badges.map((b) => [b.id, b]));
    expect(byId.get('first_run')?.unlocked).toBe(true);
    expect(byId.get('perfect_score')?.unlocked).toBe(true);
    expect(byId.get('night_owl')?.unlocked).toBe(true);
    expect(byId.get('streak_3')?.unlocked).toBe(true);
    expect(byId.get('streak_7')?.unlocked).toBe(false);
    expect(byId.get('typing_master')?.unlocked).toBe(true);
    expect(byId.get('online_gladiator')?.unlocked).toBe(true);
    expect(byId.get('vascular_ace')?.unlocked).toBe(true);
    expect(byId.get('nerve_ace')?.unlocked).toBe(true);
    expect(byId.get('century_stations')?.unlocked).toBe(true);

    const newly = findNewlyUnlockedBadges([s1, s2], [s1, s2, s3], day0);
    const newlyIds = newly.map((b) => b.id);
    expect(newlyIds).toContain('streak_3');
    expect(newlyIds).toContain('century_stations');
    expect(newlyIds).not.toContain('first_run');
  });

  it('giữ chuỗi từ hôm qua khi hôm nay chưa làm bài và đặt về 0 nếu bỏ cách > 1 ngày', () => {
    const today = new Date(2026, 11, 25, 9, 0, 0).getTime();
    const yesterday = new Date(2026, 11, 24, 20, 0, 0).getTime();
    const threeDaysAgo = new Date(2026, 11, 22, 15, 0, 0).getTime();

    const activeYesterday = computeStudyProfile([makeSession('y1', yesterday)], today);
    expect(activeYesterday.studiedToday).toBe(false);
    expect(activeYesterday.currentStreak).toBe(1);

    const broken = computeStudyProfile([makeSession('old1', threeDaysAgo)], today);
    expect(broken.currentStreak).toBe(0);
    expect(broken.longestStreak).toBe(1);
  });

  it('playUrgentTick an toàn khi tắt tiếng, ngoài ngưỡng 1..10s hoặc không có AudioContext', () => {
    expect(() => playUrgentTick(10, false, true)).not.toThrow();
    expect(() => playUrgentTick(3, false, true)).not.toThrow();
    expect(() => playUrgentTick(11, false, true)).not.toThrow();
    expect(() => playUrgentTick(0, false, true)).not.toThrow();
    expect(() => playUrgentTick(5, true, true)).not.toThrow();
    expect(() => playUrgentTick(5, false, false)).not.toThrow();
  });
});
