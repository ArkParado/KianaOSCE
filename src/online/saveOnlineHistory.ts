import { db, type ChayTramDatabase } from '../db/database';
import { getOnlineDeckSummaries } from '../shared/defaultCatalog';
import type { OnlineRoomSnapshot } from '../shared/onlineProtocol';
import type { ExamSession, StationSessionResult } from '../types';
import { resolveOnlineImageUrl } from './onlineConfig';

function hashFingerprint(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function buildOnlineHistorySessionId(snapshot: OnlineRoomSnapshot): string {
  const review = snapshot.personalReview ?? [];
  const sig = review
    .map(
      (r) =>
        `${r.stationNumber}:${r.detailNumber}:${r.correctAnswer}:${r.yourAnswer ?? ''}:${r.isCorrect ? 1 : 0}`,
    )
    .join('|');
  const digest = hashFingerprint(
    `${snapshot.roomCode}|${snapshot.you.playerId}|${snapshot.settings.mode}|${snapshot.settings.deckId}|${sig}`,
  );
  return `online-${snapshot.roomCode}-${digest}`;
}

export function resolveOnlineDeckLabel(snapshot: OnlineRoomSnapshot): string {
  if (snapshot.settings.deckId === 'custom' && snapshot.customDeckSummary?.title) {
    return snapshot.customDeckSummary.title;
  }
  const found = getOnlineDeckSummaries().find((d) => d.id === snapshot.settings.deckId);
  return found?.label ?? 'Chạy trạm giải phẫu';
}

export interface SaveOnlineHistoryResult {
  saved: boolean;
  alreadyExists: boolean;
  sessionId: string | null;
}

/**
 * Lưu kết quả 1 lượt Thi đấu Online vào bảng `examSessions` (IndexedDB) để hiện chung
 * trên biểu đồ điểm & tab Lịch sử. Hàm có tính idempotent theo nội dung vòng thi.
 */
export async function saveOnlineSessionToHistory(
  snapshot: OnlineRoomSnapshot,
  serverUrl: string,
  database: ChayTramDatabase = db,
): Promise<SaveOnlineHistoryResult> {
  const personalReview = snapshot.personalReview ?? [];
  if (
    snapshot.phase !== 'results' ||
    snapshot.you.slot <= 0 ||
    personalReview.length === 0
  ) {
    return { saved: false, alreadyExists: false, sessionId: null };
  }

  const sessionId = buildOnlineHistorySessionId(snapshot);
  const existing = await database.examSessions.get(sessionId);
  if (existing) {
    return { saved: false, alreadyExists: true, sessionId };
  }

  const now = Date.now();
  const estDurationMs =
    snapshot.effectiveStationCount * snapshot.settings.stationDurationSec * 1000;
  const deckLabel = resolveOnlineDeckLabel(snapshot);

  const stationResults: StationSessionResult[] = personalReview.map((item) => {
    const stationId = `online-${snapshot.roomCode}-st${item.stationNumber}-d${item.detailNumber}`;
    return {
      stationId,
      stationTitle: `${item.stationTitle} — Chi tiết (${item.detailNumber})`,
      imageId: null,
      imageUrl: item.imagePath ? resolveOnlineImageUrl(item.imagePath, serverUrl) : null,
      annotations: [],
      explanation: '',
      questionResults: [
        {
          questionId: `${stationId}-q1`,
          prompt: item.prompt,
          correctAnswer: item.correctAnswer,
          acceptedAnswers: item.acceptedAnswers,
          selectedAnswer:
            snapshot.settings.mode === 'mcq' ? (item.yourAnswer ?? null) : undefined,
          typedAnswer:
            snapshot.settings.mode === 'typing' ? (item.yourAnswer ?? '') : undefined,
          choices: item.choices,
          isCorrect: item.isCorrect,
        },
      ],
    };
  });

  const correctCount = personalReview.filter((x) => x.isCorrect).length;
  const totalQuestions = personalReview.length;

  const session: ExamSession = {
    id: sessionId,
    setId: `online:${snapshot.settings.deckId}`,
    setName: `[Online • ${snapshot.roomCode}] ${deckLabel}`,
    mode: snapshot.settings.mode,
    isReviewSession: false,
    isOnlineSession: true,
    roomCode: snapshot.roomCode,
    startedAt: Math.max(0, now - estDurationMs),
    completedAt: now,
    stationOrder: stationResults.map((s) => s.stationId),
    stationResults,
    correctCount,
    totalQuestions,
    score: totalQuestions > 0 ? correctCount / totalQuestions : 0,
  };

  await database.examSessions.put(session);
  return { saved: true, alreadyExists: false, sessionId };
}
