import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Lock, Minimize2, QrCode, Volume2, VolumeX, X } from 'lucide-react';
import type { OnlineRoomSnapshot } from '../shared/onlineProtocol';
import { buildInviteShareLink } from './onlineConfig';
import { RoomQrCode } from './RoomQrCode';
import { playBell, unlockAudio } from '../utils/bell';

interface ProctorProjectorOverlayProps {
  snapshot: OnlineRoomSnapshot;
  serverUrl: string;
  remainingMs: number;
  muted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
}

export const ProctorProjectorOverlay: React.FC<ProctorProjectorOverlayProps> = ({
  snapshot,
  serverUrl,
  remainingMs,
  muted,
  onToggleMute,
  onClose,
}) => {
  const [showQrModal, setShowQrModal] = useState(false);
  const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const timerLabel =
    remainingMs > 0 && remainingMs <= 2000
      ? `${(remainingMs / 1000).toFixed(1)}s`
      : `${remainingSec}s`;
  const totalMs = Math.max(1000, snapshot.settings.stationDurationSec * 1000);
  const progressPct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));
  const isWarning = remainingSec <= 10;

  const entryQueueCount = snapshot.players.filter((p) => p.queueState === 'entry_queue').length;
  const activeCount = snapshot.players.filter((p) => p.queueState === 'active').length;
  const postWaitCount = snapshot.players.filter((p) => p.queueState === 'post_wait').length;
  const totalParticipants = snapshot.players.filter((p) => p.slot > 0).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onFsChange = () => {
      // Nếu người dùng bấm ESC thoát fullscreen trình duyệt, giữ nguyên hoặc đóng đồng bộ
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [onClose]);

  const handleClose = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chế độ máy chiếu phòng thi"
      data-testid="proctor-projector-overlay"
      className="fixed inset-0 z-[70] flex flex-col bg-[#0d1117] text-white p-5 sm:p-8 overflow-y-auto"
    >
      {/* Thanh trên cùng */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-amber-500 px-3.5 py-1.5 text-sm font-black tracking-wider text-slate-950">
            PHÒNG {snapshot.roomCode}
          </span>
          <span className="text-lg font-extrabold text-slate-200 sm:text-xl">
            Nhịp {snapshot.currentTick} / {snapshot.totalTicks}
          </span>
          <span className="hidden rounded-full bg-slate-800 px-3 py-1 text-xs font-bold text-slate-300 sm:inline">
            {snapshot.settings.mode === 'mcq' ? 'Trắc nghiệm' : 'Gõ tay'} •{' '}
            {snapshot.effectiveStationCount} trạm
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowQrModal((v) => !v)}
            data-testid="proctor-projector-qr-btn"
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-4 py-2 text-xs font-bold text-sky-300 hover:bg-slate-700 cursor-pointer"
          >
            <QrCode className="h-4 w-4" />
            {showQrModal ? 'Ẩn QR' : 'Mã QR phòng'}
          </button>
          <button
            type="button"
            onClick={() => {
              unlockAudio()
                .then(() => playBell(false))
                .catch(() => {});
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-slate-700 cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            Rung chuông thử
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700 cursor-pointer"
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
            {muted ? 'Đang tắt tiếng' : 'Chuông bật'}
          </button>
          <button
            type="button"
            onClick={handleClose}
            data-testid="proctor-projector-close-btn"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-black text-slate-900 hover:bg-slate-200 cursor-pointer"
          >
            <Minimize2 className="h-4 w-4" />
            Thoát máy chiếu
          </button>
        </div>
      </div>

      {/* Đồng hồ siêu lớn giữa phòng */}
      <div className="mt-6 flex flex-col items-center">
        <div
          className={`text-[clamp(5rem,18vw,13rem)] font-black leading-none tabular-nums tracking-tight transition-colors ${
            isWarning ? 'text-rose-400 animate-pulse' : 'text-white'
          }`}
        >
          {timerLabel}
        </div>
        <div className="mt-5 h-5 w-full max-w-4xl overflow-hidden rounded-full bg-slate-800 p-1">
          <div
            className={`h-full rounded-full transition-all duration-100 ${
              isWarning ? 'bg-rose-500' : 'bg-emerald-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-4 text-sm font-bold text-slate-300">
          <span>Chờ vào: <strong className="text-white tabular-nums">{entryQueueCount}</strong></span>
          <span>•</span>
          <span>Đang thi: <strong className="text-sky-300 tabular-nums">{activeCount}</strong></span>
          <span>•</span>
          <span>
            Đã hoàn thành:{' '}
            <strong className="text-emerald-400 tabular-nums">
              {postWaitCount}/{totalParticipants}
            </strong>
          </span>
        </div>
      </div>

      {/* Lưới băng chuyền trạm khổ lớn */}
      <div className="mt-8 grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(snapshot.proctorStations ?? []).map((st) => (
          <div
            key={st.stationNumber}
            className={`flex flex-col justify-between rounded-2xl border-2 p-4 ${
              st.occupantSlot
                ? st.submitted
                  ? 'border-emerald-400 bg-emerald-950/50'
                  : 'border-sky-400 bg-sky-950/45'
                : st.revealed
                  ? 'border-slate-700 bg-slate-900/70'
                  : 'border-slate-800 bg-slate-950/80'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-black tracking-wider text-slate-300">
                TRẠM {st.stationNumber}
              </span>
              {!st.revealed ? (
                <Lock className="h-4 w-4 text-slate-600" />
              ) : st.submitted ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              ) : null}
            </div>

            <div className="my-3 text-center">
              {st.occupantSlot ? (
                <>
                  <div className="text-3xl font-black text-white tabular-nums">
                    P{st.occupantSlot}
                  </div>
                  <div className="mt-0.5 truncate text-xs font-bold text-slate-300">
                    {st.occupantName}
                  </div>
                </>
              ) : (
                <div className="text-sm font-bold text-slate-600">
                  {st.revealed ? 'Trống' : 'Đang ẩn'}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-slate-400">
                {st.occupantSlot ? `Chi tiết #${st.detailNumber}` : ''}
              </span>
              <span className={st.submitted ? 'text-emerald-300' : 'text-slate-500'}>
                {st.occupantSlot ? (st.submitted ? 'Đã chốt' : 'Đang làm') : ''}
              </span>
            </div>
          </div>
        ))}
      </div>
      {showQrModal && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="relative flex flex-col items-center rounded-3xl bg-slate-900 border border-slate-700 p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              aria-label="Đóng mã QR"
              className="absolute right-3 top-3 rounded-full bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <p className="mb-3 text-sm font-black tracking-wide text-amber-400">
              QUÉT QR VÀO PHÒNG {snapshot.roomCode}
            </p>
            <RoomQrCode
              url={buildInviteShareLink(snapshot.roomCode, serverUrl)}
              roomCode={snapshot.roomCode}
              size={256}
              caption="Dùng camera điện thoại quét để mở phòng thi"
            />
          </div>
        </div>
      )}
    </div>
  );
};
