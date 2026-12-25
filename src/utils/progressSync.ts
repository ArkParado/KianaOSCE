import { db, type ChayTramDatabase } from '../db/database';
import type {
  ProgressSyncPayload,
  ProgressSyncReviewStatus,
} from '../shared/onlineProtocol';
import type { ExamSession } from '../types';

const MAX_SYNC_SESSIONS = 200;

function normalizeStationKey(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Đóng gói snapshot tiến độ nhẹ (không kèm Blob ảnh) để đồng bộ từ Laptop ↔ Điện thoại.
 */
export async function buildProgressSyncPayload(
  database: ChayTramDatabase = db,
  preferences?: ProgressSyncPayload['preferences'],
): Promise<ProgressSyncPayload> {
  const [sessionsRaw, stations] = await Promise.all([
    database.examSessions.orderBy('completedAt').reverse().toArray(),
    database.stations.toArray(),
  ]);

  const strippedSessions: ExamSession[] = sessionsRaw
    .slice(0, MAX_SYNC_SESSIONS)
    .map((s) => ({
      ...s,
      stationResults: s.stationResults.map((sr) => ({
        ...sr,
        imageId: null, // Không đồng bộ imageId cục bộ vì thiết bị đích có ID khác
      })),
    }));

  const reviewByKey = new Map<string, ProgressSyncReviewStatus>();
  for (const st of stations) {
    if (!st.needsReview && st.consecutiveCorrect === 0) continue;
    const key = normalizeStationKey(st.title);
    if (!key) continue;
    const prev = reviewByKey.get(key);
    if (!prev || st.updatedAt >= prev.updatedAt) {
      reviewByKey.set(key, {
        stationTitleKey: key,
        needsReview: Boolean(st.needsReview),
        consecutiveCorrect: Math.max(0, Number(st.consecutiveCorrect) || 0),
        updatedAt: Number(st.updatedAt) || Date.now(),
      });
    }
  }

  return {
    app: 'kianaosce-sync',
    version: 1,
    exportedAt: Date.now(),
    sessions: strippedSessions,
    reviewStatuses: [...reviewByKey.values()],
    ...(preferences ? { preferences } : {}),
  };
}

/**
 * Gộp an toàn snapshot tiến độ từ thiết bị khác vào IndexedDB hiện tại (không xóa dữ liệu cũ, chống trùng session).
 */
export async function mergeProgressSyncPayload(
  payload: ProgressSyncPayload,
  database: ChayTramDatabase = db,
): Promise<{
  addedSessions: number;
  skippedSessions: number;
  updatedReviewStations: number;
}> {
  if (!payload || payload.app !== 'kianaosce-sync' || payload.version !== 1) {
    throw new Error('Gói dữ liệu đồng bộ không đúng định dạng.');
  }

  const incomingSessions = Array.isArray(payload.sessions)
    ? (payload.sessions as ExamSession[])
    : [];
  const incomingReviews = Array.isArray(payload.reviewStatuses)
    ? payload.reviewStatuses
    : [];

  let addedSessions = 0;
  let skippedSessions = 0;
  let updatedReviewStations = 0;

  await database.transaction(
    'rw',
    database.examSessions,
    database.stations,
    async () => {
      const existingSessions = await database.examSessions.toArray();
      const existingIds = new Set(existingSessions.map((s) => s.id));
      const existingSignatures = new Set(
        existingSessions.map((s) => `${s.setName}|${s.mode}|${s.completedAt}|${s.correctCount}`),
      );

      for (const s of incomingSessions) {
        if (!s || typeof s !== 'object' || typeof s.id !== 'string') continue;
        const sig = `${s.setName}|${s.mode}|${s.completedAt}|${s.correctCount}`;
        if (existingIds.has(s.id) || existingSignatures.has(sig)) {
          skippedSessions++;
          continue;
        }
        const safeSession: ExamSession = {
          ...s,
          stationResults: Array.isArray(s.stationResults)
            ? s.stationResults.map((sr) => ({
                ...sr,
                imageId: null,
              }))
            : [],
        };
        await database.examSessions.put(safeSession);
        existingIds.add(s.id);
        existingSignatures.add(sig);
        addedSessions++;
      }

      if (incomingReviews.length > 0) {
        const reviewMap = new Map<string, ProgressSyncReviewStatus>();
        for (const r of incomingReviews) {
          if (!r || typeof r.stationTitleKey !== 'string') continue;
          reviewMap.set(normalizeStationKey(r.stationTitleKey), r);
        }

        const localStations = await database.stations.toArray();
        for (const st of localStations) {
          const incoming = reviewMap.get(normalizeStationKey(st.title));
          if (!incoming) continue;
          if (incoming.updatedAt > (st.updatedAt ?? 0)) {
            await database.stations.update(st.id, {
              needsReview: Boolean(incoming.needsReview),
              consecutiveCorrect: Math.max(0, Number(incoming.consecutiveCorrect) || 0),
              updatedAt: incoming.updatedAt,
            });
            updatedReviewStations++;
          }
        }
      }
    },
  );

  return { addedSessions, skippedSessions, updatedReviewStations };
}
