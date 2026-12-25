import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  OctagonX,
  Send,
  Snowflake,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { OnlineRoomSnapshot, WaitChatMessage } from '../shared/onlineProtocol';
import { resolveOnlineImageUrl } from './onlineConfig';
import { useServerRemainingMs } from './useOnlineRoom';
import { ConveyorMap } from './ConveyorMap';
import { OnlineProctorView } from './OnlineProctorView';
import {
  OnlineCountdownView,
  OnlineEntryQueueView,
  OnlinePostWaitView,
  OnlineSpectatorView,
} from './OnlineQueueViews';
import { StationImageView } from '../components/StationImageView';
import { ClawdMascot } from '../components/ClawdMascot';
import { MdButton, MdProgress } from '../components/md3';
import {
  playBell,
  playUrgentTick,
  readUrgentTickEnabled,
  saveUrgentTickEnabled,
  unlockAudio,
} from '../utils/bell';

interface OnlineExamPageProps {
  snapshot: OnlineRoomSnapshot;
  serverUrl: string;
  clockOffsetMs: number;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  waitChatMessages: WaitChatMessage[];
  waitChatError: string | null;
  onSubmitAnswer: (stationNumber: number, answer: string, lock?: boolean) => void;
  onSendWaitChat: (payload: { text?: string; gifId?: string }) => void;
  onAbortExam: () => void;
  onLeaveRoom?: () => void;
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

export const OnlineExamPage: React.FC<OnlineExamPageProps> = ({
  snapshot,
  serverUrl,
  clockOffsetMs,
  snowEnabled,
  onToggleSnow,
  waitChatMessages,
  waitChatError,
  onSubmitAnswer,
  onSendWaitChat,
  onAbortExam,
  onLeaveRoom,
}) => {
  const remainingMs = useServerRemainingMs(snapshot.phaseEndsAtMs, clockOffsetMs);
  const [muted, setMuted] = useState(false);
  const [urgentTickEnabled, setUrgentTickEnabled] = useState<boolean>(() =>
    readUrgentTickEnabled(),
  );
  const [typedDraft, setTypedDraft] = useState('');
  const [confirmEarlyLock, setConfirmEarlyLock] = useState(false);
  const [confirmAbort, setConfirmAbort] = useState(false);
  const [projectorOpen, setProjectorOpen] = useState(false);

  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const urgentTickRef = useRef(urgentTickEnabled);
  urgentTickRef.current = urgentTickEnabled;
  const lastUrgentTickKeyRef = useRef<string>('');
  const lastTickRef = useRef<number>(snapshot.currentTick);
  const lastQueueStateRef = useRef(snapshot.you.queueState);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const flushedLastSecondRef = useRef<number | null>(null);

  const activeStation = snapshot.activeStation;

  // Chuông thông minh:
  // - KHÔNG kêu liên hồi khi đang ở entry_queue xa hoặc đã xong ở post_wait
  // - Kêu 1 hồi cảnh báo khi còn đúng 1 lượt sắp vào Trạm 1 (ticksUntilEntry === 1)
  // - Kêu khi bắt đầu vào Trạm 1, khi đổi trạm trong lúc đang active, hoặc vừa xong Trạm cuối vào post_wait
  useEffect(() => {
    if (snapshot.phase !== 'running') {
      lastTickRef.current = snapshot.currentTick;
      lastQueueStateRef.current = snapshot.you.queueState;
      return;
    }

    const tickChanged = snapshot.currentTick !== lastTickRef.current;
    const prevQueue = lastQueueStateRef.current;
    const currQueue = snapshot.you.queueState;

    if (tickChanged) {
      const enteredActive = currQueue === 'active';
      const justFinishedLastStation = prevQueue === 'active' && currQueue === 'post_wait';
      const aboutToEnter = currQueue === 'entry_queue' && snapshot.you.ticksUntilEntry === 1;
      const proctorTick = currQueue === 'proctor' && snapshot.currentTick > 1;

      if (enteredActive || justFinishedLastStation || aboutToEnter || proctorTick) {
        playBell(mutedRef.current);
      }

      lastTickRef.current = snapshot.currentTick;
      lastQueueStateRef.current = currQueue;
    }
  }, [snapshot.phase, snapshot.currentTick, snapshot.you.queueState, snapshot.you.ticksUntilEntry]);

  // Đồng bộ ô nhập gõ tay & tự động focus khi chuyển sang trạm mới
  useEffect(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setConfirmEarlyLock(false);
    flushedLastSecondRef.current = null;

    if (activeStation) {
      setTypedDraft(activeStation.submittedAnswer ?? '');
      if (snapshot.settings.mode === 'typing' && !activeStation.locked) {
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    } else {
      setTypedDraft('');
    }
  }, [activeStation?.stationNumber, activeStation?.detailNumber, snapshot.settings.mode]);

  // Dọn debounce timer khi unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Tự động xả bản nháp gõ tay còn treo debounce khi còn <= 2s cuối
  useEffect(() => {
    if (
      snapshot.phase === 'running' &&
      snapshot.settings.mode === 'typing' &&
      activeStation &&
      !activeStation.locked &&
      remainingMs > 0 &&
      remainingMs <= 2000 &&
      typedDraft.trim().length > 0 &&
      flushedLastSecondRef.current !== activeStation.stationNumber
    ) {
      flushedLastSecondRef.current = activeStation.stationNumber;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (typedDraft !== (activeStation.submittedAnswer ?? '')) {
        onSubmitAnswer(activeStation.stationNumber, typedDraft, false);
      }
    }
  }, [
    snapshot.phase,
    snapshot.settings.mode,
    activeStation,
    remainingMs,
    typedDraft,
    onSubmitAnswer,
  ]);

  // Phím tắt bàn phím cho Trắc nghiệm trên Laptop (1-4 / A-D để chọn, Enter để chốt)
  useEffect(() => {
    if (
      snapshot.phase !== 'running' ||
      snapshot.settings.mode !== 'mcq' ||
      !activeStation ||
      !activeStation.choices ||
      activeStation.locked
    ) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Không xung đột khi đang mở Lightbox zoom hoặc đang gõ trong input
      if (document.querySelector('[data-testid="image-zoom-lightbox"]')) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      const idxMap: Record<string, number> = {
        '1': 0,
        a: 0,
        '2': 1,
        b: 1,
        '3': 2,
        c: 2,
        '4': 3,
        d: 3,
      };
      if (key in idxMap) {
        const choice = activeStation.choices?.[idxMap[key]];
        if (choice) {
          e.preventDefault();
          setConfirmEarlyLock(false);
          onSubmitAnswer(activeStation.stationNumber, choice, false);
        }
        return;
      }
      if (key === 'enter' && activeStation.submittedAnswer) {
        e.preventDefault();
        if (snapshot.settings.earlyAdvanceWhenAllSubmitted && !confirmEarlyLock) {
          setConfirmEarlyLock(true);
          return;
        }
        setConfirmEarlyLock(false);
        onSubmitAnswer(activeStation.stationNumber, activeStation.submittedAnswer, true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    snapshot.phase,
    snapshot.settings.mode,
    snapshot.settings.earlyAdvanceWhenAllSubmitted,
    activeStation,
    confirmEarlyLock,
    onSubmitAnswer,
  ]);

  // Chặn Back và cảnh báo tải lại trang khi đang thi đấu
  useEffect(() => {
    window.history.pushState({ chayTramOnlineExamLock: true }, '', window.location.href);
    const onPopState = () => {
      window.history.pushState({ chayTramOnlineExamLock: true }, '', window.location.href);
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  const remainingSec = Math.ceil(remainingMs / 1000);

  // Tiếng tích-tắc áp lực 10 giây cuối: CHỈ phát khi thí sinh đang trực tiếp làm bài tại trạm (active)
  useEffect(() => {
    if (
      snapshot.phase !== 'running' ||
      snapshot.you.queueState !== 'active' ||
      remainingMs <= 0 ||
      remainingSec < 1 ||
      remainingSec > 10
    ) {
      return;
    }
    const tickKey = `${snapshot.currentTick}:${remainingSec}`;
    if (tickKey !== lastUrgentTickKeyRef.current) {
      lastUrgentTickKeyRef.current = tickKey;
      playUrgentTick(remainingSec, mutedRef.current, urgentTickRef.current);
    }
  }, [snapshot.phase, snapshot.you.queueState, snapshot.currentTick, remainingMs, remainingSec]);
  const timerLabel =
    snapshot.phase === 'running' && remainingMs > 0 && remainingMs <= 2000
      ? `${(remainingMs / 1000).toFixed(1)}s`
      : `${remainingSec}s`;
  const totalDurationMs = snapshot.settings.stationDurationSec * 1000;
  const progressRatio = totalDurationMs > 0 ? Math.min(1, remainingMs / totalDurationMs) : 0;
  const isWarning = snapshot.phase === 'running' && remainingSec <= 10;

  const handleTypingChange = (val: string) => {
    setTypedDraft(val);
    setConfirmEarlyLock(false);
    if (!activeStation || activeStation.locked) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    const stationNum = activeStation.stationNumber;
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      onSubmitAnswer(stationNum, val, false);
    }, 280);
  };

  const handleLockCurrentAnswer = (answerVal: string) => {
    if (!activeStation || activeStation.locked) return;
    if (!answerVal.trim()) return;
    if (snapshot.settings.earlyAdvanceWhenAllSubmitted && !confirmEarlyLock) {
      setConfirmEarlyLock(true);
      return;
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setConfirmEarlyLock(false);
    onSubmitAnswer(activeStation.stationNumber, answerVal, true);
  };

  // Thanh điều khiển chung nhỏ gọn (Âm thanh + Tuyết + Dừng khẩn cấp cho Host)
  const utilityBar = (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          unlockAudio().catch(() => {});
          setMuted((m) => !m);
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3 py-1.5 text-xs font-bold text-[var(--md-sys-color-on-surface)] cursor-pointer"
      >
        {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        <span>{muted ? 'Chuông tắt' : 'Chuông bật'}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          unlockAudio().catch(() => {});
          setUrgentTickEnabled((prev) => {
            const nextVal = !prev;
            saveUrgentTickEnabled(nextVal);
            return nextVal;
          });
        }}
        data-testid="online-urgent-tick-toggle"
        title={urgentTickEnabled ? 'Tắt tích-tắc 10 giây cuối' : 'Bật tích-tắc 10 giây cuối'}
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
          urgentTickEnabled && !muted
            ? 'border-amber-300 bg-amber-50 text-amber-900'
            : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)]'
        }`}
      >
        <Timer className="h-3.5 w-3.5" />
        <span>{urgentTickEnabled ? 'Tích-tắc 10s' : 'Tắt tích-tắc'}</span>
      </button>
      <button
        type="button"
        onClick={onToggleSnow}
        title={snowEnabled ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
        aria-label={snowEnabled ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
        className="inline-flex items-center gap-1 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-2.5 py-1.5 text-xs font-bold text-[var(--md-sys-color-on-surface)] cursor-pointer"
      >
        <Snowflake
          className={`h-3.5 w-3.5 ${snowEnabled ? 'text-[var(--md-sys-color-secondary)]' : 'opacity-45'}`}
        />
        <span>{snowEnabled ? 'Tắt tuyết' : 'Tuyết'}</span>
      </button>
      {snapshot.you.isHost && (
        <button
          type="button"
          onClick={() => {
            if (!confirmAbort) {
              setConfirmAbort(true);
              window.setTimeout(() => setConfirmAbort(false), 3500);
              return;
            }
            setConfirmAbort(false);
            onAbortExam();
          }}
          data-testid="host-abort-exam-btn"
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
            confirmAbort
              ? 'border-rose-600 bg-rose-600 text-white'
              : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
          }`}
        >
          <OctagonX className="h-3.5 w-3.5" />
          <span>{confirmAbort ? 'Bấm lại để dừng thi' : 'Dừng thi'}</span>
        </button>
      )}
    </div>
  );

  // 1. Màn hình đếm ngược 3-2-1 chuẩn bị vào phòng
  if (snapshot.phase === 'countdown') {
    return <OnlineCountdownView snapshot={snapshot} remainingSec={remainingSec} />;
  }

  // 2. Chế độ Giám thị (Host tắt hostParticipates)
  if (snapshot.you.queueState === 'proctor') {
    return (
      <OnlineProctorView
        snapshot={snapshot}
        serverUrl={serverUrl}
        remainingMs={remainingMs}
        timerLabel={timerLabel}
        isWarning={isWarning}
        muted={muted}
        onToggleMute={() => setMuted((m) => !m)}
        projectorOpen={projectorOpen}
        onOpenProjector={() => setProjectorOpen(true)}
        onCloseProjector={() => setProjectorOpen(false)}
        utilityBar={utilityBar}
        waitChatMessages={waitChatMessages}
        waitChatError={waitChatError}
        onSendWaitChat={onSendWaitChat}
      />
    );
  }

  // 2b. Chế độ Khán giả (Spectator): chỉ xem băng chuyền & tiến độ, ẩn tuyệt đối ảnh và đáp án
  if (snapshot.you.queueState === 'spectator') {
    return (
      <OnlineSpectatorView
        snapshot={snapshot}
        remainingMs={remainingMs}
        timerLabel={timerLabel}
        isWarning={isWarning}
        onLeaveRoom={onLeaveRoom}
      />
    );
  }

  // 3. Hàng chờ đầu (chưa đến lượt bước vào Trạm 1)
  if (snapshot.you.queueState === 'entry_queue') {
    return (
      <OnlineEntryQueueView
        snapshot={snapshot}
        remainingSec={remainingSec}
        onUnmuteAndTestBell={() => setMuted(false)}
        utilityBar={utilityBar}
      />
    );
  }

  // 4. Hàng chờ sau Trạm 10 (đã thi xong, chờ người cuối cùng hoàn thành Trạm 10)
  if (snapshot.you.queueState === 'post_wait') {
    return (
      <OnlinePostWaitView
        snapshot={snapshot}
        remainingSec={remainingSec}
        utilityBar={utilityBar}
        waitChatMessages={waitChatMessages}
        waitChatError={waitChatError}
        onSendWaitChat={onSendWaitChat}
      />
    );
  }

  // 5. Đang đứng tại một Trạm thi (active)
  if (!activeStation) return null;

  const currentStationNum = activeStation.stationNumber;
  const imageSrc = resolveOnlineImageUrl(activeStation.imagePath, serverUrl);

  // Header Lightbox tách bạch rõ ràng: số Chi tiết nổi bật màu vàng-cam + đồng hồ, không lặp alt
  const lightboxHeaderExtra = (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center rounded-full bg-amber-400 px-2.5 py-1 text-xs font-black text-slate-950 shadow-sm">
        Chi tiết ({activeStation.detailNumber})
      </span>
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold tabular-nums ${
          isWarning ? 'bg-rose-600 text-white animate-pulse' : 'bg-white/15 text-white'
        }`}
      >
        <Clock className="h-3 w-3" />
        <span>
          T{currentStationNum}/{activeStation.totalStations} • {timerLabel}
        </span>
      </span>
    </div>
  );

  // Thanh chọn/gõ nhanh ngay dưới đáy Lightbox để không cần đóng-mở lại khi đang zoom 400%
  const lightboxFooterExtra =
    snapshot.settings.mode === 'mcq' && activeStation.choices ? (
      <div className="mx-auto max-w-4xl space-y-2">
        <div className="text-center text-xs font-bold text-amber-300">
          {activeStation.prompt}
          {activeStation.locked ? ' • Đã chốt' : ''}
        </div>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {activeStation.choices.map((choice, idx) => {
            const selected = activeStation.submittedAnswer === choice;
            return (
              <button
                key={choice}
                type="button"
                disabled={activeStation.locked}
                onClick={() => onSubmitAnswer(currentStationNum, choice, false)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold transition cursor-pointer disabled:opacity-60 ${
                  selected
                    ? 'border-amber-300 bg-amber-400 text-slate-950'
                    : 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-black/25 text-[11px] font-black">
                  {CHOICE_LABELS[idx] ?? idx + 1}
                </span>
                <span className="truncate">{choice}</span>
              </button>
            );
          })}
        </div>
      </div>
    ) : (
      <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
        <span className="font-bold text-amber-300">{activeStation.prompt}</span>
        <span className="opacity-85">
          {typedDraft.trim() ? `Đang lưu: "${typedDraft.trim()}"` : 'Chạm Đóng để gõ đáp án'}
        </span>
      </div>
    );

  return (
    <div className="mx-auto max-w-[1440px] space-y-3 px-2.5 py-3 sm:px-4 sm:py-4">
      {/* Thanh sticky mini cho Mobile (< lg): luôn giữ đồng hồ & số Chi tiết ngay tầm mắt khi cuộn */}
      <div
        data-testid="mobile-sticky-exam-bar"
        className="sticky top-2 z-30 flex items-center justify-between gap-2 rounded-2xl border border-white/20 bg-slate-900/95 px-3 py-2 text-white shadow-lg lg:hidden"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="rounded-lg bg-white/15 px-2 py-0.5 text-[11px] font-extrabold">
            T{currentStationNum}/{activeStation.totalStations}
          </span>
          <span className="truncate rounded-lg bg-amber-400 px-2.5 py-0.5 text-xs font-black text-slate-950">
            Chi tiết ({activeStation.detailNumber})
          </span>
        </div>
        <div
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-black tabular-nums ${
            isWarning ? 'bg-rose-600 text-white animate-pulse' : 'bg-white/15 text-white'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          <span>{timerLabel}</span>
        </div>
      </div>

      {/* Thanh dây chuyền 10 trạm */}
      <ConveyorMap
        conveyor={snapshot.conveyor}
        viewerSlot={snapshot.you.slot}
        viewerQueueState="active"
        currentTick={snapshot.currentTick}
        totalTicks={snapshot.totalTicks}
        compact
      />

      {/* Bố cục thi 3 cột trên Desktop, gộp giấy thi trên Mobile giống bản Offline */}
      <div
        key={`station-${currentStationNum}-${activeStation.detailNumber}`}
        className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start lg:gap-4 tab-enter-from-right"
      >
        {/* Cột trái: Đồng hồ đồng bộ & Thông tin thí sinh */}
        <aside className="paper-sheet-lg rounded-[26px] p-4 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
              THI ĐẤU • P{snapshot.you.slot}
            </span>
            <span className="rounded-full bg-[var(--md-sys-color-primary-container)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--md-sys-color-on-primary-container)]">
              {snapshot.settings.mode === 'mcq' ? 'Trắc nghiệm' : 'Gõ tay'}
            </span>
          </div>

          <div
            data-testid="online-station-timer"
            className={`mt-3 rounded-2xl p-4 text-center transition-colors ${
              isWarning ? 'bg-rose-700 text-white' : 'bg-[#0f172a] text-white'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-wider opacity-85">
              <Clock className="h-3.5 w-3.5" />
              Thời gian còn lại
            </div>
            <div
              className={`mt-1 text-4xl font-black tabular-nums tracking-tight ${
                isWarning ? 'animate-pulse' : ''
              }`}
            >
              {timerLabel}
            </div>
            <div className="mt-2.5">
              <MdProgress value={progressRatio} warning={isWarning} />
            </div>
          </div>

          <div className="mt-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
              Trạm {currentStationNum} / {activeStation.totalStations}
            </div>
            <div className="mt-1.5 inline-flex items-center justify-center rounded-xl bg-amber-400 px-3.5 py-1 text-base font-black text-slate-950 shadow-xs">
              Tìm số ({activeStation.detailNumber})
            </div>
          </div>

          <div className="mt-3 hidden justify-center lg:flex">
            <ClawdMascot
              variant={isWarning ? 'panic' : snapshot.settings.mode === 'typing' ? 'typing' : 'read'}
              className="h-16 w-16"
            />
          </div>

          <div className="mt-3 flex justify-center">{utilityBar}</div>
        </aside>

        {/* Khu vực giữa + phải: Ảnh trạm & Phần trả lời */}
        <div className="exam-stage-card rounded-[28px] lg:col-span-9 lg:grid lg:grid-cols-12 lg:gap-4">
          {/* Ảnh trạm (có nút Soi ảnh zoom 500%) */}
          <div className="exam-sub-card rounded-t-[28px] p-3 sm:p-4 lg:col-span-7 lg:rounded-[28px]">
            <StationImageView
              imageId={null}
              directSrc={imageSrc}
              annotations={[]}
              revealMasks={false}
              maxHeightClass="max-h-[54vh] lg:max-h-[68vh]"
              alt={`Trạm ${currentStationNum} — Chi tiết số (${activeStation.detailNumber})`}
              enableZoom
              lightboxHeaderExtra={lightboxHeaderExtra}
              lightboxFooterExtra={lightboxFooterExtra}
            />
          </div>

          {/* Bảng câu hỏi & chọn/gõ đáp án */}
          <div className="exam-sub-card border-t border-slate-200 p-4 sm:p-5 lg:col-span-5 lg:rounded-[28px] lg:border-t-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  data-testid="online-question-badge"
                  className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-700"
                >
                  TRẠM {currentStationNum}/{activeStation.totalStations}
                </span>
                <span className="rounded-full bg-amber-400 px-3 py-1 text-xs font-black text-slate-950">
                  SỐ ({activeStation.detailNumber})
                </span>
              </div>
              {activeStation.locked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Đã chốt khóa
                </span>
              )}
            </div>

            <h3
              data-testid="online-question-prompt"
              className="mt-3 text-lg font-extrabold leading-snug text-[var(--md-sys-color-on-surface)]"
            >
              {activeStation.prompt}
            </h3>

            {snapshot.settings.mode === 'mcq' && activeStation.choices ? (
              <div className="mt-4 space-y-2.5">
                {activeStation.choices.map((choice, idx) => {
                  const selected = activeStation.submittedAnswer === choice;
                  return (
                    <button
                      key={choice}
                      type="button"
                      disabled={activeStation.locked}
                      data-testid={`online-mcq-choice-${idx}`}
                      onClick={() => {
                        setConfirmEarlyLock(false);
                        onSubmitAnswer(currentStationNum, choice, false);
                      }}
                      className={`relative overflow-hidden flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left text-sm font-bold transition cursor-pointer disabled:cursor-not-allowed ${
                        selected
                          ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] shadow-sm'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-65'
                      }`}
                    >
                      <md-ripple />
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                          selected
                            ? 'bg-white text-[var(--md-sys-color-primary)]'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {CHOICE_LABELS[idx] ?? idx + 1}
                      </span>
                      <span className="leading-snug">{choice}</span>
                    </button>
                  );
                })}

                <p className="hidden text-[11px] text-[var(--md-sys-color-on-surface-variant)] lg:block">
                  Phím tắt: bấm <strong>A–D</strong> (hoặc <strong>1–4</strong>) để chọn,{' '}
                  <strong>Enter</strong> để chốt. Đáp án đã chọn vẫn được chấm khi hết giờ.
                </p>

                <div className="pt-1">
                  <MdButton
                    variant="tonal"
                    disabled={!activeStation.submittedAnswer || activeStation.locked}
                    onClick={() => {
                      if (activeStation.submittedAnswer) {
                        handleLockCurrentAnswer(activeStation.submittedAnswer);
                      }
                    }}
                    data-testid="online-lock-answer-btn"
                    className="w-full"
                  >
                    <Send className="mr-1.5 inline h-4 w-4" />
                    {activeStation.locked
                      ? 'Đã chốt khóa (chờ hết giờ)'
                      : confirmEarlyLock
                        ? 'Bấm lần nữa để xác nhận chốt!'
                        : 'Chốt khóa đáp án trạm này'}
                  </MdButton>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLockCurrentAnswer(typedDraft);
                }}
                className="mt-4 space-y-3"
              >
                <div className="relative">
                  <input
                    ref={inputRef}
                    type="text"
                    disabled={activeStation.locked}
                    spellCheck={false}
                    autoComplete="off"
                    data-testid="online-typing-input"
                    value={typedDraft}
                    onChange={(e) => handleTypingChange(e.target.value)}
                    onKeyDown={(e) => {
                      // Chặn Enter chốt nhầm khi bộ gõ tiếng Việt IME (Telex/VNI) đang tổ hợp dấu
                      if (e.key === 'Enter' && e.nativeEvent.isComposing) {
                        e.preventDefault();
                      }
                    }}
                    placeholder="Nhập tên cấu trúc (VD: ĐM cảnh ngoài, TK VII)..."
                    className="w-full rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-white py-3 pl-4 pr-10 text-base font-semibold text-slate-900 focus:border-[var(--md-sys-color-primary)] focus:outline-none disabled:bg-slate-100 disabled:text-slate-600"
                  />
                  {typedDraft.length > 0 && !activeStation.locked && (
                    <button
                      type="button"
                      onClick={() => {
                        handleTypingChange('');
                        inputRef.current?.focus();
                      }}
                      aria-label="Xóa nhanh câu trả lời"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  Tự động lưu khi bạn gõ (chấp nhận không dấu, viết tắt <strong>ĐM/TM/TK/X./DC</strong>,{' '}
                  <strong>TK VII</strong> hoặc để trống nếu chưa nhớ — hết giờ sẽ tự chuyển trạm).
                </p>

                <MdButton
                  type="submit"
                  variant="tonal"
                  disabled={!typedDraft.trim() || activeStation.locked}
                  data-testid="online-lock-answer-btn"
                  className="w-full"
                >
                  <Send className="mr-1.5 inline h-4 w-4" />
                  {activeStation.locked
                    ? 'Đã chốt khóa (chờ hết giờ)'
                    : confirmEarlyLock
                      ? 'Bấm lần nữa để xác nhận chốt!'
                      : 'Chốt khóa đáp án trạm này'}
                </MdButton>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
