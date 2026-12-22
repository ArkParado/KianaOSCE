import React, { useEffect, useState } from 'react';
import type { ActiveExamConfig } from './types';
import { seedSampleDataIfEmpty } from './db/seed';
import { Layout, type NavTab } from './components/Layout';
import { ExamSetupPage } from './pages/ExamSetupPage';
import { ExamRunnerPage, type ExamRunOutput } from './pages/ExamRunnerPage';
import { ExamGradingPage } from './pages/ExamGradingPage';
import { ManageSetsPage } from './pages/ManageSetsPage';
import { HistoryPage } from './pages/HistoryPage';

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('exam');
  const [activeExam, setActiveExam] = useState<ActiveExamConfig | null>(null);
  const [gradingOutput, setGradingOutput] = useState<ExamRunOutput | null>(null);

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
      <Layout activeTab="exam" onSelectTab={setActiveTab} hideNav>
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
          setActiveTab(tab);
        }}
        hideNav
      >
        <div className="mx-auto w-full max-w-6xl px-4 py-6">
          <ExamGradingPage
            runOutput={gradingOutput}
            onFinishToHome={() => {
              setGradingOutput(null);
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

  return (
    <Layout activeTab={activeTab} onSelectTab={setActiveTab}>
      {activeTab === 'exam' && (
        <ExamSetupPage
          onStartExam={(cfg) => setActiveExam(cfg)}
          onGoToManage={() => setActiveTab('manage')}
        />
      )}
      {activeTab === 'manage' && <ManageSetsPage />}
      {activeTab === 'history' && <HistoryPage />}
    </Layout>
  );
};

export default App;
