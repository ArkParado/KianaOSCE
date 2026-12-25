import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  FastForward,
  Keyboard,
  ListChecks,
  Play,
  RefreshCw,
  Send,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  DailyChallengePayload,
  DailyLeaderboardEntry,
  DailySubmitResponse,
  OnlineExamMode,
} from '../shared/onlineProtocol';
import { getClawdGifPublicPath } from '../shared/clawdGifCatalog';
import { saveCompletedExamSession } from '../db/repository';
import type { ExamSession } from '../types';
import { getSavedDisplayName, resolveOnlineImageUrl, saveDisplayName } from './onlineConfig';
import { fetchDailyChallenge, submitDailyChallenge } from './backendApi';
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

const DAILY_AVATAR_CHOICES = [
  { id: '055_emo_happy_skip', label: 'Clawd Vui' },
  { id: '310_cos_doctor_stethoscope', label: 'Bác sĩ Clawd' },
  { id: '019_desk_think', label: 'Clawd Suy nghĩ' },
  { id: '276_sport_podium', label: 'Clawd Vinh danh' },
  { id: '022_read_glasses', label: 'Clawd Học bài' },
  { id: '061_emo_smug_shades', label: 'Clawd Ngầu' },
];

const CHOICE_LABELS = ['A', 'B', 'C', 'D'];

function formatCountdownMs(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDayVi(dayKey: string): string {
  const parts = dayKey.split('-');
  if (parts.length !== 3) return dayKey;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatDurationSec(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m}p ${s}s` : `${m}p`;
}

interface DailyChallengeViewProps {
  serverUrl: string;
}

export const DailyChallengeView: React.FC<DailyChallengeViewProps> = ({ serverUrl }) => {
  const [mode, setMode] = useState<OnlineExamMode>('mcq');
  const [playerName, setPlayerName] = useState<string>(() => getSavedDisplayName());
  const [avatarGifId, setAvatarGifId] = useState<string>(DAILY_AVATAR_CHOICES[1].id);
  const [challenge, setChallenge] = useState<DailyChallengePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Pha làm bài: intro | countdown | running | submitting | result
  const [stage, setStage] = useState<'intro' | 'countdown' | 'running' | 'submitting' | 'result'>(
    'intro',
  );
  const [countdownSec, setCountdownSec] = useState<number>(3);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [stationEndsAtMs, setStationEndsAtMs] = useState<number>(0);
  const [remainingMs, setRemainingMs] = useState<number>(45000);
  const [answers, setAnswers] = useState<Record<string, string | null>>({});
  const [typedDraft, setTypedDraft] = useState<string>('');
  const [muted, setMuted] = useState<boolean>(false);
  const [urgentTickEnabled, setUrgentTickEnabled] = useState<boolean>(() =>
    readUrgentTickEnabled(),
  );
  const [result, setResult] = useState<DailySubmitResponse | null>(null);
  const [resetClockNow, setResetClockNow] = useState<number>(() => Date.now());

  const runStartedAtRef = useRef<number>(0);
  const submittingRef = useRef<boolean>(false);
  const lastTickKeyRef = useRef<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const answersRef = useRef<Record<string, string | null>>({});
  answersRef.current = answers;
  const typedDraftRef = useRef<string>('');
  typedDraftRef.current = typedDraft;

  const loadChallenge = useCallback(
    async (targetMode: OnlineExamMode) => {
      if (!serverUrl) {
        setError('Chưa cấu hình địa chỉ máy chủ phòng.');
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const data = await fetchDailyChallenge(serverUrl, targetMode);
        setChallenge(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được đề hôm nay.');
      } finally {
        setLoading(false);
      }
    },
    [serverUrl],
  );

  useEffect(() => {
    if (stage === 'intro') {
      void loadChallenge(mode);
    }
  }, [mode, stage, loadChallenge]);

  // Đồng hồ đếm ngược tới 00:00 VN
  useEffect(() => {
    if (stage !== 'intro' || !challenge) return;
    const t = window.setInterval(() => setResetClockNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [stage, challenge]);

  const submitAll = useCallback(
    async (finalAnswers: Record<string, string | null>) => {
      if (!challenge || submittingRef.current) return;
      submittingRef.current = true;
      setStage('submitting');
      setError(null);

      const durationSec = Math.max(
        5,
        Math.min(900, Math.round((Date.now() - runStartedAtRef.current) / 1000)),
      );

      try {
        const res = await submitDailyChallenge(serverUrl, {
          dayKey: challenge.dayKey,
          mode: challenge.mode,
          playerName: playerName.trim() || 'Thí sinh',
          avatarGifId,
          durationSec,
          answers: finalAnswers,
        });
        setResult(res);
        setStage('result');

        // Lưu vào lịch sử IndexedDB cục bộ để tính Streak & Huy hiệu Clawd
        try {
          const now = Date.now();
          const session: ExamSession = {
            id: `daily-${res.attemptId}`,
            setId: 'daily:osce',
            setName: `[Thử thách Ngày ${formatDayVi(res.dayKey)}]`,
            mode: res.mode,
            isReviewSession: false,
            isOnlineSession: true,
            startedAt: runStartedAtRef.current || now - durationSec * 1000,
            completedAt: now,
            stationOrder: res.review.map(
              (r) => `daily-${res.dayKey}-s${r.stationNumber}`,
            ),
            stationResults: res.review.map((r) => ({
              stationId: `daily-${res.dayKey}-s${r.stationNumber}`,
              stationTitle: `${r.stationTitle} — Chi tiết (${r.detailNumber})`,
              imageId: null,
              imageUrl: resolveOnlineImageUrl(r.imagePath, serverUrl),
              annotations: [],
              explanation: '',
              questionResults: [
                {
                  questionId: `daily-${res.dayKey}-q${r.stationNumber}`,
                  prompt: r.prompt,
                  correctAnswer: r.correctAnswer,
                  acceptedAnswers: r.acceptedAnswers,
                  selectedAnswer: res.mode === 'mcq' ? (r.yourAnswer ?? null) : undefined,
                  typedAnswer: res.mode === 'typing' ? (r.yourAnswer ?? '') : undefined,
                  choices: r.choices,
                  isCorrect: r.isCorrect,
                },
              ],
            })),
            correctCount: res.correctCount,
            totalQuestions: res.totalQuestions,
            score: res.totalQuestions > 0 ? res.correctCount / res.totalQuestions : 0,
          };
          await saveCompletedExamSession(session);
        } catch {
          // Không chặn hiển thị BXH nếu lưu local lỗi
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Lỗi khi nộp bài.');
        setStage('intro');
      } finally {
        submittingRef.current = false;
      }
    },
    [challenge, serverUrl, playerName, avatarGifId],
  );

  const advanceStation = useCallback(
    (overrideAnswer?: string | null) => {
      if (!challenge) return;
      const q = challenge.questions[currentIdx];
      if (!q) return;
      const key = String(q.stationNumber);
      const nextAnswers = { ...answersRef.current };
      if (overrideAnswer !== undefined) {
        nextAnswers[key] = overrideAnswer;
      } else if (challenge.mode === 'typing') {
        nextAnswers[key] = typedDraftRef.current.trim() || null;
      }
      setAnswers(nextAnswers);
      answersRef.current = nextAnswers;

      if (currentIdx + 1 < challenge.questions.length) {
        playBell(muted);
        const nextIdx = currentIdx + 1;
        setCurrentIdx(nextIdx);
        setTypedDraft('');
        typedDraftRef.current = '';
        const endsAt = Date.now() + challenge.stationDurationSec * 1000;
        setStationEndsAtMs(endsAt);
        setRemainingMs(challenge.stationDurationSec * 1000);
        window.requestAnimationFrame(() => inputRef.current?.focus());
      } else {
        playBell(muted);
        void submitAll(nextAnswers);
      }
    },
    [challenge, currentIdx, muted, submitAll],
  );

  // Pha đếm ngược 3 giây trước khi chạy
  useEffect(() => {
    if (stage !== 'countdown' || !challenge) return;
    if (countdownSec <= 0) {
      runStartedAtRef.current = Date.now();
      setStage('running');
      const endsAt = Date.now() + challenge.stationDurationSec * 1000;
      setStationEndsAtMs(endsAt);
      setRemainingMs(challenge.stationDurationSec * 1000);
      playBell(muted);
      window.requestAnimationFrame(() => inputRef.current?.focus());
      return;
    }
    const timer = window.setTimeout(() => setCountdownSec((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [stage, countdownSec, challenge, muted]);

  // Đồng hồ thực tế từng trạm 45s
  useEffect(() => {
    if (stage !== 'running' || !challenge) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, stationEndsAtMs - Date.now());
      setRemainingMs(left);
      const secLeft = Math.ceil(left / 1000);
      if (urgentTickEnabled && !muted && secLeft >= 1 && secLeft <= 10) {
        const tickKey = `${currentIdx}:${secLeft}`;
        if (lastTickKeyRef.current !== tickKey) {
          lastTickKeyRef.current = tickKey;
          playUrgentTick(secLeft, muted);
        }
      }
      if (left <= 0) {
        advanceStation();
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [stage, challenge, stationEndsAtMs, urgentTickEnabled, muted, currentIdx, advanceStation]);

  // Phím tắt 1-4 / A-D / Enter cho MCQ
  useEffect(() => {
    if (stage !== 'running' || !challenge || challenge.mode !== 'mcq') return;
    const q = challenge.questions[currentIdx];
    if (!q?.choices) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const lower = e.key.toLowerCase();
      let idx = -1;
      if (['1', '2', '3', '4'].includes(lower)) idx = Number(lower) - 1;
      else if (['a', 'b', 'c', 'd'].includes(lower)) idx = lower.charCodeAt(0) - 97;
      if (idx >= 0 && idx < q.choices!.length) {
        e.preventDefault();
        const picked = q.choices![idx];
        setAnswers((prev) => ({ ...prev, [String(q.stationNumber)]: picked }));
      } else if (e.key === 'Enter' && answersRef.current[String(q.stationNumber)]) {
        e.preventDefault();
        advanceStation();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, challenge, currentIdx, advanceStation]);

  const handleStartDaily = () => {
    if (!challenge || !playerName.trim()) {
      setError('Vui lòng nhập biệt danh trước khi bắt đầu.');
      return;
    }
    saveDisplayName(playerName.trim());
    unlockAudio().catch(() => {});
    setError(null);
    setResult(null);
    setAnswers({});
    answersRef.current = {};
    setTypedDraft('');
    typedDraftRef.current = '';
    setCurrentIdx(0);
    setCountdownSec(3);
    lastTickKeyRef.current = '';
    setStage('countdown');
  };

  const avatarSrc = useMemo(() => getClawdGifPublicPath(avatarGifId) ?? undefined, [avatarGifId]);

  // 1. Pha đếm ngược 3 giây
  if (stage === 'countdown' && challenge) {
    return (
      <div className="paper-sheet-lg mx-auto max-w-md rounded-[32px] p-8 text-center">
        <p className="text-xs font-extrabold uppercase tracking-widest text-[var(--md-sys-color-primary)]">
          THỬ THÁCH NGÀY {formatDayVi(challenge.dayKey)}
        </p>
        <div className="mx-auto mt-5 flex h-28 w-28 items-center justify-center rounded-full bg-[var(--md-sys-color-primary-container)] text-6xl font-black text-[var(--md-sys-color-on-primary-container)]">
          {Math.max(1, countdownSec)}
        </div>
        <div className="mt-4 flex justify-center">
          <ClawdMascot variant="sprint" className="h-16 w-16" />
        </div>
        <p className="mt-2 text-sm font-bold text-[var(--md-sys-color-on-surface)]">
          10 trạm cố định hôm nay • {challenge.stationDurationSec}s/trạm
        </p>
      </div>
    );
  }

  // 2. Pha nộp bài
  if (stage === 'submitting') {
    return (
      <div className="paper-sheet-lg mx-auto max-w-sm rounded-[28px] p-8 text-center">
        <ClawdMascot variant="think" className="mx-auto h-20 w-20" />
        <h3 className="mt-3 text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
          Đang chấm điểm trên máy chủ & cập nhật BXH...
        </h3>
      </div>
    );
  }

  // 3. Pha đang làm bài 10 trạm
  if (stage === 'running' && challenge) {
    const q = challenge.questions[currentIdx];
    const secLeft = Math.ceil(remainingMs / 1000);
    const isWarn = secLeft <= 10;
    const progressPct = Math.max(
      0,
      Math.min(100, (remainingMs / (challenge.stationDurationSec * 1000)) * 100),
    );
    const currentChoice = answers[String(q.stationNumber)] ?? null;
    const isLast = currentIdx === challenge.questions.length - 1;

    return (
      <div className="space-y-4">
        <div className="paper-sheet-lg rounded-[24px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[var(--md-sys-color-primary-container)] px-3 py-1 text-xs font-extrabold text-[var(--md-sys-color-on-primary-container)]">
                Trạm {currentIdx + 1} / {challenge.questions.length}
              </span>
              <span className="text-xs font-bold text-[var(--md-sys-color-on-surface-variant)]">
                Chi tiết ({q.detailNumber})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !urgentTickEnabled;
                  setUrgentTickEnabled(next);
                  saveUrgentTickEnabled(next);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-2.5 py-1 text-[11px] font-bold text-[var(--md-sys-color-on-surface)] cursor-pointer"
              >
                <Timer className="h-3.5 w-3.5" />
                {urgentTickEnabled ? 'Tích-tắc bật' : 'Tích-tắc tắt'}
              </button>
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-2.5 py-1 text-[11px] font-bold text-[var(--md-sys-color-on-surface)] cursor-pointer"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                {muted ? 'Tắt' : 'Chuông'}
              </button>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 text-sm font-black tabular-nums ${
                  isWarn ? 'bg-rose-600 text-white animate-pulse' : 'bg-slate-900 text-white'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {secLeft}s
              </span>
            </div>
          </div>
          <MdProgress value={progressPct / 100} />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
          <div className="paper-sheet rounded-[24px] p-3 lg:col-span-7">
            <StationImageView
              imageId={null}
              directSrc={resolveOnlineImageUrl(q.imagePath, serverUrl)}
              annotations={[]}
              revealMasks={false}
              maxHeightClass="max-h-[60vh]"
              alt={`Trạm ${q.stationNumber} — Chi tiết (${q.detailNumber})`}
              enableZoom
            />
          </div>

          <div className="paper-sheet-lg rounded-[24px] p-5 lg:col-span-5 space-y-4">
            <div>
              <span className="inline-flex rounded-full bg-[var(--md-sys-color-secondary-container)] px-3 py-0.5 text-xs font-extrabold text-[var(--md-sys-color-on-secondary-container)]">
                CÂU {currentIdx + 1}
              </span>
              <h3 className="mt-2 text-base font-extrabold text-[var(--md-sys-color-on-surface)] sm:text-lg">
                {q.prompt}
              </h3>
            </div>

            {challenge.mode === 'mcq' && q.choices ? (
              <div className="space-y-2.5">
                {q.choices.map((choice, idx) => {
                  const selected = currentChoice === choice;
                  return (
                    <button
                      key={`${choice}-${idx}`}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({
                          ...prev,
                          [String(q.stationNumber)]: choice,
                        }))
                      }
                      className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left text-sm font-bold transition cursor-pointer ${
                        selected
                          ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-primary-container)]/50'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                          selected
                            ? 'bg-white text-[var(--md-sys-color-primary)]'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {CHOICE_LABELS[idx] ?? idx + 1}
                      </span>
                      <span className="flex-1">{choice}</span>
                    </button>
                  );
                })}
                <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                  Mẹo laptop: Phím <code>1-4</code> hoặc <code>A-D</code> chọn nhanh, <code>Enter</code>{' '}
                  qua trạm để đua tốc độ xếp hạng!
                </p>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  advanceStation(typedDraft.trim() || null);
                }}
                className="space-y-3"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={typedDraft}
                  onChange={(e) => setTypedDraft(e.target.value)}
                  placeholder="Nhập tên cấu trúc giải phẫu..."
                  className="w-full rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-4 py-3 text-base font-semibold text-slate-900 focus:border-[var(--md-sys-color-primary)] focus:outline-none"
                />
                <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                  Hỗ trợ chấm không dấu, viết tắt (ĐM, TM, TK) và lỗi typo nhẹ.
                </p>
              </form>
            )}

            <MdButton
              variant="filled"
              onClick={() => advanceStation()}
              data-testid="daily-next-station-btn"
              className="w-full"
            >
              {isLast ? (
                <>
                  <Send className="mr-1.5 inline h-4 w-4" />
                  Nộp bài & Xem BXH ngày
                </>
              ) : (
                <>
                  <FastForward className="mr-1.5 inline h-4 w-4" />
                  Chốt & Sang trạm tiếp theo
                </>
              )}
            </MdButton>
          </div>
        </div>
      </div>
    );
  }

  // 4. Pha kết quả & bảng xếp hạng ngày
  if (stage === 'result' && result) {
    return (
      <div className="space-y-5">
        <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <img
                src={avatarSrc}
                alt={playerName}
                className="h-16 w-16 rounded-2xl border-2 border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] object-contain p-1"
              />
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-0.5 text-xs font-extrabold text-amber-900">
                  <Trophy className="h-3.5 w-3.5" />
                  HẠNG #{result.rank} / {result.totalEntries} • NGÀY {formatDayVi(result.dayKey)}
                </span>
                <h3 className="mt-1 text-2xl font-black text-[var(--md-sys-color-on-surface)]">
                  {result.correctCount}/{result.totalQuestions} câu đúng ({result.score10}/10 điểm)
                </h3>
                <p className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                  Thời gian hoàn thành: {formatDurationSec(result.durationSec)} • Đã tự lưu vào
                  Lịch sử & chuỗi Streak
                </p>
              </div>
            </div>
            <MdButton
              variant="tonal"
              onClick={() => {
                setStage('intro');
                void loadChallenge(mode);
              }}
            >
              <RefreshCw className="mr-1.5 inline h-4 w-4" />
              Làm lại / Đổi chế độ
            </MdButton>
          </div>
        </section>

        <LeaderboardCard
          entries={result.leaderboard}
          highlightId={result.attemptId}
          title={`Bảng xếp hạng ngày ${formatDayVi(result.dayKey)} (${result.mode === 'mcq' ? 'Trắc nghiệm' : 'Gõ tay'})`}
        />

        <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
            Chi tiết đáp án 10 trạm hôm nay
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {result.review.map((item) => (
              <div
                key={item.stationNumber}
                className={`rounded-2xl border p-4 ${
                  item.isCorrect
                    ? 'border-emerald-200 bg-emerald-50/50'
                    : 'border-rose-200 bg-rose-50/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
                  <span className="text-[var(--md-sys-color-primary)]">
                    Trạm {item.stationNumber} • Chi tiết ({item.detailNumber})
                  </span>
                  {item.isCorrect ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  ) : (
                    <XCircle className="h-4 w-4 text-rose-700" />
                  )}
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-600">{item.stationTitle}</p>
                <div className="mt-2">
                  <StationImageView
                    imageId={null}
                    directSrc={resolveOnlineImageUrl(item.imagePath, serverUrl)}
                    annotations={[]}
                    revealMasks
                    maxHeightClass="max-h-40"
                    alt={item.stationTitle}
                    enableZoom
                  />
                </div>
                <div className="mt-2 space-y-0.5 text-xs">
                  <div>
                    <span className="text-slate-600">Bạn trả lời: </span>
                    <strong>{item.yourAnswer || '(Bỏ trống)'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-600">Đáp án chuẩn: </span>
                    <strong className="text-slate-900">{item.correctAnswer}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // 5. Màn hình sảnh Thử thách Ngày
  const nextResetLeft = challenge ? Math.max(0, challenge.nextResetAtMs - resetClockNow) : 0;

  return (
    <div className="space-y-5">
      <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--md-sys-color-primary-container)]">
              <ClawdMascot variant="podium" className="h-14 w-14" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-0.5 text-xs font-extrabold text-amber-900">
                <Calendar className="h-3.5 w-3.5" />
                {challenge ? `Ngày ${formatDayVi(challenge.dayKey)}` : 'Thử thách Hằng Ngày'}
              </div>
              <h2 className="mt-1 text-xl font-black text-[var(--md-sys-color-on-surface)] sm:text-2xl">
                Daily OSCE Challenge (10 trạm cố định)
              </h2>
              <p className="mt-1 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                Toàn bộ sinh viên vào trong ngày đều làm đúng 10 chi tiết y hệt nhau. Điểm được
                chấm trực tiếp trên máy chủ để xếp hạng công bằng.
              </p>
            </div>
          </div>

          {challenge && (
            <div className="shrink-0 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-4 py-2.5 text-center">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                Đổi đề sau
              </div>
              <div className="text-lg font-black tabular-nums text-[var(--md-sys-color-primary)]">
                {formatCountdownMs(nextResetLeft)}
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl bg-[var(--md-sys-color-error-container)] px-4 py-2.5 text-xs font-bold text-[var(--md-sys-color-on-error-container)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <div>
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                Chọn chế độ xếp hạng
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('mcq')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition cursor-pointer ${
                    mode === 'mcq'
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  <ListChecks className="h-4 w-4" />
                  Trắc nghiệm
                </button>
                <button
                  type="button"
                  onClick={() => setMode('typing')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-extrabold transition cursor-pointer ${
                    mode === 'typing'
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  <Keyboard className="h-4 w-4" />
                  Gõ tay
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="daily-player-name"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
              >
                Biệt danh lên bảng xếp hạng
              </label>
              <input
                id="daily-player-name"
                data-testid="daily-name-input"
                type="text"
                maxLength={32}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="VD: Minh Anh Y2"
                className="w-full rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-4 py-2.5 text-base font-semibold text-slate-900 focus:border-[var(--md-sys-color-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
              Chọn avatar Clawd
            </span>
            <div className="grid grid-cols-6 gap-2">
              {DAILY_AVATAR_CHOICES.map((av) => {
                const active = avatarGifId === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatarGifId(av.id)}
                    title={av.label}
                    className={`flex aspect-square items-center justify-center rounded-xl border-2 p-1 transition cursor-pointer ${
                      active
                        ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] scale-105'
                        : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] hover:opacity-90'
                    }`}
                  >
                    <img
                      src={getClawdGifPublicPath(av.id) ?? undefined}
                      alt={av.label}
                      className="h-full w-full object-contain"
                      loading="lazy"
                    />
                  </button>
                );
              })}
            </div>
            <div className="pt-2">
              <MdButton
                variant="filled"
                disabled={loading || !challenge || !playerName.trim()}
                onClick={handleStartDaily}
                data-testid="start-daily-btn"
                className="w-full"
              >
                <Play className="mr-1.5 inline h-4 w-4" />
                {loading ? 'Đang tải đề hôm nay...' : 'Bắt đầu Thử thách Ngày'}
              </MdButton>
            </div>
          </div>
        </div>
      </section>

      <LeaderboardCard
        entries={challenge?.leaderboard ?? []}
        title={`Top 50 hôm nay (${mode === 'mcq' ? 'Trắc nghiệm' : 'Gõ tay'})`}
        loading={loading}
        onRefresh={() => void loadChallenge(mode)}
      />
    </div>
  );
};

const LeaderboardCard: React.FC<{
  entries: DailyLeaderboardEntry[];
  highlightId?: string;
  title: string;
  loading?: boolean;
  onRefresh?: () => void;
}> = ({ entries, highlightId, title, loading = false, onRefresh }) => (
  <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6 space-y-3">
    <div className="flex items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
      <h3 className="inline-flex items-center gap-2 text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
        <Crown className="h-4 w-4 text-amber-500" />
        {title}
      </h3>
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3 py-1 text-xs font-bold text-[var(--md-sys-color-on-surface)] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      )}
    </div>

    {entries.length === 0 ? (
      <div className="rounded-2xl border-2 border-dashed border-[var(--md-sys-color-outline-variant)] py-8 text-center text-sm text-[var(--md-sys-color-on-surface-variant)]">
        Chưa có ai nộp bài hôm nay — hãy là người mở hàng Top 1!
      </div>
    ) : (
      <div className="space-y-2" data-testid="daily-leaderboard-list">
        {entries.map((row) => {
          const isMe = highlightId && row.id === highlightId;
          return (
            <div
              key={row.id}
              className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                isMe
                  ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/50'
                  : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                    row.rank === 1
                      ? 'bg-amber-400 text-amber-950'
                      : row.rank === 2
                        ? 'bg-slate-300 text-slate-900'
                        : row.rank === 3
                          ? 'bg-orange-300 text-orange-950'
                          : 'bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  #{row.rank}
                </span>
                {row.avatarGifId && getClawdGifPublicPath(row.avatarGifId) && (
                  <img
                    src={getClawdGifPublicPath(row.avatarGifId) ?? undefined}
                    alt={row.playerName}
                    className="h-9 w-9 shrink-0 rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white object-contain p-0.5"
                    loading="lazy"
                  />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-extrabold text-[var(--md-sys-color-on-surface)]">
                    {row.playerName}
                    {isMe && (
                      <span className="ml-1.5 rounded-full bg-[var(--md-sys-color-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--md-sys-color-on-primary)]">
                        Bạn
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                    Hoàn thành trong {formatDurationSec(row.durationSec)}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base font-black tabular-nums text-[var(--md-sys-color-primary)]">
                  {row.correctCount}/{row.totalQuestions}
                </div>
                <div className="text-[11px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
                  {row.score10}/10
                </div>
              </div>
            </div>
          );
        })}
      </div>
    )}
  </section>
);
