import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Hourglass,
  LogOut,
  Volume2,
  WifiOff,
} from 'lucide-react';
import type { OnlineRoomSnapshot, WaitChatMessage } from '../shared/onlineProtocol';
import { ConveyorMap } from './ConveyorMap';
import { WaitRoomChat } from './WaitRoomChat';
import { ClawdMascot } from '../components/ClawdMascot';
import { playBell, unlockAudio } from '../utils/bell';

export function formatWaitDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `~${sec} giây`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `~${m} phút ${s} giây` : `~${m} phút`;
}

export const OnlineCountdownView: React.FC<{
  snapshot: OnlineRoomSnapshot;
  remainingSec: number;
}> = ({ snapshot, remainingSec }) => {
  const prepSec = Math.max(1, remainingSec);
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="paper-sheet-lg w-full max-w-md rounded-[32px] p-8 text-center">
        <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--md-sys-color-primary)]">
          CHUẨN BỊ BẮT ĐẦU CHẠY TRẠM ONLINE
        </p>
        <div className="mx-auto mt-5 flex h-28 w-28 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-6xl font-black text-[var(--md-sys-color-on-primary-container)] shadow-inner">
          {prepSec}
        </div>
        <div className="mt-4 flex justify-center">
          <ClawdMascot variant="sprint" className="h-16 w-16" />
        </div>
        <p className="mt-3 text-sm font-bold text-[var(--md-sys-color-on-surface)]">
          {snapshot.you.slot > 0
            ? `Bạn là thí sinh P${snapshot.you.slot} • ${snapshot.effectiveStationCount} trạm • ${snapshot.settings.stationDurationSec}s/trạm`
            : `Chế độ Giám thị • ${snapshot.effectiveStationCount} trạm`}
        </p>
        <p className="mt-1 text-xs text-[var(--md-sys-color-on-surface-variant)]">
          {snapshot.effectiveStationCount} trạm đang được úp kín — P1 sẽ lật mở từng trạm theo thứ
          tự.
          {snapshot.you.slot > 1
            ? ` Bạn sẽ bước vào Trạm 1 sau ${snapshot.you.slot - 1} nhịp.`
            : ''}
        </p>
      </div>
    </div>
  );
};

export const OnlineEntryQueueView: React.FC<{
  snapshot: OnlineRoomSnapshot;
  remainingSec: number;
  onUnmuteAndTestBell: () => void;
  utilityBar: React.ReactNode;
}> = ({ snapshot, remainingSec, onUnmuteAndTestBell, utilityBar }) => {
  const waitTicks = snapshot.you.ticksUntilEntry;
  const estWaitSec = Math.max(
    1,
    remainingSec + Math.max(0, waitTicks - 1) * snapshot.settings.stationDurationSec,
  );
  const isNextUp = waitTicks === 1;

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 py-4 sm:px-4">
      <ConveyorMap
        conveyor={snapshot.conveyor}
        viewerSlot={snapshot.you.slot}
        viewerQueueState="entry_queue"
        currentTick={snapshot.currentTick}
        totalTicks={snapshot.totalTicks}
      />

      <div
        data-testid="online-entry-queue-panel"
        className={`paper-sheet-lg mx-auto max-w-xl rounded-[32px] p-6 text-center sm:p-8 ${
          isNextUp ? 'ring-4 ring-amber-400/70' : ''
        }`}
      >
        <div className="flex justify-center">
          <ClawdMascot variant={isNextUp ? 'sprint' : 'think'} className="h-24 w-24" />
        </div>
        {isNextUp ? (
          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-1 text-xs font-black text-white animate-pulse">
            <AlertTriangle className="h-3.5 w-3.5" />
            SẮP TỚI LƯỢT BẠN! CHUẨN BỊ VÀO TRẠM 1
          </span>
        ) : (
          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary-container)] px-3.5 py-1 text-xs font-extrabold text-[var(--md-sys-color-on-primary-container)]">
            <Hourglass className="h-3.5 w-3.5" />
            HÀNG CHỜ VÀO TRẠM 1 • BẠN LÀ P{snapshot.you.slot}
          </span>
        )}
        <h2 className="mt-3 text-xl font-extrabold text-[var(--md-sys-color-on-surface)]">
          {isNextUp
            ? `Vào Trạm 1 ngay sau ${remainingSec} giây nữa!`
            : `Chuẩn bị bước vào Trạm 1 sau ${waitTicks} lượt nữa`}
        </h2>
        <p className="mt-1.5 text-sm text-[var(--md-sys-color-on-surface-variant)]">
          Thời gian dự kiến: <strong className="tabular-nums">{formatWaitDuration(estWaitSec)}</strong>{' '}
          (nhịp hiện tại còn <strong className="tabular-nums">{remainingSec}s</strong>).
        </p>
        {snapshot.settings.earlyAdvanceWhenAllSubmitted && (
          <p className="mt-1 text-xs font-semibold text-amber-800">
            Lưu ý: Phòng đang bật tự chuyển lượt sớm nên có thể tới lượt bạn nhanh hơn dự kiến!
          </p>
        )}
        <p className="mt-2 text-xs text-[var(--md-sys-color-on-surface-variant)]">
          {isNextUp
            ? 'Chuông vừa reo báo hiệu — hãy sẵn sàng bước vào Trạm 1!'
            : 'Chuông đã tự tạm im trong lúc chờ xa — sẽ reo báo khi còn 1 nhịp trước lượt bạn.'}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              unlockAudio()
                .then(() => playBell(false))
                .catch(() => {});
              onUnmuteAndTestBell();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--md-sys-color-on-primary-container)] cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Thử chuông & Bật âm
          </button>
          {utilityBar}
        </div>
      </div>
    </div>
  );
};

export const OnlinePostWaitView: React.FC<{
  snapshot: OnlineRoomSnapshot;
  remainingSec: number;
  utilityBar: React.ReactNode;
  waitChatMessages: WaitChatMessage[];
  waitChatError: string | null;
  onSendWaitChat: (payload: { text?: string; gifId?: string }) => void;
}> = ({
  snapshot,
  remainingSec,
  utilityBar,
  waitChatMessages,
  waitChatError,
  onSendWaitChat,
}) => {
  const activePlayers = snapshot.players.filter((p) => p.queueState === 'active');
  const lastActive = [...activePlayers].sort((a, b) => b.slot - a.slot)[0];
  const finishedCount = snapshot.players.filter((p) => p.queueState === 'post_wait').length;
  const totalParticipants = snapshot.players.filter((p) => p.slot > 0).length;
  const disconnectedCount = snapshot.players.filter((p) => p.slot > 0 && !p.connected).length;
  const remainTicks = snapshot.you.ticksUntilRoomFinish;
  const estFinishSec = Math.max(
    1,
    remainingSec + Math.max(0, remainTicks - 1) * snapshot.settings.stationDurationSec,
  );

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:px-4">
      <ConveyorMap
        conveyor={snapshot.conveyor}
        viewerSlot={snapshot.you.slot}
        viewerQueueState="post_wait"
        currentTick={snapshot.currentTick}
        totalTicks={snapshot.totalTicks}
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div
            data-testid="online-post-wait-panel"
            className="paper-sheet-lg mx-auto max-w-xl rounded-[32px] p-6 text-center sm:p-8 lg:max-w-none"
          >
            <div className="flex justify-center">
              <ClawdMascot variant="thumbsUp" className="h-24 w-24" />
            </div>
            <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1 text-xs font-extrabold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              ĐÃ HOÀN THÀNH {snapshot.effectiveStationCount}/{snapshot.effectiveStationCount} TRẠM
            </span>
            <h2 className="mt-3 text-xl font-extrabold text-[var(--md-sys-color-on-surface)]">
              Bạn đang ở phòng chờ cuối buổi thi
            </h2>
            <p className="mt-1.5 text-sm text-[var(--md-sys-color-on-surface-variant)]">
              Đáp án và điểm số được giữ kín cho đến khi thí sinh cuối cùng hoàn thành Trạm{' '}
              {snapshot.effectiveStationCount}
              {lastActive ? ` (P${lastActive.slot} đang ở Trạm ${lastActive.currentStation})` : ''}.
            </p>

            <div className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-[var(--md-sys-color-surface-container)] px-4 py-2 text-xs font-bold text-[var(--md-sys-color-on-surface)]">
              <Clock className="h-4 w-4 shrink-0 text-[var(--md-sys-color-primary)]" />
              <span>
                Dự kiến {formatWaitDuration(estFinishSec)} ({remainTicks} lượt nữa) → sau đó 30s
                đếm ngược mở điểm
              </span>
            </div>

            <div className="mt-3 flex flex-wrap justify-center gap-2 text-xs font-bold">
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
                Đã về đích: {finishedCount}/{totalParticipants}
              </span>
              <span className="rounded-full bg-sky-100 px-3 py-1 text-sky-900">
                Đang chạy trạm: {activePlayers.length}
              </span>
              {disconnectedCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-3 py-1 text-slate-700">
                  <WifiOff className="h-3 w-3" />
                  Mất mạng: {disconnectedCount}
                </span>
              )}
            </div>

            <p className="mt-2.5 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
              Chuông {snapshot.settings.stationDurationSec}s đã tự tạm tắt trong lúc bạn nghỉ chờ
              kết quả.
            </p>

            <div className="mt-4 flex justify-center">{utilityBar}</div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <WaitRoomChat
            roomCode={snapshot.roomCode}
            messages={waitChatMessages}
            error={waitChatError}
            mySlot={snapshot.you.slot}
            finishedCount={finishedCount}
            totalParticipants={totalParticipants}
            onSend={onSendWaitChat}
          />
        </div>
      </div>
    </div>
  );
};

export const OnlineSpectatorView: React.FC<{
  snapshot: OnlineRoomSnapshot;
  remainingMs: number;
  timerLabel: string;
  isWarning: boolean;
  onLeaveRoom?: () => void;
}> = ({ snapshot, remainingMs, timerLabel, isWarning, onLeaveRoom }) => {
  const entryPlayers = snapshot.players.filter((p) => p.queueState === 'entry_queue');
  const activePlayers = snapshot.players.filter((p) => p.queueState === 'active');
  const finishedPlayers = snapshot.players.filter((p) => p.queueState === 'post_wait');
  const totalParticipants = snapshot.players.filter((p) => p.slot > 0).length;
  const durationMs = Math.max(1000, snapshot.settings.stationDurationSec * 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:px-4">
      <div
        data-testid="online-spectator-banner"
        className="paper-sheet-lg flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-1 text-xs font-extrabold text-indigo-900">
            <Eye className="h-3.5 w-3.5" />
            KHÁN GIẢ • PHÒNG {snapshot.roomCode}
          </span>
          <span
            className={`rounded-full px-3 py-1 text-sm font-black tabular-nums ${
              isWarning ? 'bg-rose-600 text-white animate-pulse' : 'bg-slate-900 text-white'
            }`}
          >
            {timerLabel}
          </span>
          <span className="text-xs font-bold text-[var(--md-sys-color-on-surface-variant)]">
            Nhịp {snapshot.currentTick}/{snapshot.totalTicks} • Đang xem: {snapshot.spectatorCount ?? 1}
          </span>
        </div>

        {onLeaveRoom && (
          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Rời phòng
          </button>
        )}
      </div>

      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--md-sys-color-surface-container)]">
        <div
          className={`h-full rounded-full transition-all duration-150 ${
            isWarning ? 'bg-rose-500' : 'bg-[var(--md-sys-color-primary)]'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <ConveyorMap
        conveyor={snapshot.conveyor}
        viewerSlot={0}
        viewerQueueState="spectator"
        currentTick={snapshot.currentTick}
        totalTicks={snapshot.totalTicks}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="paper-sheet rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-amber-800">
            <span>Hàng chờ vào</span>
            <span>{entryPlayers.length}</span>
          </div>
          {entryPlayers.length === 0 ? (
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">Không còn thí sinh chờ.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {entryPlayers.map((p) => (
                <li
                  key={p.playerId}
                  className="flex items-center justify-between rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3 py-1.5 font-bold"
                >
                  <span className="truncate">
                    P{p.slot} • {p.name}
                  </span>
                  {!p.connected && <WifiOff className="h-3 w-3 text-slate-400 shrink-0" />}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="paper-sheet rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-[var(--md-sys-color-primary)]">
            <span>Đang chạy trạm</span>
            <span>{activePlayers.length}</span>
          </div>
          {activePlayers.length === 0 ? (
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">Chưa có thí sinh ở trạm.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {activePlayers.map((p) => (
                <li
                  key={p.playerId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-primary-container)]/35 px-3 py-1.5 font-bold"
                >
                  <span className="truncate">
                    P{p.slot} • {p.name}
                  </span>
                  <span className="shrink-0 rounded-full bg-[var(--md-sys-color-primary)] px-2 py-0.5 text-[10px] font-black text-[var(--md-sys-color-on-primary)]">
                    T{p.currentStation} {p.lockedCurrentTick ? '✓' : p.submittedCurrentTick ? '•' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="paper-sheet rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-emerald-800">
            <span>Đã về đích</span>
            <span>
              {finishedPlayers.length}/{totalParticipants}
            </span>
          </div>
          {finishedPlayers.length === 0 ? (
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">Chưa có ai hoàn thành.</p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {finishedPlayers.map((p) => (
                <li
                  key={p.playerId}
                  className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 font-bold text-emerald-900"
                >
                  <span className="truncate">
                    P{p.slot} • {p.name}
                  </span>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-[var(--md-sys-color-on-surface-variant)]">
        Chế độ Khán giả ẩn hoàn toàn đề thi và đáp án trong lúc phòng đang chạy để đảm bảo công bằng.
      </p>
    </div>
  );
};
