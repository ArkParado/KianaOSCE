import { db, type ChayTramDatabase } from './database';
import type { ExamSession, Station, StationSet } from '../types';

export interface SerializedImage {
  id: string;
  mimeType: string;
  base64: string;
  createdAt: number;
}

export interface BackupPayload {
  app: 'chay-tram-simulator';
  version: 1;
  exportedAt: number;
  stationSets: StationSet[];
  stations: Station[];
  images: SerializedImage[];
  examSessions: ExamSession[];
}

export async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...chunk);
    }
    return btoa(binary);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
    reader.readAsDataURL(blob);
  });
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'image/png' });
}

export async function exportAllData(database: ChayTramDatabase = db): Promise<BackupPayload> {
  const [stationSets, stations, rawImages, examSessions] = await Promise.all([
    database.stationSets.orderBy('order').toArray(),
    database.stations.toArray(),
    database.images.toArray(),
    database.examSessions.orderBy('completedAt').toArray(),
  ]);

  const images: SerializedImage[] = [];
  for (const img of rawImages) {
    const base64 = await blobToBase64(img.blob);
    images.push({
      id: img.id,
      mimeType: img.mimeType || img.blob.type || 'image/png',
      base64,
      createdAt: img.createdAt,
    });
  }

  return {
    app: 'chay-tram-simulator',
    version: 1,
    exportedAt: Date.now(),
    stationSets,
    stations,
    images,
    examSessions,
  };
}

export function validateBackupPayload(data: unknown): BackupPayload {
  if (!data || typeof data !== 'object') {
    throw new Error('File sao lưu không hợp lệ (không phải đối tượng JSON).');
  }
  const obj = data as Partial<BackupPayload>;
  if (obj.app !== 'chay-tram-simulator' || obj.version !== 1) {
    throw new Error('File sao lưu không đúng định dạng của ứng dụng Ôn Thi Chạy Trạm.');
  }
  if (
    !Array.isArray(obj.stationSets) ||
    !Array.isArray(obj.stations) ||
    !Array.isArray(obj.images) ||
    !Array.isArray(obj.examSessions)
  ) {
    throw new Error('File sao lưu bị thiếu bảng dữ liệu bắt buộc.');
  }
  return obj as BackupPayload;
}

export async function importAllData(
  rawJson: string,
  database: ChayTramDatabase = db,
): Promise<{
  setsCount: number;
  stationsCount: number;
  imagesCount: number;
  sessionsCount: number;
}> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Không thể đọc file sao lưu: JSON không hợp lệ.');
  }

  const payload = validateBackupPayload(parsed);

  const restoredImages = payload.images.map((img) => ({
    id: img.id,
    blob: base64ToBlob(img.base64, img.mimeType),
    mimeType: img.mimeType,
    createdAt: img.createdAt,
  }));

  await database.transaction(
    'rw',
    database.stationSets,
    database.stations,
    database.images,
    database.examSessions,
    async () => {
      await database.stationSets.clear();
      await database.stations.clear();
      await database.images.clear();
      await database.examSessions.clear();

      if (payload.stationSets.length > 0) {
        await database.stationSets.bulkAdd(payload.stationSets);
      }
      if (restoredImages.length > 0) {
        await database.images.bulkAdd(restoredImages);
      }
      if (payload.stations.length > 0) {
        await database.stations.bulkAdd(payload.stations);
      }
      if (payload.examSessions.length > 0) {
        await database.examSessions.bulkAdd(payload.examSessions);
      }
    },
  );

  return {
    setsCount: payload.stationSets.length,
    stationsCount: payload.stations.length,
    imagesCount: restoredImages.length,
    sessionsCount: payload.examSessions.length,
  };
}
