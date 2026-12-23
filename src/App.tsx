import React, { useEffect, useState } from 'react';
import type { ActiveExamConfig } from './types';
import { seedSampleDataIfEmpty } from './db/seed';
import { Layout, type AppTheme, type NavTab } from './components/Layout';
import { ExamSetupPage } from './pages/ExamSetupPage';
import { ExamRunnerPage, type ExamRunOutput } from './pages/ExamRunnerPage';
import { ExamGradingPage } from './pages/ExamGradingPage';
import { ManageSetsPage } from './pages/ManageSetsPage';
import { HistoryPage } from './pages/HistoryPage';

const TAB_INDEX: Record<NavTab, number> = {
  exam: 0,
  manage: 1,
  history: 2,
};

const THEME_STORAGE_KEY = 'kianaosce_theme_v1';
const SNOW_STORAGE_KEY = 'kianaosce_snow_v1';

function readInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'christmas';
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === 'default' ? 'default' : 'christmas';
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
  const [theme, setTheme] = useState<AppTheme>(() => readInitialTheme());
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() =>
    readInitialSnow(readInitialTheme()),
  );
  const [activeTab, setActiveTab] = useState<NavTab>('exam');
  const [tabDirection, setTabDirection] = useState<'left' | 'right' | 'none'>('none');
  const [activeExam, setActiveExam] = useState<ActiveExamConfig | null>(null);
  const [gradingOutput, setGradingOutput] = useState<ExamRunOutput | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'christmas' ? '#b91c1c' : '#005ac1');
    }
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem(SNOW_STORAGE_KEY, snowEnabled ? '1' : '0');
  }, [snowEnabled]);

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next: AppTheme = prev === 'christmas' ? 'default' : 'christmas';
      setSnowEnabled(next === 'christmas');
      return next;
    });
  };

  const handleToggleSnow = () => {
    setSnowEnabled((prev) => !prev);
  };

  const handleSelectTab = (nextTab: NavTab) => {
    if (nextTab === activeTab) return;
    setTabDirection(TAB_INDEX[nextTab] > TAB_INDEX[activeTab] ? 'right' : 'left');
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    seedSampleDataIfEmpty()
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
        Đang khởi tạo dữ liệu cục bộ...
      </div>
    );
  }

  if (activeExam) {
    return (
      <Layout
        activeTab="exam"
        onSelectTab={handleSelectTab}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        snowEnabled={snowEnabled}
        onToggleSnow={handleToggleSnow}
        hideNav
      >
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
        theme={theme}
        onToggleTheme={handleToggleTheme}
        snowEnabled={snowEnabled}
        onToggleSnow={handleToggleSnow}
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

  const tabAnimClass =
    tabDirection === 'right'
      ? 'tab-enter-from-right'
      : tabDirection === 'left'
        ? 'tab-enter-from-left'
        : '';

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={handleSelectTab}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      snowEnabled={snowEnabled}
      onToggleSnow={handleToggleSnow}
    >
      <div key={activeTab} className={tabAnimClass} data-tab-panel={activeTab}>
        {activeTab === 'exam' && (
          <ExamSetupPage
            onStartExam={(cfg) => setActiveExam(cfg)}
            onGoToManage={() => handleSelectTab('manage')}
          />
        )}
        {activeTab === 'manage' && <ManageSetsPage />}
        {activeTab === 'history' && <HistoryPage />}
      </div>
    </Layout>
  );
};

export default App;
