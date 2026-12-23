export type StructureCategory =
  | 'artery'
  | 'vein'
  | 'nerve'
  | 'muscle'
  | 'gland'
  | 'fracture'
  | 'bone'
  | 'landmark'
  | 'other';

export type StructureFilterTag = 'all' | 'vascular' | 'nerve' | 'bone' | 'muscle_gland';

export interface StructureFilterOption {
  id: StructureFilterTag;
  label: string;
  shortLabel: string;
}

export const STRUCTURE_FILTER_OPTIONS: readonly StructureFilterOption[] = [
  { id: 'all', label: 'Tất cả cấu trúc', shortLabel: 'Tất cả' },
  { id: 'vascular', label: 'Mạch máu (ĐM / TM)', shortLabel: 'Mạch máu' },
  { id: 'nerve', label: 'Thần kinh', shortLabel: 'Thần kinh' },
  { id: 'bone', label: 'Xương & Mốc giải phẫu', shortLabel: 'Xương & Mốc' },
  { id: 'muscle_gland', label: 'Cơ, Tuyến & Khác', shortLabel: 'Cơ & Tuyến' },
] as const;

export function isStructureFilterTag(value: unknown): value is StructureFilterTag {
  return (
    value === 'all' ||
    value === 'vascular' ||
    value === 'nerve' ||
    value === 'bone' ||
    value === 'muscle_gland'
  );
}

export function getStructureFilterTagForAnswer(
  answer: string,
): Exclude<StructureFilterTag, 'all'> {
  const cat = classifyStructureCategory(answer);
  if (cat === 'artery' || cat === 'vein') return 'vascular';
  if (cat === 'nerve') return 'nerve';
  if (cat === 'bone' || cat === 'landmark' || cat === 'fracture') return 'bone';
  return 'muscle_gland';
}

export function matchesStructureFilter(answer: string, filter: StructureFilterTag): boolean {
  if (filter === 'all') return true;
  return getStructureFilterTagForAnswer(answer) === filter;
}

export interface CatalogAnswerPoolEntry {
  answer: string;
  acceptedAnswers?: string[];
  stationKey: string;
  category: StructureCategory;
}

const FILLER_WORDS = new Set(['ben', 'cua', 'nhanh', 'cac', 'vung', 'day', 'nuoc', 'bot']);

const CRANIAL_NERVE_TOKENS = new Set(['v1', 'v2', 'v3', 'vii', 'ix', 'x', 'xi', 'xii']);

// Ánh xạ tên dây thần kinh sọ ↔ số La Mã để "TK VII" khớp "Thần kinh mặt (VII)" và "Nhánh bờ hàm dưới TK VII"
const CRANIAL_NERVE_PAIRS: Array<{ roman: string; name: string }> = [
  { roman: 'vii', name: 'mat' },
  { roman: 'ix', name: 'thiet hau' },
  { roman: 'x', name: 'lang thang' },
  { roman: 'xi', name: 'phu' },
  { roman: 'xii', name: 'ha thiet' },
];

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

export function shuffleWithRng<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

export function normalizeCompareText(text: string): string {
  return text.trim().toLowerCase();
}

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
    .toLowerCase();
}

export function classifyStructureCategory(answer: string): StructureCategory {
  const norm = normalizeCompareText(answer);
  if (norm.startsWith('gãy ')) {
    return 'fracture';
  }
  if (
    norm.includes('động mạch') ||
    norm.startsWith('đm ') ||
    norm.includes('thân động mạch')
  ) {
    return 'artery';
  }
  if (
    norm.includes('tĩnh mạch') ||
    norm.startsWith('tm ') ||
    norm.includes('đám rối tĩnh mạch')
  ) {
    return 'vein';
  }
  if (
    norm.includes('thần kinh') ||
    norm.startsWith('tk ') ||
    norm.includes('hạch ') ||
    norm.includes('thừng nhĩ') ||
    norm.includes('rễ vận động') ||
    norm.includes('quai cổ') ||
    norm.includes('đám rối cổ') ||
    norm.includes('đám rối cánh tay') ||
    norm.includes('đám rối mang tai') ||
    norm === 'các nhánh thái dương' ||
    norm === 'các nhánh gò má' ||
    norm === 'các nhánh má' ||
    norm === 'nhánh bờ hàm dưới' ||
    norm === 'nhánh cổ'
  ) {
    return 'nerve';
  }
  if (norm.includes('tuyến ') || norm.startsWith('ống tuyến')) {
    return 'gland';
  }
  if (
    norm.startsWith('cơ ') ||
    norm.startsWith('bó ') ||
    norm.startsWith('đầu ') ||
    norm.startsWith('bụng ')
  ) {
    return 'muscle';
  }
  if (norm.startsWith('xương ')) {
    return 'bone';
  }
  if (
    norm.startsWith('lỗ ') ||
    norm.startsWith('hố ') ||
    norm.startsWith('mỏm ') ||
    norm.startsWith('gai ') ||
    norm.startsWith('mảnh ') ||
    norm.startsWith('đường ') ||
    norm.startsWith('rãnh ') ||
    norm.startsWith('gờ ') ||
    norm.startsWith('lồi ') ||
    norm.startsWith('góc ') ||
    norm.startsWith('khuyết ') ||
    norm.startsWith('ổ ') ||
    norm.startsWith('móc ') ||
    norm.startsWith('diện khớp') ||
    norm.startsWith('đĩa khớp') ||
    norm.startsWith('dây chằng')
  ) {
    return 'landmark';
  }
  return 'other';
}

function canonicalizeSemantic(text: string): {
  full: string;
  core: string;
  tokens: string[];
  kind: 'artery' | 'vein' | 'nerve' | 'other';
} {
  let noAccent = stripVietnameseDiacritics(normalizeTypedAnswer(text))
    .replace(/\bdm\b/g, 'dong mach')
    .replace(/\btm\b/g, 'tinh mach')
    .replace(/\btk\b/g, 'than kinh')
    .replace(/\bdc\b/g, 'day chang')
    .replace(/\bxhd\b/g, 'xuong ham duoi')
    .replace(/\bxht\b/g, 'xuong ham tren')
    .replace(
      /\bx\s+(ham|go\s+ma|mong|buom|thai\s+duong|cham|dinh|tran|mui|le|la\s+mia|don|khau\s+cai|sang|so)\b/g,
      'xuong $1',
    )
    .replace(/\bv\s*1\b/g, 'v1')
    .replace(/\bv\s*2\b/g, 'v2')
    .replace(/\bv\s*3\b/g, 'v3')
    // Đổi số Ả Rập cho dây thần kinh sọ (VD: "than kinh 7" -> "than kinh vii", "day than kinh so so 12" -> "than kinh xii")
    .replace(/\bthan kinh(?:\s+so){0,2}\s+7\b/g, 'than kinh vii')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+9\b/g, 'than kinh ix')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+10\b/g, 'than kinh x')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+11\b/g, 'than kinh xi')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+12\b/g, 'than kinh xii')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+5\b/g, 'than kinh v')
    .replace(/\bthan kinh(?:\s+so){1,2}\s+(vii|ix|x|xi|xii|v1|v2|v3)\b/g, 'than kinh $1')
    .replace(/\s+/g, ' ')
    .trim();

  // Chuẩn hóa "đám rối thần kinh cổ" -> "đám rối cổ" (giữ nguyên đám rối tĩnh mạch)
  noAccent = noAccent.replace(/\bdam roi than kinh\b/g, 'dam roi');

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

/**
 * Khoảng cách Damerau-Levenshtein (Optimal String Alignment):
 * coi lỗi gõ đảo 2 phím cạnh nhau (VD: "mahc" ↔ "mach", "duio" ↔ "duoi") là 1 lỗi thay vì 2.
 */
function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (!la) return lb;
  if (!lb) return la;

  let prevPrev = new Array<number>(lb + 1).fill(0);
  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, prevPrev[j - 2] + 1);
      }
      curr[j] = val;
    }
    const tmp = prevPrev;
    prevPrev = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

/**
 * Kiểm tra xung đột từ khóa đối lập giải phẫu, có dung sai 1 lỗi gõ phím (không áp dụng cho 2 từ đối lập thật).
 */
function hasContradictingContrastTokens(typedTokens: string[], targetTokens: string[]): boolean {
  const typedContrast = new Set(typedTokens.filter((t) => CONTRAST_TOKENS.has(t)));
  const targetContrast = new Set(targetTokens.filter((t) => CONTRAST_TOKENS.has(t)));

  // Nếu người gõ ghi một từ khóa đối lập hợp lệ khác với đáp án -> xung đột ngay (VD: "tren" vs "duoi", "trai" vs "phai")
  for (const t of typedContrast) {
    if (!targetContrast.has(t)) return true;
  }

  // Với mỗi từ khóa đối lập có trong đáp án mà chưa khớp chính xác ở câu gõ:
  // chỉ cho phép cứu nếu có 1 token không thuộc CONTRAST_TOKENS (tức lỗi đánh máy như "cannh", "duio", "cann")
  // cách đúng 1 bước Damerau-Levenshtein.
  const nonContrastTyped = typedTokens.filter((t) => !CONTRAST_TOKENS.has(t));
  for (const req of targetContrast) {
    if (typedContrast.has(req)) continue;
    const rescuedByTypo =
      req.length >= 3 &&
      nonContrastTyped.some((tok) => tok.length >= 4 && damerauLevenshtein(tok, req) === 1);
    if (!rescuedByTypo) return true;
  }

  return false;
}

function stripParentheticals(text: string): string {
  return text.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractCranialNumbers(text: string): Set<string> {
  const tokens = canonicalizeSemantic(text).tokens;
  return new Set(tokens.filter((t) => CRANIAL_NERVE_TOKENS.has(t)));
}

function hasConflictingCranialNumbers(aRaw: string, bRaw: string): boolean {
  const aNums = extractCranialNumbers(aRaw);
  const bNums = extractCranialNumbers(bRaw);
  if (aNums.size === 0 || bNums.size === 0) return false;
  for (const n of aNums) {
    if (!bNums.has(n)) return true;
  }
  for (const n of bNums) {
    if (!aNums.has(n)) return true;
  }
  return false;
}

function expandCranialShortForms(text: string): string {
  let s = stripVietnameseDiacritics(normalizeTypedAnswer(text))
    .replace(/\btk\b/g, 'than kinh')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+7\b/g, 'than kinh vii')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+9\b/g, 'than kinh ix')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+10\b/g, 'than kinh x')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+11\b/g, 'than kinh xi')
    .replace(/\bthan kinh(?:\s+so){0,2}\s+12\b/g, 'than kinh xii')
    .replace(/\bthan kinh(?:\s+so){1,2}\s+(vii|ix|x|xi|xii)\b/g, 'than kinh $1');
  for (const pair of CRANIAL_NERVE_PAIRS) {
    const re = new RegExp(`\\bthan kinh\\s+${pair.roman}\\b`, 'g');
    s = s.replace(re, `than kinh ${pair.name} ${pair.roman}`);
  }
  return s;
}

function coreMatch(typedRaw: string, targetRaw: string): boolean {
  const normTyped = normalizeTypedAnswer(typedRaw);
  const normTarget = normalizeTypedAnswer(targetRaw);
  if (!normTyped || !normTarget) return false;
  if (normTyped === normTarget) return true;

  const t = canonicalizeSemantic(typedRaw);
  const g = canonicalizeSemantic(targetRaw);

  if (!t.core || !g.core) return false;

  if (t.kind !== 'other' && g.kind !== 'other' && t.kind !== g.kind) {
    return false;
  }

  if (t.full === g.full || t.core === g.core) return true;

  if (hasContradictingContrastTokens(t.tokens, g.tokens)) {
    return false;
  }

  if (
    t.tokens.length === g.tokens.length &&
    t.tokens.length >= 2 &&
    [...t.tokens].sort().join(' ') === [...g.tokens].sort().join(' ')
  ) {
    return true;
  }

  const dist = damerauLevenshtein(t.core, g.core);
  const maxAllowed = g.core.length >= 13 ? 2 : g.core.length >= 6 ? 1 : 0;
  return dist <= maxAllowed;
}

function matchesSingleTarget(typedRaw: string, targetRaw: string): boolean {
  if (!typedRaw.trim() || !targetRaw.trim()) return false;
  if (hasConflictingCranialNumbers(typedRaw, targetRaw)) return false;

  if (targetRaw.includes('/')) {
    const parts = targetRaw
      .split('/')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.some((part) => matchesSingleTarget(typedRaw, part))) {
      return true;
    }
  }

  if (coreMatch(typedRaw, targetRaw)) return true;

  // 1. Thử khớp khi mở rộng cách viết tắt dây thần kinh sọ (VD: "TK VII", "nhanh bo ham duoi tk vii", "TK 7" <-> "Thần kinh mặt")
  const expandedTyped = expandCranialShortForms(typedRaw);
  if (expandedTyped !== typedRaw && coreMatch(expandedTyped, targetRaw)) {
    return true;
  }
  const targetNormSimple = stripVietnameseDiacritics(normalizeTypedAnswer(targetRaw));
  for (const pair of CRANIAL_NERVE_PAIRS) {
    const typedHasPair =
      expandedTyped.includes(`than kinh ${pair.name} ${pair.roman}`) ||
      new RegExp(`\\bthan kinh\\s+${pair.roman}\\b`).test(expandedTyped);
    const targetIsExactPairName =
      targetNormSimple === `than kinh ${pair.name}` ||
      targetNormSimple === `day than kinh ${pair.name}` ||
      targetNormSimple === `than kinh ${pair.name} ${pair.roman}` ||
      targetNormSimple === `than kinh ${pair.roman}`;
    if (typedHasPair && targetIsExactPairName) {
      return true;
    }
  }

  // 2. Thử khớp phần tên chính sau khi lược bỏ chú thích trong ngoặc đơn `(...)` ở cả hai phía
  //    (VD: "Động mạch cảnh ngoài (nhánh tận)", "Thần kinh mặt (VII)", "Thần kinh mắt (V1)")
  const strippedTyped = stripParentheticals(typedRaw);
  const strippedTarget = stripParentheticals(targetRaw);
  if (
    (strippedTyped !== typedRaw.trim() || strippedTarget !== targetRaw.trim()) &&
    canonicalizeSemantic(strippedTyped).tokens.length >= 2
  ) {
    if (coreMatch(strippedTyped, strippedTarget)) return true;
    const expandedStripped = expandCranialShortForms(strippedTyped);
    if (expandedStripped !== strippedTyped && coreMatch(expandedStripped, strippedTarget)) {
      return true;
    }
  }

  // 3. Thử khớp khi sinh viên ghi thêm bổ ngữ sở hữu chỉ xương chủ (VD: "Mỏm vẹt của xương hàm dưới" -> "Mỏm vẹt",
  //    hoặc lược chữ "của": "Mỏm trâm xương thái dương" -> "Mỏm trâm")
  const typedNoAccent = stripVietnameseDiacritics(strippedTyped).toLowerCase();
  const targetNoAccent = stripVietnameseDiacritics(strippedTarget).toLowerCase();
  if (!targetNoAccent.includes('xuong')) {
    const ownerMatch = typedNoAccent.match(/^(.+?)\s+cua\s+xuong\s+.+$/);
    if (ownerMatch && ownerMatch[1].trim().split(/\s+/).length >= 2) {
      if (coreMatch(ownerMatch[1].trim(), strippedTarget)) return true;
    }
    const bareOwnerMatch = typedNoAccent.match(
      /^((?:mom|lo|ho|ranh|khuyet|go|cu|gai|loi\s+cau|dien|bo|mao)\s+.+?)\s+xuong\s+.+$/,
    );
    if (bareOwnerMatch && bareOwnerMatch[1].trim().split(/\s+/).length >= 2) {
      if (coreMatch(bareOwnerMatch[1].trim(), strippedTarget)) return true;
    }
  }

  return false;
}

export function isTypedAnswerCorrect(
  typed: string | undefined | null,
  correctAnswer: string,
  acceptedAnswers: string[] = [],
): boolean {
  if (!typed || !typed.trim()) return false;
  const targets = [correctAnswer, ...acceptedAnswers].filter((s) => s.trim().length > 0);
  return targets.some((target) => matchesSingleTarget(typed, target));
}

export function isMcqAnswerCorrect(
  selected: string | undefined | null,
  correctAnswer: string,
): boolean {
  if (!selected || !selected.trim()) return false;
  return normalizeCompareText(selected) === normalizeCompareText(correctAnswer);
}

/**
 * Sinh 4 lựa chọn trắc nghiệm khó (cùng hình & cùng loại cấu trúc -> cùng loại khác hình -> dự phòng).
 */
export function buildMcqChoices(
  correctAnswer: string,
  acceptedAnswers: string[],
  stationKey: string,
  poolEntries: CatalogAnswerPoolEntry[],
  rng: () => number = Math.random,
): string[] {
  const forbidden = new Set<string>([
    normalizeCompareText(correctAnswer),
    ...acceptedAnswers.map(normalizeCompareText),
  ]);

  const chosen: string[] = [];
  const chosenNorms = new Set<string>();

  const tryAdd = (entry: CatalogAnswerPoolEntry): boolean => {
    const trimmed = entry.answer.trim();
    const norm = normalizeCompareText(trimmed);
    if (!norm || forbidden.has(norm) || chosenNorms.has(norm)) return false;
    // Chặn nhiễu đồng nghĩa hai chiều (VD: "Mỏm vẹt" vs "Mỏm vẹt xương hàm dưới", "Tuyến mang tai" vs "Tuyến nước bọt mang tai")
    const entryAccepted = entry.acceptedAnswers ?? [];
    if (entryAccepted.some((alias) => forbidden.has(normalizeCompareText(alias)))) return false;
    if (isTypedAnswerCorrect(trimmed, correctAnswer, acceptedAnswers)) return false;
    if (isTypedAnswerCorrect(correctAnswer, trimmed, entryAccepted)) return false;
    // Chặn 2 nhiễu đồng nghĩa với nhau trong cùng 4 lựa chọn
    for (const prev of chosen) {
      if (
        isTypedAnswerCorrect(trimmed, prev, []) ||
        isTypedAnswerCorrect(prev, trimmed, entryAccepted)
      ) {
        return false;
      }
    }
    chosenNorms.add(norm);
    chosen.push(trimmed);
    return chosen.length === 3;
  };

  const targetCategory = classifyStructureCategory(correctAnswer);

  for (const e of shuffleWithRng(
    poolEntries.filter((x) => x.stationKey === stationKey && x.category === targetCategory),
    rng,
  )) {
    if (tryAdd(e)) break;
  }

  if (chosen.length < 3) {
    for (const e of shuffleWithRng(
      poolEntries.filter((x) => x.stationKey !== stationKey && x.category === targetCategory),
      rng,
    )) {
      if (tryAdd(e)) break;
    }
  }

  if (chosen.length < 3) {
    for (const e of shuffleWithRng(
      poolEntries.filter((x) => x.category !== targetCategory),
      rng,
    )) {
      if (tryAdd(e)) break;
    }
  }

  return shuffleWithRng([correctAnswer.trim(), ...chosen], rng);
}
