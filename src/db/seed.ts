import { db, type ChayTramDatabase } from './database';
import { generateId, type Question, type Station, type StationSet } from '../types';

interface DefaultStationSpec {
  imagePath: string;
  title: string;
  items: Array<{ num: number; answer: string; accepted?: string[] }>;
}

// 27 hình theo đúng thứ tự trang 2..28 của file "Ôn tập thực hành.pdf":
// - 14 hình đã đánh số kèm đầy đủ đáp án từ "Drawing 2026-12-22 17.41.35.excalidraw.pdf"
// - 13 hình chưa đánh số là trạm nháp (sẵn sàng để đặt mũi tên/số và thêm câu hỏi)
const DEFAULT_STATIONS: DefaultStationSpec[] = [
  {
    imagePath: '/default-stations/tram-01.webp',
    title: 'Hình 1: Mạch máu lớn vùng cổ',
    items: [
      { num: 1, answer: 'Tĩnh mạch cảnh ngoài bên phải', accepted: ['TM cảnh ngoài phải'] },
      { num: 2, answer: 'Tĩnh mạch cảnh trong bên phải', accepted: ['TM cảnh trong phải'] },
      { num: 3, answer: 'Động mạch cảnh chung', accepted: ['ĐM cảnh chung'] },
      { num: 4, answer: 'Thân động mạch cánh tay đầu', accepted: ['Thân ĐM cánh tay đầu'] },
      { num: 5, answer: 'Động mạch dưới đòn', accepted: ['ĐM dưới đòn'] },
      { num: 6, answer: 'Tĩnh mạch cảnh ngoài bên trái', accepted: ['TM cảnh ngoài trái'] },
      { num: 7, answer: 'Tĩnh mạch cảnh trong bên trái', accepted: ['TM cảnh trong trái'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-02.webp',
    title: 'Hình 2: Cơ và tĩnh mạch vùng cổ trước (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-03.webp',
    title: 'Hình 3: Động mạch cảnh ngoài và các nhánh',
    items: [
      { num: 1, answer: 'Động mạch giáp trên', accepted: ['ĐM giáp trên'] },
      { num: 2, answer: 'Động mạch lưỡi', accepted: ['ĐM lưỡi'] },
      { num: 3, answer: 'Động mạch mặt', accepted: ['ĐM mặt'] },
      { num: 4, answer: 'Động mạch chẩm', accepted: ['ĐM chẩm'] },
      { num: 5, answer: 'Động mạch tai sau', accepted: ['ĐM tai sau'] },
      { num: 6, answer: 'Động mạch hàm trên', accepted: ['ĐM hàm trên', 'ĐM hàm'] },
      { num: 7, answer: 'Động mạch thái dương nông', accepted: ['ĐM thái dương nông'] },
      { num: 8, answer: 'Nhánh trán động mạch thái dương nông' },
      { num: 9, answer: 'Nhánh đỉnh động mạch thái dương nông' },
      { num: 10, answer: 'Động mạch dưới ổ mắt', accepted: ['ĐM dưới ổ mắt'] },
      { num: 11, answer: 'Động mạch huyệt răng dưới', accepted: ['ĐM huyệt răng dưới'] },
      { num: 12, answer: 'Động mạch cảnh chung', accepted: ['ĐM cảnh chung'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-04.webp',
    title: 'Hình 4: Sơ đồ động mạch vùng đầu mặt (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-05.webp',
    title: 'Hình 5: Động mạch lưỡi và các nhánh',
    items: [
      { num: 1, answer: 'Động mạch giáp trên', accepted: ['ĐM giáp trên'] },
      { num: 2, answer: 'Động mạch lưỡi', accepted: ['ĐM lưỡi'] },
      { num: 3, answer: 'Động mạch lưng lưỡi', accepted: ['ĐM lưng lưỡi'] },
      { num: 4, answer: 'Động mạch dưới lưỡi', accepted: ['ĐM dưới lưỡi'] },
      { num: 5, answer: 'Động mạch lưỡi sâu', accepted: ['ĐM lưỡi sâu'] },
      { num: 6, answer: 'Động mạch mặt', accepted: ['ĐM mặt'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-06.webp',
    title: 'Hình 6: Động mạch mặt và vùng tuyến mang tai',
    items: [
      { num: 1, answer: 'Động mạch góc', accepted: ['ĐM góc'] },
      { num: 2, answer: 'Động mạch môi trên', accepted: ['ĐM môi trên'] },
      { num: 3, answer: 'Động mạch môi dưới', accepted: ['ĐM môi dưới'] },
      { num: 4, answer: 'Động mạch dưới cằm', accepted: ['ĐM dưới cằm'] },
      { num: 5, answer: 'Động mạch lưỡi', accepted: ['ĐM lưỡi'] },
      { num: 6, answer: 'Động mạch khẩu cái lên', accepted: ['ĐM khẩu cái lên'] },
      { num: 7, answer: 'Động mạch nhánh tuyến dưới hàm' },
      { num: 8, answer: 'Động mạch thái dương nông', accepted: ['ĐM thái dương nông'] },
      {
        num: 9,
        answer: 'Động mạch ngang mặt / ống Stenon',
        accepted: ['Động mạch ngang mặt', 'Ống Stenon', 'ống steon'],
      },
      { num: 10, answer: 'Động mạch cảnh trong', accepted: ['ĐM cảnh trong'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-07.webp',
    title: 'Hình 7: Động mạch hàm trên và các nhánh sâu',
    items: [
      { num: 1, answer: 'Động mạch thái dương sâu trước' },
      { num: 2, answer: 'Động mạch thái dương sâu sau' },
      { num: 3, answer: 'Động mạch huyệt răng dưới', accepted: ['ĐM huyệt răng dưới'] },
      { num: 4, answer: 'Động mạch hàm móng', accepted: ['ĐM hàm móng'] },
      { num: 5, answer: 'Động mạch cằm', accepted: ['ĐM cằm'] },
      { num: 6, answer: 'Động mạch má', accepted: ['ĐM má'] },
      { num: 7, answer: 'Động mạch má (nhánh)', accepted: ['Động mạch má', 'ĐM má'] },
      { num: 8, answer: 'Động mạch khẩu cái xuống', accepted: ['ĐM khẩu cái xuống'] },
      { num: 9, answer: 'Động mạch huyệt răng trên sau' },
      { num: 10, answer: 'Động mạch dưới ổ mắt', accepted: ['ĐM dưới ổ mắt'] },
      { num: 11, answer: 'Động mạch huyệt răng trên trước' },
    ],
  },
  {
    imagePath: '/default-stations/tram-08.webp',
    title: 'Hình 8: Động mạch vách mũi và khẩu cái',
    items: [
      { num: 1, answer: 'Động mạch khẩu cái xuống', accepted: ['ĐM khẩu cái xuống'] },
      { num: 2, answer: 'Động mạch khẩu cái lớn', accepted: ['ĐM khẩu cái lớn'] },
      { num: 3, answer: 'Động mạch khẩu cái bé', accepted: ['ĐM khẩu cái bé'] },
      { num: 4, answer: 'Động mạch mũi khẩu cái', accepted: ['ĐM mũi khẩu cái'] },
      { num: 5, answer: 'Động mạch bướm khẩu cái', accepted: ['ĐM bướm khẩu cái'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-09.webp',
    title: 'Hình 9: Tĩnh mạch vùng đầu mặt cổ',
    items: [
      { num: 1, answer: 'Tĩnh mạch trên ổ mắt', accepted: ['TM trên ổ mắt'] },
      { num: 2, answer: 'Tĩnh mạch góc', accepted: ['TM góc'] },
      { num: 3, answer: 'Tĩnh mạch mắt', accepted: ['TM mắt'] },
      { num: 4, answer: 'Tĩnh mạch môi trên', accepted: ['TM môi trên'] },
      { num: 5, answer: 'Tĩnh mạch môi dưới', accepted: ['TM môi dưới'] },
      { num: 6, answer: 'Tĩnh mạch dưới cằm', accepted: ['TM dưới cằm'] },
      { num: 7, answer: 'Tĩnh mạch cảnh trước', accepted: ['TM cảnh trước'] },
      { num: 8, answer: 'Tĩnh mạch cảnh ngoài', accepted: ['TM cảnh ngoài'] },
      { num: 9, answer: 'Tĩnh mạch sau hàm dưới', accepted: ['TM sau hàm dưới'] },
      { num: 10, answer: 'Tĩnh mạch mặt', accepted: ['TM mặt'] },
      { num: 11, answer: 'Đám rối tĩnh mạch chân bướm' },
      { num: 12, answer: 'Tĩnh mạch thái dương nông', accepted: ['TM thái dương nông'] },
      { num: 13, answer: 'Tĩnh mạch chẩm', accepted: ['TM chẩm'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-10.webp',
    title: 'Hình 10: Tĩnh mạch hàm trên và huyệt răng dưới',
    items: [
      { num: 1, answer: 'Tĩnh mạch hàm trên', accepted: ['TM hàm trên'] },
      { num: 2, answer: 'Tĩnh mạch huyệt răng dưới', accepted: ['TM huyệt răng dưới'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-11.webp',
    title: 'Hình 11: Thần kinh sinh ba (V1, V2, V3)',
    items: [
      { num: 1, answer: 'Hạch sinh ba' },
      { num: 2, answer: 'Thần kinh mắt', accepted: ['TK mắt', 'V1'] },
      { num: 3, answer: 'Thần kinh hàm trên', accepted: ['TK hàm trên', 'V2'] },
      { num: 4, answer: 'Thần kinh hàm dưới', accepted: ['TK hàm dưới', 'V3'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-12.webp',
    title: 'Hình 12: Thần kinh mắt (V1)',
    items: [
      { num: 1, answer: 'Thần kinh trán', accepted: ['TK trán'] },
      { num: 2, answer: 'Thần kinh mũi mi', accepted: ['TK mũi mi'] },
      { num: 3, answer: 'Thần kinh trên ổ mắt', accepted: ['TK trên ổ mắt'] },
      { num: 4, answer: 'Thần kinh dưới ròng rọc', accepted: ['TK dưới ròng rọc'] },
      { num: 5, answer: 'Thần kinh trên ròng rọc', accepted: ['TK trên ròng rọc'] },
      { num: 6, answer: 'Thần kinh sàng trước', accepted: ['TK sàng trước'] },
      { num: 7, answer: 'Thần kinh mi', accepted: ['TK mi'] },
      { num: 8, answer: 'Thần kinh lệ', accepted: ['TK lệ'] },
      { num: 9, answer: 'Thần kinh mũi ngoài', accepted: ['TK mũi ngoài'] },
      { num: 10, answer: 'Thần kinh mũi trong', accepted: ['TK mũi trong'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-13.webp',
    title: 'Hình 13: Thần kinh hàm trên (V2)',
    items: [
      { num: 1, answer: 'Thần kinh gò má', accepted: ['TK gò má'] },
      { num: 2, answer: 'Thần kinh dưới ổ mắt', accepted: ['TK dưới ổ mắt'] },
      { num: 3, answer: 'Thần kinh huyệt răng trên trước' },
      { num: 4, answer: 'Thần kinh huyệt răng trên giữa' },
      { num: 5, answer: 'Thần kinh huyệt răng trên sau' },
      { num: 6, answer: 'Hạch chân bướm khẩu cái' },
      { num: 7, answer: 'Thần kinh khẩu cái lớn và bé' },
    ],
  },
  {
    imagePath: '/default-stations/tram-14.webp',
    title: 'Hình 14: Thần kinh và mạch máu vùng lưỡi - sàn miệng (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-15.webp',
    title: 'Hình 15: Thần kinh vách mũi và khẩu cái',
    items: [
      { num: 1, answer: 'Hạch chân bướm khẩu cái' },
      { num: 2, answer: 'Thần kinh khẩu cái bé', accepted: ['TK khẩu cái bé'] },
      { num: 3, answer: 'Thần kinh khẩu cái lớn', accepted: ['TK khẩu cái lớn'] },
      { num: 4, answer: 'Thần kinh mũi khẩu cái', accepted: ['TK mũi khẩu cái'] },
      { num: 5, answer: 'Thần kinh mũi ngoài', accepted: ['TK mũi ngoài'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-16.webp',
    title: 'Hình 16: Thần kinh hàm dưới (V3) mặt ngoài',
    items: [
      { num: 1, answer: 'Thần kinh thái dương sâu sau' },
      { num: 2, answer: 'Thần kinh thái dương sâu trước' },
      { num: 3, answer: 'Thần kinh tai thái dương', accepted: ['TK tai thái dương'] },
      { num: 4, answer: 'Thần kinh má', accepted: ['TK má'] },
      { num: 5, answer: 'Thần kinh cắn', accepted: ['TK cắn'] },
      { num: 6, answer: 'Thần kinh huyệt răng dưới', accepted: ['TK huyệt răng dưới'] },
      { num: 7, answer: 'Thần kinh hàm móng', accepted: ['TK hàm móng'] },
      { num: 8, answer: 'Thần kinh lưỡi', accepted: ['TK lưỡi'] },
      { num: 9, answer: 'Thần kinh cằm', accepted: ['TK cằm'] },
      { num: 10, answer: 'Thừng nhĩ' },
    ],
  },
  {
    imagePath: '/default-stations/tram-17.webp',
    title: 'Hình 17: Thần kinh hàm dưới (V3) và thần kinh VII mặt trong',
    items: [
      { num: 1, answer: 'Thần kinh VII', accepted: ['TK VII', 'Thần kinh mặt'] },
      { num: 2, answer: 'Thừng nhĩ' },
      { num: 3, answer: 'Thần kinh huyệt răng dưới', accepted: ['TK huyệt răng dưới'] },
      { num: 4, answer: 'Thần kinh hàm móng', accepted: ['TK hàm móng'] },
      { num: 5, answer: 'Thần kinh lưỡi', accepted: ['TK lưỡi'] },
      { num: 6, answer: 'Thần kinh đá lớn', accepted: ['TK đá lớn'] },
      { num: 7, answer: 'Hạch chân bướm khẩu cái' },
      { num: 8, answer: 'Ống tuyến nước bọt dưới hàm' },
      { num: 9, answer: 'Rễ vận động thần kinh sinh ba' },
      { num: 10, answer: 'Thần kinh tai thái dương', accepted: ['TK tai thái dương'] },
    ],
  },
  {
    imagePath: '/default-stations/tram-18.webp',
    title: 'Hình 18: Thần kinh mặt (VII) và tuyến mang tai (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-19.webp',
    title: 'Hình 19: Hệ động mạch đầu mặt nhìn nghiêng (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-20.webp',
    title: 'Hình 20: Mạch máu - thần kinh nông đầu mặt cổ 1 (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-21.webp',
    title: 'Hình 21: Mạch máu - thần kinh nông đầu mặt cổ 2 (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-22.webp',
    title: 'Hình 22: Tam giác cổ nông - cơ ức đòn chũm (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-23.webp',
    title: 'Hình 23: Vùng cổ sâu - thần kinh và động mạch cảnh (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-24.webp',
    title: 'Hình 24: Vùng cổ bên - tĩnh mạch cảnh trong và đám rối cổ (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-25.webp',
    title: 'Hình 25: Vùng thái dương và hố dưới thái dương lớp nông (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-26.webp',
    title: 'Hình 26: Hố dưới thái dương - động mạch hàm và thần kinh V3 (Chưa đánh số)',
    items: [],
  },
  {
    imagePath: '/default-stations/tram-27.webp',
    title: 'Hình 27: Hố dưới thái dương - đám rối tĩnh mạch chân bướm (Chưa đánh số)',
    items: [],
  },
];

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

const PREVIOUS_DEFAULT_NAMES = new Set([
  'Bộ trạm giải phẫu - sinh học (Dữ liệu mẫu)',
  'Ôn tập thực hành lâm sàng - Giải phẫu Đầu Mặt Cổ (14 hình đánh số)',
]);

export const DEFAULT_SET_NAME = 'Ôn tập thực hành lâm sàng - Giải phẫu Đầu Mặt Cổ (27 hình)';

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
  } else if (existingSets.length > 0) {
    return;
  }

  const now = Date.now();
  const setId = generateId();

  const defaultSet: StationSet = {
    id: setId,
    name: DEFAULT_SET_NAME,
    order: 0,
    isSample: false,
    createdAt: now,
    updatedAt: now,
  };

  const imageRecords: Array<{ id: string; blob: Blob; mimeType: string; createdAt: number }> = [];
  const stationRecords: Station[] = [];

  for (let i = 0; i < DEFAULT_STATIONS.length; i++) {
    const spec = DEFAULT_STATIONS[i];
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
      await database.stationSets.add(defaultSet);
      await database.images.bulkAdd(imageRecords);
      await database.stations.bulkAdd(stationRecords);
    },
  );
}
