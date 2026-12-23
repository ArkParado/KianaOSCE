import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  KeyRound,
  PlusCircle,
  Server,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { normalizeRoomCode } from '../shared/onlineProtocol';
import { getDefaultWorkerHttpUrl, getSavedDisplayName } from './onlineConfig';
import type { OnlineConnectionStatus } from './useOnlineRoom';
import { unlockAudio } from '../utils/bell';
import { ClawdMascot } from '../components/ClawdMascot';
import { MdButton } from '../components/md3';

interface OnlineHubPageProps {
  initialRoomCode?: string;
  serverUrl: string;
  onChangeServerUrl: (url: string) => void;
  status: OnlineConnectionStatus;
  error: string | null;
  onClearError: () => void;
  onCreateRoom: (hostName: string, overrideUrl?: string) => Promise<boolean>;
  onJoinRoom: (code: string, displayName: string, overrideUrl?: string) => Promise<boolean>;
}

export const OnlineHubPage: React.FC<OnlineHubPageProps> = ({
  initialRoomCode = '',
  serverUrl,
  onChangeServerUrl,
  status,
  error,
  onClearError,
  onCreateRoom,
  onJoinRoom,
}) => {
  const [hostName, setHostName] = useState<string>(() => getSavedDisplayName());
  const [joinName, setJoinName] = useState<string>(() => getSavedDisplayName());
  const [inviteCode, setInviteCode] = useState<string>(() => normalizeRoomCode(initialRoomCode));
  const [showServerConfig, setShowServerConfig] = useState<boolean>(() => !serverUrl);
  const [serverInput, setServerInput] = useState<string>(serverUrl);
  const [healthState, setHealthState] = useState<'idle' | 'checking' | 'ok' | 'fail'>('idle');

  useEffect(() => {
    if (initialRoomCode) {
      setInviteCode(normalizeRoomCode(initialRoomCode));
    }
  }, [initialRoomCode]);

  useEffect(() => {
    setServerInput(serverUrl);
  }, [serverUrl]);

  const checkServerHealth = async (urlToTest: string) => {
    const trimmed = urlToTest.trim().replace(/\/+$/, '');
    if (!trimmed) {
      setHealthState('fail');
      return;
    }
    setHealthState('checking');
    try {
      const res = await fetch(`${trimmed}/health`);
      if (res.ok) {
        setHealthState('ok');
      } else {
        setHealthState('fail');
      }
    } catch {
      setHealthState('fail');
    }
  };

  useEffect(() => {
    if (serverUrl) {
      checkServerHealth(serverUrl);
    }
  }, [serverUrl]);

  const isBusy = status === 'connecting';

  const handleSaveServer = () => {
    const cleaned = serverInput.trim().replace(/\/+$/, '');
    onChangeServerUrl(cleaned);
    onClearError();
    if (cleaned) {
      checkServerHealth(cleaned);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio().catch(() => {});
    const effectiveUrl = serverInput.trim().replace(/\/+$/, '') || serverUrl;
    if (effectiveUrl !== serverUrl) {
      onChangeServerUrl(effectiveUrl);
    }
    await onCreateRoom(hostName.trim() || 'Chủ phòng', effectiveUrl);
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio().catch(() => {});
    const effectiveUrl = serverInput.trim().replace(/\/+$/, '') || serverUrl;
    if (effectiveUrl !== serverUrl) {
      onChangeServerUrl(effectiveUrl);
    }
    await onJoinRoom(inviteCode, joinName, effectiveUrl);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Header giới thiệu mô hình phòng thi dây chuyền 20 người */}
      <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-[var(--md-sys-color-primary-container)]">
              <ClawdMascot
                variant="sprint"
                className="h-14 w-14"
                alt="Clawd thi đấu chạy trạm"
              />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-secondary-container)] px-3 py-0.5 text-xs font-bold text-[var(--md-sys-color-on-secondary-container)]">
                <Globe className="h-3.5 w-3.5" />
                Thi đấu Online • Tối đa 20 thí sinh
              </div>
              <h2 className="mt-1.5 text-xl font-extrabold text-[var(--md-sys-color-on-surface)] sm:text-2xl">
                Phòng Thi Chạy Trạm Dây Chuyền
              </h2>
              <p
                className={`mt-1 text-sm text-[var(--md-sys-color-on-surface-variant)] ${
                  initialRoomCode ? 'hidden sm:block' : ''
                }`}
              >
                Giả lập đúng phòng thi OSCE thực tế: 10 trạm ẩn tới khi P1 lật mở, mỗi thí sinh
                nhận số hiệu chi tiết ngẫu nhiên khác nhau, hết trạm 10 vào hàng chờ cho tới khi
                người cuối cùng về đích rồi đếm ngược 30s công bố điểm.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowServerConfig((v) => !v)}
            data-testid="toggle-server-config-btn"
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3.5 py-2 text-xs font-bold text-[var(--md-sys-color-on-surface)] transition hover:bg-[var(--md-sys-color-surface-container)] cursor-pointer sm:self-center"
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                healthState === 'ok'
                  ? 'bg-emerald-500'
                  : healthState === 'checking'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-rose-500'
              }`}
            />
            <Server className="h-3.5 w-3.5" />
            <span>
              {healthState === 'ok'
                ? 'Máy chủ sẵn sàng'
                : healthState === 'checking'
                  ? 'Đang kiểm tra...'
                  : 'Cấu hình máy chủ'}
            </span>
          </button>
        </div>

        {/* Panel cấu hình Cloudflare Worker URL */}
        {showServerConfig && (
          <div className="mt-4 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="online-worker-url"
                className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
              >
                <Wifi className="h-3.5 w-3.5" />
                Địa chỉ máy chủ phòng (Cloudflare Worker)
              </label>
              {healthState === 'ok' && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Đã kết nối thành công
                </span>
              )}
            </div>

            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                id="online-worker-url"
                type="url"
                value={serverInput}
                onChange={(e) => setServerInput(e.target.value)}
                placeholder="https://kiana-osce-room-worker.<ten>.workers.dev hoặc http://localhost:8787"
                className="flex-1 rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-3.5 py-2.5 text-base font-medium text-slate-900 focus:border-[var(--md-sys-color-primary)] focus:outline-none"
              />
              <div className="flex gap-2">
                <MdButton variant="tonal" onClick={handleSaveServer}>
                  Lưu & Kiểm tra
                </MdButton>
                {getDefaultWorkerHttpUrl() && (
                  <MdButton
                    variant="outlined"
                    onClick={() => {
                      const def = getDefaultWorkerHttpUrl();
                      setServerInput(def);
                      onChangeServerUrl(def);
                      checkServerHealth(def);
                    }}
                  >
                    Mặc định
                  </MdButton>
                )}
              </div>
            </div>
            <p className="mt-2 text-xs text-[var(--md-sys-color-on-surface-variant)]">
              Chạy thử trên máy: mở thư mục <code>worker/</code> và chạy <code>npm run dev</code>{' '}
              (mặc định <code>http://localhost:8787</code>). Khi thi đấu online qua mạng khác nhau,
              deploy Worker miễn phí lên Cloudflare và dán URL <code>workers.dev</code> vào đây.
            </p>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          data-testid="online-error-banner"
          className="paper-sheet flex items-start gap-3 rounded-2xl border-rose-300 bg-[var(--md-sys-color-error-container)] px-4 py-3 text-sm font-semibold text-[var(--md-sys-color-on-error-container)]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">{error}</div>
          <button
            type="button"
            onClick={onClearError}
            aria-label="Đóng thông báo lỗi"
            className="rounded-lg p-1 opacity-75 transition hover:bg-black/10 hover:opacity-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 2 thẻ chính: Tạo phòng & Tham gia bằng mã mời */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Cột 1: Chủ phòng tạo phòng mới (đẩy xuống dưới trên mobile nếu mở từ link mời ?room=) */}
        <form
          onSubmit={handleCreateSubmit}
          className={`paper-sheet-lg flex flex-col justify-between rounded-[28px] p-5 sm:p-6 ${
            initialRoomCode ? 'order-2 md:order-1' : ''
          }`}
        >
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                <PlusCircle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[var(--md-sys-color-on-surface)]">
                  Tạo phòng thi mới
                </h3>
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  Nhận mã mời 6 ký tự • Tự chọn bộ đề & vai trò Host
                </p>
              </div>
            </div>

            <div className="mt-5">
              <label
                htmlFor="host-display-name"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
              >
                Tên hiển thị của chủ phòng
              </label>
              <input
                id="host-display-name"
                data-testid="host-name-input"
                type="text"
                maxLength={32}
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                placeholder="VD: Hoàng (Host)"
                className="w-full rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-4 py-3 text-base font-semibold text-slate-900 focus:border-[var(--md-sys-color-primary)] focus:outline-none"
              />
            </div>

            <ul className="mt-4 space-y-1.5 text-xs text-[var(--md-sys-color-on-surface-variant)]">
              <li className="flex items-center gap-2">
                <Users className="h-3.5 w-3.5 text-[var(--md-sys-color-primary)]" />
                Mặc định Host cùng thi ở vị trí P1 (có thể đổi sang Giám thị trong phòng chờ).
              </li>
              <li className="flex items-center gap-2">
                <KeyRound className="h-3.5 w-3.5 text-[var(--md-sys-color-primary)]" />
                Không cần chung Wi-Fi/LAN — gửi mã 6 ký tự hoặc link mời là vào ngay.
              </li>
            </ul>
          </div>

          <div className="mt-6">
            <MdButton
              type="submit"
              variant="filled"
              disabled={isBusy}
              data-testid="create-room-btn"
              className="w-full"
            >
              {isBusy ? 'Đang khởi tạo phòng...' : 'Tạo phòng thi đấu'}
            </MdButton>
          </div>
        </form>

        {/* Cột 2: Thí sinh vào phòng bằng Invite Code */}
        <form
          onSubmit={handleJoinSubmit}
          className={`paper-sheet-lg flex flex-col justify-between rounded-[28px] p-5 sm:p-6 ${
            initialRoomCode ? 'order-1 md:order-2' : ''
          }`}
        >
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[var(--md-sys-color-on-surface)]">
                  Vào phòng bằng mã mời
                </h3>
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  Nhập mã 6 ký tự do chủ phòng chia sẻ
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-3.5">
              <div>
                <label
                  htmlFor="join-room-code"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Mã mời phòng (6 ký tự)
                </label>
                <input
                  id="join-room-code"
                  data-testid="join-code-input"
                  type="text"
                  maxLength={6}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(normalizeRoomCode(e.target.value))}
                  placeholder="VD: K7M4P9"
                  className="w-full rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-4 py-3 text-center text-lg font-black tracking-[0.35em] text-slate-900 uppercase focus:border-[var(--md-sys-color-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="join-display-name"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Tên thí sinh của bạn
                </label>
                <input
                  id="join-display-name"
                  data-testid="join-name-input"
                  type="text"
                  maxLength={32}
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  placeholder="VD: Minh Anh"
                  className="w-full rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-4 py-3 text-base font-semibold text-slate-900 focus:border-[var(--md-sys-color-primary)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2">
            {(inviteCode.length < 6 || !joinName.trim()) && (
              <p className="text-center text-xs text-[var(--md-sys-color-on-surface-variant)]">
                {inviteCode.length < 6
                  ? `Cần nhập đủ 6 ký tự mã mời (hiện ${inviteCode.length}/6).`
                  : 'Nhập tên hiển thị của bạn để mở nút vào phòng.'}
              </p>
            )}
            <MdButton
              type="submit"
              variant="tonal"
              disabled={isBusy || inviteCode.length < 6 || !joinName.trim()}
              data-testid="join-room-btn"
              className="w-full"
            >
              {isBusy ? 'Đang vào phòng...' : 'Vào phòng chờ'}
            </MdButton>
          </div>
        </form>
      </div>
    </div>
  );
};
