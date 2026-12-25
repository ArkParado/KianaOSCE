import {
  computeRoomResults,
  getActiveParticipants,
  type StoredRoomState,
} from './conveyorEngine';
import { isMcqAnswerCorrect, isTypedAnswerCorrect } from './grading';

const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/;

/**
 * Chuẩn hóa ô CSV theo RFC 4180 và chặn formula injection khi mở bằng Excel / Google Sheets.
 */
export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (FORMULA_INJECTION_RE.test(str)) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Xuất bảng điểm tổng hợp cả phòng ra định dạng CSV có BOM UTF-8 để Excel Windows hiển thị chuẩn tiếng Việt.
 */
export function buildRoomResultsCsv(state: StoredRoomState): string {
  const results = computeRoomResults(state);
  const participants = getActiveParticipants(state);
  const participantById = new Map(participants.map((p) => [p.playerId, p]));
  const stationHeaders = state.stations.map((s) => `Trạm ${s.stationNumber}`);

  const headerRow = [
    'Hạng',
    'Vị trí',
    'Họ tên',
    'Đúng',
    'Tổng câu',
    'Điểm (/10)',
    'Đã trả lời',
    'Kết nối',
    ...stationHeaders,
  ];

  const rows: string[] = [headerRow.map(escapeCsvCell).join(',')];

  for (const res of results) {
    const player = participantById.get(res.playerId);
    const assignments = state.assignments[res.playerId] ?? [];
    const stationCells = state.stations.map((stationMeta) => {
      const assign = assignments.find((a) => a.stationNumber === stationMeta.stationNumber);
      if (!assign) return '';
      const isCorrect =
        state.settings.mode === 'mcq'
          ? isMcqAnswerCorrect(assign.submittedAnswer, assign.correctAnswer)
          : isTypedAnswerCorrect(
              assign.submittedAnswer,
              assign.correctAnswer,
              assign.acceptedAnswers,
            );
      const ans = assign.submittedAnswer?.trim() || '(Trống)';
      return `Chi tiết #${assign.detailNumber} | ${ans} | ${isCorrect ? 'Đúng' : 'Sai'}`;
    });

    const row = [
      res.rank,
      `P${res.slot}`,
      res.name,
      res.correctCount,
      res.totalQuestions,
      res.score10,
      res.answeredCount,
      player?.connected === false ? 'Mất kết nối' : 'Đang kết nối',
      ...stationCells,
    ];
    rows.push(row.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${rows.join('\r\n')}`;
}
