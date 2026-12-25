import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Award,
  BarChart3,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  FastForward,
  FileSpreadsheet,
  Filter,
  Flame,
  ImageDown,
  ListOrdered,
  LogOut,
  RotateCcw,
  Trophy,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { OnlineRoomSnapshot } from '../shared/onlineProtocol';
import { downloadRoomResultsCsv } from './backendApi';
import { resolveOnlineImageUrl } from './onlineConfig';
import { ClawdSlotAvatar } from './ClawdSlotAvatar';
import { exportScoreboardToPng } from './exportScoreboardPng';
import { saveOnlineSessionToHistory } from './saveOnlineHistory';
import { syncOnlineWrongItemsToOffline } from './syncWrongOffline';
import { useServerRemainingMs } from './useOnlineRoom';
import { listExamSessions } from '../db/repository';
import { findNewlyUnlockedBadges, type ClawdBadgeStatus } from '../utils/achievements';
import { NewlyUnlockedBadgesBanner } from '../components/StudyBadgesPanel';
import { StationImageView } from '../components/StationImageView';
import { ClawdMascot } from '../components/ClawdMascot';
import { MdButton } from '../components/md3';
import { playBell } from '../utils/bell';

interface OnlineRevealPageProps {
  snapshot: OnlineRoomSnapshot;
  serverUrl: string;
  sessionToken?: string | null;
  clockOffsetMs: number;
  onSkipReveal: () => void;
  onResetLobby: () => void;
  onLeaveRoom: () => void;
  onGoToOfflineExam?: () => void;
}

export const OnlineRevealPage: React.FC<OnlineRevealPageProps> = ({
  snapshot,
  serverUrl,
  sessionToken = null,
  clockOffsetMs,
  onSkipReveal,
  onResetLobby,
  onLeaveRoom,
  onGoToOfflineExam,
}) => {
  // Toàn bộ Hooks đặt TRƯỚC mọi nhánh return sớm để tránh lỗi "Rendered more hooks than during the previous render"
  const remainingMs = useServerRemainingMs(snapshot.phaseEndsAtMs, clockOffsetMs);
  const [sortBy, setSortBy] = useState<'slot' | 'rank'>('slot');
  const [onlyWrong, setOnlyWrong] = useState<boolean>(false);
  const [copiedBoard, setCopiedBoard] = useState<boolean>(false);
  const [exportingPng, setExportingPng] = useState<boolean>(false);
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);
  const [syncingWrong, setSyncingWrong] = useState<boolean>(false);
  const [syncedMessage, setSyncedMessage] = useState<string | null>(null);
  const [historySaved, setHistorySaved] = useState<boolean>(false);
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<ClawdBadgeStatus[]>([]);
  const reviewSectionRef = useRef<HTMLElement | null>(null);
  const finishedBellPlayedRef = useRef<boolean>(false);

  const isHost = snapshot.you.isHost;
  const hostPlayer = useMemo(
    () => snapshot.players.find((p) => p.isHost) ?? null,
    [snapshot.players],
  );
  const results = snapshot.results ?? [];
  const personalReview = snapshot.personalReview ?? [];
  const hardestItems = snapshot.hardestItems ?? [];
  const stationStats = snapshot.stationStats ?? [];

  const podiumTop3 = useMemo(() => {
    const sorted = [...results].sort((a, b) => a.rank - b.rank || a.slot - b.slot);
    return {
      first: sorted[0] ?? null,
      second: sorted[1] ?? null,
      third: sorted[2] ?? null,
    };
  }, [results]);

  const displayedResults = useMemo(() => {
    if (sortBy === 'rank') {
      return [...results].sort((a, b) => a.rank - b.rank || a.slot - b.slot);
    }
    return [...results].sort((a, b) => a.slot - b.slot);
  }, [results, sortBy]);

  const filteredReview = useMemo(() => {
    if (!onlyWrong) return personalReview;
    return personalReview.filter((item) => !item.isCorrect);
  }, [personalReview, onlyWrong]);

  const classStats = useMemo(() => {
    if (results.length === 0) return null;
    const avg = results.reduce((sum, r) => sum + r.score10, 0) / results.length;
    const max = Math.max(...results.map((r) => r.score10));
    return { avg: avg.toFixed(2), max };
  }, [results]);

  // Phát 1 hồi chuông kết thúc buổi thi khi vừa chuyển từ pha thi sang đếm ngược công bố
  useEffect(() => {
    if (snapshot.phase === 'reveal_countdown' && !finishedBellPlayedRef.current) {
      finishedBellPlayedRef.current = true;
      playBell(false);
    }
  }, [snapshot.phase]);

  // Tự động lưu kết quả lượt Thi đấu Online vào tab Lịch sử (idempotent theo vòng thi)
  useEffect(() => {
    if (snapshot.phase !== 'results' || snapshot.you.slot <= 0 || personalReview.length === 0) {
      return;
    }
    let active = true;
    listExamSessions()
      .catch(() => [])
      .then(async (prevSessions) => {
        const res = await saveOnlineSessionToHistory(snapshot, serverUrl);
        if (!active) return;
        if (res.saved) {
          const nextSessions = await listExamSessions().catch(() => prevSessions);
          if (active) {
            setNewlyUnlockedBadges(findNewlyUnlockedBadges(prevSessions, nextSessions));
            setHistorySaved(true);
          }
        } else if (res.alreadyExists) {
          setHistorySaved(true);
        }
      })
      .catch(() => {
        // Không làm gián đoạn bảng điểm nếu trình duyệt chặn IndexedDB
      });
    return () => {
      active = false;
    };
  }, [snapshot, serverUrl, personalReview.length]);

  // Bảo vệ khỏi lỡ tay bấm Back / F5 trong lúc đếm ngược 30s mở bảng điểm
  useEffect(() => {
    if (snapshot.phase !== 'reveal_countdown') return;
    window.history.pushState({ chayTramOnlineRevealLock: true }, '', window.location.href);
    const onPopState = () => {
      window.history.pushState({ chayTramOnlineRevealLock: true }, '', window.location.href);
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
  }, [snapshot.phase]);

  const handleCopyScoreboard = async () => {
    const modeLabel = snapshot.settings.mode === 'mcq' ? 'Trắc nghiệm' : 'Gõ tay';
    const header = `🏆 BẢNG ĐIỂM CHẠY TRẠM ONLINE • Phòng ${snapshot.roomCode} (${snapshot.effectiveStationCount} trạm • ${modeLabel})`;
    const lines = displayedResults.map((row) => {
      const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : row.rank === 3 ? '🥉' : `#${row.rank}`;
      const offlineNote = row.connected === false ? ' [Mất kết nối]' : '';
      return `${medal} P${row.slot} - ${row.name}: ${row.correctCount}/${row.totalQuestions} (${row.score10}/10)${offlineNote}`;
    });
    const footer = classStats
      ? `\n📊 Trung bình lớp: ${classStats.avg}/10 • Cao nhất: ${classStats.max}/10`
      : '';
    try {
      await navigator.clipboard.writeText(`${header}\n${lines.join('\n')}${footer}`);
      setCopiedBoard(true);
      window.setTimeout(() => setCopiedBoard(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportPng = async () => {
    if (exportingPng) return;
    setExportingPng(true);
    try {
      await exportScoreboardToPng(snapshot);
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportCsv = async () => {
    if (exportingCsv || results.length === 0) return;
    setExportingCsv(true);
    try {
      let csvText = '';
      if (sessionToken) {
        csvText = await downloadRoomResultsCsv(serverUrl, snapshot.roomCode, sessionToken);
      } else {
        const header = 'Hạng,Vị trí,Họ tên,Đúng,Tổng câu,Điểm (/10),Đã trả lời';
        const rows = displayedResults.map(
          (r) =>
            `${r.rank},P${r.slot},"${r.name.replace(/"/g, '""')}",${r.correctCount},${r.totalQuestions},${r.score10},${r.answeredCount}`,
        );
        csvText = `\uFEFF${[header, ...rows].join('\r\n')}`;
      }
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KianaOSCE_KetQua_${snapshot.roomCode}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // ignore download error
    } finally {
      setExportingCsv(false);
    }
  };

  const handleSyncWrongOffline = async () => {
    const wrongItems = personalReview.filter((x) => !x.isCorrect);
    if (wrongItems.length === 0 || syncingWrong) return;
    setSyncingWrong(true);
    try {
      const res = await syncOnlineWrongItemsToOffline(
        snapshot.roomCode,
        serverUrl,
        wrongItems,
      );
      setSyncedMessage(
        `Đã lưu ${res.totalSynced} trạm sai vào mục "Ôn lại trạm sai" trên máy bạn!`,
      );
    } catch {
      setSyncedMessage('Không thể lưu vào IndexedDB trên trình duyệt này.');
    } finally {
      setSyncingWrong(false);
    }
  };

  // 1. Pha đếm ngược 30 giây trước khi công bố điểm (Host có thể bấm Skip)
  if (snapshot.phase === 'reveal_countdown') {
    const sec = Math.max(0, Math.ceil(remainingMs / 1000));
    const participantTotal = snapshot.players.filter((p) => p.slot > 0).length;
    return (
      <div className="flex min-h-[82vh] items-center justify-center p-4">
        <div
          data-testid="online-reveal-countdown"
          className="paper-sheet-lg w-full max-w-lg rounded-[32px] p-7 text-center sm:p-9"
        >
          <div className="flex justify-center">
            <ClawdMascot variant="podium" className="h-24 w-24" />
          </div>
          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary-container)] px-3.5 py-1 text-xs font-extrabold text-[var(--md-sys-color-on-primary-container)]">
            HOÀN THÀNH TOÀN BỘ LƯỢT THI
          </span>
          <h2 className="mt-3 text-2xl font-black text-[var(--md-sys-color-on-surface)]">
            Sắp công bố bảng điểm!
          </h2>
          <p className="mt-1.5 text-sm text-[var(--md-sys-color-on-surface-variant)]">
            Tất cả thí sinh đã hoàn thành {snapshot.effectiveStationCount} trạm. Bảng điểm cả lớp
            (xếp theo danh sách P1 → P{participantTotal}) sẽ mở sau:
          </p>

          <div
            data-testid="reveal-countdown-seconds"
            className="mx-auto mt-5 flex h-28 w-28 items-center justify-center rounded-full bg-[var(--md-sys-color-primary)] text-5xl font-black tabular-nums text-[var(--md-sys-color-on-primary)] shadow-lg"
          >
            {sec}s
          </div>

          <div className="mt-6 flex flex-col items-center gap-2">
            {isHost ? (
              <MdButton
                variant="filled"
                onClick={onSkipReveal}
                data-testid="skip-reveal-btn"
                className="w-full sm:w-auto"
              >
                <FastForward className="mr-1.5 inline h-4 w-4" />
                Bỏ qua đếm ngược — Công bố ngay
              </MdButton>
            ) : (
              <p className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                Chủ phòng{' '}
                {hostPlayer ? (
                  <strong className="text-[var(--md-sys-color-on-surface)]">
                    {hostPlayer.name}
                    {hostPlayer.slot > 0 ? ` (P${hostPlayer.slot})` : ' (Giám thị)'}
                  </strong>
                ) : null}{' '}
                có thể bấm bỏ qua đếm ngược để mở điểm sớm hơn.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2. Pha công bố điểm chính thức (results)
  const myResult = results.find((r) => r.playerId === snapshot.you.playerId);
  const wrongCount = personalReview.filter((x) => !x.isCorrect).length;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-3 py-5 sm:px-4">
      <NewlyUnlockedBadgesBanner badges={newlyUnlockedBadges} />

      {/* Header tổng kết */}
      <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <ClawdMascot
              variant={myResult && myResult.score10 >= 8 ? 'podium' : 'thumbsUp'}
              className="h-20 w-20 shrink-0"
            />
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-secondary-container)] px-3 py-0.5 text-xs font-extrabold text-[var(--md-sys-color-on-secondary-container)]">
                  <Trophy className="h-3.5 w-3.5" />
                  KẾT QUẢ PHÒNG THI {snapshot.roomCode}
                </span>
                {historySaved && (
                  <span
                    data-testid="online-history-saved-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Đã lưu vào Lịch sử
                  </span>
                )}
              </div>
              <h2 className="mt-1 text-xl font-black text-[var(--md-sys-color-on-surface)] sm:text-2xl">
                Bảng Điểm Công Bố ({results.length} thí sinh)
              </h2>
              {myResult && (
                <p className="mt-1 text-sm font-bold text-[var(--md-sys-color-primary)]">
                  Kết quả của bạn (P{myResult.slot}): {myResult.correctCount}/
                  {myResult.totalQuestions} câu đúng ({myResult.score10} điểm • Hạng #{myResult.rank}
                  )
                </p>
              )}
              {classStats && (
                <p className="mt-0.5 text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                  Trung bình lớp: <strong>{classStats.avg}/10</strong> • Cao nhất:{' '}
                  <strong>{classStats.max}/10</strong> • Đã tự lưu vào tab Lịch sử
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {personalReview.length > 0 && (
              <MdButton
                variant="tonal"
                onClick={() =>
                  reviewSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              >
                <ArrowDown className="mr-1.5 inline h-4 w-4" />
                Xem bài của tôi
              </MdButton>
            )}
            <MdButton
              variant="outlined"
              onClick={handleCopyScoreboard}
              data-testid="copy-scoreboard-btn"
            >
              {copiedBoard ? (
                <Check className="mr-1.5 inline h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="mr-1.5 inline h-4 w-4" />
              )}
              {copiedBoard ? 'Đã copy bảng điểm' : 'Copy gửi Zalo'}
            </MdButton>
            <MdButton
              variant="outlined"
              disabled={exportingPng || results.length === 0}
              onClick={handleExportPng}
              data-testid="export-scoreboard-png-btn"
            >
              <ImageDown className="mr-1.5 inline h-4 w-4" />
              {exportingPng ? 'Đang xuất...' : 'Lưu ảnh PNG'}
            </MdButton>
            <MdButton
              variant="outlined"
              disabled={exportingCsv || results.length === 0}
              onClick={handleExportCsv}
              data-testid="export-scoreboard-csv-btn"
            >
              <FileSpreadsheet className="mr-1.5 inline h-4 w-4" />
              {exportingCsv ? 'Đang xuất...' : 'Xuất CSV (Excel)'}
            </MdButton>
            {isHost && (
              <MdButton
                variant="filled"
                onClick={onResetLobby}
                data-testid="reset-lobby-btn"
              >
                <RotateCcw className="mr-1.5 inline h-4 w-4" />
                Thi lượt mới
              </MdButton>
            )}
            <MdButton variant="outlined" onClick={onLeaveRoom}>
              <LogOut className="mr-1.5 inline h-4 w-4" />
              Rời phòng
            </MdButton>
          </div>
        </div>
      </section>

      {/* Bục vinh danh Top 3 (Podium) kèm chân dung Clawd */}
      {podiumTop3.first && (
        <section
          data-testid="online-podium"
          className="paper-sheet-lg rounded-[28px] p-5 sm:p-6"
        >
          <div className="mb-4 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider text-amber-800">
            <Crown className="h-4 w-4 fill-amber-400 text-amber-600" />
            Bục Vinh Danh Top {podiumTop3.third ? 3 : podiumTop3.second ? 2 : 1}
          </div>

          <div className="mx-auto grid max-w-2xl grid-cols-3 items-end gap-2 sm:gap-4">
            {/* Hạng 2 */}
            <div className="flex flex-col items-center">
              {podiumTop3.second ? (
                <>
                  <ClawdSlotAvatar
                    roomCode={snapshot.roomCode}
                    slot={podiumTop3.second.slot}
                    name={podiumTop3.second.name}
                    size="lg"
                  />
                  <div className="mt-2 w-full rounded-t-2xl border-2 border-slate-300 bg-slate-100 px-2 py-3 text-center sm:py-4">
                    <div className="text-[11px] font-black text-slate-600">🥈 HẠNG #{podiumTop3.second.rank}</div>
                    <div className="mt-0.5 truncate text-xs font-extrabold text-slate-900 sm:text-sm">
                      {podiumTop3.second.name}
                    </div>
                    <div className="mt-1 text-base font-black text-slate-800 tabular-nums sm:text-lg">
                      {podiumTop3.second.score10}/10
                    </div>
                    <div className="text-[10px] font-semibold text-slate-600">
                      {podiumTop3.second.correctCount}/{podiumTop3.second.totalQuestions} đúng
                    </div>
                  </div>
                </>
              ) : (
                <div />
              )}
            </div>

            {/* Hạng 1 */}
            <div className="flex flex-col items-center">
              <Crown className="mb-1 h-6 w-6 fill-amber-400 text-amber-600" />
              <ClawdSlotAvatar
                roomCode={snapshot.roomCode}
                slot={podiumTop3.first.slot}
                name={podiumTop3.first.name}
                size="lg"
              />
              <div className="mt-2 w-full rounded-t-2xl border-2 border-amber-400 bg-gradient-to-b from-amber-100 to-amber-200/80 px-2 py-4 text-center shadow-sm sm:py-6">
                <div className="text-xs font-black text-amber-900">🥇 VÔ ĐỊCH #{podiumTop3.first.rank}</div>
                <div className="mt-0.5 truncate text-xs font-black text-slate-950 sm:text-base">
                  {podiumTop3.first.name}
                </div>
                <div className="mt-1 text-xl font-black text-amber-950 tabular-nums sm:text-2xl">
                  {podiumTop3.first.score10}/10
                </div>
                <div className="text-[11px] font-bold text-amber-900">
                  {podiumTop3.first.correctCount}/{podiumTop3.first.totalQuestions} đúng
                </div>
              </div>
            </div>

            {/* Hạng 3 */}
            <div className="flex flex-col items-center">
              {podiumTop3.third ? (
                <>
                  <ClawdSlotAvatar
                    roomCode={snapshot.roomCode}
                    slot={podiumTop3.third.slot}
                    name={podiumTop3.third.name}
                    size="lg"
                  />
                  <div className="mt-2 w-full rounded-t-2xl border-2 border-orange-300 bg-orange-100 px-2 py-2.5 text-center sm:py-3.5">
                    <div className="text-[11px] font-black text-orange-800">🥉 HẠNG #{podiumTop3.third.rank}</div>
                    <div className="mt-0.5 truncate text-xs font-extrabold text-slate-900 sm:text-sm">
                      {podiumTop3.third.name}
                    </div>
                    <div className="mt-1 text-base font-black text-orange-900 tabular-nums sm:text-lg">
                      {podiumTop3.third.score10}/10
                    </div>
                    <div className="text-[10px] font-semibold text-orange-800">
                      {podiumTop3.third.correctCount}/{podiumTop3.third.totalQuestions} đúng
                    </div>
                  </div>
                </>
              ) : (
                <div />
              )}
            </div>
          </div>
        </section>
      )}

      {/* Thống kê tỷ lệ đúng theo từng trạm */}
      {stationStats.length > 0 && (
        <section
          data-testid="online-station-stats"
          className="paper-sheet-lg rounded-[28px] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
            <h3 className="inline-flex items-center gap-1.5 text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
              <BarChart3 className="h-5 w-5 text-[var(--md-sys-color-primary)]" />
              Tỷ lệ làm đúng theo từng trạm
            </h3>
            <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
              Giúp cả lớp nhận diện ngay trạm nào dễ mất điểm nhất
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {stationStats.map((st) => {
              const tone =
                st.accuracyPercent >= 75
                  ? 'bg-emerald-500'
                  : st.accuracyPercent >= 45
                    ? 'bg-amber-500'
                    : 'bg-rose-500';
              return (
                <div
                  key={st.stationNumber}
                  className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[var(--md-sys-color-on-surface)] truncate">
                      Trạm {st.stationNumber}: {st.stationTitle}
                    </span>
                    <span className="shrink-0 font-black tabular-nums text-[var(--md-sys-color-primary)]">
                      {st.correctCount}/{st.totalAttempted} ({st.accuracyPercent}%)
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--md-sys-color-surface-container)]">
                    <div
                      className={`h-full rounded-full ${tone}`}
                      style={{ width: `${st.accuracyPercent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Top "Câu tử thần" cả phòng */}
      {hardestItems.length > 0 && (
        <section
          data-testid="online-hardest-items"
          className="paper-sheet-lg rounded-[28px] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
            <h3 className="inline-flex items-center gap-1.5 text-base font-extrabold text-rose-800">
              <Flame className="h-5 w-5 text-rose-600" />
              Top {hardestItems.length} &ldquo;Câu tử thần&rdquo; cả phòng
            </h3>
            <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
              Các chi tiết nhiều bạn trả lời sai hoặc bỏ trống nhất
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {hardestItems.map((h) => (
              <div
                key={`${h.stationNumber}-${h.detailNumber}`}
                className="flex flex-col justify-between rounded-2xl border border-rose-200 bg-rose-50/55 p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-[var(--md-sys-color-primary)]">
                      Trạm {h.stationNumber} • Số ({h.detailNumber})
                    </span>
                    <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white tabular-nums">
                      {h.wrongCount}/{h.totalAttempted} sai ({h.wrongRatePercent}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-rose-200">
                    <div
                      className="h-full rounded-full bg-rose-600"
                      style={{ width: `${h.wrongRatePercent}%` }}
                    />
                  </div>
                  <div className="mt-2.5">
                    <StationImageView
                      imageId={null}
                      directSrc={resolveOnlineImageUrl(h.imagePath, serverUrl)}
                      annotations={[]}
                      revealMasks
                      maxHeightClass="max-h-36"
                      alt={`${h.stationTitle} — Chi tiết (${h.detailNumber})`}
                      enableZoom
                    />
                  </div>
                  <p className="mt-2 text-xs font-semibold text-slate-600">{h.stationTitle}</p>
                  <p className="mt-0.5 text-sm font-black text-slate-900">{h.correctAnswer}</p>
                </div>

                {h.topWrongAnswers.length > 0 && (
                  <div className="mt-2 rounded-xl bg-white/80 px-2.5 py-1.5 text-[11px] text-rose-900">
                    <span className="font-bold">Hay nhầm sang: </span>
                    {h.topWrongAnswers.map((w) => `"${w.answer}" (${w.count})`).join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Bảng điểm theo thứ tự P1 -> PN (mặc định) hoặc Xếp hạng */}
      <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
          <h3 className="text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
            Danh sách điểm {sortBy === 'slot' ? '(Theo thứ tự P1 → PN)' : '(Theo thứ hạng)'}
          </h3>
          <div className="inline-flex rounded-full bg-[var(--md-sys-color-surface-container)] p-1 border border-[var(--md-sys-color-outline-variant)]">
            <button
              type="button"
              onClick={() => setSortBy('slot')}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
                sortBy === 'slot'
                  ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              Thứ tự P1→PN
            </button>
            <button
              type="button"
              onClick={() => setSortBy('rank')}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
                sortBy === 'rank'
                  ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              Xếp hạng
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-2.5" data-testid="online-results-list">
          {displayedResults.map((row) => {
            const isMe = row.playerId === snapshot.you.playerId;
            return (
              <div
                key={row.playerId}
                data-testid={`result-row-p${row.slot}`}
                className={`flex flex-col gap-2 rounded-2xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                  isMe
                    ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/40'
                    : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-9 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-black text-white">
                    P{row.slot}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-extrabold text-[var(--md-sys-color-on-surface)]">
                        {row.name}
                      </span>
                      {isMe && (
                        <span className="rounded-full bg-[var(--md-sys-color-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--md-sys-color-on-primary)]">
                          Bạn
                        </span>
                      )}
                      {row.connected === false && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                          <WifiOff className="h-2.5 w-2.5" />
                          Mất kết nối
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          row.rank === 1
                            ? 'bg-amber-200 text-amber-950'
                            : row.rank === 2
                              ? 'bg-slate-200 text-slate-800'
                              : row.rank === 3
                                ? 'bg-orange-200 text-orange-950'
                                : 'bg-white border border-slate-200 text-slate-600'
                        }`}
                      >
                        Hạng #{row.rank}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                      Số hiệu chi tiết đã bốc:{' '}
                      <span className="font-bold tabular-nums">
                        {row.detailSequence.join(' - ')}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="text-right">
                    <div className="text-lg font-black tabular-nums text-[var(--md-sys-color-primary)]">
                      {row.correctCount}/{row.totalQuestions}
                    </div>
                    <div className="text-[11px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
                      {row.score10} / 10 điểm
                      {row.answeredCount < row.totalQuestions && (
                        <span className="ml-1 text-amber-800">
                          (bỏ trống {row.totalQuestions - row.answeredCount})
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Xem lại đáp án cá nhân từng trạm */}
      {personalReview.length > 0 && (
        <section ref={reviewSectionRef} className="paper-sheet-lg rounded-[28px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
            <h3 className="text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
              Chi tiết bài làm của bạn ({personalReview.length} trạm)
            </h3>
            {wrongCount > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={syncingWrong}
                  onClick={handleSyncWrongOffline}
                  data-testid="sync-wrong-offline-btn"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] px-3 py-1 text-xs font-bold text-[var(--md-sys-color-on-primary-container)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  {syncingWrong
                    ? 'Đang lưu...'
                    : `Lưu ${wrongCount} câu sai vào Ôn lại Offline`}
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyWrong((v) => !v)}
                  data-testid="filter-wrong-only-btn"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition cursor-pointer ${
                    onlyWrong
                      ? 'border-rose-500 bg-rose-600 text-white'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  {onlyWrong ? `Đang lọc câu sai (${wrongCount})` : `Chỉ xem câu sai (${wrongCount})`}
                </button>
              </div>
            )}
          </div>

          {syncedMessage && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
              <span>{syncedMessage}</span>
              {onGoToOfflineExam && (
                <button
                  type="button"
                  onClick={onGoToOfflineExam}
                  className="rounded-full bg-emerald-700 px-3 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  Sang Chạy trạm để ôn ngay
                </button>
              )}
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredReview.map((item) => {
              const isBlank = !item.yourAnswer || !item.yourAnswer.trim();
              return (
                <div
                  key={item.stationNumber}
                  className={`rounded-2xl border p-4 ${
                    item.isCorrect
                      ? 'border-emerald-200 bg-emerald-50/45'
                      : isBlank
                        ? 'border-amber-200 bg-amber-50/45'
                        : 'border-rose-200 bg-rose-50/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[var(--md-sys-color-primary)]">
                      Trạm {item.stationNumber} • Chi tiết số ({item.detailNumber})
                    </span>
                    {item.isCorrect ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Đúng
                      </span>
                    ) : isBlank ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                        Bỏ trống
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                        <XCircle className="h-3.5 w-3.5" />
                        Sai
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-xs font-semibold text-slate-600">{item.stationTitle}</p>

                  <div className="mt-2.5">
                    <StationImageView
                      imageId={null}
                      directSrc={resolveOnlineImageUrl(item.imagePath, serverUrl)}
                      annotations={[]}
                      revealMasks
                      maxHeightClass="max-h-48"
                      alt={`${item.stationTitle} — Chi tiết (${item.detailNumber})`}
                      enableZoom
                    />
                  </div>

                  <div className="mt-3 space-y-1 text-xs">
                    <div>
                      <span className="font-semibold text-slate-600">Bạn trả lời: </span>
                      <span
                        className={`font-extrabold ${
                          item.isCorrect
                            ? 'text-emerald-800'
                            : isBlank
                              ? 'text-amber-800'
                              : 'text-rose-700'
                        }`}
                      >
                        {item.yourAnswer?.trim() || '(Bỏ trống)'}
                      </span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-600">Đáp án chuẩn: </span>
                      <span className="font-extrabold text-slate-900">{item.correctAnswer}</span>
                    </div>
                    {item.acceptedAnswers && item.acceptedAnswers.length > 0 && (
                      <div className="text-[11px] text-slate-600">
                        <span className="font-semibold">Cách viết chấp nhận: </span>
                        <span>{item.acceptedAnswers.join(' • ')}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
