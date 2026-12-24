import React from 'react';
import { CheckCircle2, Eye, Lock, Maximize2 } from 'lucide-react';
import type { OnlineRoomSnapshot, WaitChatMessage } from '../shared/onlineProtocol';
import { resolveOnlineImageUrl } from './onlineConfig';
import { ConveyorMap } from './ConveyorMap';
import { ProctorProjectorOverlay } from './ProctorProjectorOverlay';
import { WaitRoomChat } from './WaitRoomChat';
import { unlockAudio } from '../utils/bell';

interface OnlineProctorViewProps {
  snapshot: OnlineRoomSnapshot;
  serverUrl: string;
  remainingMs: number;
  timerLabel: string;
  isWarning: boolean;
  muted: boolean;
  onToggleMute: () => void;
  projectorOpen: boolean;
  onOpenProjector: () => void;
  onCloseProjector: () => void;
  utilityBar: React.ReactNode;
  waitChatMessages: WaitChatMessage[];
  waitChatError: string | null;
  onSendWaitChat: (payload: { text?: string; gifId?: string }) => void;
}

export const OnlineProctorView: React.FC<OnlineProctorViewProps> = ({
  snapshot,
  serverUrl,
  remainingMs,
  timerLabel,
  isWarning,
  muted,
  onToggleMute,
  projectorOpen,
  onOpenProjector,
  onCloseProjector,
  utilityBar,
  waitChatMessages,
  waitChatError,
  onSendWaitChat,
}) => {
  const proctorFinishedCount = snapshot.players.filter((p) => p.queueState === 'post_wait').length;
  const proctorTotalParticipants = snapshot.players.filter((p) => p.slot > 0).length;

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:px-4">
      <div className="paper-sheet-lg flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
            <Eye className="h-3.5 w-3.5" />
            GIÁM THỊ PHÒNG • {snapshot.roomCode}
          </span>
          <span
            className={`rounded-full px-3 py-1 text-sm font-black tabular-nums ${
              isWarning ? 'bg-rose-600 text-white animate-pulse' : 'bg-slate-900 text-white'
            }`}
          >
            {timerLabel}
          </span>
          <span className="text-xs font-bold text-[var(--md-sys-color-on-surface-variant)]">
            Nhịp {snapshot.currentTick}/{snapshot.totalTicks}
          </span>
          <button
            type="button"
            onClick={() => {
              onOpenProjector();
              document.documentElement.requestFullscreen?.().catch(() => {});
            }}
            data-testid="proctor-projector-btn"
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-slate-800 cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Chế độ Máy chiếu
          </button>
        </div>
        {utilityBar}
      </div>

      {projectorOpen && (
        <ProctorProjectorOverlay
          snapshot={snapshot}
          serverUrl={serverUrl}
          remainingMs={remainingMs}
          muted={muted}
          onToggleMute={() => {
            unlockAudio().catch(() => {});
            onToggleMute();
          }}
          onClose={onCloseProjector}
        />
      )}

      <ConveyorMap
        conveyor={snapshot.conveyor}
        viewerSlot={0}
        viewerQueueState="proctor"
        currentTick={snapshot.currentTick}
        totalTicks={snapshot.totalTicks}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-8 xl:grid-cols-3">
          {(snapshot.proctorStations ?? []).map((st) => (
            <div
              key={st.stationNumber}
              className="paper-sheet flex flex-col justify-between rounded-2xl p-3"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-extrabold text-[var(--md-sys-color-primary)]">
                  Trạm {st.stationNumber}
                </span>
                <div className="flex items-center gap-1">
                  {st.submitted && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      Đã nộp
                    </span>
                  )}
                  {st.revealed ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Đã lật
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      <Lock className="h-2.5 w-2.5" />
                      Ẩn
                    </span>
                  )}
                </div>
              </div>

              <div className="keep-light-surface mt-2 flex h-28 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                {st.revealed && st.imagePath ? (
                  <img
                    src={resolveOnlineImageUrl(st.imagePath, serverUrl)}
                    alt={`Trạm ${st.stationNumber}`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Lock className="h-7 w-7 text-slate-400" />
                )}
              </div>

              <div className="mt-2 text-xs">
                {st.occupantSlot ? (
                  <div className="flex items-center justify-between font-bold text-[var(--md-sys-color-on-surface)]">
                    <span className="truncate">
                      P{st.occupantSlot}: {st.occupantName}
                    </span>
                    <span className="ml-1 shrink-0 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] text-white">
                      #{st.detailNumber}
                    </span>
                  </div>
                ) : (
                  <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                    Chưa có thí sinh
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-4">
          <WaitRoomChat
            roomCode={snapshot.roomCode}
            messages={waitChatMessages}
            error={waitChatError}
            mySlot={0}
            finishedCount={proctorFinishedCount}
            totalParticipants={proctorTotalParticipants}
            onSend={onSendWaitChat}
          />
        </div>
      </div>
    </div>
  );
};
