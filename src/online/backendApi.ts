import { db, type ChayTramDatabase } from '../db/database';
import { getImageBlob } from '../db/repository';
import {
  normalizeDeckCode,
  normalizeSyncCode,
  type CrowdTrapItem,
  type DailyChallengePayload,
  type DailyLeaderboardEntry,
  type DailySubmitResponse,
  type OnlineExamMode,
  type ProgressSyncPayload,
  type PublicRoomListing,
  type SharedDeckMetadata,
} from '../shared/onlineProtocol';
import {
  generateId,
  getReadyQuestions,
  type ImageAnnotation,
  type Question,
  type Station,
  type StationSet,
} from '../types';
import { resolveOnlineImageUrl } from './onlineConfig';

const MAX_UPLOAD_STATIONS = 20;
const MAX_TARGET_DATA_URL_CHARS = 490_000;

function extractBaseUrl(serverUrl: string): string {
  return serverUrl.trim().replace(/\/+$/, '');
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // ignore
  }
  return fallback;
}

export async function fetchPublicRooms(serverUrl: string): Promise<PublicRoomListing[]> {
  const base = extractBaseUrl(serverUrl);
  if (!base) return [];
  const res = await fetch(`${base}/api/rooms/public`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể tải danh sách phòng công khai.'));
  }
  const data = (await res.json()) as { rooms?: PublicRoomListing[] };
  return Array.isArray(data.rooms) ? data.rooms : [];
}

export async function downloadRoomResultsCsv(
  serverUrl: string,
  roomCode: string,
  token: string,
): Promise<string> {
  const base = extractBaseUrl(serverUrl);
  const res = await fetch(
    `${base}/api/rooms/${encodeURIComponent(roomCode)}/results.csv?token=${encodeURIComponent(token)}`,
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể xuất file CSV bảng điểm.'));
  }
  return res.text();
}

export async function fetchDailyChallenge(
  serverUrl: string,
  mode: OnlineExamMode,
): Promise<DailyChallengePayload> {
  const base = extractBaseUrl(serverUrl);
  const res = await fetch(`${base}/api/daily?mode=${encodeURIComponent(mode)}`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể tải đề Thử thách Hằng Ngày.'));
  }
  return (await res.json()) as DailyChallengePayload;
}

export async function fetchDailyLeaderboard(
  serverUrl: string,
  mode: OnlineExamMode,
  dayKey?: string,
): Promise<{ leaderboard: DailyLeaderboardEntry[]; totalEntries: number }> {
  const base = extractBaseUrl(serverUrl);
  const qs = new URLSearchParams({ mode });
  if (dayKey) qs.set('day', dayKey);
  const res = await fetch(`${base}/api/daily/leaderboard?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể tải bảng xếp hạng ngày.'));
  }
  const data = (await res.json()) as {
    leaderboard?: DailyLeaderboardEntry[];
    totalEntries?: number;
  };
  return {
    leaderboard: Array.isArray(data.leaderboard) ? data.leaderboard : [],
    totalEntries: typeof data.totalEntries === 'number' ? data.totalEntries : 0,
  };
}

export async function submitDailyChallenge(
  serverUrl: string,
  payload: {
    dayKey: string;
    mode: OnlineExamMode;
    playerName: string;
    avatarGifId?: string | null;
    durationSec: number;
    answers: Record<string, string | null>;
  },
): Promise<DailySubmitResponse> {
  const base = extractBaseUrl(serverUrl);
  const res = await fetch(`${base}/api/daily/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể nộp bài Thử thách Hằng Ngày.'));
  }
  return (await res.json()) as DailySubmitResponse;
}

export async function fetchCrowdTraps(
  serverUrl: string,
  limit: number = 20,
  minAttempts: number = 1,
): Promise<{
  items: CrowdTrapItem[];
  totalRecordedAnswers: number;
  byKey: Record<string, { totalAttempts: number; wrongCount: number; wrongRatePercent: number }>;
}> {
  const base = extractBaseUrl(serverUrl);
  const res = await fetch(
    `${base}/api/analytics/traps?limit=${encodeURIComponent(String(limit))}&minAttempts=${encodeURIComponent(String(minAttempts))}`,
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể tải thống kê chi tiết hay sai.'));
  }
  const data = (await res.json()) as {
    items?: CrowdTrapItem[];
    totalRecordedAnswers?: number;
    byKey?: Record<
      string,
      { totalAttempts: number; wrongCount: number; wrongRatePercent: number }
    >;
  };
  return {
    items: Array.isArray(data.items) ? data.items : [],
    totalRecordedAnswers: Number(data.totalRecordedAnswers ?? 0),
    byKey: data.byKey ?? {},
  };
}

// ---------- Chia sẻ bộ đề bằng mã link (#7) ----------

function createSharePlaceholderDataUrl(title: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 500;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 34px "Google Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 40), canvas.width / 2, canvas.height / 2);
  }
  const webp = canvas.toDataURL('image/webp', 0.8);
  return webp.startsWith('data:image/webp;base64,')
    ? webp
    : canvas.toDataURL('image/jpeg', 0.82);
}

function loadImg(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể đọc ảnh trạm để nén.'));
    };
    img.src = objectUrl;
  });
}

function drawCompressed(img: HTMLImageElement, maxSide: number, quality: number): string {
  const ratio = Math.min(1, maxSide / Math.max(1, img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * ratio));
  const h = Math.max(1, Math.round(img.naturalHeight * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D để nén ảnh.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp;base64,')) return webp;
  return canvas.toDataURL('image/jpeg', Math.min(0.9, quality + 0.04));
}

async function compressBlobForShare(blob: Blob | null, title: string): Promise<string> {
  if (!blob) return createSharePlaceholderDataUrl(title);
  try {
    const img = await loadImg(blob);
    let dataUrl = drawCompressed(img, 1280, 0.78);
    if (dataUrl.length > MAX_TARGET_DATA_URL_CHARS) {
      dataUrl = drawCompressed(img, 960, 0.68);
    }
    if (dataUrl.length > MAX_TARGET_DATA_URL_CHARS) {
      dataUrl = drawCompressed(img, 800, 0.58);
    }
    return dataUrl;
  } catch {
    return createSharePlaceholderDataUrl(title);
  }
}

function extractNum(prompt: string, fallbackIndex: number): number {
  const m = prompt.match(/\((\d+)\)/);
  if (m) {
    const parsed = Number.parseInt(m[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallbackIndex + 1;
}

export async function shareDeckToCloud(
  serverUrl: string,
  set: StationSet,
  stations: Station[],
  authorName: string,
): Promise<{
  deckCode: string;
  title: string;
  stationCount: number;
  totalDetailCount: number;
  expiresAt: number;
}> {
  const base = extractBaseUrl(serverUrl);
  const ready = stations
    .filter((st) => getReadyQuestions(st).length > 0)
    .sort((a, b) => a.order - b.order)
    .slice(0, MAX_UPLOAD_STATIONS);

  if (ready.length === 0) {
    throw new Error('Bộ trạm này chưa có trạm nào có đáp án để chia sẻ.');
  }

  const uploadStations = [];
  for (let i = 0; i < ready.length; i++) {
    const st = ready[i];
    const blob = await getImageBlob(st.imageId);
    const imageDataUrl = await compressBlobForShare(blob, st.title);
    const qs = getReadyQuestions(st).slice(0, 60);
    const usedNums = new Set<number>();

    const items = qs.map((q, qIdx) => {
      let num = extractNum(q.prompt, qIdx);
      while (usedNums.has(num)) num++;
      usedNums.add(num);
      return {
        num,
        answer: q.correctAnswer.trim(),
        prompt: q.prompt.trim() || `Chi tiết số (${num}) là cấu trúc nào?`,
        accepted: q.acceptedAnswers.map((a) => a.trim()).filter(Boolean),
        distractors: q.distractors.map((d) => d.trim()).filter(Boolean),
      };
    });

    uploadStations.push({
      title: st.title.trim() || `Trạm ${i + 1}`,
      imageDataUrl,
      explanation: st.explanation.trim() || undefined,
      annotations: st.annotations,
      items,
    });
  }

  const res = await fetch(`${base}/api/decks/share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: set.name.trim() || 'Bộ trạm chia sẻ',
      authorName: authorName.trim() || 'Ẩn danh',
      stations: uploadStations,
    }),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể xuất bản bộ đề chia sẻ.'));
  }
  return (await res.json()) as {
    deckCode: string;
    title: string;
    stationCount: number;
    totalDetailCount: number;
    expiresAt: number;
  };
}

export async function fetchSharedDeck(
  serverUrl: string,
  rawCode: string,
  markDownload: boolean = false,
): Promise<SharedDeckMetadata> {
  const base = extractBaseUrl(serverUrl);
  const code = normalizeDeckCode(rawCode);
  const qs = markDownload ? '?download=1' : '';
  const res = await fetch(`${base}/api/decks/${encodeURIComponent(code)}${qs}`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không tìm thấy bộ đề chia sẻ với mã này.'));
  }
  return (await res.json()) as SharedDeckMetadata;
}

export async function importSharedDeckToLocalDb(
  serverUrl: string,
  rawCode: string,
  database: ChayTramDatabase = db,
): Promise<{ set: StationSet; stationsCount: number; imagesCount: number }> {
  const metadata = await fetchSharedDeck(serverUrl, rawCode, true);
  const now = Date.now();
  const existingSets = await database.stationSets.toArray();
  const maxOrder = existingSets.reduce((max, s) => Math.max(max, s.order), -1);

  const newSet: StationSet = {
    id: generateId(),
    name: `${metadata.title} [${metadata.deckCode}]`,
    order: maxOrder + 1,
    isSample: false,
    createdAt: now,
    updatedAt: now,
  };

  const imageRecords: Array<{ id: string; blob: Blob; mimeType: string; createdAt: number }> = [];
  const stationRecords: Station[] = [];

  for (let i = 0; i < metadata.stations.length; i++) {
    const st = metadata.stations[i];
    let imageId: string | null = null;
    try {
      const imgUrl = resolveOnlineImageUrl(st.imagePath, serverUrl);
      const imgRes = await fetch(imgUrl);
      if (imgRes.ok) {
        const blob = await imgRes.blob();
        imageId = generateId();
        imageRecords.push({
          id: imageId,
          blob,
          mimeType: blob.type || 'image/webp',
          createdAt: now,
        });
      }
    } catch {
      // Vẫn nhập câu hỏi nếu 1 ảnh bị lỗi tạm thời
    }

    const questions: Question[] = st.items.map((item) => ({
      id: generateId(),
      prompt: item.prompt?.trim() || `Chi tiết số (${item.num}) là cấu trúc nào?`,
      correctAnswer: item.answer,
      acceptedAnswers: Array.isArray(item.accepted) ? item.accepted : [],
      distractors: Array.isArray(item.distractors) ? item.distractors : [],
    }));

    const annotations = Array.isArray(st.annotations)
      ? (st.annotations as ImageAnnotation[])
      : [];

    stationRecords.push({
      id: generateId(),
      setId: newSet.id,
      order: i,
      title: st.title || `Trạm ${i + 1}`,
      imageId,
      annotations,
      questions,
      explanation: st.explanation ?? '',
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
      await database.stationSets.add(newSet);
      if (imageRecords.length > 0) {
        await database.images.bulkAdd(imageRecords);
      }
      if (stationRecords.length > 0) {
        await database.stations.bulkAdd(stationRecords);
      }
    },
  );

  return {
    set: newSet,
    stationsCount: stationRecords.length,
    imagesCount: imageRecords.length,
  };
}

// ---------- Đồng bộ tiến độ 1-click (#8) ----------

export async function pushProgressSync(
  serverUrl: string,
  payload: ProgressSyncPayload,
): Promise<{
  syncCode: string;
  sessionCount: number;
  reviewCount: number;
  expiresAt: number;
}> {
  const base = extractBaseUrl(serverUrl);
  const res = await fetch(`${base}/api/sync/push`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không thể tạo mã đồng bộ tiến độ.'));
  }
  return (await res.json()) as {
    syncCode: string;
    sessionCount: number;
    reviewCount: number;
    expiresAt: number;
  };
}

export async function pullProgressSync(
  serverUrl: string,
  rawCode: string,
): Promise<{
  syncCode: string;
  sessionCount: number;
  reviewCount: number;
  createdAt: number;
  expiresAt: number;
  payload: ProgressSyncPayload;
}> {
  const base = extractBaseUrl(serverUrl);
  const code = normalizeSyncCode(rawCode);
  const res = await fetch(`${base}/api/sync/${encodeURIComponent(code)}`);
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Không tìm thấy mã đồng bộ này.'));
  }
  return (await res.json()) as {
    syncCode: string;
    sessionCount: number;
    reviewCount: number;
    createdAt: number;
    expiresAt: number;
    payload: ProgressSyncPayload;
  };
}
