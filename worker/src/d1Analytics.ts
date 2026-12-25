import type { GradedCrowdStatItem } from '../../src/shared/conveyorEngine';
import type { CrowdTrapItem } from '../../src/shared/onlineProtocol';

const BATCH_SIZE = 40;

/**
 * Cộng dồn số lượt làm & số lượt sai của từng chi tiết giải phẫu built-in vào D1 (ẩn danh hoàn toàn).
 */
export async function recordCrowdItemsToD1(
  db: D1Database,
  items: GradedCrowdStatItem[],
  nowMs: number = Date.now(),
): Promise<void> {
  if (!items || items.length === 0) return;

  // Gom nhóm theo itemKey để giảm số câu lệnh SQL batch gửi xuống D1
  const aggregated = new Map<
    string,
    {
      itemKey: string;
      imagePath: string;
      detailNum: number;
      stationTitle: string;
      correctAnswer: string;
      totalInc: number;
      wrongInc: number;
    }
  >();

  for (const item of items) {
    if (!item.itemKey || !item.imagePath || item.imagePath.startsWith('/api/')) continue;
    const prev = aggregated.get(item.itemKey);
    if (prev) {
      prev.totalInc += 1;
      prev.wrongInc += item.isCorrect ? 0 : 1;
    } else {
      aggregated.set(item.itemKey, {
        itemKey: item.itemKey,
        imagePath: item.imagePath,
        detailNum: item.detailNum,
        stationTitle: item.stationTitle.slice(0, 120),
        correctAnswer: item.correctAnswer.slice(0, 160),
        totalInc: 1,
        wrongInc: item.isCorrect ? 0 : 1,
      });
    }
  }

  const rows = [...aggregated.values()];
  if (rows.length === 0) return;

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const chunk = rows.slice(i, i + BATCH_SIZE);
    const statements = chunk.map((r) =>
      db
        .prepare(
          `INSERT INTO item_difficulty_stats (
            item_key, image_path, detail_num, station_title, correct_answer,
            total_attempts, wrong_count, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(item_key) DO UPDATE SET
            total_attempts = total_attempts + excluded.total_attempts,
            wrong_count = wrong_count + excluded.wrong_count,
            station_title = excluded.station_title,
            correct_answer = excluded.correct_answer,
            updated_at = excluded.updated_at`,
        )
        .bind(
          r.itemKey,
          r.imagePath,
          r.detailNum,
          r.stationTitle,
          r.correctAnswer,
          r.totalInc,
          r.wrongInc,
          nowMs,
        ),
    );
    await db.batch(statements);
  }
}

interface RawTrapRow {
  item_key: string;
  image_path: string;
  detail_num: number;
  station_title: string;
  correct_answer: string;
  total_attempts: number;
  wrong_count: number;
  updated_at: number;
}

export async function queryCrowdTraps(
  db: D1Database,
  limit: number = 20,
  minAttempts: number = 2,
): Promise<{
  items: CrowdTrapItem[];
  totalRecordedAnswers: number;
  byKey: Record<string, { totalAttempts: number; wrongCount: number; wrongRatePercent: number }>;
}> {
  const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));
  const safeMin = Math.max(1, Math.round(minAttempts));

  const totalsRow = await db
    .prepare('SELECT COALESCE(SUM(total_attempts), 0) AS total_sum FROM item_difficulty_stats')
    .first<{ total_sum: number }>();

  let result = await db
    .prepare(
      `SELECT item_key, image_path, detail_num, station_title, correct_answer,
              total_attempts, wrong_count, updated_at
       FROM item_difficulty_stats
       WHERE wrong_count > 0 AND total_attempts >= ?
       ORDER BY (CAST(wrong_count AS REAL) / total_attempts) DESC,
                wrong_count DESC,
                total_attempts DESC
       LIMIT ?`,
    )
    .bind(safeMin, safeLimit)
    .all<RawTrapRow>();

  // Nếu dữ liệu mới khởi tạo chưa đủ ngưỡng minAttempts, fallback lấy mọi mục có ít nhất 1 lượt sai
  if ((result.results ?? []).length === 0 && safeMin > 1) {
    result = await db
      .prepare(
        `SELECT item_key, image_path, detail_num, station_title, correct_answer,
                total_attempts, wrong_count, updated_at
         FROM item_difficulty_stats
         WHERE wrong_count > 0
         ORDER BY (CAST(wrong_count AS REAL) / total_attempts) DESC,
                  wrong_count DESC,
                  total_attempts DESC
         LIMIT ?`,
      )
      .bind(safeLimit)
      .all<RawTrapRow>();
  }

  const items: CrowdTrapItem[] = (result.results ?? []).map((row) => ({
    itemKey: row.item_key,
    imagePath: row.image_path,
    detailNum: row.detail_num,
    stationTitle: row.station_title,
    correctAnswer: row.correct_answer,
    totalAttempts: row.total_attempts,
    wrongCount: row.wrong_count,
    wrongRatePercent: Math.round((row.wrong_count / Math.max(1, row.total_attempts)) * 100),
    updatedAt: row.updated_at,
  }));

  const byKey: Record<
    string,
    { totalAttempts: number; wrongCount: number; wrongRatePercent: number }
  > = {};
  for (const item of items) {
    byKey[item.itemKey] = {
      totalAttempts: item.totalAttempts,
      wrongCount: item.wrongCount,
      wrongRatePercent: item.wrongRatePercent,
    };
  }

  return {
    items,
    totalRecordedAnswers: Number(totalsRow?.total_sum ?? 0),
    byKey,
  };
}
