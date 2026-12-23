import React from 'react';
import { Check, Eye, Lock } from 'lucide-react';
import type { ConveyorStationState, PlayerQueueState } from '../shared/onlineProtocol';

interface ConveyorMapProps {
  conveyor: ConveyorStationState[];
  viewerSlot: number;
  viewerQueueState?: PlayerQueueState;
  currentTick: number;
  totalTicks: number;
  compact?: boolean;
}

export const ConveyorMap: React.FC<ConveyorMapProps> = ({
  conveyor,
  viewerSlot,
  viewerQueueState,
  currentTick,
  totalTicks,
  compact = false,
}) => {
  const revealedCount = conveyor.filter((s) => s.revealed).length;

  return (
    <div
      data-testid="online-conveyor-map"
      className={`paper-sheet rounded-2xl ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
            Sơ đồ dây chuyền {conveyor.length} trạm
          </span>
          <span className="rounded-full bg-[var(--md-sys-color-primary-container)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--md-sys-color-on-primary-container)]">
            Đã mở {revealedCount}/{conveyor.length}
          </span>
          {viewerSlot > 0 && viewerQueueState === 'entry_queue' && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
              Bạn (P{viewerSlot}): Hàng chờ đầu
            </span>
          )}
          {viewerSlot > 0 && viewerQueueState === 'post_wait' && (
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
              Bạn (P{viewerSlot}): Đã về đích
            </span>
          )}
        </div>
        {totalTicks > 0 && currentTick > 0 && (
          <span className="text-xs font-bold tabular-nums text-[var(--md-sys-color-on-surface-variant)]">
            Nhịp phòng: {currentTick}/{totalTicks}
          </span>
        )}
      </div>

      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10 sm:gap-2">
        {conveyor.map((station) => {
          const isYouHere = viewerSlot > 0 && station.occupantSlot === viewerSlot;
          const hasOccupant = station.occupantSlot !== null;

          let cardClass =
            'border-dashed border-slate-300 bg-slate-100/90 text-slate-400';
          if (station.revealed) {
            if (isYouHere) {
              cardClass =
                'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] shadow-md ring-2 ring-[var(--md-sys-color-primary)]/30';
            } else if (hasOccupant) {
              cardClass =
                'border-[var(--md-sys-color-secondary)] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]';
            } else {
              cardClass =
                'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)]';
            }
          }

          return (
            <div
              key={station.stationNumber}
              data-testid={`conveyor-station-${station.stationNumber}`}
              data-revealed={station.revealed ? 'true' : 'false'}
              title={
                station.revealed
                  ? station.occupantSlot
                    ? `Trạm ${station.stationNumber} (Đã mở) — P${station.occupantSlot}: ${station.occupantName}${
                        station.occupantLocked
                          ? ' (Đã chốt)'
                          : station.occupantSubmitted
                            ? ' (Đang chọn nháp)'
                            : ''
                      }`
                    : `Trạm ${station.stationNumber} (Đã mở — Trống)`
                  : `Trạm ${station.stationNumber} (Đang ẩn — Chờ P1 lật mở)`
              }
              className={`relative flex flex-col items-center justify-center rounded-xl border px-1 py-2 text-center transition-all duration-300 ${cardClass}`}
            >
              <div className="flex items-center gap-0.5 text-[10px] font-extrabold uppercase tracking-tight opacity-85">
                {station.revealed ? (
                  <Eye className="h-2.5 w-2.5 shrink-0" />
                ) : (
                  <Lock className="h-2.5 w-2.5 shrink-0" />
                )}
                <span>T{station.stationNumber}</span>
              </div>

              <div className="mt-1 text-xs font-extrabold leading-none tabular-nums">
                {!station.revealed ? (
                  <span className="opacity-65">Ẩn</span>
                ) : hasOccupant ? (
                  <span className="inline-flex items-center gap-0.5">
                    P{station.occupantSlot}
                    {station.occupantLocked ? (
                      <Check className="h-3 w-3 shrink-0" aria-label="Đã chốt" />
                    ) : station.occupantSubmitted ? (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-current opacity-70"
                        aria-label="Đã chọn nháp"
                      />
                    ) : null}
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold opacity-60">Trống</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
