import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Eye,
  Filter,
  Link2,
  LogOut,
  Play,
  QrCode,
  Shuffle,
  Upload,
  UserMinus,
  Users,
  XCircle,
} from 'lucide-react';
import { getOnlineDeckSummaries, type OnlineDeckId } from '../shared/defaultCatalog';
import {
  STRUCTURE_FILTER_OPTIONS,
  type StructureFilterTag,
} from '../shared/grading';
import {
  MAX_ONLINE_PLAYERS,
  type OnlineRoomSnapshot,
  type RoomSettings,
} from '../shared/onlineProtocol';
import { listAllStations, listStationSets } from '../db/repository';
import { isStationReady, type StationSet } from '../types';
import { buildInviteShareLink, resolveOnlineImageUrl } from './onlineConfig';
import { ClawdSlotAvatar } from './ClawdSlotAvatar';
import { RoomQrCode } from './RoomQrCode';
import type { OnlineRoundArchive } from './useOnlineRoom';
import { unlockAudio } from '../utils/bell';
import { ClawdMascot } from '../components/ClawdMascot';
import { StationImageView } from '../components/StationImageView';
import { MdButton } from '../components/md3';

interface OnlineLobbyPageProps {
  snapshot: OnlineRoomSnapshot;
  serverUrl: string;
  lastRoundArchive: OnlineRoundArchive | null;
  error: string | null;
  onUpdateSettings: (patch: Partial<RoomSettings>) => void;
  onReorderPlayer: (playerId: string, direction: 'up' | 'down') => void;
  onShufflePlayers: () => void;
  onKickPlayer: (playerId: string) => void;
  onUploadCustomDeck: (setId: string) => Promise<{ ok: boolean; message: string }>;
  onStartExam: () => void;
  onLeaveRoom: () => void;
}

export const OnlineLobbyPage: React.FC<OnlineLobbyPageProps> = ({
  snapshot,
  serverUrl,
  lastRoundArchive,
  error,
  onUpdateSettings,
  onReorderPlayer,
  onShufflePlayers,
  onKickPlayer,
  onUploadCustomDeck,
  onStartExam,
  onLeaveRoom,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showQrCode, setShowQrCode] = useState(false);
  const [showLastReview, setShowLastReview] = useState(false);
  const [localSets, setLocalSets] = useState<Array<{ set: StationSet; readyCount: number }>>([]);
  const [selectedCustomSetId, setSelectedCustomSetId] = useState<string>('');
  const [uploadingCustom, setUploadingCustom] = useState<boolean>(false);
  const [customUploadMsg, setCustomUploadMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const decks = useMemo(() => getOnlineDeckSummaries(), []);
  const selectedDeck = useMemo(
    () => decks.find((d) => d.id === snapshot.settings.deckId) ?? decks[0],
    [decks, snapshot.settings.deckId],
  );

  const isHost = snapshot.you.isHost;

  useEffect(() => {
    if (!isHost) return;
    let alive = true;
    Promise.all([listStationSets(), listAllStations()])
      .then(([sList, stList]) => {
        if (!alive) return;
        const rows = sList
          .map((set) => ({
            set,
            readyCount: stList.filter((st) => st.setId === set.id && isStationReady(st)).length,
          }))
          .filter((r) => r.readyCount > 0);
        setLocalSets(rows);
        if (rows.length > 0) {
          setSelectedCustomSetId((prev) =>
            prev && rows.some((r) => r.set.id === prev) ? prev : rows[0].set.id,
          );
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isHost]);

  const participants = snapshot.players.filter((p) => p.slot > 0);
  const proctorHost = snapshot.players.find((p) => p.slot === 0);
  const maxStationsForSelection =
    snapshot.settings.deckId === 'custom' && snapshot.customDeckSummary
      ? snapshot.customDeckSummary.stationCount
      : selectedDeck.readyStationCount;
  const effectiveStations =
    snapshot.effectiveStationCount > 0
      ? snapshot.effectiveStationCount
      : Math.min(snapshot.settings.stationCount, maxStationsForSelection);
  const totalTicks = effectiveStations + Math.max(1, participants.length) - 1;
  const totalMinutes = Math.ceil((totalTicks * snapshot.settings.stationDurationSec) / 60);

  const handleUploadCustomDeck = async () => {
    if (!selectedCustomSetId || uploadingCustom) return;
    setUploadingCustom(true);
    setCustomUploadMsg(null);
    const res = await onUploadCustomDeck(selectedCustomSetId);
    setCustomUploadMsg({ ok: res.ok, text: res.message });
    setUploadingCustom(false);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(snapshot.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(buildInviteShareLink(snapshot.roomCode, serverUrl));
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleStartClick = () => {
    unlockAudio().catch(() => {});
    onStartExam();
  };

  const stationPresets = [5, 7, 10, 15].filter((n) => n <= maxStationsForSelection);
  if (!stationPresets.includes(maxStationsForSelection) && maxStationsForSelection > 0 && maxStationsForSelection < 10) {
    stationPresets.push(maxStationsForSelection);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Banner mã mời phòng */}
      <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary-container)] px-3 py-0.5 text-xs font-extrabold text-[var(--md-sys-color-on-primary-container)]">
                PHÒNG CHỜ THI ĐẤU
              </div>
              {snapshot.you.isSpectator && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-extrabold text-indigo-900">
                  <Eye className="h-3 w-3" />
                  Bạn đang là Khán giả
                </span>
              )}
              {(snapshot.spectatorCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-bold text-slate-800">
                  <Eye className="h-3 w-3" />
                  {snapshot.spectatorCount} đang xem
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span
                data-testid="lobby-room-code"
                className="rounded-2xl border-2 border-dashed border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-surface-container-low)] px-4 py-2 text-2xl font-black tracking-[0.28em] text-[var(--md-sys-color-primary)] sm:text-3xl"
              >
                {snapshot.roomCode}
              </span>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  data-testid="copy-room-code-btn"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedCode ? 'Đã sao chép mã' : 'Sao chép mã'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  data-testid="copy-invite-link-btn"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-white px-3.5 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" />
                  )}
                  {copiedLink ? 'Đã sao chép link' : 'Link mời nhanh'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrCode((v) => !v)}
                  data-testid="toggle-room-qr-btn"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    showQrCode
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {showQrCode ? 'Ẩn mã QR' : 'Mã QR'}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 self-start rounded-full border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 cursor-pointer sm:self-center"
          >
            <LogOut className="h-3.5 w-3.5" />
            Rời phòng
          </button>
        </div>

        {showQrCode && (
          <div className="mt-4 flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4 sm:flex-row sm:justify-start sm:gap-5">
            <RoomQrCode
              url={buildInviteShareLink(snapshot.roomCode, serverUrl)}
              roomCode={snapshot.roomCode}
              size={168}
            />
            <div className="space-y-1.5 text-center sm:text-left">
              <p className="text-sm font-extrabold text-[var(--md-sys-color-on-surface)]">
                Quét mã QR để vào phòng thi {snapshot.roomCode}
              </p>
              <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] max-w-sm">
                Chiếu mã QR này lên màn hình hoặc để bạn cùng lớp giơ camera điện thoại quét — tự
                động điền sẵn mã phòng, không cần gõ tay.
              </p>
              <p className="break-all rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] px-3 py-1.5 font-mono text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                {buildInviteShareLink(snapshot.roomCode, serverUrl)}
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-[var(--md-sys-color-error-container)] px-4 py-2.5 text-sm font-semibold text-[var(--md-sys-color-on-error-container)]">
            {error}
          </div>
        )}

        {/* Giữ bài chữa vòng trước khi Host bấm Thi lượt mới để thí sinh kịp xem nốt */}
        {lastRoundArchive && lastRoundArchive.personalReview.length > 0 && (
          <div className="mt-4 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3.5">
            <button
              type="button"
              onClick={() => setShowLastReview((v) => !v)}
              data-testid="toggle-last-round-review-btn"
              className="flex w-full items-center justify-between gap-2 text-left text-xs font-extrabold text-[var(--md-sys-color-primary)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-4 w-4" />
                Xem lại bài chữa vòng trước (
                {lastRoundArchive.personalReview.filter((x) => x.isCorrect).length}/
                {lastRoundArchive.personalReview.length} câu đúng)
              </span>
              {showLastReview ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>

            {showLastReview && (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {lastRoundArchive.personalReview.map((item) => {
                  const isBlank = !item.yourAnswer?.trim();
                  return (
                    <div
                      key={item.stationNumber}
                      className={`rounded-xl border p-3 text-xs ${
                        item.isCorrect
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : isBlank
                            ? 'border-amber-200 bg-amber-50/60'
                            : 'border-rose-200 bg-rose-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 font-extrabold">
                        <span className="text-[var(--md-sys-color-primary)]">
                          Trạm {item.stationNumber} • Chi tiết ({item.detailNumber})
                        </span>
                        {item.isCorrect ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                        ) : isBlank ? (
                          <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                            Bỏ trống
                          </span>
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-rose-700" />
                        )}
                      </div>
                      <div className="mt-2">
                        <StationImageView
                          imageId={null}
                          directSrc={resolveOnlineImageUrl(item.imagePath, serverUrl)}
                          annotations={[]}
                          revealMasks
                          maxHeightClass="max-h-36"
                          alt={`${item.stationTitle} — Chi tiết (${item.detailNumber})`}
                          enableZoom
                        />
                      </div>
                      <div className="mt-2 space-y-0.5">
                        <div>
                          <span className="text-slate-600">Bạn trả lời: </span>
                          <strong>{item.yourAnswer?.trim() || '(Bỏ trống)'}</strong>
                        </div>
                        <div>
                          <span className="text-slate-600">Đáp án chuẩn: </span>
                          <strong className="text-slate-900">{item.correctAnswer}</strong>
                        </div>
                        {item.acceptedAnswers.length > 0 && (
                          <div className="text-[11px] text-slate-600">
                            Cách viết chấp nhận:{' '}
                            <span className="font-semibold text-slate-800">
                              {item.acceptedAnswers.join(' • ')}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Cột trái: Danh sách thứ tự thí sinh P1 -> P20 */}
        <section className="paper-sheet-lg rounded-[28px] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[var(--md-sys-color-primary)]" />
              <h3 className="text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
                Thứ tự chạy trạm ({participants.length}/{MAX_ONLINE_PLAYERS})
              </h3>
            </div>
            {isHost && participants.length > 1 && (
              <button
                type="button"
                onClick={onShufflePlayers}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3 py-1.5 text-xs font-bold text-[var(--md-sys-color-on-surface)] transition hover:bg-[var(--md-sys-color-surface-container)] cursor-pointer"
              >
                <Shuffle className="h-3.5 w-3.5" />
                Xáo trộn thứ tự
              </button>
            )}
          </div>

          {proctorHost && (
            <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-900">
              <div className="flex min-w-0 items-center gap-2.5">
                <ClawdSlotAvatar
                  roomCode={snapshot.roomCode}
                  slot={0}
                  name={proctorHost.name}
                  size="sm"
                />
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span className="truncate">Giám thị phòng (không thi): {proctorHost.name}</span>
                  {proctorHost.playerId === snapshot.you.playerId && (
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px]">Bạn</span>
                  )}
                </div>
              </div>
              <span className="shrink-0 text-[11px] font-semibold text-amber-700">
                Quan sát & Skip
              </span>
            </div>
          )}

          {participants.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--md-sys-color-outline-variant)] py-8 text-center">
              <ClawdMascot variant="think" className="h-16 w-16" />
              <p className="mt-2 text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                Chưa có thí sinh nào trong hàng chạy trạm
              </p>
              <p className="mt-1 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                Chia sẻ mã <strong>{snapshot.roomCode}</strong> cho bạn bè hoặc bật "Host cùng thi".
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2" data-testid="lobby-player-list">
              {participants.map((p, idx) => {
                const isMe = p.playerId === snapshot.you.playerId;
                return (
                  <li
                    key={p.playerId}
                    data-testid={`lobby-player-slot-${p.slot}`}
                    className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
                      isMe
                        ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/45'
                        : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <ClawdSlotAvatar
                        roomCode={snapshot.roomCode}
                        slot={p.slot}
                        name={p.name}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[var(--md-sys-color-on-surface)]">
                            {p.name}
                          </span>
                          {p.isHost && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                              <Crown className="h-3 w-3" />
                              Host
                            </span>
                          )}
                          {isMe && (
                            <span className="rounded-full bg-[var(--md-sys-color-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--md-sys-color-on-primary)]">
                              Bạn
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              p.connected ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                          <span>
                            {p.slot === 1
                              ? 'Người mở đầu — lật mở từng trạm'
                              : `Vào Trạm 1 ở nhịp thứ ${p.slot}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isHost && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderPlayer(p.playerId, 'up')}
                          title="Đưa lên trước"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === participants.length - 1}
                          onClick={() => onReorderPlayer(p.playerId, 'down')}
                          title="Đưa xuống sau"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        {!p.isHost && (
                          <button
                            type="button"
                            onClick={() => onKickPlayer(p.playerId)}
                            title="Mời ra khỏi phòng"
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-100 cursor-pointer"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Cột phải: Cấu hình phòng thi & Nút Bắt đầu */}
        <section className="paper-sheet-lg flex flex-col justify-between rounded-[28px] p-5 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
              <h3 className="text-base font-extrabold text-[var(--md-sys-color-on-surface)]">
                Cấu hình buổi thi
              </h3>
              {!isHost && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                  Chỉ xem • Chủ phòng chỉnh
                </span>
              )}
            </div>

            {/* Bộ đề */}
            <div>
              <label
                htmlFor="online-deck-select"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
              >
                Bộ trạm giải phẫu
              </label>
              <select
                id="online-deck-select"
                disabled={!isHost}
                value={snapshot.settings.deckId}
                onChange={(e) => {
                  const nextDeck = e.target.value as OnlineDeckId;
                  const maxSt =
                    nextDeck === 'custom' && snapshot.customDeckSummary
                      ? snapshot.customDeckSummary.stationCount
                      : (decks.find((d) => d.id === nextDeck)?.readyStationCount ?? 10);
                  onUpdateSettings({
                    deckId: nextDeck,
                    stationCount: Math.min(snapshot.settings.stationCount, maxSt),
                  });
                }}
                className="w-full rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-600"
              >
                {snapshot.customDeckSummary && (
                  <option value="custom">
                    Bộ đề tự tạo: {snapshot.customDeckSummary.title} (
                    {snapshot.customDeckSummary.stationCount} hình •{' '}
                    {snapshot.customDeckSummary.totalDetailCount} chi tiết)
                  </option>
                )}
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.shortLabel} — {d.readyStationCount} hình ({d.totalDetailCount} chi tiết)
                  </option>
                ))}
              </select>

              {/* Host nạp bộ đề tự tạo từ IndexedDB lên phòng Online */}
              {isHost && localSets.length > 0 && (
                <div className="mt-2.5 rounded-2xl border border-dashed border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--md-sys-color-on-surface)]">
                    <Upload className="h-3.5 w-3.5 text-[var(--md-sys-color-primary)]" />
                    Nạp bộ đề tự tạo từ máy bạn (tối đa 20 hình)
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Chọn bộ đề từ máy để nạp lên phòng"
                      value={selectedCustomSetId}
                      onChange={(e) => setSelectedCustomSetId(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
                    >
                      {localSets.map(({ set, readyCount }) => (
                        <option key={set.id} value={set.id}>
                          {set.name} ({readyCount} trạm sẵn sàng)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={uploadingCustom || !selectedCustomSetId}
                      onClick={handleUploadCustomDeck}
                      data-testid="upload-custom-deck-btn"
                      className="shrink-0 rounded-xl bg-[var(--md-sys-color-primary)] px-3 py-1.5 text-xs font-extrabold text-[var(--md-sys-color-on-primary)] transition hover:opacity-90 disabled:opacity-50 cursor-pointer"
                    >
                      {uploadingCustom ? 'Đang nén & tải...' : 'Nạp vào phòng'}
                    </button>
                  </div>
                  {customUploadMsg && (
                    <p
                      className={`text-[11px] font-semibold ${
                        customUploadMsg.ok ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {customUploadMsg.text}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Lọc theo nhóm cấu trúc */}
            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                <Filter className="h-3.5 w-3.5" />
                Lọc nhóm cấu trúc
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STRUCTURE_FILTER_OPTIONS.map((opt) => {
                  const active = (snapshot.settings.structureFilter ?? 'all') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!isHost}
                      data-testid={`online-filter-${opt.id}`}
                      onClick={() =>
                        onUpdateSettings({ structureFilter: opt.id as StructureFilterTag })
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer disabled:cursor-default ${
                        active
                          ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              {snapshot.effectiveStationCount === 0 && (
                <p className="mt-1 text-[11px] font-bold text-rose-700">
                  Bộ đề này chưa có chi tiết nào thuộc nhóm đã lọc. Hãy chọn "Tất cả".
                </p>
              )}
            </div>

            {/* Chế độ thi */}
            <div>
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                Hình thức làm bài
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'mcq', label: 'Trắc nghiệm (4 đáp án)' },
                    { id: 'typing', label: 'Gõ tay (chấm ngữ nghĩa)' },
                  ] as const
                ).map((item) => {
                  const active = snapshot.settings.mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ mode: item.id })}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer disabled:cursor-default ${
                        active
                          ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-60'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                Chế độ Viết giấy tự chấm chỉ có ở Tự luyện Offline để đảm bảo chấm tự động công bằng
                khi xếp hạng.
              </p>
            </div>

            {/* Số trạm & thời gian */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                  Số trạm cố định
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {stationPresets.map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ stationCount: n })}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer disabled:cursor-default ${
                        effectiveStations === n
                          ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-700 disabled:opacity-60'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                  Thời gian / trạm
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[30, 45, 60, 75].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ stationDurationSec: sec })}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer disabled:cursor-default ${
                        snapshot.settings.stationDurationSec === sec
                          ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-700 disabled:opacity-60'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                {snapshot.settings.mode === 'typing' && snapshot.settings.stationDurationSec < 60 && (
                  <p className="mt-1 text-[11px] font-medium text-amber-800">
                    Mẹo: Gõ tay tiếng Việt trên điện thoại nên chọn 60s–75s.
                  </p>
                )}
              </div>
            </div>

            {/* Công tắc vai trò Host */}
            <label
              className={`flex items-start justify-between gap-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3 ${
                isHost ? 'cursor-pointer' : 'opacity-70 cursor-default'
              }`}
            >
              <div>
                <div className="text-xs font-extrabold text-[var(--md-sys-color-on-surface)]">
                  Host cùng tham gia chạy trạm
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                  Tắt công tắc này nếu bạn chỉ muốn làm <strong>Giám thị</strong> quan sát bảng{' '}
                  {effectiveStations} trạm và bấm Skip đếm ngược.
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="host-participates-toggle"
                disabled={!isHost}
                checked={snapshot.settings.hostParticipates}
                onChange={(e) => onUpdateSettings({ hostParticipates: e.target.checked })}
                className="mt-1 h-4 w-4 accent-[var(--md-sys-color-primary)]"
              />
            </label>

            {/* Công tắc tự qua lượt sớm */}
            <label
              className={`flex items-start justify-between gap-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3 ${
                isHost ? 'cursor-pointer' : 'opacity-70 cursor-default'
              }`}
            >
              <div>
                <div className="text-xs font-extrabold text-[var(--md-sys-color-on-surface)]">
                  Tự chuyển lượt khi tất cả đã chốt
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                  Mặc định tắt để giữ cứng đủ {snapshot.settings.stationDurationSec}s/trạm như thi
                  thật.
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="early-advance-toggle"
                disabled={!isHost}
                checked={snapshot.settings.earlyAdvanceWhenAllSubmitted}
                onChange={(e) =>
                  onUpdateSettings({ earlyAdvanceWhenAllSubmitted: e.target.checked })
                }
                className="mt-1 h-4 w-4 accent-[var(--md-sys-color-primary)]"
              />
            </label>

            {/* Công tắc công khai phòng lên Sảnh chung */}
            <label
              className={`flex items-start justify-between gap-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3 ${
                isHost ? 'cursor-pointer' : 'opacity-70 cursor-default'
              }`}
            >
              <div>
                <div className="text-xs font-extrabold text-[var(--md-sys-color-on-surface)]">
                  Công khai phòng lên Sảnh chung
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                  Khi bật, phòng sẽ hiện trong danh sách Sảnh Phòng Công Khai để bạn bè vào ngay
                  không cần gõ mã.
                </div>
              </div>
              <input
                type="checkbox"
                data-testid="public-room-toggle"
                disabled={!isHost}
                checked={Boolean(snapshot.settings.isPublic)}
                onChange={(e) => onUpdateSettings({ isPublic: e.target.checked })}
                className="mt-1 h-4 w-4 accent-[var(--md-sys-color-primary)]"
              />
            </label>

            {/* Tóm tắt lộ trình rotation */}
            <div className="rounded-2xl bg-[var(--md-sys-color-secondary-container)]/65 px-3.5 py-2.5 text-xs font-semibold text-[var(--md-sys-color-on-secondary-container)]">
              Lộ trình dây chuyền: <strong>{effectiveStations} trạm</strong> ×{' '}
              <strong>{participants.length} thí sinh</strong> = <strong>{totalTicks} lượt</strong>{' '}
              (ước tính ~{totalMinutes} phút + 30s đếm ngược công bố điểm).
            </div>
          </div>

          <div className="mt-5">
            {isHost ? (
              <MdButton
                variant="filled"
                disabled={participants.length === 0 || snapshot.effectiveStationCount === 0}
                onClick={handleStartClick}
                data-testid="start-online-exam-btn"
                className="w-full"
              >
                <Play className="mr-1.5 inline h-4 w-4" />
                Bắt đầu chạy trạm ({participants.length} thí sinh)
              </MdButton>
            ) : (
              <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-4 py-3 text-center text-xs font-bold text-[var(--md-sys-color-on-surface-variant)]">
                Đang chờ chủ phòng bấm Bắt đầu...
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
