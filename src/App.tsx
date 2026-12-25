import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveExamConfig } from './types';
import { seedSampleDataIfEmpty } from './db/seed';
import { Layout, type AppTheme, type NavTab } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ClawdMascot } from './components/ClawdMascot';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import type { ThemeTransitionState } from './components/ThemeTransitionOverlay';
import { ExamSetupPage } from './pages/ExamSetupPage';
import { ExamRunnerPage, type ExamRunOutput } from './pages/ExamRunnerPage';
import { ExamGradingPage } from './pages/ExamGradingPage';
import type { StructureFilterTag } from './shared/grading';
import {
  normalizeDeckCode,
  normalizeRoomCode,
  normalizeSyncCode,
} from './shared/onlineProtocol';
import type { OnlineHubSubTab } from './online/OnlineHubPage';

const ManageSetsPage = React.lazy(() =>
  import('./pages/ManageSetsPage').then((m) => ({ default: m.ManageSetsPage })),
);
const HistoryPage = React.lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const OnlineArenaPage = React.lazy(() =>
  import('./online/OnlineArenaPage').then((m) => ({ default: m.OnlineArenaPage })),
);
const StudyModePage = React.lazy(() =>
  import('./pages/StudyModePage').then((m) => ({ default: m.StudyModePage })),
);

const LazyTabFallback: React.FC<{ label?: string }> = ({ label = 'Đang tải...' }) => (
  <div className="paper-sheet mx-auto my-8 flex max-w-sm flex-col items-center rounded-[28px] p-8 text-center">
    <ClawdMascot variant="think" className="h-16 w-16" />
    <p className="mt-2 text-sm font-bold text-[var(--md-sys-color-on-surface-variant)]">{label}</p>
  </div>
);

const TAB_INDEX: Record<NavTab, number> = {
  exam: 0,
  online: 1,
  manage: 2,
  history: 3,
};

function readInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room');
  return raw ? normalizeRoomCode(raw) : '';
}

function readInitialDeckCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const raw = new URLSearchParams(window.location.search).get('deck');
  return raw ? normalizeDeckCode(raw) : '';
}

function readInitialSyncCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const raw = new URLSearchParams(window.location.search).get('sync');
  return raw ? normalizeSyncCode(raw) : '';
}

function readInitialDailyFlagFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('daily') === '1';
}

const THEME_STORAGE_KEY = 'kianaosce_theme_v1';
const SNOW_STORAGE_KEY = 'kianaosce_snow_v1';

function readInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'christmas';
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'default' || saved === 'dark' || saved === 'christmas') {
    return saved;
  }
  return 'christmas';
}

function readInitialSnow(initialTheme: AppTheme): boolean {
  if (typeof window === 'undefined') return initialTheme === 'christmas';
  const saved = window.localStorage.getItem(SNOW_STORAGE_KEY);
  if (saved === '0') return false;
  if (saved === '1') return true;
  return initialTheme === 'christmas';
}

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFading, setSplashFading] = useState(false);
  const [theme, setTheme] = useState<AppTheme>(() => readInitialTheme());
  const [bgTheme, setBgTheme] = useState<AppTheme>(() => readInitialTheme());
  const [themeTransition, setThemeTransition] = useState<ThemeTransitionState | null>(null);
  const transitionIdRef = useRef(0);
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() =>
    readInitialSnow(readInitialTheme()),
  );
  const [initialRoomCode] = useState<string>(() => readInitialRoomCodeFromUrl());
  const [initialDeckCode] = useState<string>(() => readInitialDeckCodeFromUrl());
  const [initialSyncCode] = useState<string>(() => readInitialSyncCodeFromUrl());
  const [onlineSubTab, setOnlineSubTab] = useState<OnlineHubSubTab>(() =>
    readInitialDailyFlagFromUrl() ? 'daily' : 'rooms',
  );
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (readInitialRoomCodeFromUrl() || readInitialDailyFlagFromUrl()) return 'online';
    if (readInitialDeckCodeFromUrl()) return 'manage';
    if (readInitialSyncCodeFromUrl()) return 'history';
    return 'exam';
  });
  const [onlineFullscreen, setOnlineFullscreen] = useState<boolean>(false);
  const [onlineInRoom, setOnlineInRoom] = useState<boolean>(false);
  const [onlineEverOpened, setOnlineEverOpened] = useState<boolean>(() =>
    Boolean(readInitialRoomCodeFromUrl() || readInitialDailyFlagFromUrl()),
  );
  const [tabDirection, setTabDirection] = useState<'left' | 'right' | 'none'>('none');
  const [activeExam, setActiveExam] = useState<ActiveExamConfig | null>(null);
  const [gradingOutput, setGradingOutput] = useState<ExamRunOutput | null>(null);
  const [studyContext, setStudyContext] = useState<{
    setId: string;
    structureFilter: StructureFilterTag;
  } | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        theme === 'christmas' ? '#b91c1c' : theme === 'dark' ? '#0b1120' : '#005ac1',
      );
    }
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(SNOW_STORAGE_KEY, snowEnabled ? '1' : '0');
  }, [snowEnabled]);

  const handleSelectTheme = useCallback(
    (next: AppTheme) => {
      const currentEffective: AppTheme = themeTransition ? themeTransition.to : theme;
      if (next === currentEffective) return;
      const nextId = ++transitionIdRef.current;

      // Chuyển trực tiếp giữa Mặc định <-> Tối (không dính Giáng sinh): đổi ngay với CSS transition mượt
      if (currentEffective !== 'christmas' && next !== 'christmas') {
        setTheme(next);
        setBgTheme(next);
        setThemeTransition(null);
        return;
      }

      // Khi rời Noel -> Mặc định / Tối: đặt nền gốc đích ngay dưới lớp canvas Noel đang thu lại
      if (next !== 'christmas') {
        setBgTheme(next);
        setSnowEnabled(false);
      } else {
        // Khi vào Noel từ Mặc định / Tối: giữ nền gốc hiện tại dưới lớp họa tiết Noel đang lan ra
        setBgTheme(currentEffective);
      }

      setThemeTransition({
        id: nextId,
        from: currentEffective,
        to: next,
      });
    },
    [theme, themeTransition],
  );

  const handleThemeTransitionMidpoint = useCallback((to: AppTheme) => {
    setTheme(to);
    if (to === 'christmas') {
      setSnowEnabled(true);
    }
  }, []);

  const handleThemeTransitionComplete = useCallback((to: AppTheme) => {
    setTheme(to);
    setBgTheme(to);
    setThemeTransition(null);
  }, []);

  const handleToggleSnow = () => {
    setSnowEnabled((prev) => !prev);
  };

  const handleSelectTab = (nextTab: NavTab) => {
    if (nextTab === activeTab) return;
    if (nextTab === 'online') {
      setOnlineEverOpened(true);
    }
    setTabDirection(TAB_INDEX[nextTab] > TAB_INDEX[activeTab] ? 'right' : 'left');
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    const startMs = Date.now();
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const minSplashMs = reducedMotion ? 0 : 480;
    let fadeTimer = 0;
    let hideTimer = 0;

    seedSampleDataIfEmpty()
      .catch(() => {})
      .finally(() => {
        setReady(true);
        const remaining = Math.max(0, minSplashMs - (Date.now() - startMs));
        if (reducedMotion) {
          setShowSplash(false);
          return;
        }
        fadeTimer = window.setTimeout(() => {
          setSplashFading(true);
          hideTimer = window.setTimeout(() => {
            setShowSplash(false);
          }, 260);
        }, remaining);
      });

    return () => {
      if (fadeTimer) window.clearTimeout(fadeTimer);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, []);

  const loadingOverlay = showSplash ? (
    <div
      data-testid="app-loading-screen"
      className={`fixed inset-0 z-50 flex min-h-screen items-center justify-center p-6 ${
        theme === 'christmas'
          ? 'app-christmas-bg'
          : theme === 'dark'
            ? 'app-dark-bg'
            : 'app-blueprint-bg'
      } transition-opacity duration-250 ${splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      <SnowfallOverlay enabled={snowEnabled && !splashFading} />
      <div className="paper-sheet-lg relative z-10 flex w-full max-w-sm flex-col items-center rounded-[32px] px-8 py-9 text-center">
        <ClawdMascot
          variant="sprint"
          className="h-24 w-24 sm:h-28 sm:w-28"
          alt="Clawd đang chạy trạm"
        />
        <h1 className="mt-3 text-xl font-extrabold text-[var(--md-sys-color-on-surface)]">
          KianaOSCE
        </h1>
        <p className="mt-1 text-sm font-medium text-[var(--md-sys-color-on-surface-variant)]">
          Đang chuẩn bị bộ trạm giải phẫu...
        </p>
        <div className="mt-5 h-2 w-full overflow-hidden rounded-full bg-[var(--md-sys-color-primary-container)]">
          <div className="loading-bar-indeterminate h-full w-2/5 rounded-full bg-[var(--md-sys-color-primary)]" />
        </div>
      </div>
    </div>
  ) : null;

  if (!ready) {
    return loadingOverlay;
  }

  const sharedThemeProps = {
    theme,
    bgTheme,
    themeTransition,
    onThemeTransitionMidpoint: handleThemeTransitionMidpoint,
    onThemeTransitionComplete: handleThemeTransitionComplete,
    onSelectTheme: handleSelectTheme,
    snowEnabled,
    onToggleSnow: handleToggleSnow,
  };

  if (activeExam) {
    return (
      <Layout activeTab="exam" onSelectTab={handleSelectTab} {...sharedThemeProps} hideNav>
        <ExamRunnerPage
          config={activeExam}
          snowEnabled={snowEnabled}
          onToggleSnow={handleToggleSnow}
          onComplete={(output) => {
            setActiveExam(null);
            setGradingOutput(output);
          }}
          onAbortToHome={() => {
            setActiveExam(null);
            setGradingOutput(null);
          }}
        />
      </Layout>
    );
  }

  if (gradingOutput) {
    return (
      <Layout
        activeTab="exam"
        onSelectTab={(tab) => {
          setGradingOutput(null);
          handleSelectTab(tab);
        }}
        {...sharedThemeProps}
        hideNav
      >
        <div className="mx-auto w-full max-w-6xl px-4 py-6">
          <ExamGradingPage
            runOutput={gradingOutput}
            onFinishToHome={() => {
              setGradingOutput(null);
              setTabDirection('none');
              setActiveTab('exam');
            }}
            onReviewWrong={(reviewConfig) => {
              setGradingOutput(null);
              setActiveExam(reviewConfig);
            }}
          />
        </div>
      </Layout>
    );
  }

  if (studyContext) {
    return (
      <Layout
        activeTab="exam"
        onSelectTab={(tab) => {
          setStudyContext(null);
          handleSelectTab(tab);
        }}
        {...sharedThemeProps}
      >
        <ErrorBoundary scopeLabel="Học hình tự do" onReset={() => setStudyContext(null)}>
          <Suspense fallback={<LazyTabFallback label="Đang mở chế độ Học hình tự do..." />}>
            <StudyModePage
              initialSetId={studyContext.setId}
              initialStructureFilter={studyContext.structureFilter}
              onBack={() => setStudyContext(null)}
              onStartExamFromSet={() => {
                setStudyContext(null);
                setActiveTab('exam');
              }}
            />
          </Suspense>
        </ErrorBoundary>
      </Layout>
    );
  }

  const tabAnimClass =
    tabDirection === 'right'
      ? 'tab-enter-from-right'
      : tabDirection === 'left'
        ? 'tab-enter-from-left'
        : '';

  return (
    <>
      {loadingOverlay}
      <Layout
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        {...sharedThemeProps}
        hideNav={activeTab === 'online' && onlineFullscreen}
      >
        <div key={activeTab} className={tabAnimClass} data-tab-panel={activeTab}>
          {activeTab === 'exam' && (
            <ExamSetupPage
              onStartExam={(cfg) => setActiveExam(cfg)}
              onGoToManage={() => handleSelectTab('manage')}
              onGoToHistory={() => handleSelectTab('history')}
              onGoToOnlineSubTab={(sub) => {
                setOnlineSubTab(sub);
                setOnlineEverOpened(true);
                handleSelectTab('online');
              }}
              onOpenStudyMode={(setId, structureFilter) =>
                setStudyContext({ setId, structureFilter })
              }
            />
          )}
          {activeTab === 'manage' && (
            <ErrorBoundary scopeLabel="Quản lý bộ trạm">
              <Suspense fallback={<LazyTabFallback label="Đang tải Quản lý bộ trạm & Excalidraw..." />}>
                <ManageSetsPage initialImportDeckCode={initialDeckCode} />
              </Suspense>
            </ErrorBoundary>
          )}
          {activeTab === 'history' && (
            <ErrorBoundary scopeLabel="Lịch sử ôn thi">
              <Suspense fallback={<LazyTabFallback label="Đang tải Lịch sử ôn thi..." />}>
                <HistoryPage initialSyncCode={initialSyncCode} />
              </Suspense>
            </ErrorBoundary>
          )}
        </div>
        {/* Giữ kết nối WebSocket phòng Online sống khi thí sinh ngó qua tab Lịch sử/Bộ trạm lúc đang ở Lobby */}
        {(activeTab === 'online' || onlineInRoom || onlineEverOpened) && (
          <div
            className={activeTab === 'online' ? tabAnimClass : 'hidden'}
            data-tab-panel={activeTab === 'online' ? 'online' : 'online-background'}
          >
            <ErrorBoundary scopeLabel="Thi đấu Online">
              <Suspense fallback={<LazyTabFallback label="Đang kết nối khu vực Thi đấu Online..." />}>
                <OnlineArenaPage
                  initialRoomCode={initialRoomCode}
                  initialSubTab={onlineSubTab}
                  snowEnabled={snowEnabled}
                  onToggleSnow={handleToggleSnow}
                  onActiveFullscreenChange={setOnlineFullscreen}
                  onRoomConnectedChange={setOnlineInRoom}
                  onGoToOfflineExam={() => handleSelectTab('exam')}
                  onStartTrapExam={(cfg) => setActiveExam(cfg)}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}
      </Layout>
    </>
  );
};

export default App;
