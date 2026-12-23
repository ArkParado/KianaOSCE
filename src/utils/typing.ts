import type { PreparedExamStation } from '../types';

const FILLER_WORDS = new Set(['ben', 'cua', 'nhanh', 'cac', 'vung']);

// Các cặp từ khóa giải phẫu đối lập: nếu hai chuỗi khác nhau ở các từ này thì KHÔNG được coi là đúng
const CONTRAST_TOKENS = new Set([
  'tren',
  'duoi',
  'truoc',
  'sau',
  'trong',
  'ngoai',
  'trai',
  'phai',
  'lon',
  'be',
  'nho',
  'nong',
  'sau',
  'giua',
  'len',
  'xuong',
  'dinh',
  'tran',
  'moi',
  'cam',
  'luoi',
  'mat',
  'ham',
  'tai',
  'cham',
  'giap',
  'don',
  'canh',
  'ma',
  'can',
  'mui',
  'le',
  'mi',
  'sang',
  'vii',
  'ix',
  'x',
  'xi',
  'xii',
  'v1',
  'v2',
  'v3',
  'ngang',
  'thang',
  'cao',
]);

export function stripVietnameseDiacritics(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd');
}

export function normalizeTypedAnswer(text: string): string {
  return text
    .trim()
    .replace(/[.,;:()\-_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('vi-VN');
}

function canonicalizeSemantic(text: string): {
  full: string;
  core: string;
  tokens: string[];
  kind: 'artery' | 'vein' | 'nerve' | 'other';
} {
  const noAccent = stripVietnameseDiacritics(normalizeTypedAnswer(text))
    // Mở rộng viết tắt giải phẫu phổ biến
    .replace(/\bdm\b/g, 'dong mach')
    .replace(/\btm\b/g, 'tinh mach')
    .replace(/\btk\b/g, 'than kinh')
    .replace(/\bxhd\b/g, 'xuong ham duoi')
    .replace(/\bxht\b/g, 'xuong ham tren')
    .replace(/\bv\s*1\b/g, 'v1')
    .replace(/\bv\s*2\b/g, 'v2')
    .replace(/\bv\s*3\b/g, 'v3')
    .replace(/\s+/g, ' ')
    .trim();

  let kind: 'artery' | 'vein' | 'nerve' | 'other' = 'other';
  if (noAccent.includes('dong mach')) kind = 'artery';
  else if (noAccent.includes('tinh mach')) kind = 'vein';
  else if (
    noAccent.includes('than kinh') ||
    noAccent.includes('hach') ||
    noAccent.includes('thung nhi')
  ) {
    kind = 'nerve';
  }

  const rawTokens = noAccent ? noAccent.split(' ') : [];
  const coreTokens = rawTokens.filter((t) => !FILLER_WORDS.has(t));

  return {
    full: noAccent,
    core: coreTokens.join(' '),
    tokens: coreTokens,
    kind,
  };
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function hasContradictingContrastTokens(aTokens: string[], bTokens: string[]): boolean {
  const aContrast = new Set(aTokens.filter((t) => CONTRAST_TOKENS.has(t)));
  const bContrast = new Set(bTokens.filter((t) => CONTRAST_TOKENS.has(t)));
  if (aContrast.size !== bContrast.size) return true;
  for (const t of aContrast) {
    if (!bContrast.has(t)) return true;
  }
  return false;
}

function matchesSingleTarget(typedRaw: string, targetRaw: string): boolean {
  // 1. Khớp chính xác sau khi chuẩn hóa cơ bản
  const normTyped = normalizeTypedAnswer(typedRaw);
  const normTarget = normalizeTypedAnswer(targetRaw);
  if (!normTyped || !normTarget) return false;
  if (normTyped === normTarget) return true;

  // 2. Chuẩn hóa ngữ nghĩa (bỏ dấu, mở rộng viết tắt ĐM/TM/TK, bỏ từ đệm như "bên", "của")
  const t = canonicalizeSemantic(typedRaw);
  const g = canonicalizeSemantic(targetRaw);

  if (!t.core || !g.core) return false;

  // Nếu cả 2 đều ghi rõ loại cấu trúc (ĐM / TM / TK) mà khác loại -> chắc chắn sai
  if (t.kind !== 'other' && g.kind !== 'other' && t.kind !== g.kind) {
    return false;
  }

  // Khớp chính xác chuỗi lõi không dấu (VD: "dm canh ngoai phai" == "tĩnh mạch..." bị loại ở trên; "tm canh ngoai phai" == "Tĩnh mạch cảnh ngoài bên phải")
  if (t.full === g.full || t.core === g.core) return true;

  // Nếu đáp án chứa dấu "/" (VD: "Động mạch ngang mặt / ống Stenon"), chỉ cần khớp 1 vế
  if (targetRaw.includes('/')) {
    const parts = targetRaw.split('/').map((p) => p.trim()).filter(Boolean);
    if (parts.some((part) => matchesSingleTarget(typedRaw, part))) {
      return true;
    }
  }

  // Bảo vệ chống sai nghĩa: các từ khóa giải phẫu đối lập (trên/dưới, trái/phải, trong/ngoài, lớn/bé...) phải khớp
  if (hasContradictingContrastTokens(t.tokens, g.tokens)) {
    return false;
  }

  // Cho phép đảo nhẹ trật tự từ nếu tập từ lõi trùng nhau hoàn toàn (VD: "động mạch mặt" vs "mạch động mặt")
  if (
    t.tokens.length === g.tokens.length &&
    t.tokens.length >= 2 &&
    [...t.tokens].sort().join(' ') === [...g.tokens].sort().join(' ')
  ) {
    return true;
  }

  // Cho phép gõ sai chính tả nhỏ (1 ký tự cho cụm ngắn, 2 ký tự cho cụm >= 14 ký tự) khi không mâu thuẫn từ khóa
  const dist = levenshtein(t.core, g.core);
  const maxAllowed = g.core.length >= 14 ? 2 : g.core.length >= 7 ? 1 : 0;
  return dist <= maxAllowed;
}

/**
 * Chấm tự động câu trả lời gõ tay theo ngữ nghĩa:
 * - Không bắt buộc đúng từng chữ / dấu / từ đệm ("bên", "của")
 * - Chấp nhận viết tắt phổ biến (ĐM, TM, TK) và lỗi gõ nhẹ
 * - Vẫn chấm chặt các từ khóa giải phẫu phân biệt nghĩa (trên/dưới, trái/phải, trong/ngoài, ĐM/TM/TK...).
 */
export function isTypedAnswerCorrect(
  typed: string | undefined | null,
  correctAnswer: string,
  acceptedAnswers: string[] = [],
): boolean {
  if (!typed || !typed.trim()) return false;
  const targets = [correctAnswer, ...acceptedAnswers].filter((s) => s.trim().length > 0);
  return targets.some((target) => matchesSingleTarget(typed, target));
}

/**
 * Với mỗi trạm, chọn ngẫu nhiên đúng 1 câu hỏi (1 chi tiết đánh số trên hình).
 */
export function pickOneRandomQuestionPerStation(
  stations: PreparedExamStation[],
  rng: () => number = Math.random,
): PreparedExamStation[] {
  return stations
    .filter((ps) => ps.questions.length > 0)
    .map((ps) => {
      const idx = Math.floor(rng() * ps.questions.length);
      return {
        station: ps.station,
        questions: [ps.questions[idx]],
      };
    });
}
