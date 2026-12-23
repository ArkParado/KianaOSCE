import React from 'react';
import { getSnakeCellCoords } from '../utils/snakePath';

interface StationSnakeTrackerProps {
  total: number;
  currentIndex: number; // 0-based
}

/**
 * Lưới tiến độ trạm tối giản theo đường rắn (không mũi tên, không số):
 * - Hàng 1 (phải -> trái): 4 ô
 * - Hàng 2 (trái -> phải): 4 ô
 * - Hàng 3 (phải -> trái): các ô còn lại
 */
export const StationSnakeTracker: React.FC<StationSnakeTrackerProps> = ({
  total,
  currentIndex,
}) => {
  const cols = total <= 3 ? Math.max(1, total) : 4;
  const rowCount = Math.ceil(total / cols);

  const grid: Array<Array<number | null>> = Array.from({ length: rowCount }, () =>
    new Array<number | null>(cols).fill(null),
  );

  for (let i = 0; i < total; i++) {
    const { row, col } = getSnakeCellCoords(i, total);
    grid[row][col] = i;
  }

  const isCompact = rowCount > 4;

  return (
    <div
      className={`${isCompact ? 'space-y-1.5 max-h-[250px] overflow-y-auto pr-1' : 'space-y-2'} w-full`}
      aria-label={`Tiến độ trạm ${currentIndex + 1} trên ${total}`}
    >
      {grid.map((rowCells, rIdx) => (
        <div
          key={rIdx}
          className={`grid ${isCompact ? 'gap-1.5' : 'gap-2'} w-full`}
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
        >
          {rowCells.map((stIdx, cIdx) => {
            if (stIdx === null) {
              return <div key={cIdx} className="aspect-square w-full" aria-hidden="true" />;
            }
            const isDone = stIdx < currentIndex;
            const isCurrent = stIdx === currentIndex;

            return (
              <div
                key={cIdx}
                className={`aspect-square w-full ${isCompact ? 'rounded-lg' : 'rounded-xl'} transition-all duration-300 ${
                  isCurrent
                    ? 'bg-[var(--md-sys-color-primary)] shadow-md ring-2 ring-[var(--md-sys-color-primary)]/35 scale-105'
                    : isDone
                      ? 'bg-[var(--md-sys-color-primary-container)] border border-[var(--md-sys-color-primary)]/40'
                      : 'bg-white border-2 border-slate-300'
                }`}
                aria-current={isCurrent ? 'step' : undefined}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};
