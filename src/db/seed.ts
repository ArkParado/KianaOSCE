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
export const SET_2_NAME = 'Chạy trạm giải phẫu - Xương, Cơ nhai & Mạch máu (19 hình)';
export const SET_3_NAME = 'Test nội bộ 2026 - Đề 2 (FA Quiz - 7 hình)';

const SET_2_SEEDED_FLAG = 'kianaosce_seeded_set2_v1';
const SET_3_SEEDED_FLAG = 'kianaosce_seeded_set3_v1';

// Bộ trạm số 2 trích từ "Chạy trạm giải phẫu.pdf": 19 hình đã lọc sạch chữ đáp án + 187 chi tiết đánh số
const SET_2_STATIONS: DefaultStationSpec[] = [
  {
    imagePath: '/set2-stations/tram-01.webp',
    title: 'Hình 1: Xương sọ nhìn nghiêng',
    items: [
      { num: 1, answer: 'Xương đỉnh' },
      { num: 2, answer: 'Xương trán' },
      { num: 3, answer: 'Xương sàng' },
      { num: 4, answer: 'Xương lệ' },
      { num: 5, answer: 'Xương mũi' },
      { num: 6, answer: 'Lỗ dưới ổ mắt' },
      { num: 7, answer: 'Gai mũi trước' },
      { num: 8, answer: 'Xương hàm trên', accepted: ['XHT'] },
      { num: 9, answer: 'Xương hàm dưới', accepted: ['XHD'] },
      { num: 10, answer: 'Lỗ cằm' },
      { num: 11, answer: 'Xương gò má' },
      { num: 12, answer: 'Lồi cầu xương hàm dưới', accepted: ['Lồi cầu XHD', 'Lồi cầu'] },
      { num: 13, answer: 'Mỏm trâm' },
      { num: 14, answer: 'Lỗ ống tai ngoài', accepted: ['Ống tai ngoài'] },
      { num: 15, answer: 'Xương thái dương' },
      { num: 16, answer: 'Xương chẩm' },
      { num: 17, answer: 'Xương bướm' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-02.webp',
    title: 'Hình 2: Cơ cắn và lồi cầu xương hàm dưới',
    items: [
      { num: 1, answer: 'Lồi cầu xương hàm dưới', accepted: ['Lồi cầu XHD', 'Lồi cầu'] },
      { num: 2, answer: 'Bó sâu cơ cắn' },
      { num: 3, answer: 'Bó nông cơ cắn' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-03.webp',
    title: 'Hình 3: Cơ thái dương và mốc xương',
    items: [
      { num: 1, answer: 'Đường thái dương dưới' },
      { num: 2, answer: 'Mỏm vẹt' },
      { num: 3, answer: 'Lỗ ống tai ngoài', accepted: ['Ống tai ngoài'] },
    ],
  },
  {
    imagePath: '/set2-stations/tram-04.webp',
    title: 'Hình 4: Cơ chân bướm ngoài và cơ chân bướm trong',
    items: [
      { num: 1, answer: 'Đầu trên cơ chân bướm ngoài' },
      { num: 2, answer: 'Đầu dưới cơ chân bướm ngoài' },
      { num: 3, answer: 'Bó nông cơ chân bướm trong' },
      { num: 4, answer: 'Bó sâu cơ chân bướm trong' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-05.webp',
    title: 'Hình 5: Thiết đồ đứng ngang khớp thái dương hàm và các cơ nhai',
    items: [
      { num: 1, answer: 'Ổ chảo khớp thái dương hàm', accepted: ['Ổ chảo'] },
      { num: 2, answer: 'Đĩa khớp', accepted: ['Đĩa khớp thái dương hàm'] },
      { num: 3, answer: 'Dây chằng bướm-hàm', accepted: ['Dây chằng bướm hàm'] },
      { num: 4, answer: 'Thần kinh hàm dưới', accepted: ['TK hàm dưới', 'TK V3'] },
      { num: 5, answer: 'Móc chân bướm' },
      { num: 6, answer: 'Góc hàm xương hàm dưới', accepted: ['Góc hàm XHD', 'Góc hàm'] },
      { num: 7, answer: 'Cơ cắn' },
      { num: 8, answer: 'Cơ chân bướm trong' },
      { num: 9, answer: 'Đầu dưới cơ chân bướm ngoài' },
      { num: 10, answer: 'Đầu trên cơ chân bướm ngoài' },
      { num: 11, answer: 'Cơ thái dương' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-06.webp',
    title: 'Hình 6: Mặt trong xương hàm dưới',
    items: [
      { num: 1, answer: 'Gai Spix', accepted: ['Lưỡi xương hàm dưới'] },
      { num: 2, answer: 'Diện khớp của lồi cầu', accepted: ['Diện khớp lồi cầu'] },
      { num: 3, answer: 'Hố chân bướm' },
      { num: 4, answer: 'Lỗ hàm dưới' },
      { num: 5, answer: 'Rãnh hàm móng' },
      { num: 6, answer: 'Gờ hàm móng', accepted: ['Đường hàm móng'] },
      { num: 7, answer: 'Hố dưới hàm' },
      { num: 8, answer: 'Hố dưới lưỡi' },
      { num: 9, answer: 'Hố cơ nhị thân' },
      { num: 10, answer: 'Gai cằm dưới' },
      { num: 11, answer: 'Gai cằm trên' },
      { num: 12, answer: 'Hố sau hàm' },
      { num: 13, answer: 'Mỏm huyệt răng', accepted: ['Mỏm huyệt ổ răng'] },
    ],
  },
  {
    imagePath: '/set2-stations/tram-07.webp',
    title: 'Hình 7: Nhóm cơ nhai nhìn nghiêng sâu',
    items: [
      { num: 1, answer: 'Đường thái dương dưới' },
      { num: 2, answer: 'Cơ thái dương' },
      { num: 3, answer: 'Đầu trên cơ chân bướm ngoài' },
      { num: 4, answer: 'Mảnh ngoài mỏm chân bướm' },
      { num: 5, answer: 'Đầu dưới cơ chân bướm ngoài' },
      { num: 6, answer: 'Bó nông cơ chân bướm trong' },
      { num: 7, answer: 'Bó sâu cơ chân bướm trong' },
      { num: 8, answer: 'Góc hàm xương hàm dưới', accepted: ['Góc hàm XHD', 'Góc hàm'] },
      { num: 9, answer: 'Lồi cầu xương hàm dưới', accepted: ['Lồi cầu XHD', 'Lồi cầu'] },
      { num: 10, answer: 'Lỗ ống tai ngoài', accepted: ['Ống tai ngoài'] },
    ],
  },
  {
    imagePath: '/set2-stations/tram-08.webp',
    title: 'Hình 8: Xương khẩu cái',
    items: [
      { num: 1, answer: 'Mỏm ổ mắt' },
      { num: 2, answer: 'Mỏm bướm' },
      { num: 3, answer: 'Khuyết bướm', accepted: ['Khuyết bướm khẩu cái'] },
      { num: 4, answer: 'Mảnh thẳng' },
      { num: 5, answer: 'Gai mũi sau' },
      { num: 6, answer: 'Mảnh ngang' },
      { num: 7, answer: 'Mỏm tháp' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-09.webp',
    title: 'Hình 9: Thiết đồ dọc vách mũi và xương khẩu cái',
    items: [
      { num: 1, answer: 'Xương mũi' },
      { num: 2, answer: 'Xương lệ' },
      { num: 3, answer: 'Xương bướm' },
      { num: 4, answer: 'Xương hàm trên', accepted: ['XHT'] },
      { num: 5, answer: 'Mỏm trâm' },
      { num: 6, answer: 'Mỏm huyệt ổ răng', accepted: ['Mỏm huyệt răng'] },
      { num: 7, answer: 'Gai mũi trước' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-10.webp',
    title: 'Hình 10: Khẩu cái cứng nhìn từ dưới',
    items: [
      { num: 1, answer: 'Mỏm huyệt ổ răng', accepted: ['Mỏm huyệt răng'] },
      { num: 2, answer: 'Lỗ ống răng cửa', accepted: ['Lỗ răng cửa'] },
      { num: 3, answer: 'Xương hàm trên', accepted: ['XHT'] },
      { num: 4, answer: 'Đường khớp ngang khẩu cái' },
      { num: 5, answer: 'Mỏm gò má xương hàm trên' },
      { num: 6, answer: 'Lỗ khẩu cái lớn' },
      { num: 7, answer: 'Lỗ khẩu cái bé' },
      { num: 8, answer: 'Mảnh chân bướm ngoài' },
      { num: 9, answer: 'Gai mũi sau' },
      { num: 10, answer: 'Mảnh chân bướm trong' },
      { num: 11, answer: 'Lồi củ xương hàm trên' },
      { num: 12, answer: 'Đường khớp giữa khẩu cái' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-11.webp',
    title: 'Hình 11: Các đường gãy xương hàm dưới',
    items: [
      { num: 1, answer: 'Gãy lồi cầu' },
      { num: 2, answer: 'Gãy cành cao' },
      { num: 3, answer: 'Gãy mỏm vẹt' },
      { num: 4, answer: 'Gãy xương ổ răng' },
      { num: 5, answer: 'Gãy vùng cằm' },
      { num: 6, answer: 'Gãy cành ngang' },
      { num: 7, answer: 'Gãy góc hàm' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-12.webp',
    title: 'Hình 12: Xương khối mặt nhìn thẳng',
    items: [
      { num: 1, answer: 'Xương trán' },
      { num: 2, answer: 'Xương mũi' },
      { num: 3, answer: 'Xương lệ' },
      { num: 4, answer: 'Xương gò má' },
      { num: 5, answer: 'Xương xoăn mũi dưới' },
      { num: 6, answer: 'Xương lá mía' },
      { num: 7, answer: 'Xương hàm trên', accepted: ['XHT'] },
      { num: 8, answer: 'Xương hàm dưới', accepted: ['XHD'] },
    ],
  },
  {
    imagePath: '/set2-stations/tram-13.webp',
    title: 'Hình 13: Xương sọ nhìn thẳng chi tiết',
    items: [
      { num: 1, answer: 'Xương trán' },
      { num: 2, answer: 'Xương đỉnh' },
      { num: 3, answer: 'Xương thái dương' },
      { num: 4, answer: 'Xương sàng' },
      { num: 5, answer: 'Xương hàm trên', accepted: ['XHT'] },
      { num: 6, answer: 'Mỏm gò má xương hàm trên' },
      { num: 7, answer: 'Lỗ dưới ổ mắt' },
      { num: 8, answer: 'Góc hàm', accepted: ['Góc hàm xương hàm dưới', 'Góc hàm XHD'] },
      { num: 9, answer: 'Lỗ cằm' },
      { num: 10, answer: 'Xương lá mía' },
      { num: 11, answer: 'Xương hàm dưới', accepted: ['XHD'] },
      { num: 12, answer: 'Xương hàm trên', accepted: ['XHT'] },
      { num: 13, answer: 'Xương xoăn mũi dưới' },
      { num: 14, answer: 'Xương gò má' },
      { num: 15, answer: 'Mỏm trán xương gò má' },
      { num: 16, answer: 'Xương bướm' },
      { num: 17, answer: 'Xương lệ' },
      { num: 18, answer: 'Xương mũi' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-14.webp',
    title: 'Hình 14: Cơ, mạch máu và thần kinh vùng lưỡi',
    items: [
      { num: 1, answer: 'Cơ khẩu cái - lưỡi', accepted: ['Cơ khẩu cái lưỡi'] },
      { num: 2, answer: 'Cơ trâm lưỡi' },
      { num: 3, answer: 'Cơ cằm lưỡi' },
      { num: 4, answer: 'Cơ móng lưỡi' },
      { num: 5, answer: 'Động mạch lưỡi sâu', accepted: ['ĐM lưỡi sâu'] },
      { num: 6, answer: 'Động mạch dưới lưỡi', accepted: ['ĐM dưới lưỡi'] },
      { num: 7, answer: 'Động mạch lưỡi', accepted: ['ĐM lưỡi'] },
      { num: 8, answer: 'Động mạch cảnh ngoài', accepted: ['ĐM cảnh ngoài'] },
      { num: 9, answer: 'Tĩnh mạch cảnh ngoài', accepted: ['TM cảnh ngoài'] },
      { num: 10, answer: 'Thần kinh XII', accepted: ['TK XII', 'Thần kinh hạ thiệt'] },
      { num: 11, answer: 'Thần kinh dưới lưỡi', accepted: ['TK dưới lưỡi'] },
      { num: 12, answer: 'Thần kinh lưỡi', accepted: ['TK lưỡi'] },
    ],
  },
  {
    imagePath: '/set2-stations/tram-15.webp',
    title: 'Hình 15: Các mạch máu lớn vùng cổ - ngực',
    items: [
      { num: 1, answer: 'Tĩnh mạch cảnh ngoài phải', accepted: ['TM cảnh ngoài phải', 'Tĩnh mạch cảnh ngoài bên phải'] },
      { num: 2, answer: 'Tĩnh mạch cảnh trong phải', accepted: ['TM cảnh trong phải', 'Tĩnh mạch cảnh trong bên phải'] },
      { num: 3, answer: 'Động mạch cảnh chung phải', accepted: ['ĐM cảnh chung phải', 'Động mạch cảnh chung'] },
      { num: 4, answer: 'Thân động mạch cánh tay đầu', accepted: ['Thân ĐM cánh tay đầu'] },
      { num: 5, answer: 'Động mạch dưới đòn trái', accepted: ['ĐM dưới đòn trái', 'Động mạch dưới đòn'] },
      { num: 6, answer: 'Tĩnh mạch cảnh ngoài trái', accepted: ['TM cảnh ngoài trái', 'Tĩnh mạch cảnh ngoài bên trái'] },
      { num: 7, answer: 'Tĩnh mạch cảnh trong trái', accepted: ['TM cảnh trong trái', 'Tĩnh mạch cảnh trong bên trái'] },
      { num: 8, answer: 'Động mạch dưới đòn trái', accepted: ['ĐM dưới đòn trái', 'Động mạch dưới đòn'] },
      { num: 9, answer: 'Tĩnh mạch dưới đòn trái', accepted: ['TM dưới đòn trái'] },
      { num: 10, answer: 'Cung động mạch chủ', accepted: ['Cung ĐM chủ', 'Quai động mạch chủ'] },
      { num: 11, answer: 'Tĩnh mạch cánh tay đầu', accepted: ['TM cánh tay đầu'] },
      { num: 12, answer: 'Tĩnh mạch chủ trên', accepted: ['TM chủ trên'] },
      { num: 13, answer: 'Tĩnh mạch dưới đòn phải', accepted: ['TM dưới đòn phải'] },
      { num: 14, answer: 'Động mạch dưới đòn phải', accepted: ['ĐM dưới đòn phải'] },
      { num: 15, answer: 'Động mạch cảnh trong phải', accepted: ['ĐM cảnh trong phải'] },
      { num: 16, answer: 'Động mạch cảnh ngoài trái', accepted: ['ĐM cảnh ngoài trái'] },
    ],
  },
  {
    imagePath: '/set2-stations/tram-16.webp',
    title: 'Hình 16: Cơ và mạch máu vùng cổ trước',
    items: [
      { num: 1, answer: 'Cơ hàm móng' },
      { num: 2, answer: 'Động mạch mặt', accepted: ['ĐM mặt'] },
      { num: 3, answer: 'Tuyến nước bọt mang tai', accepted: ['Tuyến mang tai'] },
      { num: 4, answer: 'Tĩnh mạch mặt', accepted: ['TM mặt'] },
      { num: 5, answer: 'Bụng trên cơ vai móng' },
      { num: 6, answer: 'Tĩnh mạch cảnh ngoài', accepted: ['TM cảnh ngoài'] },
      { num: 7, answer: 'Cơ thang' },
      { num: 8, answer: 'Bụng dưới cơ vai móng' },
      { num: 9, answer: 'Tĩnh mạch cảnh trước', accepted: ['TM cảnh trước'] },
      { num: 10, answer: 'Cơ ức đòn chũm' },
      { num: 11, answer: 'Tĩnh mạch cằm', accepted: ['TM cằm'] },
      { num: 12, answer: 'Bụng trước cơ nhị thân' },
    ],
  },
  {
    imagePath: '/set2-stations/tram-17.webp',
    title: 'Hình 17: Động mạch cảnh ngoài và các nhánh',
    items: [
      { num: 1, answer: 'Động mạch giáp trên', accepted: ['ĐM giáp trên'] },
      { num: 2, answer: 'Động mạch lưỡi', accepted: ['ĐM lưỡi'] },
      { num: 3, answer: 'Động mạch mặt', accepted: ['ĐM mặt'] },
      { num: 4, answer: 'Động mạch chẩm', accepted: ['ĐM chẩm'] },
      { num: 5, answer: 'Động mạch tai sau', accepted: ['ĐM tai sau'] },
      { num: 6, answer: 'Động mạch hàm trên', accepted: ['ĐM hàm trên', 'ĐM hàm'] },
      { num: 7, answer: 'Động mạch thái dương nông', accepted: ['ĐM thái dương nông'] },
      { num: 8, answer: 'Nhánh trán của động mạch thái dương nông', accepted: ['Nhánh trán động mạch thái dương nông', 'Nhánh trán ĐM thái dương nông'] },
      { num: 9, answer: 'Nhánh đỉnh của động mạch thái dương nông', accepted: ['Nhánh đỉnh động mạch thái dương nông', 'Nhánh đỉnh ĐM thái dương nông'] },
      { num: 10, answer: 'Động mạch dưới ổ mắt', accepted: ['ĐM dưới ổ mắt'] },
      { num: 11, answer: 'Động mạch huyệt răng dưới', accepted: ['ĐM huyệt răng dưới'] },
      { num: 12, answer: 'Động mạch cảnh chung', accepted: ['ĐM cảnh chung'] },
    ],
  },
  {
    imagePath: '/set2-stations/tram-18.webp',
    title: 'Hình 18: Động mạch lưỡi và các nhánh',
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
    imagePath: '/set2-stations/tram-19.webp',
    title: 'Hình 19: Động mạch vùng vách mũi và khẩu cái',
    items: [
      { num: 1, answer: 'Động mạch khẩu cái xuống', accepted: ['ĐM khẩu cái xuống'] },
      { num: 2, answer: 'Động mạch khẩu cái lớn', accepted: ['ĐM khẩu cái lớn'] },
      { num: 3, answer: 'Động mạch khẩu cái bé', accepted: ['ĐM khẩu cái bé'] },
      { num: 4, answer: 'Động mạch mũi khẩu cái', accepted: ['ĐM mũi khẩu cái'] },
      { num: 5, answer: 'Động mạch bướm khẩu cái', accepted: ['ĐM bướm khẩu cái'] },
    ],
  },
];

// Bộ trạm số 3 trích từ "FA Quiz/Đề 2": 7 hình sạch chữ + 177 chi tiết đánh số (đối chiếu đầy đủ với PDF gốc)
const SET_3_STATIONS: DefaultStationSpec[] = [
  {
    imagePath: '/set3-stations/tram-01.webp',
    title: 'Hình 1: Tam giác cổ nông, mạch máu và đám rối cổ - cánh tay',
    items: [
      { num: 1, answer: 'Tĩnh mạch mặt', accepted: ['TM mặt'] },
      { num: 2, answer: 'Nhánh cổ của thần kinh mặt (VII)', accepted: ['Nhánh cổ của thần kinh mặt'] },
      { num: 3, answer: 'Tĩnh mạch sau hàm dưới', accepted: ['TM sau hàm dưới'] },
      { num: 4, answer: 'Tĩnh mạch tai sau', accepted: ['TM tai sau'] },
      { num: 5, answer: 'Tĩnh mạch cảnh trong', accepted: ['TM cảnh trong'] },
      { num: 6, answer: 'Cơ ức đòn chũm' },
      { num: 7, answer: 'Thần kinh chẩm nhỏ', accepted: ['TK chẩm nhỏ'] },
      { num: 8, answer: 'Động mạch và tĩnh mạch chẩm', accepted: ['ĐM và tĩnh mạch chẩm'] },
      { num: 9, answer: 'Thần kinh chẩm lớn', accepted: ['TK chẩm lớn'] },
      { num: 10, answer: 'Cơ thang' },
      { num: 11, answer: 'Cơ gối đầu' },
      { num: 12, answer: 'Đám rối cổ' },
      { num: 13, answer: 'Thần kinh phụ (XI)', accepted: ['Thần kinh phụ', 'TK phụ (XI)', 'Thần kinh XI', 'TK XI'] },
      { num: 14, answer: 'Thân trên của đám rối cánh tay' },
      { num: 15, answer: 'Nhánh nông của động mạch ngang cổ' },
      { num: 16, answer: 'Bụng dưới cơ vai móng' },
      { num: 17, answer: 'Xương đòn' },
      { num: 18, answer: 'Nhánh sâu của động mạch ngang cổ' },
      { num: 19, answer: 'Cơ đen-ta', accepted: ['Cơ delta', 'Cơ đen ta'] },
      { num: 20, answer: 'Nhánh đen-ta của động mạch cùng vai ngực', accepted: ['Nhánh delta của động mạch cùng vai ngực'] },
      { num: 21, answer: 'Tĩnh mạch đầu', accepted: ['TM đầu'] },
      { num: 22, answer: 'Đám rối cánh tay, phần trên đòn' },
      { num: 23, answer: 'Cơ ngực lớn' },
      { num: 24, answer: 'Động mạch dưới đòn', accepted: ['ĐM dưới đòn'] },
      { num: 25, answer: 'Động mạch trên vai', accepted: ['ĐM trên vai'] },
      { num: 26, answer: 'Tĩnh mạch cảnh ngoài', accepted: ['TM cảnh ngoài'] },
      { num: 27, answer: 'Động mạch ngang cổ', accepted: ['ĐM ngang cổ'] },
      { num: 28, answer: 'Cơ bậc thang trước' },
      { num: 29, answer: 'Cơ ức giáp' },
      { num: 30, answer: 'Rễ trên của quai cổ' },
      { num: 31, answer: 'Cơ ức móng' },
      { num: 32, answer: 'Bụng trên cơ vai móng' },
      { num: 33, answer: 'Thần kinh lang thang (X)', accepted: ['Thần kinh lang thang', 'TK lang thang (X)', 'Thần kinh X', 'TK X'] },
      { num: 34, answer: 'Động mạch cảnh chung', accepted: ['ĐM cảnh chung'] },
      { num: 35, answer: 'Động mạch giáp trên', accepted: ['ĐM giáp trên'] },
      { num: 36, answer: 'Động mạch thanh quản trên', accepted: ['ĐM thanh quản trên'] },
      { num: 37, answer: 'Động mạch cảnh ngoài', accepted: ['ĐM cảnh ngoài'] },
      { num: 38, answer: 'Nhánh dưới móng của động mạch giáp trên' },
      { num: 39, answer: 'Xương móng' },
      { num: 40, answer: 'Nhánh trên móng của động mạch lưỡi' },
      { num: 41, answer: 'Bụng trước cơ nhị thân' },
      { num: 42, answer: 'Tuyến dưới hàm' },
    ],
  },
  {
    imagePath: '/set3-stations/tram-02.webp',
    title: 'Hình 2: Mạch máu và thần kinh nông vùng đầu mặt cổ (1)',
    items: [
      { num: 1, answer: 'Động mạch thái dương nông', accepted: ['ĐM thái dương nông'] },
      { num: 2, answer: 'Thần kinh trên ổ mắt', accepted: ['TK trên ổ mắt'] },
      { num: 3, answer: 'Động mạch trên ổ mắt', accepted: ['ĐM trên ổ mắt'] },
      { num: 4, answer: 'Thần kinh trên ròng rọc', accepted: ['TK trên ròng rọc'] },
      { num: 5, answer: 'Thần kinh dưới ổ mắt', accepted: ['TK dưới ổ mắt'] },
      { num: 6, answer: 'Thần kinh cằm', accepted: ['TK cằm'] },
      { num: 7, answer: 'Động mạch mặt', accepted: ['ĐM mặt'] },
      { num: 8, answer: 'Tĩnh mạch mặt', accepted: ['TM mặt'] },
      { num: 9, answer: 'Nhánh cổ của thần kinh mặt (VII)', accepted: ['Nhánh cổ của thần kinh mặt'] },
      { num: 10, answer: 'Thần kinh ngang cổ', accepted: ['TK ngang cổ'] },
      { num: 11, answer: 'Cơ ức đòn chũm' },
      { num: 12, answer: 'Tĩnh mạch ngang cổ', accepted: ['TM ngang cổ'] },
      { num: 13, answer: 'Cơ thang' },
      { num: 14, answer: 'Các thần kinh trên đòn' },
      { num: 15, answer: 'Tĩnh mạch cảnh ngoài', accepted: ['TM cảnh ngoài'] },
      { num: 16, answer: 'Thần kinh phụ (XI)', accepted: ['Thần kinh phụ', 'TK phụ (XI)', 'Thần kinh XI', 'TK XI'] },
      { num: 17, answer: 'Thần kinh tai lớn', accepted: ['TK tai lớn'] },
      { num: 18, answer: 'Cơ gối đầu' },
      { num: 19, answer: 'Thần kinh chẩm nhỏ', accepted: ['TK chẩm nhỏ'] },
      { num: 20, answer: 'Đám rối mang tai của thần kinh mặt (VII)', accepted: ['Đám rối mang tai của thần kinh mặt'] },
      { num: 21, answer: 'Thần kinh chẩm lớn', accepted: ['TK chẩm lớn'] },
      { num: 22, answer: 'Thần kinh tai thái dương (V3)', accepted: ['Thần kinh tai thái dương', 'TK tai thái dương (V3)'] },
    ],
  },
  {
    imagePath: '/set3-stations/tram-03.webp',
    title: 'Hình 3: Thần kinh mặt (VII), tuyến mang tai và vùng cổ nông',
    items: [
      { num: 1, answer: 'Nhánh đỉnh của động mạch thái dương nông' },
      { num: 2, answer: 'Nhánh trán của động mạch thái dương nông' },
      { num: 3, answer: 'Cơ chẩm trán' },
      { num: 4, answer: 'Thần kinh trên ổ mắt', accepted: ['TK trên ổ mắt'] },
      { num: 5, answer: 'Cơ vòng mắt' },
      { num: 6, answer: 'Động mạch góc', accepted: ['ĐM góc'] },
      { num: 7, answer: 'Các nhánh gò má của thần kinh mặt (VII)', accepted: ['Các nhánh gò má của thần kinh mặt'] },
      { num: 8, answer: 'Ống tuyến mang tai' },
      { num: 9, answer: 'Các nhánh má của thần kinh mặt (VII)', accepted: ['Các nhánh má của thần kinh mặt'] },
      { num: 10, answer: 'Cơ cắn' },
      { num: 11, answer: 'Nhánh bờ hàm dưới của thần kinh mặt (VII)', accepted: ['Nhánh bờ hàm dưới của thần kinh mặt'] },
      { num: 12, answer: 'Cơ bám da cổ' },
      { num: 13, answer: 'Thần kinh tai lớn', accepted: ['TK tai lớn'] },
      { num: 14, answer: 'Thần kinh phụ (XI)', accepted: ['Thần kinh phụ', 'TK phụ (XI)', 'Thần kinh XI', 'TK XI'] },
      { num: 15, answer: 'Cơ thang' },
      { num: 16, answer: 'Cơ nâng vai' },
      { num: 17, answer: 'Tĩnh mạch cảnh ngoài', accepted: ['TM cảnh ngoài'] },
      { num: 18, answer: 'Thần kinh chẩm nhỏ', accepted: ['TK chẩm nhỏ'] },
      { num: 19, answer: 'Tuyến mang tai' },
      { num: 20, answer: 'Các nhánh thái dương của thần kinh mặt (VII)', accepted: ['Các nhánh thái dương của thần kinh mặt'] },
      { num: 21, answer: 'Thần kinh tai thái dương (V3)', accepted: ['Thần kinh tai thái dương', 'TK tai thái dương (V3)'] },
      { num: 22, answer: 'Cơ thái dương' },
    ],
  },
  {
    imagePath: '/set3-stations/tram-04.webp',
    title: 'Hình 4: Hệ động mạch vùng đầu mặt cổ nhìn nghiêng',
    items: [
      { num: 1, answer: 'Động mạch ngang mặt', accepted: ['ĐM ngang mặt'] },
      { num: 2, answer: 'Động mạch gò má - ổ mắt', accepted: ['ĐM gò má - ổ mắt', 'Động mạch gò má ổ mắt'] },
      { num: 3, answer: 'Nhánh trán của động mạch thái dương nông' },
      { num: 4, answer: 'Động mạch thái dương giữa', accepted: ['ĐM thái dương giữa'] },
      { num: 5, answer: 'Nhánh đỉnh của động mạch thái dương nông' },
      { num: 6, answer: 'Động mạch thái dương nông', accepted: ['ĐM thái dương nông'] },
      { num: 7, answer: 'Động mạch trâm chũm', accepted: ['ĐM trâm chũm'] },
      { num: 8, answer: 'Các nhánh chẩm của động mạch chẩm' },
      { num: 9, answer: 'Nhánh chẩm của động mạch tai sau' },
      { num: 10, answer: 'Động mạch tai sau', accepted: ['ĐM tai sau'] },
      { num: 11, answer: 'Động mạch chẩm (đoạn sau tai)', accepted: ['Động mạch chẩm', 'ĐM chẩm (đoạn sau tai)'] },
      { num: 12, answer: 'Nhánh chũm của động mạch chẩm' },
      { num: 13, answer: 'Nhánh ức đòn chũm của động mạch chẩm' },
      { num: 14, answer: 'Động mạch hàm trên', accepted: ['ĐM hàm trên', 'ĐM hàm'] },
      { num: 15, answer: 'Động mạch khẩu cái lên', accepted: ['ĐM khẩu cái lên'] },
      { num: 16, answer: 'Động mạch chẩm (đoạn gốc)', accepted: ['Động mạch chẩm', 'ĐM chẩm (đoạn gốc)'] },
      { num: 17, answer: 'Động mạch mặt (chỗ xuất phát)', accepted: ['Động mạch mặt', 'ĐM mặt (chỗ xuất phát)'] },
      { num: 18, answer: 'Động mạch hầu lên', accepted: ['ĐM hầu lên'] },
      { num: 19, answer: 'Động mạch cảnh ngoài', accepted: ['ĐM cảnh ngoài'] },
      { num: 20, answer: 'Động mạch cảnh trong', accepted: ['ĐM cảnh trong'] },
      { num: 21, answer: 'Chỗ chia đôi của động mạch cảnh chung' },
      { num: 22, answer: 'Động mạch cảnh chung', accepted: ['ĐM cảnh chung'] },
      { num: 23, answer: 'Động mạch giáp trên', accepted: ['ĐM giáp trên'] },
      { num: 24, answer: 'Động mạch lưỡi', accepted: ['ĐM lưỡi'] },
      { num: 25, answer: 'Động mạch huyệt răng dưới', accepted: ['ĐM huyệt răng dưới'] },
      { num: 26, answer: 'Động mạch dưới cằm', accepted: ['ĐM dưới cằm'] },
      { num: 27, answer: 'Động mạch mặt (đoạn trên xương hàm dưới)', accepted: ['Động mạch mặt', 'ĐM mặt (đoạn trên xương hàm dưới)'] },
      { num: 28, answer: 'Động mạch cằm', accepted: ['ĐM cằm'] },
      { num: 29, answer: 'Động mạch môi dưới', accepted: ['ĐM môi dưới'] },
      { num: 30, answer: 'Động mạch má', accepted: ['ĐM má'] },
      { num: 31, answer: 'Động mạch khẩu cái xuống', accepted: ['ĐM khẩu cái xuống'] },
      { num: 32, answer: 'Động mạch môi trên', accepted: ['ĐM môi trên'] },
      { num: 33, answer: 'Động mạch huyệt răng trên sau', accepted: ['ĐM huyệt răng trên sau'] },
      { num: 34, answer: 'Động mạch dưới ổ mắt', accepted: ['ĐM dưới ổ mắt'] },
      { num: 35, answer: 'Động mạch góc', accepted: ['ĐM góc'] },
      { num: 36, answer: 'Động mạch bướm khẩu cái', accepted: ['ĐM bướm khẩu cái'] },
      { num: 37, answer: 'Động mạch màng não giữa', accepted: ['ĐM màng não giữa'] },
      { num: 38, answer: 'Các động mạch thái dương sâu trước và sau' },
    ],
  },
  {
    imagePath: '/set3-stations/tram-05.webp',
    title: 'Hình 5: Các nhánh tận của thần kinh mặt (VII)',
    items: [
      { num: 1, answer: 'Cơ vòng mắt' },
      { num: 2, answer: 'Các nhánh thái dương', accepted: ['Các nhánh thái dương của thần kinh mặt (VII)', 'Các nhánh thái dương của thần kinh mặt'] },
      { num: 3, answer: 'Các nhánh gò má', accepted: ['Các nhánh gò má của thần kinh mặt (VII)', 'Các nhánh gò má của thần kinh mặt'] },
      { num: 4, answer: 'Ống tuyến mang tai' },
      { num: 5, answer: 'Các nhánh má', accepted: ['Các nhánh má của thần kinh mặt (VII)', 'Các nhánh má của thần kinh mặt'] },
      { num: 6, answer: 'Nhánh bờ hàm dưới', accepted: ['Nhánh bờ hàm dưới của thần kinh mặt (VII)', 'Nhánh bờ hàm dưới của thần kinh mặt'] },
      { num: 7, answer: 'Cơ bám da cổ' },
      { num: 8, answer: 'Tuyến mang tai' },
      { num: 9, answer: 'Nhánh cổ', accepted: ['Nhánh cổ của thần kinh mặt (VII)', 'Nhánh cổ của thần kinh mặt'] },
      { num: 10, answer: 'Thần kinh tai sau', accepted: ['TK tai sau'] },
      { num: 11, answer: 'Thân thần kinh mặt (VII)', accepted: ['Thân thần kinh mặt', 'Thần kinh mặt (VII)', 'Thần kinh VII', 'TK VII'] },
    ],
  },
  {
    imagePath: '/set3-stations/tram-06.webp',
    title: 'Hình 6: Thần kinh và mạch máu vùng lưỡi - sàn miệng',
    items: [
      { num: 1, answer: 'Thần kinh lưỡi', accepted: ['TK lưỡi'] },
      { num: 2, answer: 'Mỏm vẹt xương hàm dưới', accepted: ['Mỏm vẹt XHD', 'Mỏm vẹt'] },
      { num: 3, answer: 'Thừng nhĩ' },
      { num: 4, answer: 'Thần kinh thiệt hầu (IX)', accepted: ['Thần kinh thiệt hầu', 'TK thiệt hầu (IX)', 'Thần kinh IX', 'TK IX'] },
      { num: 5, answer: 'Lồi cầu xương hàm dưới', accepted: ['Lồi cầu XHD', 'Lồi cầu'] },
      { num: 6, answer: 'Thần kinh hạ thiệt (XII)', accepted: ['Thần kinh hạ thiệt', 'TK hạ thiệt (XII)', 'Thần kinh XII', 'TK XII'] },
      { num: 7, answer: 'Mỏm trâm' },
      { num: 8, answer: 'Động mạch chẩm', accepted: ['ĐM chẩm'] },
      { num: 9, answer: 'Nhánh ức đòn chũm của động mạch chẩm' },
      { num: 10, answer: 'Tĩnh mạch cảnh trong', accepted: ['TM cảnh trong'] },
      { num: 11, answer: 'Động mạch cảnh chung', accepted: ['ĐM cảnh chung'] },
      { num: 12, answer: 'Động mạch cảnh ngoài', accepted: ['ĐM cảnh ngoài'] },
      { num: 13, answer: 'Động mạch lưỡi', accepted: ['ĐM lưỡi'] },
      { num: 14, answer: 'Tĩnh mạch lưng lưỡi', accepted: ['TM lưng lưỡi'] },
      { num: 15, answer: 'Tĩnh mạch lưỡi sâu', accepted: ['TM lưỡi sâu'] },
      { num: 16, answer: 'Cơ móng lưỡi' },
      { num: 17, answer: 'Xương móng' },
      { num: 18, answer: 'Hạch dưới hàm' },
    ],
  },
  {
    imagePath: '/set3-stations/tram-07.webp',
    title: 'Hình 7: Hệ tĩnh mạch vùng đầu mặt cổ',
    items: [
      { num: 1, answer: 'Tĩnh mạch trên ổ mắt', accepted: ['TM trên ổ mắt'] },
      { num: 2, answer: 'Đám rối tĩnh mạch chân bướm' },
      { num: 3, answer: 'Tĩnh mạch trên ròng rọc', accepted: ['TM trên ròng rọc'] },
      { num: 4, answer: 'Tĩnh mạch thái dương nông', accepted: ['TM thái dương nông'] },
      { num: 5, answer: 'Tĩnh mạch mắt', accepted: ['TM mắt'] },
      { num: 6, answer: 'Tĩnh mạch chẩm', accepted: ['TM chẩm'] },
      { num: 7, answer: 'Tĩnh mạch hàm trên', accepted: ['TM hàm trên'] },
      { num: 8, answer: 'Tĩnh mạch sau hàm dưới', accepted: ['TM sau hàm dưới'] },
      { num: 9, answer: 'Tĩnh mạch tai sau', accepted: ['TM tai sau'] },
      { num: 10, answer: 'Cơ ức đòn chũm' },
      { num: 11, answer: 'Vị trí tuyến mang tai', accepted: ['Tuyến mang tai'] },
      { num: 12, answer: 'Tĩnh mạch cảnh ngoài', accepted: ['TM cảnh ngoài'] },
      { num: 13, answer: 'Tĩnh mạch cảnh trong', accepted: ['TM cảnh trong'] },
      { num: 14, answer: 'Tĩnh mạch cảnh trước', accepted: ['TM cảnh trước'] },
      { num: 15, answer: 'Tĩnh mạch mặt', accepted: ['TM mặt'] },
      { num: 16, answer: 'Tĩnh mạch dưới cằm', accepted: ['TM dưới cằm'] },
      { num: 17, answer: 'Tĩnh mạch huyệt răng dưới', accepted: ['TM huyệt răng dưới', 'Tĩnh mạch huyệt răng'] },
      { num: 18, answer: 'Tĩnh mạch cằm', accepted: ['TM cằm'] },
      { num: 19, answer: 'Tĩnh mạch môi dưới', accepted: ['TM môi dưới'] },
      { num: 20, answer: 'Các tĩnh mạch răng dưới' },
      { num: 21, answer: 'Các tĩnh mạch răng trên' },
      { num: 22, answer: 'Tĩnh mạch môi trên', accepted: ['TM môi trên'] },
      { num: 23, answer: 'Tĩnh mạch góc', accepted: ['TM góc'] },
      { num: 24, answer: 'Tĩnh mạch mũi ngoài', accepted: ['TM mũi ngoài'] },
    ],
  },
];

async function insertSetFromSpecs(
  database: ChayTramDatabase,
  setName: string,
  order: number,
  specs: DefaultStationSpec[],
): Promise<void> {
  const now = Date.now();
  const setId = generateId();

  const stationSet: StationSet = {
    id: setId,
    name: setName,
    order,
    isSample: false,
    createdAt: now,
    updatedAt: now,
  };

  const imageRecords: Array<{ id: string; blob: Blob; mimeType: string; createdAt: number }> = [];
  const stationRecords: Station[] = [];

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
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
      await database.stationSets.add(stationSet);
      await database.images.bulkAdd(imageRecords);
      await database.stations.bulkAdd(stationRecords);
    },
  );
}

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
    await insertSetFromSpecs(database, DEFAULT_SET_NAME, 0, DEFAULT_STATIONS);
  } else if (existingSets.length === 0) {
    await insertSetFromSpecs(database, DEFAULT_SET_NAME, 0, DEFAULT_STATIONS);
  }

  // Tự động nạp Bộ trạm số 2 (19 hình) cho cả người dùng mới và người dùng cũ chưa có bộ này
  const currentSets = await database.stationSets.toArray();
  const hasSet2 = currentSets.some((s) => s.name === SET_2_NAME);
  const alreadySeededFlag =
    typeof window !== 'undefined' &&
    typeof window.localStorage !== 'undefined' &&
    window.localStorage.getItem(SET_2_SEEDED_FLAG) === '1';

  if (!hasSet2 && (!alreadySeededFlag || existingSets.length === 0)) {
    const nextOrder =
      currentSets.length > 0 ? Math.max(...currentSets.map((s) => s.order)) + 1 : 0;
    await insertSetFromSpecs(database, SET_2_NAME, nextOrder, SET_2_STATIONS);
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(SET_2_SEEDED_FLAG, '1');
    }
  }

  // Tự động nạp Bộ trạm số 3 (Test nội bộ 2026 - Đề 2 FA Quiz, 7 hình / 177 câu) cho cả người dùng mới và cũ
  const setsAfterSet2 = await database.stationSets.toArray();
  const hasSet3 = setsAfterSet2.some((s) => s.name === SET_3_NAME);
  const alreadySeededSet3Flag =
    typeof window !== 'undefined' &&
    typeof window.localStorage !== 'undefined' &&
    window.localStorage.getItem(SET_3_SEEDED_FLAG) === '1';

  if (!hasSet3 && (!alreadySeededSet3Flag || existingSets.length === 0)) {
    const nextOrder =
      setsAfterSet2.length > 0 ? Math.max(...setsAfterSet2.map((s) => s.order)) + 1 : 0;
    await insertSetFromSpecs(database, SET_3_NAME, nextOrder, SET_3_STATIONS);
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(SET_3_SEEDED_FLAG, '1');
    }
  }
}
