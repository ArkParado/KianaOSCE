import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  MessageSquareText,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  CLAWD_GIFS,
  getClawdGifPublicPath,
  type ClawdGifEntry,
} from '../shared/clawdGifCatalog';
import {
  WAIT_CHAT_MAX_TEXT_LENGTH,
  WAIT_CHAT_RATE_LIMIT_MS,
  type WaitChatMessage,
} from '../shared/onlineProtocol';
import { resolvePublicAssetUrl } from './onlineConfig';
import { ClawdSlotAvatar, getSlotDiscoAccent } from './ClawdSlotAvatar';

interface WaitRoomChatProps {
  roomCode: string;
  messages: WaitChatMessage[];
  error: string | null;
  mySlot: number;
  finishedCount: number;
  totalParticipants: number;
  onSend: (payload: { text?: string; gifId?: string }) => void;
}

const QUICK_REACTIONS = [
  'Cứu tôi',
  'Trạm này khoai vãi',
  'Gõ sai rồi',
  'Rớt môn chắc luôn',
] as const;

const GIF_PAGE_SIZE = 24;

type GifCategoryKey = 'all' | 'panic' | 'study' | 'food' | 'vibe';

const GIF_CATEGORIES: Array<{ key: GifCategoryKey; label: string; keywords: string[] }> = [
  { key: 'all', label: 'Tất cả', keywords: [] },
  {
    key: 'panic',
    label: 'Hoảng / Khóc',
    keywords: ['panic', 'cry', 'sob', 'sad', 'scared', 'alarm', 'fire', 'burn', 'sweat', 'stress', 'error', 'bug', 'ghost', 'shock'],
  },
  {
    key: 'study',
    label: 'Code / Học',
    keywords: ['code', 'type', 'typing', 'read', 'book', 'write', 'think', 'idea', 'laptop', 'desk', 'study', 'coffee', 'clock', 'math', 'work', 'phone'],
  },
  {
    key: 'food',
    label: 'Ăn / Ngủ',
    keywords: ['cook', 'eat', 'food', 'soup', 'cake', 'tea', 'ramen', 'pizza', 'sleep', 'nap', 'bed', 'yawn', 'zzz', 'snack', 'pancake', 'egg'],
  },
  {
    key: 'vibe',
    label: 'Vui / Nhạc',
    keywords: ['vibe', 'dance', 'music', 'guitar', 'wave', 'happy', 'cheer', 'party', 'star', 'jump', 'win', 'trophy', 'thumb', 'heart', 'cat', 'dog', 'sun'],
  },
];

function formatClock(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const WaitRoomChat: React.FC<WaitRoomChatProps> = ({
  roomCode,
  messages,
  error,
  mySlot,
  finishedCount,
  totalParticipants,
  onSend,
}) => {
  const [draft, setDraft] = useState('');
  const [attachedGifId, setAttachedGifId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [gifSendInstant, setGifSendInstant] = useState(true);
  const [gifQuery, setGifQuery] = useState('');
  const [gifCategory, setGifCategory] = useState<GifCategoryKey>('all');
  const [gifPage, setGifPage] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const listRef = useRef<HTMLDivElement | null>(null);
  const prevMsgLenRef = useRef(messages.length);
  const isNearBottomRef = useRef(true);

  const isCooldown = Date.now() < cooldownUntil;

  useEffect(() => {
    if (!isCooldown) return;
    const wait = Math.max(50, cooldownUntil - Date.now());
    const t = window.setTimeout(() => setCooldownUntil(0), wait);
    return () => window.clearTimeout(t);
  }, [cooldownUntil, isCooldown]);

  // Theo dõi số tin chưa đọc trên mobile khi drawer đang đóng
  useEffect(() => {
    const added = messages.length - prevMsgLenRef.current;
    prevMsgLenRef.current = messages.length;
    if (added > 0 && !mobileOpen) {
      setUnreadCount((c) => Math.min(99, c + added));
    }
    if (isNearBottomRef.current && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, mobileOpen]);

  useEffect(() => {
    if (mobileOpen) {
      setUnreadCount(0);
      window.setTimeout(() => {
        if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
      }, 60);
    }
  }, [mobileOpen]);

  const filteredGifs = useMemo<ClawdGifEntry[]>(() => {
    const q = gifQuery.trim().toLowerCase();
    const cat = GIF_CATEGORIES.find((c) => c.key === gifCategory);
    const catKeywords = cat?.keywords ?? [];
    return CLAWD_GIFS.filter((entry) => {
      if (catKeywords.length > 0) {
        const hay = entry.label.toLowerCase();
        if (!catKeywords.some((kw) => hay.includes(kw))) return false;
      }
      if (!q) return true;
      return entry.label.toLowerCase().includes(q) || entry.id.toLowerCase().includes(q);
    });
  }, [gifQuery, gifCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredGifs.length / GIF_PAGE_SIZE));
  const safePage = Math.min(gifPage, totalPages - 1);
  const pageGifs = useMemo(
    () => filteredGifs.slice(safePage * GIF_PAGE_SIZE, (safePage + 1) * GIF_PAGE_SIZE),
    [filteredGifs, safePage],
  );

  const emitMessage = (payload: { text?: string; gifId?: string }) => {
    if (Date.now() < cooldownUntil) return;
    const text = payload.text?.trim() || undefined;
    const gifId = payload.gifId || undefined;
    if (!text && !gifId) return;
    onSend({ text, gifId });
    setCooldownUntil(Date.now() + WAIT_CHAT_RATE_LIMIT_MS);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text && !attachedGifId) return;
    emitMessage({ text: text || undefined, gifId: attachedGifId ?? undefined });
    setDraft('');
    setAttachedGifId(null);
    setPickerOpen(false);
  };

  const handleGifPick = (gifId: string) => {
    if (gifSendInstant) {
      const text = draft.trim();
      emitMessage({ text: text || undefined, gifId });
      if (text) setDraft('');
      setAttachedGifId(null);
      setPickerOpen(false);
    } else {
      setAttachedGifId(gifId);
      setPickerOpen(false);
    }
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const attachedGifPath = attachedGifId ? getClawdGifPublicPath(attachedGifId) : null;

  const panelContent = (isSheet: boolean) => (
    <div
      data-testid={isSheet ? 'wait-room-chat-sheet' : 'wait-room-chat-panel'}
      className={`flex flex-col overflow-hidden border border-[#2f3542] bg-[#15171c] text-[#ebe4d6] shadow-[0_18px_40px_rgba(0,0,0,0.45)] ${
        isSheet
          ? 'h-full rounded-t-3xl'
          : 'h-[calc(100vh-140px)] max-h-[680px] min-h-[460px] rounded-[24px]'
      }`}
    >
      {/* Header phong cách khung đối thoại Disco Elysium */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#2f3542] bg-[#1b1e25] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <h3 className="truncate text-[11px] font-black uppercase tracking-[0.18em] text-[#ebe4d6]">
              Hội thoại phòng chờ
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-[#9aa3b2]">
            {totalParticipants > 0
              ? `${finishedCount}/${totalParticipants} đã thoát trạm • chỉ người về đích & Giám thị thấy`
              : 'Kênh riêng cho người đã thoát trạm & Giám thị'}
          </p>
        </div>
        {isSheet && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng chat hàng chờ"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#3a4252] bg-[#232731] text-[#ebe4d6] transition hover:bg-[#2d3340] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Danh sách đối thoại */}
      <div
        ref={listRef}
        onScroll={handleScroll}
        className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
      >
        {messages.length === 0 ? (
          <div className="border-l-2 border-[#3b4354] pl-3 text-xs italic leading-relaxed text-[#8d96a6]">
            — Phòng chờ tạm im ắng. Chỉ những ai đã vượt qua trạm cuối hoặc Giám thị mới nghe thấy
            tiếng vọng ở đây...
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.kind === 'system') {
              return (
                <div
                  key={msg.id}
                  className="wait-chat-entry border-l-2 border-amber-500/60 bg-[#1b1e25] px-3 py-1.5 text-[11px] italic text-amber-200/90"
                >
                  <span>— {msg.text}</span>
                </div>
              );
            }

            const speaker = getSlotDiscoAccent(msg.senderSlot);
            const gifPath = msg.gifId ? getClawdGifPublicPath(msg.gifId) : null;
            const isMine = msg.senderSlot === mySlot;

            return (
              <div
                key={msg.id}
                className="wait-chat-entry flex items-start gap-3 border-l-[3px] bg-[#1b1e25]/95 px-3 py-2.5"
                style={{ borderLeftColor: speaker.color }}
              >
                <ClawdSlotAvatar
                  roomCode={roomCode}
                  slot={msg.senderSlot}
                  name={msg.senderName}
                  size="md"
                  className="mt-0.5"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="min-w-0 truncate text-[11px] font-black uppercase tracking-wider">
                      <span style={{ color: speaker.color }}>
                        {speaker.prefix} • {msg.senderName}
                      </span>
                      <span className="ml-1.5 text-[9px] font-semibold tracking-[0.14em] text-[#7c8596]">
                        [{speaker.skill}]
                      </span>
                      {isMine && (
                        <span className="ml-1.5 rounded bg-[#2d3340] px-1 py-0.5 text-[9px] font-bold text-[#ebe4d6]">
                          BẠN
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] tabular-nums text-[#6d7688]">
                      {formatClock(msg.sentAtMs)}
                    </span>
                  </div>

                  {msg.text && (
                    <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[#ebe4d6]">
                      {msg.text}
                    </p>
                  )}

                  {gifPath && (
                    <div className="mt-2 inline-block rounded-xl border border-[#2f3542] bg-[#111318] p-1.5">
                      <img
                        src={resolvePublicAssetUrl(gifPath)}
                        alt={msg.gifId ?? 'Clawd GIF'}
                        loading="lazy"
                        decoding="async"
                        className="clawd-pixel h-20 w-20 object-contain"
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* GIF Picker (phân trang 24 GIF/trang, lazy-load, tìm kiếm nhanh) */}
      {pickerOpen && (
        <div
          data-testid="wait-chat-gif-picker"
          className="shrink-0 border-t border-[#2f3542] bg-[#111318] px-3 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[140px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7f8899]" />
              <input
                type="text"
                value={gifQuery}
                onChange={(e) => {
                  setGifQuery(e.target.value);
                  setGifPage(0);
                }}
                data-testid="wait-chat-gif-search"
                placeholder="Tìm trong 400 GIF Clawd..."
                className="w-full rounded-lg border border-[#2f3542] bg-[#1b1e25] py-1.5 pl-8 pr-2 text-base sm:text-xs text-[#ebe4d6] placeholder:text-[#70798a] focus:border-amber-400 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setGifSendInstant((v) => !v)}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                gifSendInstant
                  ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                  : 'border-[#3a4252] bg-[#1b1e25] text-[#c7cfdd]'
              }`}
              title="Bật để bấm 1 GIF là gửi ngay; tắt để đính kèm kèm chữ"
            >
              {gifSendInstant ? 'Gửi ngay' : 'Đính kèm'}
            </button>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Đóng bảng GIF"
              className="rounded-lg border border-[#2f3542] bg-[#1b1e25] p-1.5 text-[#a9b2c3] hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-2 flex flex-wrap gap-1">
            {GIF_CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => {
                  setGifCategory(cat.key);
                  setGifPage(0);
                }}
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold transition cursor-pointer ${
                  gifCategory === cat.key
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#1f242e] text-[#b4bccb] hover:bg-[#29303d]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="mt-2 grid max-h-48 grid-cols-4 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-6">
            {pageGifs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => handleGifPick(entry.id)}
                title={entry.label}
                className="flex flex-col items-center justify-center rounded-lg border border-[#282e3b] bg-[#1b1e25] p-1 transition hover:border-amber-400 hover:bg-[#252a36] cursor-pointer"
              >
                <img
                  src={resolvePublicAssetUrl(`clawd-gifs/${entry.file}`)}
                  alt={entry.label}
                  loading="lazy"
                  decoding="async"
                  className="clawd-pixel h-10 w-10 object-contain"
                />
              </button>
            ))}
            {pageGifs.length === 0 && (
              <div className="col-span-full py-6 text-center text-xs text-[#8892a3]">
                Không tìm thấy GIF phù hợp.
              </div>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-[#9aa3b2]">
            <span>{filteredGifs.length} GIF</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 0}
                onClick={() => setGifPage((p) => Math.max(0, p - 1))}
                className="flex h-6 w-6 items-center justify-center rounded border border-[#2f3542] bg-[#1b1e25] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="tabular-nums">
                {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setGifPage((p) => Math.min(totalPages - 1, p + 1))}
                className="flex h-6 w-6 items-center justify-center rounded border border-[#2f3542] bg-[#1b1e25] disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Reactions + Input */}
      <div className="shrink-0 border-t border-[#2f3542] bg-[#1b1e25] px-3 py-2.5">
        {error && (
          <div className="mb-2 rounded-lg border border-rose-500/40 bg-rose-950/60 px-2.5 py-1 text-[11px] font-semibold text-rose-200">
            {error}
          </div>
        )}

        <div className="mb-2 flex flex-wrap gap-1.5">
          {QUICK_REACTIONS.map((label) => (
            <button
              key={label}
              type="button"
              disabled={isCooldown}
              onClick={() => emitMessage({ text: label })}
              className="rounded-full border border-[#384152] bg-[#232834] px-2.5 py-1 text-[11px] font-bold text-[#e5dcc9] transition hover:border-amber-400 hover:text-amber-200 disabled:opacity-45 cursor-pointer"
            >
              {label}
            </button>
          ))}
        </div>

        {attachedGifId && attachedGifPath && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-[#343c4d] bg-[#111318] px-2 py-1.5">
            <img
              src={resolvePublicAssetUrl(attachedGifPath)}
              alt={attachedGifId}
              className="clawd-pixel h-10 w-10 object-contain"
            />
            <span className="flex-1 truncate text-[11px] text-[#c7cfdd]">
              Đính kèm: {attachedGifId}
            </span>
            <button
              type="button"
              onClick={() => setAttachedGifId(null)}
              aria-label="Gỡ GIF đính kèm"
              className="rounded p-1 text-[#9aa3b2] hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            data-testid="wait-chat-gif-toggle-btn"
            aria-label="Mở bảng chọn GIF Clawd"
            title="Chọn GIF Clawd (400 ảnh)"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer ${
              pickerOpen
                ? 'border-amber-400 bg-amber-500 text-slate-950'
                : 'border-[#384152] bg-[#232834] text-[#ebe4d6] hover:border-amber-400'
            }`}
          >
            <ImageIcon className="h-4 w-4" />
          </button>

          <input
            type="text"
            value={draft}
            maxLength={WAIT_CHAT_MAX_TEXT_LENGTH}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.nativeEvent.isComposing) {
                e.preventDefault();
              }
            }}
            data-testid="wait-chat-input"
            placeholder="Nói gì đó ở phòng chờ..."
            className="min-w-0 flex-1 rounded-xl border border-[#384152] bg-[#111318] px-3 py-2 text-base sm:text-xs text-[#ebe4d6] placeholder:text-[#6f7889] focus:border-amber-400 focus:outline-none"
          />

          <button
            type="submit"
            disabled={isCooldown || (!draft.trim() && !attachedGifId)}
            data-testid="wait-chat-send-btn"
            aria-label="Gửi tin nhắn"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950 transition hover:bg-amber-400 disabled:opacity-35 cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Cột dọc bên phải trên Desktop */}
      <div className="hidden lg:block sticky top-4">{panelContent(false)}</div>

      {/* Nút mở drawer nổi trên Mobile (< 1024px) */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        data-testid="wait-chat-mobile-open-btn"
        className="lg:hidden fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full border border-amber-400/70 bg-[#15171c] px-4 py-2.5 text-xs font-extrabold text-[#ebe4d6] shadow-[0_10px_28px_rgba(0,0,0,0.45)] cursor-pointer"
      >
        <MessageSquareText className="h-4 w-4 text-amber-400" />
        <span>Chat chờ</span>
        {unreadCount > 0 && (
          <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white tabular-nums">
            {unreadCount}
          </span>
        )}
      </button>

      {/* Bottom sheet drawer trên Mobile */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/60">
          <div
            className="flex-1"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="h-[78vh] w-full">{panelContent(true)}</div>
        </div>
      )}
    </>
  );
};
