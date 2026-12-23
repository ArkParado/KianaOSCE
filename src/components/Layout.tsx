import React from 'react';
import { FolderKanban, History, Palette, Play, Snowflake, TreePine, Trophy } from 'lucide-react';
import { SnowfallOverlay } from './SnowfallOverlay';
import {
  ThemeTransitionOverlay,
  type ThemeTransitionState,
} from './ThemeTransitionOverlay';

export type NavTab = 'exam' | 'online' | 'manage' | 'history';
export type AppTheme = 'christmas' | 'default';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  theme: AppTheme;
  bgTheme: AppTheme;
  themeTransition: ThemeTransitionState | null;
  onThemeTransitionMidpoint: (to: AppTheme) => void;
  onThemeTransitionComplete: (to: AppTheme) => void;
  onToggleTheme: () => void;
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
  onToggleTheme,
  snowEnabled,
  onToggleSnow,
  hideNav = false,
  children,
}) => {
  const activeTabIndex = Math.max(0, TAB_ORDER.indexOf(activeTab));
  const isChristmas = theme === 'christmas';
  const isChristmasBg = bgTheme === 'christmas';

  return (
    <div
      data-app-theme={theme}
      className={`min-h-screen ${isChristmasBg ? 'app-christmas-bg' : 'app-blueprint-bg'} text-[var(--md-sys-color-on-surface)] flex flex-col`}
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
                aria-label="Mở GitHub của ArkParado"
                title="https://github.com/ArkParado"
                className="relative overflow-hidden flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#181717] text-white shadow-sm transition hover:bg-[var(--md-sys-color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--md-sys-color-primary)]"
              >
                <md-ripple />
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="h-6 w-6 fill-current"
                >
                  <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
                </svg>
              </a>
              <div>
                <h1 className="text-base font-bold leading-tight text-slate-900 sm:text-lg">
                  Ôn Thi Chạy Trạm
                </h1>
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  Mục tiêu là qua môn
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Nút bật/tắt tuyết rơi & chuyển theme Noel / Mặc định */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSnow}
                  data-testid="toggle-snow-btn"
                  aria-pressed={snowEnabled}
                  title={snowEnabled ? 'Tắt hiệu ứng tuyết rơi' : 'Bật hiệu ứng tuyết rơi'}
                  className={`relative overflow-hidden inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    snowEnabled
                      ? 'border-[var(--md-sys-color-secondary)] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
                  }`}
                >
                  <md-ripple />
                  <Snowflake className={`h-3.5 w-3.5 shrink-0 ${snowEnabled ? 'animate-spin [animation-duration:9s]' : 'opacity-60'}`} />
                  <span className="hidden md:inline">{snowEnabled ? 'Tuyết: Bật' : 'Tuyết: Tắt'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleTheme}
                  data-testid="toggle-theme-btn"
                  title={isChristmas ? 'Đổi sang giao diện mặc định' : 'Đổi sang giao diện Noel'}
                  className={`relative overflow-hidden inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                    isChristmas
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-black/5'
                  }`}
                >
                  <md-ripple />
                  {isChristmas ? (
                    <TreePine className="h-3.5 w-3.5 shrink-0 text-[var(--md-sys-color-secondary)]" />
                  ) : (
                    <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--md-sys-color-primary)]" />
                  )}
                  <span className="hidden md:inline">{isChristmas ? 'Theme Noel' : 'Theme Mặc định'}</span>
                </button>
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
        {/* Nút gọn bật/tắt tuyết rơi & đổi theme trên mobile (không làm chật bottom nav icon) */}
        {!hideNav && (
          <div className="sm:hidden flex items-center justify-end gap-2 mb-3">
            <button
              type="button"
              onClick={onToggleSnow}
              data-testid="mobile-toggle-snow-btn"
              aria-pressed={snowEnabled}
              className={`paper-sheet relative overflow-hidden inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                snowEnabled
                  ? 'text-[var(--md-sys-color-secondary)]'
                  : 'text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              <md-ripple />
              <Snowflake className={`h-3.5 w-3.5 shrink-0 ${snowEnabled ? '' : 'opacity-55'}`} />
              <span>{snowEnabled ? 'Tắt tuyết' : 'Bật tuyết'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              data-testid="mobile-toggle-theme-btn"
              className="paper-sheet relative overflow-hidden inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-[var(--md-sys-color-primary)] transition cursor-pointer"
            >
              <md-ripple />
              {isChristmas ? (
                <TreePine className="h-3.5 w-3.5 shrink-0 text-[var(--md-sys-color-secondary)]" />
              ) : (
                <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--md-sys-color-primary)]" />
              )}
              <span>{isChristmas ? 'Theme Noel' : 'Mặc định'}</span>
            </button>
          </div>
        )}

        {children}
      </main>

      {/* Thanh điều hướng dưới cùng chỉ gồm icon thay thế topbar trên mobile */}
      {!hideNav && (
        <nav
          aria-label="Điều hướng chính"
          data-testid="mobile-bottom-nav"
          className="sm:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 bg-[var(--md-sys-color-surface)] shadow-[0_-6px_22px_rgba(8,22,58,0.18)] pb-[env(safe-area-inset-bottom)]"
        >
          <div className="relative mx-auto grid max-w-md grid-cols-5 items-center px-2 py-2.5">
            {/* Viên thuốc trượt mượt theo tab đang chọn trên mobile */}
            <div
              aria-hidden="true"
              className="tab-pill-slider pointer-events-none absolute inset-y-2.5 left-2 flex w-[calc((100%-16px)/5)] items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
              style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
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

            <a
              href="https://github.com/ArkParado"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Mở GitHub của ArkParado"
              title="GitHub: ArkParado"
              className="relative z-10 mx-auto overflow-hidden flex h-11 w-14 items-center justify-center rounded-full text-[var(--md-sys-color-on-surface-variant)] transition hover:bg-black/5"
            >
              <md-ripple />
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-5 w-5 fill-current"
              >
                <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
              </svg>
            </a>
          </div>
        </nav>
      )}
    </div>
  );
};
