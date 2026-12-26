import { db, type ChayTramDatabase } from './database';
import { generateId, type Question, type Station, type StationSet } from '../types';
import {
  DEFAULT_SET_NAME,
  DEFAULT_STATIONS,
  SET_2_NAME,
  SET_2_STATIONS,
  SET_3_NAME,
  SET_3_STATIONS,
  type DefaultStationSpec,
} from '../shared/defaultCatalog';

export { DEFAULT_SET_NAME, SET_2_NAME, SET_3_NAME };

const PREVIOUS_DEFAULT_NAMES = new Set([
  'Bộ trạm giải phẫu - sinh học (Dữ liệu mẫu)',
  'Ôn tập thực hành lâm sàng - Giải phẫu Đầu Mặt Cổ (14 hình đánh số)',
]);

const SET_1_PATCH_V2_FLAG = 'kianaosce_upgraded_set1_v2';
const SET_1_PATCH_V2_ORDERS = [1, 3, 13, 17, 18, 19, 20, 21];
const SET_2_SEEDED_FLAG = 'kianaosce_seeded_set2_v1';
const SET_3_SEEDED_FLAG = 'kianaosce_seeded_set3_v1';

async function fetchImageBlobOrFallback(path: string, fallbackTitle: string): Promise<Blob> {
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
      const resolvedPath = `${base}/${path.replace(/^\//, '')}`;
      const res = await fetch(resolvedPath);
      if (res.ok) {
        return await res.blob();
      }
    } catch {
      // Fallback trong môi trường unit test Node
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#ffffff"/><text x="400" y="250" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#334155">${fallbackTitle}</text></svg>`;
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}

async function insertSetFromSpecs(
  database: ChayTramDatabase,
  setName: string,
  order: number,
  specs: DefaultStationSpec[],
): Promise<void> {
  const now = Date.now();
  const setId = generateId();

  const stationSet: StationSet = {
    id: setId,
    name: setName,
    order,
    isSample: false,
    createdAt: now,
    updatedAt: now,
  };

  const imageRecords: Array<{ id: string; blob: Blob; mimeType: string; createdAt: number }> = [];
  const stationRecords: Station[] = [];

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const imageId = generateId();
    const blob = await fetchImageBlobOrFallback(spec.imagePath, spec.title);
    imageRecords.push({
      id: imageId,
      blob,
      mimeType: blob.type || 'image/webp',
      createdAt: now,
    });

    const questions: Question[] = spec.items.map((item) => ({
      id: generateId(),
      prompt: `Chi tiết số (${item.num}) là cấu trúc nào?`,
      correctAnswer: item.answer,
      acceptedAnswers: item.accepted ?? [],
      distractors: [],
    }));

    stationRecords.push({
      id: generateId(),
      setId,
      order: i,
      title: spec.title,
      imageId,
      annotations: [],
      questions,
      explanation: '',
      needsReview: false,
      consecutiveCorrect: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  await database.transaction(
    'rw',
    database.stationSets,
    database.stations,
    database.images,
    async () => {
      await database.stationSets.add(stationSet);
      await database.images.bulkAdd(imageRecords);
      await database.stations.bulkAdd(stationRecords);
    },
  );
}

export async function seedSampleDataIfEmpty(database: ChayTramDatabase = db): Promise<void> {
  const existingSets = await database.stationSets.toArray();

  // Tự động nâng cấp nếu người dùng chỉ đang có bộ mặc định cũ (3 hình hoặc 14 hình)
  if (existingSets.length === 1 && PREVIOUS_DEFAULT_NAMES.has(existingSets[0].name)) {
    const oldSetId = existingSets[0].id;
    await database.transaction(
      'rw',
      database.stationSets,
      database.stations,
      database.images,
      async () => {
        const oldStations = await database.stations.where('setId').equals(oldSetId).toArray();
        const oldImgIds = oldStations
          .map((s) => s.imageId)
          .filter((id): id is string => id !== null);
        if (oldImgIds.length > 0) {
          await database.images.bulkDelete(oldImgIds);
        }
        await database.stations.where('setId').equals(oldSetId).delete();
        await database.stationSets.delete(oldSetId);
      },
    );
    await insertSetFromSpecs(database, DEFAULT_SET_NAME, 0, DEFAULT_STATIONS);
  } else if (existingSets.length === 0) {
    await insertSetFromSpecs(database, DEFAULT_SET_NAME, 0, DEFAULT_STATIONS);
  }

  // Tự động vá 8 trạm mới được ghép ảnh & đáp án (trang 3, 5, 15, 19–23) cho người dùng cũ chưa có
  // Chỉ cập nhật trạm đang trống câu hỏi để không ghi đè dữ liệu người dùng tự biên soạn
  const hasSet1PatchV2Flag =
    typeof window !== 'undefined' &&
    typeof window.localStorage !== 'undefined' &&
    window.localStorage.getItem(SET_1_PATCH_V2_FLAG) === '1';

  const setsAfterSet1 = await database.stationSets.toArray();
  const defaultSet = setsAfterSet1.find((s) => s.name === DEFAULT_SET_NAME);

  if (defaultSet && !hasSet1PatchV2Flag) {
    const existingSet1Stations = await database.stations
      .where('setId')
      .equals(defaultSet.id)
      .toArray();
    const byOrder = new Map(existingSet1Stations.map((st) => [st.order, st]));
    const now = Date.now();

    for (const order of SET_1_PATCH_V2_ORDERS) {
      const station = byOrder.get(order);
      const spec = DEFAULT_STATIONS[order];
      if (!station || !spec || spec.items.length === 0 || station.questions.length > 0) {
        continue;
      }

      const blob = await fetchImageBlobOrFallback(spec.imagePath, spec.title);
      const mimeType = blob.type || 'image/webp';
      const targetImageId = station.imageId ?? generateId();
      const questions: Question[] = spec.items.map((item) => ({
        id: generateId(),
        prompt: `Chi tiết số (${item.num}) là cấu trúc nào?`,
        correctAnswer: item.answer,
        acceptedAnswers: item.accepted ?? [],
        distractors: [],
      }));

      await database.transaction('rw', database.stations, database.images, async () => {
        await database.images.put({
          id: targetImageId,
          blob,
          mimeType,
          createdAt: now,
        });
        await database.stations.update(station.id, {
          title: spec.title,
          imageId: targetImageId,
          questions,
          updatedAt: now,
        });
      });
    }

    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(SET_1_PATCH_V2_FLAG, '1');
    }
  }

  // Tự động nạp Bộ trạm số 2 (19 hình) cho cả người dùng mới và người dùng cũ chưa có bộ này
  const currentSets = await database.stationSets.toArray();
  const hasSet2 = currentSets.some((s) => s.name === SET_2_NAME);
  const alreadySeededFlag =
    typeof window !== 'undefined' &&
    typeof window.localStorage !== 'undefined' &&
    window.localStorage.getItem(SET_2_SEEDED_FLAG) === '1';

  if (!hasSet2 && (!alreadySeededFlag || existingSets.length === 0)) {
    const nextOrder =
      currentSets.length > 0 ? Math.max(...currentSets.map((s) => s.order)) + 1 : 0;
    await insertSetFromSpecs(database, SET_2_NAME, nextOrder, SET_2_STATIONS);
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(SET_2_SEEDED_FLAG, '1');
    }
  }

  // Tự động nạp Bộ trạm số 3 (Test nội bộ 2026 - Đề 2 FA Quiz, 7 hình / 177 câu) cho cả người dùng mới và cũ
  const setsAfterSet2 = await database.stationSets.toArray();
  const hasSet3 = setsAfterSet2.some((s) => s.name === SET_3_NAME);
  const alreadySeededSet3Flag =
    typeof window !== 'undefined' &&
    typeof window.localStorage !== 'undefined' &&
    window.localStorage.getItem(SET_3_SEEDED_FLAG) === '1';

  if (!hasSet3 && (!alreadySeededSet3Flag || existingSets.length === 0)) {
    const nextOrder =
      setsAfterSet2.length > 0 ? Math.max(...setsAfterSet2.map((s) => s.order)) + 1 : 0;
    await insertSetFromSpecs(database, SET_3_NAME, nextOrder, SET_3_STATIONS);
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(SET_3_SEEDED_FLAG, '1');
    }
  }
}
