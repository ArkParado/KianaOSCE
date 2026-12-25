import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Link2, RefreshCw, Upload, X } from 'lucide-react';
import { formatSyncCode, isValidSyncCode, normalizeSyncCode } from '../shared/onlineProtocol';
import { buildProgressSyncLink, getSavedWorkerHttpUrl } from '../online/onlineConfig';
import { pullProgressSync, pushProgressSync } from '../online/backendApi';
import { RoomQrCode } from '../online/RoomQrCode';
import { buildProgressSyncPayload, mergeProgressSyncPayload } from '../utils/progressSync';
import { MdButton } from './md3';

interface ProgressSyncModalProps {
  open: boolean;
  initialReceiveCode?: string;
  onClose: () => void;
  onMerged: () => void;
}

export const ProgressSyncModal: React.FC<ProgressSyncModalProps> = ({
  open,
  initialReceiveCode = '',
  onClose,
  onMerged,
}) => {
  const [tab, setTab] = useState<'send' | 'receive'>(() =>
    initialReceiveCode ? 'receive' : 'send',
  );
  const [serverUrl] = useState<string>(() => getSavedWorkerHttpUrl());

  // State tab Gửi
  const [pushing, setPushing] = useState(false);
  const [pushedCode, setPushedCode] = useState<string>('');
  const [pushedMeta, setPushedMeta] = useState<{
    sessionCount: number;
    reviewCount: number;
    expiresAt: number;
  } | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  // State tab Nhận
  const [receiveInput, setReceiveInput] = useState<string>(() =>
    formatSyncCode(initialReceiveCode),
  );
  const [pulling, setPulling] = useState(false);
  const [preview, setPreview] = useState<{
    syncCode: string;
    sessionCount: number;
    reviewCount: number;
    createdAt: number;
    expiresAt: number;
    payload: Awaited<ReturnType<typeof pullProgressSync>>['payload'];
  } | null>(null);
  const [merging, setMerging] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialReceiveCode) {
      setTab('receive');
      const norm = normalizeSyncCode(initialReceiveCode);
      setReceiveInput(formatSyncCode(norm));
      if (isValidSyncCode(norm)) {
        void handleLookup(norm);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialReceiveCode]);

  if (!open) return null;

  const handleGenerateCode = async () => {
    if (pushing) return;
    setPushing(true);
    setNotice(null);
    try {
      const payload = await buildProgressSyncPayload();
      const res = await pushProgressSync(serverUrl, payload);
      setPushedCode(res.syncCode);
      setPushedMeta({
        sessionCount: res.sessionCount,
        reviewCount: res.reviewCount,
        expiresAt: res.expiresAt,
      });
      setNotice({
        ok: true,
        text: 'Đã tạo mã đồng bộ thành công (có hiệu lực 30 ngày, không chứa ảnh nặng).',
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể tạo mã đồng bộ.',
      });
    } finally {
      setPushing(false);
    }
  };

  const handleLookup = async (codeOverride?: string) => {
    const code = normalizeSyncCode(codeOverride ?? receiveInput);
    if (!isValidSyncCode(code)) {
      setNotice({ ok: false, text: 'Vui lòng nhập đủ 8 ký tự mã đồng bộ.' });
      return;
    }
    setPulling(true);
    setNotice(null);
    setPreview(null);
    try {
      const res = await pullProgressSync(serverUrl, code);
      setPreview(res);
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Không tìm thấy mã đồng bộ này.',
      });
    } finally {
      setPulling(false);
    }
  };

  const handleMerge = async () => {
    if (!preview || merging) return;
    setMerging(true);
    setNotice(null);
    try {
      const stats = await mergeProgressSyncPayload(preview.payload);
      setNotice({
        ok: true,
        text: `Đã gộp xong: +${stats.addedSessions} lượt thi mới (${stats.skippedSessions} trùng đã bỏ qua), cập nhật ${stats.updatedReviewStations} trạng thái trạm cần ôn.`,
      });
      onMerged();
    } catch (err) {
      setNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Không thể gộp dữ liệu đồng bộ.',
      });
    } finally {
      setMerging(false);
    }
  };

  const shareLink = pushedCode ? buildProgressSyncLink(pushedCode, serverUrl) : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Đồng bộ tiến độ giữa các thiết bị"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <div
        className="paper-sheet-lg relative w-full max-w-md rounded-[28px] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-[var(--md-sys-color-on-surface)]">
              Đồng bộ tiến độ 1-Click
            </h3>
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              Chuyển lịch sử điểm, chuỗi Streak, huy hiệu & trạm cần ôn giữa Laptop và Điện thoại.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-full p-1.5 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Switch 2 tab */}
        <div className="grid grid-cols-2 gap-1.5 rounded-full bg-[var(--md-sys-color-surface-container)] p-1 border border-[var(--md-sys-color-outline-variant)]">
          <button
            type="button"
            onClick={() => {
              setTab('send');
              setNotice(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
              tab === 'send'
                ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                : 'text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Tạo mã gửi đi
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('receive');
              setNotice(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
              tab === 'receive'
                ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                : 'text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            Nhập mã nhận về
          </button>
        </div>

        {notice && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
              notice.ok
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)]'
            }`}
          >
            {notice.text}
          </div>
        )}

        {tab === 'send' ? (
          <div className="space-y-4">
            {!pushedCode ? (
              <div className="rounded-2xl border border-dashed border-[var(--md-sys-color-outline-variant)] p-5 text-center space-y-3">
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  Hệ thống sẽ đóng gói lịch sử thi (tối đa 200 lượt gần nhất) và trạng thái trạm
                  sai — <strong>không tải lên ảnh nặng</strong>.
                </p>
                <MdButton
                  variant="filled"
                  disabled={pushing}
                  onClick={handleGenerateCode}
                  data-testid="sync-generate-btn"
                  className="w-full"
                >
                  {pushing ? (
                    <>
                      <RefreshCw className="mr-1.5 inline h-4 w-4 animate-spin" />
                      Đang tạo mã đồng bộ...
                    </>
                  ) : (
                    'Tạo mã đồng bộ 30 ngày'
                  )}
                </MdButton>
              </div>
            ) : (
              <div className="space-y-3 text-center">
                <div className="rounded-2xl border-2 border-dashed border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-surface-container-low)] py-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                    Mã đồng bộ của bạn
                  </div>
                  <div
                    data-testid="sync-generated-code"
                    className="mt-1 text-2xl font-black tracking-[0.2em] text-[var(--md-sys-color-primary)]"
                  >
                    {formatSyncCode(pushedCode)}
                  </div>
                  {pushedMeta && (
                    <div className="mt-1 text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      {pushedMeta.sessionCount} lượt thi • {pushedMeta.reviewCount} trạm cần ôn •
                      Hết hạn {new Date(pushedMeta.expiresAt).toLocaleDateString('vi-VN')}
                    </div>
                  )}
                </div>

                <div className="flex justify-center">
                  <RoomQrCode
                    url={shareLink}
                    roomCode={formatSyncCode(pushedCode)}
                    size={168}
                    caption="Quét bằng camera điện thoại để đồng bộ"
                  />
                </div>

                <div className="flex gap-2">
                  <MdButton
                    variant="tonal"
                    className="flex-1"
                    onClick={async () => {
                      await navigator.clipboard.writeText(formatSyncCode(pushedCode)).catch(() => {});
                      setCopied('code');
                      window.setTimeout(() => setCopied(null), 1800);
                    }}
                  >
                    {copied === 'code' ? (
                      <Check className="mr-1 inline h-4 w-4" />
                    ) : (
                      <Copy className="mr-1 inline h-4 w-4" />
                    )}
                    {copied === 'code' ? 'Đã chép mã' : 'Chép mã'}
                  </MdButton>
                  <MdButton
                    variant="outlined"
                    className="flex-1"
                    onClick={async () => {
                      await navigator.clipboard.writeText(shareLink).catch(() => {});
                      setCopied('link');
                      window.setTimeout(() => setCopied(null), 1800);
                    }}
                  >
                    {copied === 'link' ? (
                      <Check className="mr-1 inline h-4 w-4" />
                    ) : (
                      <Link2 className="mr-1 inline h-4 w-4" />
                    )}
                    {copied === 'link' ? 'Đã chép link' : 'Chép link'}
                  </MdButton>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={receiveInput}
                onChange={(e) => setReceiveInput(formatSyncCode(e.target.value))}
                placeholder="VD: ABCD-2345"
                maxLength={9}
                data-testid="sync-receive-input"
                className="flex-1 rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-white px-3.5 py-2.5 text-center text-base font-black tracking-[0.2em] text-slate-900 uppercase focus:border-[var(--md-sys-color-primary)] focus:outline-none"
              />
              <MdButton
                variant="tonal"
                disabled={pulling}
                onClick={() => void handleLookup()}
                data-testid="sync-lookup-btn"
              >
                {pulling ? 'Đang tra...' : 'Xem trước'}
              </MdButton>
            </div>

            {preview && (
              <div className="rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4 space-y-2.5">
                <div className="text-sm font-extrabold text-[var(--md-sys-color-on-surface)]">
                  Bản sao lưu {formatSyncCode(preview.syncCode)}
                </div>
                <div className="text-xs text-[var(--md-sys-color-on-surface-variant)] space-y-0.5">
                  <div>
                    Số lượt thi: <strong>{preview.sessionCount}</strong> • Trạm cần ôn:{' '}
                    <strong>{preview.reviewCount}</strong>
                  </div>
                  <div>
                    Tạo lúc: {new Date(preview.createdAt).toLocaleString('vi-VN')}
                  </div>
                </div>
                <MdButton
                  variant="filled"
                  disabled={merging}
                  onClick={handleMerge}
                  data-testid="sync-merge-btn"
                  className="w-full"
                >
                  {merging ? 'Đang gộp dữ liệu...' : 'Gộp an toàn vào máy này'}
                </MdButton>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
