import { db } from '../db/database';
import { createStation, createStationSet, saveImageBlob, updateStation } from '../db/repository';
import type { PersonalStationReview } from '../shared/onlineProtocol';
import { generateId } from '../types';
import { resolveOnlineImageUrl } from './onlineConfig';

export const ONLINE_WRONG_SET_NAME = 'Câu sai từ Thi đấu Online';

export interface SyncWrongOfflineResult {
  matchedExisting: number;
  createdCustom: number;
  totalSynced: number;
}

export async function syncOnlineWrongItemsToOffline(
  roomCode: string,
  serverUrl: string,
  wrongItems: PersonalStationReview[],
): Promise<SyncWrongOfflineResult> {
  if (wrongItems.length === 0) {
    return { matchedExisting: 0, createdCustom: 0, totalSynced: 0 };
  }

  const allStations = await db.stations.toArray();
  const byTitle = new Map(allStations.map((s) => [s.title.trim().toLowerCase(), s]));

  let matchedExisting = 0;
  let createdCustom = 0;
  let wrongSetId: string | null = null;
  const existingWrongSetKeys = new Set<string>();

  const ensureWrongSet = async () => {
    if (wrongSetId) return wrongSetId;
    const allSets = await db.stationSets.toArray();
    const existingSet = allSets.find(
      (s) => s.name.trim().toLowerCase() === ONLINE_WRONG_SET_NAME.toLowerCase(),
    );
    if (existingSet) {
      wrongSetId = existingSet.id;
    } else {
      const created = await createStationSet(ONLINE_WRONG_SET_NAME);
      wrongSetId = created.id;
    }
    const itemsInSet = await db.stations.where('setId').equals(wrongSetId).toArray();
    for (const st of itemsInSet) {
      const firstAns = st.questions[0]?.correctAnswer?.trim().toLowerCase() ?? '';
      existingWrongSetKeys.add(`${st.title.trim().toLowerCase()}::${firstAns}`);
    }
    return wrongSetId;
  };

  for (const item of wrongItems) {
    const titleKey = item.stationTitle.trim().toLowerCase();
    const localMatch = byTitle.get(titleKey);
    if (localMatch) {
      await updateStation(localMatch.id, {
        needsReview: true,
        consecutiveCorrect: 0,
      });
      matchedExisting++;
      continue;
    }

    // Trạm từ bộ đề tự tạo (hoặc không có bản khớp tên) -> lưu vào bộ "Câu sai từ Thi đấu Online"
    const targetSetId = await ensureWrongSet();
    const dedupeKey = `${titleKey}::${item.correctAnswer.trim().toLowerCase()}`;
    if (existingWrongSetKeys.has(dedupeKey)) {
      const dup = (await db.stations.where('setId').equals(targetSetId).toArray()).find(
        (st) =>
          st.title.trim().toLowerCase() === titleKey &&
          (st.questions[0]?.correctAnswer?.trim().toLowerCase() ?? '') ===
            item.correctAnswer.trim().toLowerCase(),
      );
      if (dup) {
        await updateStation(dup.id, { needsReview: true, consecutiveCorrect: 0 });
      }
      matchedExisting++;
      continue;
    }

    let imageId: string | null = null;
    if (item.imagePath) {
      try {
        const res = await fetch(resolveOnlineImageUrl(item.imagePath, serverUrl));
        if (res.ok) {
          const blob = await res.blob();
          imageId = await saveImageBlob(blob);
        }
      } catch {
        // Bỏ qua lỗi tải ảnh nếu mất mạng — vẫn lưu câu hỏi để ôn lại
      }
    }

    const created = await createStation(targetSetId, {
      title: `${item.stationTitle} (${roomCode})`,
      imageId,
      questions: [
        {
          id: generateId(),
          prompt: item.prompt,
          correctAnswer: item.correctAnswer,
          acceptedAnswers: item.acceptedAnswers,
          distractors: (item.choices ?? []).filter(
            (c) => c.trim().toLowerCase() !== item.correctAnswer.trim().toLowerCase(),
          ),
        },
      ],
      explanation: item.yourAnswer?.trim()
        ? `Câu sai trong phòng Online ${roomCode} (bạn đã trả lời: ${item.yourAnswer}).`
        : `Câu bỏ trống trong phòng Online ${roomCode}.`,
    });
    await updateStation(created.id, { needsReview: true, consecutiveCorrect: 0 });
    existingWrongSetKeys.add(dedupeKey);
    createdCustom++;
  }

  return {
    matchedExisting,
    createdCustom,
    totalSynced: matchedExisting + createdCustom,
  };
}
