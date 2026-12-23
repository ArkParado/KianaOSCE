import { getImageBlob } from '../db/repository';
import type { CustomDeckUploadPayload, CustomDeckUploadStation } from '../shared/onlineProtocol';
import { getReadyQuestions, type Station, type StationSet } from '../types';

const MAX_UPLOAD_STATIONS = 20;
const MAX_TARGET_DATA_URL_CHARS = 490_000; // giữ dư biên an toàn dưới giới hạn 550k ký tự base64 của Worker

function createPlaceholderDataUrl(title: string): string {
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

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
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

function drawCompressed(
  img: HTMLImageElement,
  maxSide: number,
  quality: number,
): string {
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

async function compressBlobToDataUrl(blob: Blob | null, title: string): Promise<string> {
  if (!blob) return createPlaceholderDataUrl(title);
  try {
    const img = await loadImageElement(blob);
    let dataUrl = drawCompressed(img, 1280, 0.78);
    if (dataUrl.length > MAX_TARGET_DATA_URL_CHARS) {
      dataUrl = drawCompressed(img, 960, 0.68);
    }
    if (dataUrl.length > MAX_TARGET_DATA_URL_CHARS) {
      dataUrl = drawCompressed(img, 800, 0.58);
    }
    return dataUrl;
  } catch {
    return createPlaceholderDataUrl(title);
  }
}

function extractDetailNumber(prompt: string, fallbackIndex: number): number {
  const m = prompt.match(/\((\d+)\)/);
  if (m) {
    const parsed = Number.parseInt(m[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallbackIndex + 1;
}

export async function prepareCustomDeckUploadPayload(
  set: StationSet,
  stations: Station[],
  playerToken: string,
): Promise<CustomDeckUploadPayload> {
  const ready = stations
    .filter((st) => getReadyQuestions(st).length > 0)
    .sort((a, b) => a.order - b.order)
    .slice(0, MAX_UPLOAD_STATIONS);

  if (ready.length === 0) {
    throw new Error('Bộ trạm này chưa có trạm nào có đáp án để nạp vào phòng thi.');
  }

  const uploadStations: CustomDeckUploadStation[] = [];
  for (let i = 0; i < ready.length; i++) {
    const st = ready[i];
    const blob = await getImageBlob(st.imageId);
    const imageDataUrl = await compressBlobToDataUrl(blob, st.title);
    const qs = getReadyQuestions(st).slice(0, 60);
    const usedNums = new Set<number>();

    const items = qs.map((q, qIdx) => {
      let num = extractDetailNumber(q.prompt, qIdx);
      while (usedNums.has(num)) {
        num++;
      }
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
      id: `cs${i + 1}`,
      title: st.title.trim() || `Trạm ${i + 1}`,
      imageDataUrl,
      items,
    });
  }

  return {
    playerToken,
    title: set.name.trim() || 'Bộ đề tự tạo',
    stations: uploadStations,
  };
}
