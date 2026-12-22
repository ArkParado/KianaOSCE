export type SnakeDirection = 'left' | 'right' | 'down';

export interface SnakeCellCoord {
  row: number;
  col: number;
  cols: number;
}

/**
 * Tọa độ ô trên lưới tiến độ đường rắn:
 * - Hàng chẵn (0, 2, ...): chạy từ phải sang trái (col 3 -> 2 -> 1 -> 0)
 * - Hàng lẻ (1, 3, ...): chạy từ trái sang phải (col 0 -> 1 -> 2 -> 3)
 */
export function getSnakeCellCoords(index: number, total: number): SnakeCellCoord {
  const cols = total <= 3 ? Math.max(1, total) : 4;
  const row = Math.floor(index / cols);
  const posInRow = index % cols;
  const isRtl = row % 2 === 0;
  const col = isRtl ? cols - 1 - posInRow : posInRow;
  return { row, col, cols };
}

/**
 * Tính hướng di chuyển giữa trạm `fromIndex` và `toIndex` trên lưới đường rắn
 * để đồng bộ hướng animation đổi trạm.
 */
export function getSnakeTransitionDirection(
  fromIndex: number,
  toIndex: number,
  total: number,
): SnakeDirection {
  const from = getSnakeCellCoords(fromIndex, total);
  const to = getSnakeCellCoords(toIndex, total);

  if (to.row > from.row) return 'down';
  if (to.col < from.col) return 'left';
  return 'right';
}
