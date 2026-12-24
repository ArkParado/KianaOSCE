import type { DefaultStationSpec } from '../../src/shared/defaultCatalog';
import type { CustomDeckUploadPayload } from '../../src/shared/onlineProtocol';

export const MAX_CUSTOM_STATIONS = 20;
export const MAX_CUSTOM_ITEMS_PER_STATION = 60;
export const MAX_CUSTOM_IMAGE_B64_CHARS = 550_000; // ~400 KB sau decode
export const MAX_CUSTOM_TOTAL_B64_CHARS = 6_000_000; // ~4.5 MB tổng
export const CUSTOM_DATA_URL_RE = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/;
export const CUSTOM_STATION_ID_RE = /^[a-zA-Z0-9_-]{1,40}$/;

export interface DecodedCustomImage {
  stationId: string;
  mimeType: string;
  bytes: Uint8Array;
}

export type ParseCustomDeckResult =
  | {
      ok: true;
      title: string;
      preparedImages: DecodedCustomImage[];
      specs: DefaultStationSpec[];
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function sanitizeDeckTitle(raw: unknown): string {
  if (typeof raw !== 'string') return 'Bộ đề tự tạo';
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  const safe = Array.from(cleaned).slice(0, 32).join('').trim();
  return safe || 'Bộ đề tự tạo';
}

export function validateAndDecodeCustomDeck(
  roomCode: string,
  payload: CustomDeckUploadPayload,
): ParseCustomDeckResult {
  const title = sanitizeDeckTitle(payload?.title);
  const rawStations = Array.isArray(payload?.stations) ? payload.stations : [];

  if (rawStations.length < 1 || rawStations.length > MAX_CUSTOM_STATIONS) {
    return {
      ok: false,
      status: 400,
      error: `Số lượng trạm phải từ 1 đến ${MAX_CUSTOM_STATIONS} hình.`,
    };
  }

  let totalB64Chars = 0;
  const preparedImages: DecodedCustomImage[] = [];
  const specs: DefaultStationSpec[] = [];

  for (let i = 0; i < rawStations.length; i++) {
    const st = rawStations[i];
    if (!st || typeof st !== 'object') {
      return { ok: false, status: 400, error: `Trạm thứ ${i + 1} không hợp lệ.` };
    }

    const rawItems = Array.isArray(st.items) ? st.items : [];
    if (rawItems.length < 1 || rawItems.length > MAX_CUSTOM_ITEMS_PER_STATION) {
      return {
        ok: false,
        status: 400,
        error: `Trạm thứ ${i + 1} cần có từ 1 đến ${MAX_CUSTOM_ITEMS_PER_STATION} câu hỏi hợp lệ.`,
      };
    }

    const items = rawItems
      .map((item, qIdx) => {
        const answer = typeof item?.answer === 'string' ? item.answer.trim().slice(0, 140) : '';
        const num =
          typeof item?.num === 'number' && Number.isFinite(item.num) && item.num > 0
            ? Math.round(item.num)
            : qIdx + 1;
        const prompt =
          typeof item?.prompt === 'string' && item.prompt.trim().length > 0
            ? item.prompt.trim().slice(0, 200)
            : undefined;
        const accepted = Array.isArray(item?.accepted)
          ? item.accepted
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 140))
              .slice(0, 12)
          : [];
        const distractors = Array.isArray(item?.distractors)
          ? item.distractors
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 140))
              .slice(0, 8)
          : [];
        return {
          num,
          answer,
          ...(prompt ? { prompt } : {}),
          ...(accepted.length > 0 ? { accepted } : {}),
          ...(distractors.length > 0 ? { distractors } : {}),
        };
      })
      .filter((it) => it.answer.length > 0);

    if (items.length === 0) {
      return {
        ok: false,
        status: 400,
        error: `Trạm thứ ${i + 1} chưa có đáp án nào hợp lệ.`,
      };
    }

    const dataUrl = typeof st.imageDataUrl === 'string' ? st.imageDataUrl.trim() : '';
    const match = dataUrl.match(CUSTOM_DATA_URL_RE);
    if (!match) {
      return {
        ok: false,
        status: 400,
        error: `Ảnh của trạm thứ ${i + 1} không đúng định dạng WebP/JPEG/PNG base64.`,
      };
    }

    const mimeType = match[1];
    const b64 = match[2];
    if (b64.length > MAX_CUSTOM_IMAGE_B64_CHARS) {
      return {
        ok: false,
        status: 413,
        error: `Ảnh trạm thứ ${i + 1} vượt giới hạn dung lượng (~400 KB). Hãy thử nén nhỏ hơn.`,
      };
    }
    totalB64Chars += b64.length;
    if (totalB64Chars > MAX_CUSTOM_TOTAL_B64_CHARS) {
      return {
        ok: false,
        status: 413,
        error: 'Tổng dung lượng ảnh bộ đề vượt giới hạn (~4.5 MB). Hãy giảm bớt số hình.',
      };
    }

    let bytes: Uint8Array;
    try {
      bytes = decodeBase64ToBytes(b64);
    } catch {
      return { ok: false, status: 400, error: `Không thể giải mã ảnh trạm thứ ${i + 1}.` };
    }

    const stationId = `cs${i + 1}`;
    preparedImages.push({ stationId, mimeType, bytes });

    const stTitle =
      typeof st.title === 'string' && st.title.trim().length > 0
        ? st.title.trim().slice(0, 80)
        : `Trạm tự tạo ${i + 1}`;

    specs.push({
      imagePath: `/api/rooms/${roomCode}/custom-images/${stationId}`,
      title: stTitle,
      items,
    });
  }

  return { ok: true, title, preparedImages, specs };
}
