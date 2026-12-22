import { db, type ChayTramDatabase } from './database';
import {
  generateId,
  type ExamSession,
  type ImageAnnotation,
  type Question,
  type Station,
  type StationSet,
} from '../types';
import { computeNextReviewState } from '../utils/reviewStatus';

export async function listStationSets(database: ChayTramDatabase = db): Promise<StationSet[]> {
  return database.stationSets.orderBy('order').toArray();
}

export async function createStationSet(
  name: string,
  database: ChayTramDatabase = db,
): Promise<StationSet> {
  const existing = await database.stationSets.toArray();
  const maxOrder = existing.reduce((max, s) => Math.max(max, s.order), -1);
  const now = Date.now();
  const newSet: StationSet = {
    id: generateId(),
    name: name.trim() || 'Bộ trạm mới',
    order: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
  };
  await database.stationSets.add(newSet);
  return newSet;
}

export async function updateStationSet(
  id: string,
  updates: Partial<Pick<StationSet, 'name' | 'order'>>,
  database: ChayTramDatabase = db,
): Promise<void> {
  await database.stationSets.update(id, {
    ...updates,
    updatedAt: Date.now(),
  });
}

export async function deleteStationSet(
  id: string,
  database: ChayTramDatabase = db,
): Promise<void> {
  await database.transaction(
    'rw',
    database.stationSets,
    database.stations,
    database.images,
    async () => {
      const stations = await database.stations.where('setId').equals(id).toArray();
      const imageIds = stations
        .map((s) => s.imageId)
        .filter((imgId): imgId is string => imgId !== null);
      if (imageIds.length > 0) {
        // Only delete images not referenced by other stations or exam sessions
        await database.images.bulkDelete(imageIds);
      }
      await database.stations.where('setId').equals(id).delete();
      await database.stationSets.delete(id);
    },
  );
}

export async function duplicateStationSet(
  id: string,
  database: ChayTramDatabase = db,
): Promise<StationSet | null> {
  const original = await database.stationSets.get(id);
  if (!original) return null;

  const existing = await database.stationSets.toArray();
  const maxOrder = existing.reduce((max, s) => Math.max(max, s.order), -1);
  const now = Date.now();
  const copySet: StationSet = {
    id: generateId(),
    name: `${original.name} (Bản sao)`,
    order: maxOrder + 1,
    createdAt: now,
    updatedAt: now,
  };

  const originalStations = await database.stations
    .where('setId')
    .equals(id)
    .sortBy('order');

  await database.transaction(
    'rw',
    database.stationSets,
    database.stations,
    database.images,
    async () => {
      await database.stationSets.add(copySet);
      for (const st of originalStations) {
        let newImageId: string | null = null;
        if (st.imageId) {
          const img = await database.images.get(st.imageId);
          if (img) {
            newImageId = generateId();
            await database.images.add({
              id: newImageId,
              blob: img.blob,
              mimeType: img.mimeType,
              createdAt: now,
            });
          }
        }
        await database.stations.add({
          ...st,
          id: generateId(),
          setId: copySet.id,
          imageId: newImageId,
          annotations: st.annotations.map((a) => ({ ...a, id: generateId() })),
          questions: st.questions.map((q) => ({
            ...q,
            id: generateId(),
            acceptedAnswers: [...q.acceptedAnswers],
            distractors: [...q.distractors],
          })),
          needsReview: false,
          consecutiveCorrect: 0,
          createdAt: now,
          updatedAt: now,
        });
      }
    },
  );

  return copySet;
}

export async function reorderStationSets(
  orderedIds: string[],
  database: ChayTramDatabase = db,
): Promise<void> {
  const now = Date.now();
  await database.transaction('rw', database.stationSets, async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await database.stationSets.update(orderedIds[i], { order: i, updatedAt: now });
    }
  });
}

export async function listStationsBySet(
  setId: string,
  database: ChayTramDatabase = db,
): Promise<Station[]> {
  return database.stations.where('setId').equals(setId).sortBy('order');
}

export async function listAllStations(database: ChayTramDatabase = db): Promise<Station[]> {
  return database.stations.toArray();
}

export async function saveImageBlob(
  blob: Blob,
  database: ChayTramDatabase = db,
): Promise<string> {
  const id = generateId();
  await database.images.add({
    id,
    blob,
    mimeType: blob.type || 'image/png',
    createdAt: Date.now(),
  });
  return id;
}

export async function getImageBlob(
  imageId: string | null,
  database: ChayTramDatabase = db,
): Promise<Blob | null> {
  if (!imageId) return null;
  const img = await database.images.get(imageId);
  return img ? img.blob : null;
}

export async function createStation(
  setId: string,
  data: {
    title?: string;
    imageId?: string | null;
    annotations?: ImageAnnotation[];
    questions?: Question[];
    explanation?: string;
  } = {},
  database: ChayTramDatabase = db,
): Promise<Station> {
  const existing = await database.stations.where('setId').equals(setId).toArray();
  const maxOrder = existing.reduce((max, s) => Math.max(max, s.order), -1);
  const now = Date.now();
  const station: Station = {
    id: generateId(),
    setId,
    order: maxOrder + 1,
    title: data.title?.trim() || `Trạm ${existing.length + 1}`,
    imageId: data.imageId ?? null,
    annotations: data.annotations ?? [],
    questions: data.questions ?? [],
    explanation: data.explanation ?? '',
    needsReview: false,
    consecutiveCorrect: 0,
    createdAt: now,
    updatedAt: now,
  };
  await database.stations.add(station);
  return station;
}

export async function updateStation(
  id: string,
  updates: Partial<
    Pick<
      Station,
      | 'title'
      | 'imageId'
      | 'annotations'
      | 'questions'
      | 'explanation'
      | 'order'
      | 'needsReview'
      | 'consecutiveCorrect'
    >
  >,
  database: ChayTramDatabase = db,
): Promise<void> {
  await database.stations.update(id, {
    ...updates,
    updatedAt: Date.now(),
  });
}

export async function deleteStation(
  id: string,
  database: ChayTramDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.stations, database.images, async () => {
    const st = await database.stations.get(id);
    if (st?.imageId) {
      await database.images.delete(st.imageId);
    }
    await database.stations.delete(id);
  });
}

export async function duplicateStation(
  id: string,
  database: ChayTramDatabase = db,
): Promise<Station | null> {
  const original = await database.stations.get(id);
  if (!original) return null;

  const siblings = await database.stations.where('setId').equals(original.setId).toArray();
  const maxOrder = siblings.reduce((max, s) => Math.max(max, s.order), -1);
  const now = Date.now();

  let newImageId: string | null = null;
  if (original.imageId) {
    const img = await database.images.get(original.imageId);
    if (img) {
      newImageId = generateId();
      await database.images.add({
        id: newImageId,
        blob: img.blob,
        mimeType: img.mimeType,
        createdAt: now,
      });
    }
  }

  const copy: Station = {
    ...original,
    id: generateId(),
    order: maxOrder + 1,
    title: `${original.title} (Bản sao)`,
    imageId: newImageId,
    annotations: original.annotations.map((a) => ({ ...a, id: generateId() })),
    questions: original.questions.map((q) => ({
      ...q,
      id: generateId(),
      acceptedAnswers: [...q.acceptedAnswers],
      distractors: [...q.distractors],
    })),
    needsReview: false,
    consecutiveCorrect: 0,
    createdAt: now,
    updatedAt: now,
  };
  await database.stations.add(copy);
  return copy;
}

export async function reorderStations(
  orderedIds: string[],
  database: ChayTramDatabase = db,
): Promise<void> {
  const now = Date.now();
  await database.transaction('rw', database.stations, async () => {
    for (let i = 0; i < orderedIds.length; i++) {
      await database.stations.update(orderedIds[i], { order: i, updatedAt: now });
    }
  });
}

export async function saveCompletedExamSession(
  session: ExamSession,
  database: ChayTramDatabase = db,
): Promise<void> {
  await database.transaction('rw', database.examSessions, database.stations, async () => {
    await database.examSessions.add(session);
    for (const sr of session.stationResults) {
      const station = await database.stations.get(sr.stationId);
      if (!station) continue;
      const allCorrect =
        sr.questionResults.length > 0 && sr.questionResults.every((q) => q.isCorrect);
      const nextState = computeNextReviewState(
        {
          needsReview: station.needsReview,
          consecutiveCorrect: station.consecutiveCorrect,
        },
        allCorrect,
      );
      await database.stations.update(station.id, {
        needsReview: nextState.needsReview,
        consecutiveCorrect: nextState.consecutiveCorrect,
        updatedAt: Date.now(),
      });
    }
  });
}

export async function listExamSessions(database: ChayTramDatabase = db): Promise<ExamSession[]> {
  return database.examSessions.orderBy('completedAt').reverse().toArray();
}

export async function deleteExamSession(
  id: string,
  database: ChayTramDatabase = db,
): Promise<void> {
  await database.examSessions.delete(id);
}
