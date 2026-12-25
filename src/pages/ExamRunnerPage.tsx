import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock, FastForward, Snowflake, Timer, Volume2, VolumeX, XCircle } from 'lucide-react';
import type { ActiveExamConfig, PreparedExamStation } from '../types';
import {
  computeExamTimeline,
  COUNTDOWN_DURATION_MS,
  formatRemainingSeconds,
  STATION_DURATION_MS,
  TRANSITION_DURATION_MS,
  type ExamTimelineState,
} from '../utils/timer';
import { getSnakeTransitionDirection } from '../utils/snakePath';
import {
  playBell,
  playUrgentTick,
  readUrgentTickEnabled,
  saveUrgentTickEnabled,
} from '../utils/bell';
import { StationImageView } from '../components/StationImageView';
import { StationSnakeTracker } from '../components/StationSnakeTracker';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { MdButton, MdProgress } from '../components/md3';
import { ClawdMascot, type ClawdVariant } from '../components/ClawdMascot';

export interface ExamRunOutput {
  config: ActiveExamConfig;
  startedAt: number;
  completedAt: number;
  mcqSelections: Record<string, string>; // questionId -> selected choice
  typedAnswers: Record<string, string>; // questionId -> typed text
  isAborted?: boolean;
}

interface ExamRunnerPageProps {
  config: ActiveExamConfig;
  snowEnabled?: boolean;
  onToggleSnow?: () => void;
  onComplete: (output: ExamRunOutput) => void;
  onAbortToHome: () => void;
}

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

export const ExamRunnerPage: React.FC<ExamRunnerPageProps> = ({
  config,
  snowEnabled = false,
  onToggleSnow,
  onComplete,
  onAbortToHome,
}) => {
  const [countdownStartMs] = useState<number>(() => Date.now());
  const [muted, setMuted] = useState<boolean>(false);
  const [urgentTickEnabled, setUrgentTickEnabled] = useState<boolean>(() =>
    readUrgentTickEnabled(),
  );
  const [showAbortConfirm, setShowAbortConfirm] = useState<boolean>(false);
  const [mcqSelections, setMcqSelections] = useState<Record<string, string>>({});
  const [typedAnswers, setTypedAnswers] = useState<Record<string, string>>({});

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const [timeline, setTimeline] = useState<ExamTimelineState>(() =>
    computeExamTimeline(Date.now(), {
      countdownStartMs,
      totalStations: config.stations.length,
      reducedMotion,
    }),
  );

  // Tính số thứ tự câu hỏi tích lũy trước mỗi trạm để tag "CÂU X" luôn đồng bộ với số câu hỏi
  const questionOffsets = useMemo(() => {
    const offsets: number[] = [];
    let acc = 0;
    for (const ps of config.stations) {
      offsets.push(acc);
      acc += ps.questions.length;
    }
    return offsets;
  }, [config.stations]);

  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const urgentTickRef = useRef(urgentTickEnabled);
  urgentTickRef.current = urgentTickEnabled;
  const lastUrgentTickKeyRef = useRef<string>('');
  const selectionsRef = useRef(mcqSelections);
  selectionsRef.current = mcqSelections;
  const typedRef = useRef(typedAnswers);
  typedRef.current = typedAnswers;
  const skippedMsRef = useRef(0);
  const lastBellCountRef = useRef(0);
  const finishedRef = useRef(false);

  // Chặn nút Back của trình duyệt trong suốt lượt thi
  useEffect(() => {
    window.history.pushState({ chayTramExamLock: true }, '', window.location.href);
    const handlePopState = () => {
      window.history.pushState({ chayTramExamLock: true }, '', window.location.href);
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Cảnh báo khi đóng hoặc tải lại trang giữa lượt thi
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (finishedRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const syncClock = useCallback(() => {
    if (finishedRef.current) return;
    const now = Date.now();
    const effectiveNow = now + skippedMsRef.current;
    const next = computeExamTimeline(effectiveNow, {
      countdownStartMs,
      totalStations: config.stations.length,
      reducedMotion,
    });

    if (next.bellCount > lastBellCountRef.current) {
      lastBellCountRef.current = next.bellCount;
      playBell(mutedRef.current);
    }

    if (next.phase === 'station' && next.remainingMs > 0 && next.remainingMs <= 10_000) {
      const sec = Math.ceil(next.remainingMs / 1000);
      const tickKey = `${next.stationIndex}:${sec}`;
      if (tickKey !== lastUrgentTickKeyRef.current) {
        lastUrgentTickKeyRef.current = tickKey;
        playUrgentTick(sec, mutedRef.current, urgentTickRef.current);
      }
    }

    setTimeline(next);

    if (next.phase === 'finished') {
      finishedRef.current = true;
      onComplete({
        config,
        startedAt: countdownStartMs + COUNTDOWN_DURATION_MS,
        completedAt: now,
        mcqSelections: { ...selectionsRef.current },
        typedAnswers: { ...typedRef.current },
        isAborted: false,
      });
    }
  }, [config, countdownStartMs, onComplete, reducedMotion]);

  // Đồng hồ tính theo mốc thời gian thực (không cộng dồn setInterval)
  useEffect(() => {
    syncClock();
    const intervalId = window.setInterval(syncClock, 100);
    const handleVisibility = () => {
      syncClock();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [syncClock]);

  // Chế độ tăng tốc: nhảy ngay tới hết thời gian chờ của đếm ngược / trạm hiện tại
  const handleFastSkip = () => {
    if (!config.fastMode || finishedRef.current) return;
    const now = Date.now();
    const effectiveNow = now + skippedMsRef.current;
    const examStartMs = countdownStartMs + COUNTDOWN_DURATION_MS;
    const transitionMs = reducedMotion ? 0 : TRANSITION_DURATION_MS;
    const cycleMs = STATION_DURATION_MS + transitionMs;

    if (timeline.phase === 'countdown') {
      if (examStartMs > effectiveNow) {
        skippedMsRef.current += examStartMs - effectiveNow;
      }
      syncClock();
      return;
    }

    if (timeline.phase === 'station') {
      const targetEndMs =
        examStartMs + timeline.stationIndex * cycleMs + STATION_DURATION_MS;
      if (targetEndMs > effectiveNow) {
        skippedMsRef.current += targetEndMs - effectiveNow;
      }
      syncClock();
    }
  };

  const selectMcqOption = (questionId: string, choice: string) => {
    if (timeline.phase !== 'station') return;
    setMcqSelections((prev) => ({ ...prev, [questionId]: choice }));
  };

  const updateTypedAnswer = (questionId: string, value: string) => {
    if (timeline.phase !== 'station') return;
    setTypedAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const handleConfirmAbort = () => {
    finishedRef.current = true;
    // Nếu đang ở đếm ngược 3s (chưa làm câu nào) -> về thẳng màn hình thiết lập
    if (timeline.phase === 'countdown') {
      onAbortToHome();
      return;
    }
    // Hủy giữa lượt -> lập tức trả kết quả những trạm đã đi qua (không lưu vào lịch sử)
    const reachedCount = Math.min(
      config.stations.length,
      (timeline.phase === 'transition' && timeline.nextStationIndex !== null
        ? timeline.nextStationIndex
        : timeline.stationIndex) + 1,
    );
    onComplete({
      config: {
        ...config,
        stations: config.stations.slice(0, reachedCount),
      },
      startedAt: countdownStartMs + 3000,
      completedAt: Date.now(),
      mcqSelections: { ...selectionsRef.current },
      typedAnswers: { ...typedRef.current },
      isAborted: true,
    });
  };

  const modeLabel =
    config.mode === 'paper'
      ? 'Viết giấy'
      : config.mode === 'typing'
        ? 'Gõ tay'
        : 'Trắc nghiệm';

  const renderStationPanels = (
    prepared: PreparedExamStation,
    stationIdx: number,
    interactive: boolean,
  ) => {
    const baseOffset = questionOffsets[stationIdx] ?? stationIdx;
    return (
      <div className="exam-stage-card rounded-[24px] overflow-hidden flex flex-col lg:rounded-none lg:overflow-visible lg:grid lg:gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_410px] lg:items-center lg:h-full">
        {/* Tờ giấy giữa (trên mobile là nửa trên của thẻ gộp): Ảnh */}
        <div className="exam-sub-card flex items-center justify-center p-2.5 sm:p-4 lg:h-full lg:min-h-[78vh] lg:rounded-[28px] lg:p-5">
          <StationImageView
            imageId={prepared.station.imageId}
            annotations={prepared.station.annotations}
            revealMasks={false}
            enableZoom={interactive}
            maxHeightClass="max-h-[38vh] sm:max-h-[46vh] lg:max-h-[72vh]"
            alt="Hình ảnh trạm thi"
            lightboxHeaderExtra={
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black tabular-nums ${
                  timeline.isWarning
                    ? 'bg-red-600 text-white animate-pulse'
                    : 'bg-white/15 text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {formatRemainingSeconds(timeline.remainingMs)}
              </span>
            }
          />
        </div>

        {/* Tờ giấy phải (trên mobile là nửa dưới ngay sau đường kẻ ngang): Đáp án / Câu hỏi */}
        <div className="exam-sub-card border-t border-[var(--md-sys-color-outline-variant)] p-3.5 sm:p-5 space-y-3 lg:border-t-0 lg:rounded-[28px] lg:p-6 lg:space-y-4 lg:max-h-[82vh] lg:overflow-y-auto">
          {prepared.questions.map((pq, qIdx) => {
            const globalQuestionNumber = baseOffset + qIdx + 1;
            return (
              <div key={pq.question.id} className="space-y-2.5 sm:space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-block rounded-full bg-[var(--md-sys-color-primary-container)] px-3 py-0.5 sm:px-3.5 sm:py-1 text-xs font-extrabold uppercase tracking-wider text-[var(--md-sys-color-on-primary-container)]"
                    data-testid="question-badge"
                  >
                    Câu {globalQuestionNumber}
                  </span>
                  <span className="text-xs font-medium text-[var(--md-sys-color-on-surface-variant)]">
                    {config.mode === 'paper'
                      ? 'Ghi ra giấy'
                      : config.mode === 'typing'
                        ? 'Nhập đáp án'
                        : 'Chọn 1 đáp án'}
                  </span>
                </div>

                <p className="text-[15px] sm:text-lg lg:text-xl font-bold text-[var(--md-sys-color-on-surface)] leading-snug">
                  {pq.question.prompt || `Trả lời câu hỏi số ${globalQuestionNumber}`}
                </p>

                {/* Chế độ Gõ tay */}
                {config.mode === 'typing' && (
                  <div className="pt-0.5 sm:pt-1">
                    <input
                      type="text"
                      disabled={!interactive}
                      autoFocus={interactive && qIdx === 0}
                      value={typedAnswers[pq.question.id] ?? ''}
                      onChange={(e) => updateTypedAnswer(pq.question.id, e.target.value)}
                      placeholder="Nhập câu trả lời của bạn..."
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-2xl border-2 border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3.5 py-2.5 sm:px-4 sm:py-3.5 text-sm sm:text-lg font-semibold text-slate-900 placeholder:text-slate-400 focus:border-[var(--md-sys-color-primary)] focus:bg-white focus:outline-none disabled:opacity-70"
                    />
                  </div>
                )}

                {/* Chế độ Trắc nghiệm */}
                {config.mode === 'mcq' && pq.choices && (
                  <div className="space-y-2 sm:space-y-2.5 pt-0.5 sm:pt-1">
                    {pq.choices.map((choice, cIdx) => {
                      const selected = mcqSelections[pq.question.id] === choice;
                      return (
                        <button
                          key={`${pq.question.id}-${cIdx}`}
                          type="button"
                          disabled={!interactive}
                          onClick={() => selectMcqOption(pq.question.id, choice)}
                          className={`relative overflow-hidden flex w-full items-center gap-2.5 sm:gap-3 rounded-2xl border-2 px-3 py-2.5 sm:px-4 sm:py-3 text-left text-sm sm:text-base font-semibold transition cursor-pointer ${
                            selected
                              ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] shadow-md'
                              : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-slate-800 hover:border-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]/40'
                          }`}
                        >
                          <md-ripple />
                          <span
                            className={`flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${
                              selected
                                ? 'bg-white text-[var(--md-sys-color-primary)]'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {CHOICE_LABELS[cIdx] ?? cIdx + 1}
                          </span>
                          <span className="leading-snug">{choice}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // Màn hình đếm ngược 3 giây (tờ giấy thi đổ bóng, không kính mờ)
  if (timeline.phase === 'countdown') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-6">
        <div className="paper-sheet-lg flex flex-col items-center rounded-[32px] px-8 sm:px-10 py-8 sm:py-10 text-center max-w-md w-full">
          <ClawdMascot variant="sprint" className="h-20 w-20 sm:h-24 sm:w-24 mb-2" />
          <p className="text-xs sm:text-sm font-extrabold uppercase tracking-widest text-[var(--md-sys-color-primary)]">
            Chuẩn bị bắt đầu chạy trạm
          </p>
          <div
            className="mt-5 flex h-32 w-32 sm:h-36 sm:w-36 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-6xl sm:text-7xl font-black tabular-nums text-[var(--md-sys-color-on-primary-container)] shadow-inner"
            aria-live="assertive"
          >
            {timeline.countdownSeconds}
          </div>
          <p className="mt-6 text-sm font-medium text-[var(--md-sys-color-on-surface-variant)]">
            {config.stations.length} trạm • 45 giây/trạm • Chế độ {modeLabel}
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            {config.fastMode && (
              <MdButton variant="filled" onClick={handleFastSkip}>
                <FastForward className="h-4 w-4" />
                Bắt đầu ngay
              </MdButton>
            )}
            <MdButton variant="outlined" onClick={() => setShowAbortConfirm(true)}>
              Hủy lượt
            </MdButton>
          </div>
        </div>

        <ConfirmDialog
          open={showAbortConfirm}
          title="Hủy lượt chạy trạm?"
          message="Bạn có chắc muốn hủy lượt thi trước khi bắt đầu?"
          confirmLabel="Hủy lượt"
          cancelLabel="Tiếp tục thi"
          danger
          onConfirm={handleConfirmAbort}
          onCancel={() => setShowAbortConfirm(false)}
        />
      </div>
    );
  }

  const currentStationIndex =
    timeline.phase === 'transition' && timeline.nextStationIndex !== null
      ? timeline.nextStationIndex
      : timeline.stationIndex;
  const currentStation = config.stations[timeline.stationIndex];
  const nextStation =
    timeline.nextStationIndex !== null
      ? config.stations[timeline.nextStationIndex]
      : null;

  const transitionDirection =
    timeline.phase === 'transition' && timeline.nextStationIndex !== null
      ? getSnakeTransitionDirection(
          timeline.stationIndex,
          timeline.nextStationIndex,
          config.stations.length,
        )
      : 'left';

  const outAnimClass =
    transitionDirection === 'down'
      ? 'station-out-down-move'
      : transitionDirection === 'right'
        ? 'station-out-right-move'
        : 'station-out-left-move';

  const inAnimClass =
    transitionDirection === 'down'
      ? 'station-in-down-move'
      : transitionDirection === 'right'
        ? 'station-in-right-move'
        : 'station-in-left-move';

  const remainingRatio = Math.max(
    0,
    Math.min(1, timeline.remainingMs / STATION_DURATION_MS),
  );

  // Linh vật Clawd phản ứng theo trạng thái thực tế của lượt chạy trạm
  const activeClawdVariant: ClawdVariant =
    timeline.phase === 'transition'
      ? 'dash'
      : timeline.isWarning
        ? 'panic'
        : config.mode === 'typing'
          ? 'typing'
          : 'think';

  return (
    <div className="flex min-h-screen w-full items-start lg:items-center justify-center p-2.5 sm:p-5 lg:p-7">
      {/* Desktop: 3 tờ giấy thi; Mobile: Thanh trạng thái + thời gian gọn ở trên -> Thẻ gộp Hình & Trả lời -> Tiến độ ở dưới */}
      <div className="w-full max-w-[1680px]">
        <div className="grid gap-3 sm:gap-4 lg:gap-5 lg:grid-cols-[265px_minmax(0,1fr)] xl:grid-cols-[285px_minmax(0,1fr)] items-stretch">
          {/* CỘT TRÁI (Desktop) / KHỐI TRẠNG THÁI + THỜI GIAN GỌN (Mobile) */}
          <aside className="paper-sheet-lg flex flex-col justify-between gap-2.5 lg:gap-5 rounded-[24px] lg:rounded-[28px] p-3 sm:p-4 lg:p-5">
            <div className="space-y-2.5 lg:space-y-4">
              {/* Header + nút nhanh trên mobile */}
              <div className="flex items-center justify-between gap-2 lg:block lg:space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5 lg:block lg:space-y-1.5 min-w-0">
                  <h2 className="hidden lg:block text-xs font-extrabold uppercase tracking-widest text-[var(--md-sys-color-on-surface-variant)]">
                    Bảng trạng thái
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-block rounded-full bg-[var(--md-sys-color-secondary-container)] px-2.5 py-0.5 sm:px-3 sm:py-1 text-[11px] sm:text-xs font-bold text-[var(--md-sys-color-on-secondary-container)]">
                      {modeLabel}
                    </span>
                    {config.fastMode && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-bold text-amber-900">
                        <FastForward className="h-3 w-3" />
                        Tăng tốc
                      </span>
                    )}
                  </div>
                </div>

                {/* Nút Tuyết, Chuông & Hủy lượt gọn trên mobile */}
                <div className="flex items-center gap-1.5 shrink-0 lg:hidden">
                  {onToggleSnow && (
                    <button
                      type="button"
                      onClick={onToggleSnow}
                      aria-label={snowEnabled ? 'Tắt tuyết rơi' : 'Bật tuyết rơi'}
                      title={snowEnabled ? 'Tắt tuyết rơi' : 'Bật tuyết rơi'}
                      className={`relative overflow-hidden flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                        snowEnabled
                          ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      <md-ripple />
                      <Snowflake className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setUrgentTickEnabled((prev) => {
                        const nextVal = !prev;
                        saveUrgentTickEnabled(nextVal);
                        return nextVal;
                      });
                    }}
                    aria-label={urgentTickEnabled ? 'Tắt tích-tắc 10 giây cuối' : 'Bật tích-tắc 10 giây cuối'}
                    title={urgentTickEnabled ? 'Tích-tắc 10s cuối: Bật' : 'Tích-tắc 10s cuối: Tắt'}
                    data-testid="mobile-urgent-tick-toggle"
                    className={`relative overflow-hidden flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                      urgentTickEnabled && !muted
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <md-ripple />
                    <Timer className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMuted((v) => !v)}
                    aria-label={muted ? 'Bật tiếng chuông' : 'Tắt tiếng chuông'}
                    title={muted ? 'Chuông tắt' : 'Chuông bật'}
                    className="relative overflow-hidden flex h-8 w-8 items-center justify-center rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] cursor-pointer"
                  >
                    <md-ripple />
                    {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAbortConfirm(true)}
                    className="relative overflow-hidden inline-flex h-8 items-center gap-1 rounded-full border border-[var(--md-sys-color-error)] px-2.5 text-xs font-bold text-[var(--md-sys-color-error)] cursor-pointer"
                  >
                    <md-ripple />
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Hủy lượt</span>
                  </button>
                </div>
              </div>

              {/* Khối thời gian: gọn nằm ngang trên mobile, dọc lớn trên desktop */}
              <div
                className={`rounded-2xl px-3 py-2 lg:p-4 transition-colors shadow-sm ${
                  timeline.isWarning
                    ? 'bg-[var(--md-sys-color-error)] text-[var(--md-sys-color-on-error)]'
                    : 'bg-slate-900 text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2.5 lg:block lg:text-center">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1 lg:block">
                    <ClawdMascot
                      variant={activeClawdVariant}
                      className="h-10 w-10 lg:h-14 lg:w-14 lg:mx-auto lg:mb-1"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5 lg:space-y-0">
                      <div className="flex items-center lg:justify-center gap-1.5 text-[11px] sm:text-xs font-semibold uppercase tracking-wider opacity-85">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>Thời gian còn lại</span>
                      </div>
                      <div className="lg:hidden">
                        <MdProgress value={remainingRatio} warning={timeline.isWarning} />
                      </div>
                    </div>
                  </div>
                  <div
                    className={`text-3xl sm:text-4xl lg:mt-1 lg:text-5xl font-black tabular-nums tracking-tight shrink-0 ${
                      timeline.isWarning ? 'animate-pulse' : ''
                    }`}
                    data-testid="exam-timer"
                  >
                    {formatRemainingSeconds(timeline.remainingMs)}
                  </div>
                  <div className="hidden lg:block lg:mt-3">
                    <MdProgress value={remainingRatio} warning={timeline.isWarning} />
                  </div>
                </div>
              </div>

              {/* Nút tăng tốc gọn trên mobile */}
              {config.fastMode && (
                <div className="lg:hidden">
                  <button
                    type="button"
                    disabled={timeline.phase !== 'station'}
                    onClick={handleFastSkip}
                    className="relative overflow-hidden flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary)] py-2 px-4 text-xs sm:text-sm font-bold text-[var(--md-sys-color-on-primary)] shadow-xs transition disabled:opacity-50 cursor-pointer"
                  >
                    <md-ripple />
                    <FastForward className="h-3.5 w-3.5" />
                    <span>
                      {timeline.stationIndex >= config.stations.length - 1
                        ? 'Hoàn thành ngay'
                        : 'Chuyển trạm ngay'}
                    </span>
                  </button>
                </div>
              )}

              {/* Khối sơ đồ tiến độ trạm trên DESKTOP */}
              <div className="hidden lg:block rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-[var(--md-sys-color-on-surface-variant)]">
                  <span>Tiến độ trạm</span>
                  <span className="text-sm font-black text-slate-900 tabular-nums">
                    {currentStationIndex + 1} / {config.stations.length}
                  </span>
                </div>

                <StationSnakeTracker
                  total={config.stations.length}
                  currentIndex={currentStationIndex}
                />
              </div>
            </div>

            {/* Nút điều khiển Material Design 3 trên DESKTOP */}
            <div className="hidden lg:flex flex-col gap-2.5 pt-1">
              {config.fastMode && (
                <MdButton
                  variant="filled"
                  disabled={timeline.phase !== 'station'}
                  onClick={handleFastSkip}
                  className="w-full"
                >
                  <FastForward className="h-4 w-4" />
                  <span>
                    {timeline.stationIndex >= config.stations.length - 1
                      ? 'Hoàn thành ngay'
                      : 'Chuyển trạm ngay'}
                  </span>
                </MdButton>
              )}

              <div className="flex flex-col gap-2.5">
                {onToggleSnow && (
                  <MdButton
                    variant="tonal"
                    onClick={onToggleSnow}
                    className="w-full"
                    ariaLabel={snowEnabled ? 'Tắt tuyết rơi' : 'Bật tuyết rơi'}
                  >
                    <Snowflake className="h-4 w-4" />
                    <span>{snowEnabled ? 'Tuyết rơi: Bật' : 'Tuyết rơi: Tắt'}</span>
                  </MdButton>
                )}

                <MdButton
                  variant="tonal"
                  onClick={() => setMuted((v) => !v)}
                  className="w-full"
                  ariaLabel={muted ? 'Bật tiếng chuông' : 'Tắt tiếng chuông'}
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  <span>{muted ? 'Chuông tắt' : 'Chuông bật'}</span>
                </MdButton>

                <MdButton
                  variant="tonal"
                  onClick={() => {
                    setUrgentTickEnabled((prev) => {
                      const nextVal = !prev;
                      saveUrgentTickEnabled(nextVal);
                      return nextVal;
                    });
                  }}
                  data-testid="urgent-tick-toggle"
                  className="w-full"
                  ariaLabel={urgentTickEnabled ? 'Tắt tích-tắc 10 giây cuối' : 'Bật tích-tắc 10 giây cuối'}
                >
                  <Timer className="h-4 w-4" />
                  <span>{urgentTickEnabled ? 'Tích-tắc 10s: Bật' : 'Tích-tắc 10s: Tắt'}</span>
                </MdButton>

                <MdButton
                  variant="outlined"
                  onClick={() => setShowAbortConfirm(true)}
                  className="w-full"
                  style={
                    {
                      '--md-outlined-button-label-text-color': 'var(--md-sys-color-error)',
                      '--md-outlined-button-outline-color': 'var(--md-sys-color-error)',
                    } as React.CSSProperties
                  }
                >
                  <XCircle className="h-4 w-4" />
                  <span>Hủy lượt</span>
                </MdButton>
              </div>
            </div>
          </aside>

          {/* CỘT GIỮA + PHẢI (Desktop) / THẺ GỘP HÌNH & PHẦN TRẢ LỜI (Mobile) */}
          <div className="min-w-0 overflow-hidden">
            {timeline.phase === 'transition' && nextStation && timeline.nextStationIndex !== null ? (
              <div className="relative overflow-hidden" data-transition-dir={transitionDirection}>
                <div className={`${outAnimClass} pointer-events-none`}>
                  {currentStation &&
                    renderStationPanels(currentStation, timeline.stationIndex, false)}
                </div>
                <div className={`${inAnimClass} absolute inset-0 pointer-events-none`}>
                  {renderStationPanels(nextStation, timeline.nextStationIndex, false)}
                </div>
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                  <div className="paper-sheet flex items-center gap-2 rounded-full px-4 py-1.5 shadow-lg">
                    <ClawdMascot variant="dash" className="h-10 w-10" />
                    <span className="text-xs sm:text-sm font-extrabold text-[var(--md-sys-color-primary)]">
                      Chuyển sang trạm {timeline.nextStationIndex + 1}...
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              currentStation && (
                <div key={currentStation.station.id} className="h-full">
                  {renderStationPanels(currentStation, timeline.stationIndex, true)}
                </div>
              )
            )}
          </div>

          {/* KHỐI TIẾN ĐỘ TRẠM Ở DƯỚI CÙNG TRÊN MOBILE */}
          <div className="lg:hidden paper-sheet-lg rounded-[24px] p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-[var(--md-sys-color-on-surface-variant)]">
              <span>Tiến độ trạm</span>
              <span className="text-sm font-black text-slate-900 tabular-nums">
                {currentStationIndex + 1} / {config.stations.length}
              </span>
            </div>
            <div className="max-w-[230px] mx-auto">
              <StationSnakeTracker
                total={config.stations.length}
                currentIndex={currentStationIndex}
              />
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={showAbortConfirm}
        title="Hủy lượt chạy trạm?"
        message="Bạn có chắc muốn dừng lượt thi ngay bây giờ? Hệ thống sẽ hiển thị kết quả các câu bạn đã làm nhưng không lưu vào lịch sử."
        confirmLabel="Xem kết quả tạm"
        cancelLabel="Tiếp tục thi"
        danger
        onConfirm={handleConfirmAbort}
        onCancel={() => setShowAbortConfirm(false)}
      />
    </div>
  );
};
