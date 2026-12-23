import React, { useEffect, useState } from 'react';
import type { ActiveExamConfig } from './types';
import { seedSampleDataIfEmpty } from './db/seed';
import { Layout, type NavTab } from './components/Layout';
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

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('exam');
  const [tabDirection, setTabDirection] = useState<'left' | 'right' | 'none'>('none');
  const [activeExam, setActiveExam] = useState<ActiveExamConfig | null>(null);
  const [gradingOutput, setGradingOutput] = useState<ExamRunOutput | null>(null);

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
      <Layout activeTab="exam" onSelectTab={handleSelectTab} hideNav>
        <ExamRunnerPage
          config={activeExam}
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
    <Layout activeTab={activeTab} onSelectTab={handleSelectTab}>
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
