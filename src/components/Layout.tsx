import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  FolderKanban,
  History,
  Moon,
  Palette,
  Play,
  Snowflake,
  Sun,
  TreePine,
  Trophy,
} from 'lucide-react';
import { resolvePublicAssetUrl } from '../online/onlineConfig';
import { SnowfallOverlay } from './SnowfallOverlay';
import {
  ThemeTransitionOverlay,
  type ThemeTransitionState,
} from './ThemeTransitionOverlay';

export type NavTab = 'exam' | 'online' | 'manage' | 'history';
export type AppTheme = 'christmas' | 'default' | 'dark';

const SUBTITLES = [
  // Thực tế & Tự trào mùa thi Y
  'Mục tiêu là qua môn',
  '45 giây quyết định số phận',
  'Hết giờ là hết cứu',
  'Sống sót qua trạm cuối',
  'Đừng nhầm trái với phải',
  'Chuông reo là đổi chỗ',
  'Thần kinh nào đi qua lỗ nào?',
  'Gõ sai một chữ, đi một dặm',
  'Cầu nguyện bộ đề dễ thương',
  'Nước đến chân mới chạy trạm',
  'Nhìn hình quen quen mà không nhớ tên',
  'Bình tĩnh, soi kỹ, chốt nhanh',
  'Hôm nay sai để ngày mai đúng',

  // Vibe Kiana Kaslana
  'Neko Charm! Cho em qua môn đi mà',
  'Thà đánh Herrscher còn hơn học Giải phẫu',
  'Chạy trạm xong đi ăn mì với Mei thôi',
  'Kiana học bài? Chuyện lạ có thật đấy',
  'Xin chút não của Bronya để qua trạm này',
  'Môn này khó ngang bài kiểm tra của Himeko',
  'Chiến đấu vì mọi điểm số tốt đẹp trên thế giới',
  'Biến kỳ thi thành câu chuyện theo cách của ta',
  'Một lần nữa, ta sẽ bước qua trạm này',
  'Ngọn lửa của Himeko đang soi từng chi tiết',
  'Kaslana không biết nấu ăn nhưng biết chạy trạm',
  'Cá ngừ (Tuna) cũng phải qua môn thôi',
  'Lên mặt trăng còn dễ hơn nhớ hết 472 chi tiết',
  'Tín hiệu từ St. Freya: chúc thi tốt!',
];

const LATE_NIGHT_SUBTITLE = 'Nửa đêm rồi còn ôn bài à?';
const SUBTITLE_INTERVAL_MS = 45_000;
const SUBTITLE_FADE_MS = 300;
const HEADER_CLAWD_ICON_PATH = 'favicon.png';

function getActiveSubtitlePool(): string[] {
  const now = new Date();
  const hour = now.getHours();
  const isLateNight = hour >= 23 || hour < 4 || (hour === 4 && now.getMinutes() === 0);
  return isLateNight ? [...SUBTITLES, LATE_NIGHT_SUBTITLE] : SUBTITLES;
}

function pickRandomIndex(length: number, lastIndex: number): number {
  if (length <= 1) return 0;
  let next = Math.floor(Math.random() * length);
  if (next === lastIndex) {
    next = (next + 1 + Math.floor(Math.random() * (length - 1))) % length;
  }
  return next;
}

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  theme: AppTheme;
  bgTheme: AppTheme;
  themeTransition: ThemeTransitionState | null;
  onThemeTransitionMidpoint: (to: AppTheme) => void;
  onThemeTransitionComplete: (to: AppTheme) => void;
  onSelectTheme: (next: AppTheme) => void;
  snowEnabled: boolean;
  onToggleSnow: () => void;
  hideNav?: boolean;
  children: React.ReactNode;
}

const TAB_ORDER: NavTab[] = ['exam', 'online', 'manage', 'history'];

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  theme,
  bgTheme,
  themeTransition,
  onThemeTransitionMidpoint,
  onThemeTransitionComplete,
  onSelectTheme,
  snowEnabled,
  onToggleSnow,
  hideNav = false,
  children,
}) => {
  const activeTabIndex = Math.max(0, TAB_ORDER.indexOf(activeTab));
  const mobileActiveColIndex = activeTabIndex >= 2 ? activeTabIndex + 1 : activeTabIndex;
  const bgClass =
    bgTheme === 'christmas'
      ? 'app-christmas-bg'
      : bgTheme === 'dark'
        ? 'app-dark-bg'
        : 'app-blueprint-bg';

  const initialSubtitleState = useRef<{ text: string; index: number } | null>(null);
  if (initialSubtitleState.current === null) {
    const pool = getActiveSubtitlePool();
    const idx = pickRandomIndex(pool.length, -1);
    initialSubtitleState.current = { text: pool[idx], index: idx };
  }
  const [subtitleText, setSubtitleText] = useState<string>(initialSubtitleState.current.text);
  const [subtitleFading, setSubtitleFading] = useState<boolean>(false);
  const lastSubtitleIndexRef = useRef<number>(initialSubtitleState.current.index);
  const [openThemeMenu, setOpenThemeMenu] = useState<'desktop' | 'mobile' | null>(null);
  const desktopThemeMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileThemeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openThemeMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const activeContainer =
        openThemeMenu === 'desktop' ? desktopThemeMenuRef.current : mobileThemeMenuRef.current;
      if (activeContainer && !activeContainer.contains(target)) {
        setOpenThemeMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenThemeMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openThemeMenu]);

  const renderThemeMenuDropdown = (variant: 'desktop' | 'mobile') => {
    const themeOptions: Array<{
      id: AppTheme;
      label: string;
      icon: React.ReactNode;
    }> = [
      {
        id: 'christmas',
        label: 'Giáng sinh (Noel)',
        icon: <TreePine className="h-4 w-4 shrink-0 text-[var(--md-sys-color-secondary)]" />,
      },
      {
        id: 'default',
        label: 'Mặc định (Xanh)',
        icon: <Sun className="h-4 w-4 shrink-0 text-sky-500" />,
      },
      {
        id: 'dark',
        label: 'Tối ban đêm',
        icon: <Moon className="h-4 w-4 shrink-0 text-indigo-400" />,
      },
    ];

    return (
      <div
        role="menu"
        aria-label="Tùy chọn giao diện"
        data-testid={variant === 'desktop' ? 'theme-menu-dropdown' : 'mobile-theme-menu-dropdown'}
        className="paper-sheet-lg absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-[var(--md-sys-color-outline-variant)] p-2 space-y-1"
      >
        <div className="px-3 pt-1 pb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
          Chủ đề giao diện
        </div>
        {themeOptions.map((opt) => {
          const active = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              data-testid={
                variant === 'desktop'
                  ? `select-theme-${opt.id}-btn`
                  : `mobile-select-theme-${opt.id}-btn`
              }
              onClick={() => {
                onSelectTheme(opt.id);
                setOpenThemeMenu(null);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                active
                  ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                  : 'text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container)]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {opt.icon}
                <span>{opt.label}</span>
              </span>
              {active && <Check className="h-3.5 w-3.5 shrink-0" />}
            </button>
          );
        })}

        <div className="my-1 border-t border-[var(--md-sys-color-outline-variant)]" />

        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={snowEnabled}
          data-testid={variant === 'desktop' ? 'toggle-snow-btn' : 'mobile-toggle-snow-btn'}
          onClick={onToggleSnow}
          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-bold text-[var(--md-sys-color-on-surface)] transition hover:bg-[var(--md-sys-color-surface-container)] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Snowflake
              className={`h-4 w-4 shrink-0 ${
                snowEnabled
                  ? 'text-[var(--md-sys-color-secondary)] animate-spin [animation-duration:9s]'
                  : 'opacity-50'
              }`}
            />
            <span>Hiệu ứng tuyết rơi</span>
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
              snowEnabled
                ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                : 'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]'
            }`}
          >
            {snowEnabled ? 'Bật' : 'Tắt'}
          </span>
        </button>
      </div>
    );
  };

  useEffect(() => {
    let fadeTimer: number | null = null;
    const intervalId = window.setInterval(() => {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const pool = getActiveSubtitlePool();
      const nextIndex = pickRandomIndex(pool.length, lastSubtitleIndexRef.current);
      lastSubtitleIndexRef.current = nextIndex;
      const nextText = pool[nextIndex];

      if (reducedMotion) {
        setSubtitleText(nextText);
        return;
      }

      setSubtitleFading(true);
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
      fadeTimer = window.setTimeout(() => {
        setSubtitleText(nextText);
        setSubtitleFading(false);
        fadeTimer = null;
      }, SUBTITLE_FADE_MS);
    }, SUBTITLE_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
    };
  }, []);

  return (
    <div
      data-app-theme={theme}
      className={`min-h-screen ${bgClass} text-[var(--md-sys-color-on-surface)] flex flex-col`}
    >
      <ThemeTransitionOverlay
        transition={themeTransition}
        onMidpoint={onThemeTransitionMidpoint}
        onComplete={onThemeTransitionComplete}
      />
      <SnowfallOverlay enabled={snowEnabled} />

      {!hideNav && (
        <header className="hidden sm:block sticky top-0 z-30 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] shadow-[0_6px_18px_rgba(8,22,58,0.22)]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
              <a
                href="https://github.com/ArkParado"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="KianaOSCE — Mở GitHub của ArkParado"
                title="https://github.com/ArkParado"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--md-sys-color-primary)]"
              >
                <img
                  src={resolvePublicAssetUrl(HEADER_CLAWD_ICON_PATH)}
                  alt="Bác sĩ Clawd"
                  decoding="async"
                  draggable={false}
                  className="clawd-pixel h-full w-full object-contain select-none pointer-events-none"
                />
              </a>
              <div className="min-w-0">
                <h1 className="text-base font-bold leading-tight text-[var(--md-sys-color-on-surface)] sm:text-lg">
                  KianaOSCE
                </h1>
                <p
                  data-testid="header-rotating-subtitle"
                  className={`text-xs text-[var(--md-sys-color-on-surface-variant)] transition-opacity duration-300 ${
                    subtitleFading ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  {subtitleText}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Gộp 2 tùy chọn giao diện & tuyết rơi vào 1 nút bảng vẽ */}
              <div ref={desktopThemeMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenThemeMenu((prev) => (prev === 'desktop' ? null : 'desktop'))
                  }
                  data-testid="theme-menu-btn"
                  aria-haspopup="menu"
                  aria-expanded={openThemeMenu === 'desktop'}
                  aria-label="Tùy chỉnh giao diện và tuyết rơi"
                  title="Tùy chỉnh giao diện & tuyết rơi"
                  className={`relative overflow-hidden inline-flex h-10 w-10 items-center justify-center rounded-full border transition cursor-pointer ${
                    openThemeMenu === 'desktop'
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]/50'
                  }`}
                >
                  <md-ripple />
                  <Palette className="h-4 w-4 shrink-0" />
                </button>
                {openThemeMenu === 'desktop' && renderThemeMenuDropdown('desktop')}
              </div>

              <nav className="relative grid grid-cols-4 rounded-full bg-[var(--md-sys-color-surface-container)] p-1 border border-[var(--md-sys-color-outline-variant)]">
                {/* Viên thuốc trượt mượt giữa 4 tab trên desktop */}
                <div
                  aria-hidden="true"
                  className="tab-pill-slider pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/4)] rounded-full bg-[var(--md-sys-color-primary)] shadow-xs transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
                  style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
                />
                <button
                  type="button"
                  onClick={() => onSelectTab('exam')}
                  className={`relative z-10 overflow-hidden inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-200 cursor-pointer ${
                    activeTab === 'exam'
                      ? 'text-[var(--md-sys-color-on-primary)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
                  }`}
                >
                  <md-ripple />
                  <Play className="h-4 w-4 shrink-0" />
                  Chạy trạm
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab('online')}
                  data-testid="nav-tab-online"
                  className={`relative z-10 overflow-hidden inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-200 cursor-pointer ${
                    activeTab === 'online'
                      ? 'text-[var(--md-sys-color-on-primary)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
                  }`}
                >
                  <md-ripple />
                  <Trophy className="h-4 w-4 shrink-0" />
                  Thi đấu
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab('manage')}
                  className={`relative z-10 overflow-hidden inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-200 cursor-pointer ${
                    activeTab === 'manage'
                      ? 'text-[var(--md-sys-color-on-primary)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
                  }`}
                >
                  <md-ripple />
                  <FolderKanban className="h-4 w-4 shrink-0" />
                  Bộ trạm
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTab('history')}
                  className={`relative z-10 overflow-hidden inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-200 cursor-pointer ${
                    activeTab === 'history'
                      ? 'text-[var(--md-sys-color-on-primary)]'
                      : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
                  }`}
                >
                  <md-ripple />
                  <History className="h-4 w-4 shrink-0" />
                  Lịch sử
                </button>
              </nav>
            </div>
          </div>
        </header>
      )}

      <main
        className={
          hideNav
            ? 'relative z-10 flex-1'
            : 'relative z-10 mx-auto w-full max-w-6xl flex-1 px-3 sm:px-4 pt-3 pb-24 sm:py-6 overflow-x-clip'
        }
      >
        {/* Nút bảng vẽ gọn trên mobile: bấm xổ ra 2 tùy chọn giao diện & tuyết rơi */}
        {!hideNav && (
          <div className="sm:hidden flex items-center justify-end mb-3">
            <div ref={mobileThemeMenuRef} className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenThemeMenu((prev) => (prev === 'mobile' ? null : 'mobile'))
                }
                data-testid="mobile-theme-menu-btn"
                aria-haspopup="menu"
                aria-expanded={openThemeMenu === 'mobile'}
                aria-label="Tùy chỉnh giao diện và tuyết rơi"
                title="Tùy chỉnh giao diện & tuyết rơi"
                className="paper-sheet relative overflow-hidden inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-sys-color-primary)] transition cursor-pointer"
              >
                <md-ripple />
                <Palette className="h-4 w-4 shrink-0" />
              </button>
              {openThemeMenu === 'mobile' && renderThemeMenuDropdown('mobile')}
            </div>
          </div>
        )}

        {children}
      </main>

      {/* Thanh điều hướng dưới cùng chỉ gồm icon thay thế topbar trên mobile */}
      {!hideNav && (
        <nav
          aria-label="Điều hướng chính"
          data-testid="mobile-bottom-nav"
          className="sm:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] shadow-[0_-6px_22px_rgba(8,22,58,0.18)] pb-[env(safe-area-inset-bottom)]"
        >
          <div className="relative mx-auto grid max-w-md grid-cols-5 items-center px-2 py-2.5">
            {/* Viên thuốc trượt mượt theo tab đang chọn trên mobile (nhảy qua cột giữa chứa Bác sĩ Clawd) */}
            <div
              aria-hidden="true"
              className="tab-pill-slider pointer-events-none absolute inset-y-2.5 left-2 flex w-[calc((100%-16px)/5)] items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
              style={{ transform: `translateX(${mobileActiveColIndex * 100}%)` }}
            >
              <div className="h-11 w-14 rounded-full bg-[var(--md-sys-color-primary)] shadow-sm" />
            </div>

            <button
              type="button"
              onClick={() => onSelectTab('exam')}
              aria-label="Chạy trạm"
              title="Chạy trạm"
              aria-current={activeTab === 'exam' ? 'page' : undefined}
              className={`relative z-10 mx-auto overflow-hidden flex h-11 w-14 items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                activeTab === 'exam'
                  ? 'text-[var(--md-sys-color-on-primary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
              }`}
            >
              <md-ripple />
              <Play
                className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'exam' ? 'scale-105' : ''}`}
                fill={activeTab === 'exam' ? 'currentColor' : 'none'}
              />
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('online')}
              aria-label="Thi đấu Online"
              title="Thi đấu Online"
              data-testid="mobile-nav-tab-online"
              aria-current={activeTab === 'online' ? 'page' : undefined}
              className={`relative z-10 mx-auto overflow-hidden flex h-11 w-14 items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                activeTab === 'online'
                  ? 'text-[var(--md-sys-color-on-primary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
              }`}
            >
              <md-ripple />
              <Trophy
                className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'online' ? 'scale-105' : ''}`}
              />
            </button>

            {/* Logo Bác sĩ Clawd ở chính giữa thanh điều hướng mobile */}
            <a
              href="https://github.com/ArkParado"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="KianaOSCE — Mở GitHub của ArkParado"
              title="KianaOSCE • GitHub: ArkParado"
              className="relative z-10 mx-auto flex h-11 w-14 items-center justify-center rounded-full transition-transform duration-200 active:scale-95"
            >
              <img
                src={resolvePublicAssetUrl(HEADER_CLAWD_ICON_PATH)}
                alt="Bác sĩ Clawd"
                decoding="async"
                draggable={false}
                className="clawd-pixel h-9 w-9 object-contain select-none pointer-events-none"
              />
            </a>

            <button
              type="button"
              onClick={() => onSelectTab('manage')}
              aria-label="Bộ trạm"
              title="Bộ trạm"
              aria-current={activeTab === 'manage' ? 'page' : undefined}
              className={`relative z-10 mx-auto overflow-hidden flex h-11 w-14 items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                activeTab === 'manage'
                  ? 'text-[var(--md-sys-color-on-primary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
              }`}
            >
              <md-ripple />
              <FolderKanban
                className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'manage' ? 'scale-105' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('history')}
              aria-label="Lịch sử"
              title="Lịch sử"
              aria-current={activeTab === 'history' ? 'page' : undefined}
              className={`relative z-10 mx-auto overflow-hidden flex h-11 w-14 items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                activeTab === 'history'
                  ? 'text-[var(--md-sys-color-on-primary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
              }`}
            >
              <md-ripple />
              <History
                className={`h-5 w-5 transition-transform duration-200 ${activeTab === 'history' ? 'scale-105' : ''}`}
              />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
};
