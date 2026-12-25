import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Check, CheckCircle2, RotateCcw, Save, X, XCircle } from 'lucide-react';
import {
  generateId,
  type ActiveExamConfig,
  type ExamSession,
  type StationSessionResult,
} from '../types';
import { listExamSessions, saveCompletedExamSession } from '../db/repository';
import { findNewlyUnlockedBadges, type ClawdBadgeStatus } from '../utils/achievements';
import { NewlyUnlockedBadgesBanner } from '../components/StudyBadgesPanel';
import { isTypedAnswerCorrect } from '../utils/typing';
import { StationImageView } from '../components/StationImageView';
import { MdButton } from '../components/md3';
import { ClawdMascot, type ClawdVariant } from '../components/ClawdMascot';
import type { ExamRunOutput } from './ExamRunnerPage';

interface ExamGradingPageProps {
  runOutput: ExamRunOutput;
  onFinishToHome: () => void;
  onReviewWrong: (config: ActiveExamConfig) => void;
}

export const ExamGradingPage: React.FC<ExamGradingPageProps> = ({
  runOutput,
  onFinishToHome,
  onReviewWrong,
}) => {
  const { config, startedAt, completedAt, mcqSelections, typedAnswers, isAborted = false } =
    runOutput;

  // Map questionId -> boolean (true = đúng, false = sai)
  const [grades, setGrades] = useState<Record<string, boolean>>(() => {
    if (config.mode === 'mcq') {
      const initial: Record<string, boolean> = {};
      for (const ps of config.stations) {
        for (const pq of ps.questions) {
          const selected = mcqSelections[pq.question.id] ?? null;
          initial[pq.question.id] =
            selected !== null &&
            selected.trim().toLocaleLowerCase('vi-VN') ===
              pq.question.correctAnswer.trim().toLocaleLowerCase('vi-VN');
        }
      }
      return initial;
    }
    if (config.mode === 'typing') {
      const initial: Record<string, boolean> = {};
      for (const ps of config.stations) {
        for (const pq of ps.questions) {
          initial[pq.question.id] = isTypedAnswerCorrect(
            typedAnswers[pq.question.id],
            pq.question.correctAnswer,
            pq.question.acceptedAnswers,
          );
        }
      }
      return initial;
    }
    return {};
  });

  const [savedSession, setSavedSession] = useState<ExamSession | null>(null);
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<ClawdBadgeStatus[]>([]);
  const [saving, setSaving] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const autoSavedRef = useRef(false);

  // Theo dõi vị trí cuộn để hiện nút "Về đầu trang" nhanh ở chế độ Viết giấy
  useEffect(() => {
    if (config.mode !== 'paper') return;
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 140);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [config.mode]);

  const scrollToTop = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  const totalQuestions = useMemo(
    () => config.stations.reduce((sum, ps) => sum + ps.questions.length, 0),
    [config.stations],
  );

  const gradedCount = Object.keys(grades).length;
  const allGraded = gradedCount >= totalQuestions && totalQuestions > 0;
  const correctCount = Object.values(grades).filter(Boolean).length;

  const buildSessionObject = (finalGrades: Record<string, boolean>): ExamSession => {
    const stationResults: StationSessionResult[] = config.stations.map((ps) => ({
      stationId: ps.station.id,
      stationTitle: ps.station.title,
      imageId: ps.station.imageId,
      annotations: ps.station.annotations,
      explanation: ps.station.explanation,
      questionResults: ps.questions.map((pq) => ({
        questionId: pq.question.id,
        prompt: pq.question.prompt,
        correctAnswer: pq.question.correctAnswer,
        acceptedAnswers: pq.question.acceptedAnswers,
        selectedAnswer: config.mode === 'mcq' ? (mcqSelections[pq.question.id] ?? null) : undefined,
        typedAnswer: config.mode === 'typing' ? (typedAnswers[pq.question.id] ?? '') : undefined,
        choices: pq.choices,
        isCorrect: Boolean(finalGrades[pq.question.id]),
      })),
    }));

    const correct = stationResults.reduce(
      (sum, sr) => sum + sr.questionResults.filter((q) => q.isCorrect).length,
      0,
    );
    const total = stationResults.reduce((sum, sr) => sum + sr.questionResults.length, 0);

    return {
      id: generateId(),
      setId: config.setId,
      setName: config.setName,
      mode: config.mode,
      isReviewSession: config.isReviewSession,
      startedAt,
      completedAt,
      stationOrder: config.stations.map((ps) => ps.station.id),
      stationResults,
      correctCount: correct,
      totalQuestions: total,
      score: total > 0 ? correct / total : 0,
    };
  };

  // Chế độ Trắc nghiệm: tự động chấm và lưu ngay khi kết thúc lượt (trừ lượt bị hủy)
  useEffect(() => {
    if (isAborted || config.mode !== 'mcq' || autoSavedRef.current) return;
    autoSavedRef.current = true;
    const session = buildSessionObject(grades);
    listExamSessions()
      .catch(() => [] as ExamSession[])
      .then(async (prevSessions) => {
        await saveCompletedExamSession(session);
        setNewlyUnlockedBadges(findNewlyUnlockedBadges(prevSessions, [...prevSessions, session]));
        setSavedSession(session);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.mode, isAborted]);

  const handleSavePaperGrades = async () => {
    if (!allGraded || savedSession) return;
    setSaving(true);
    try {
      const prevSessions = await listExamSessions().catch(() => [] as ExamSession[]);
      const session = buildSessionObject(grades);
      await saveCompletedExamSession(session);
      setNewlyUnlockedBadges(findNewlyUnlockedBadges(prevSessions, [...prevSessions, session]));
      setSavedSession(session);
    } finally {
      setSaving(false);
    }
  };

  const wrongStations = useMemo(() => {
    if (!savedSession) return [];
    return config.stations.filter((ps) =>
      ps.questions.some((pq) => !grades[pq.question.id]),
    );
  }, [config.stations, grades, savedSession]);

  const handleStartReviewWrong = () => {
    if (wrongStations.length === 0) return;
    onReviewWrong({
      setId: config.setId,
      setName: `Ôn lại trạm sai — ${config.setName}`,
      mode: config.mode,
      isReviewSession: true,
      stations: wrongStations,
    });
  };

  const scorePct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const resultClawdVariant: ClawdVariant =
    !isAborted && !savedSession && config.mode === 'paper'
      ? 'read'
      : scorePct >= 80
        ? 'podium'
        : scorePct >= 50
          ? 'thumbsUp'
          : 'sob';

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* Banner tóm tắt kết quả / trạng thái chấm */}
      <div className="paper-sheet rounded-[28px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-[var(--md-sys-color-primary-container)] px-3 py-1 text-xs font-bold text-[var(--md-sys-color-on-primary-container)]">
              {config.mode === 'paper'
                ? 'Chế độ Viết giấy'
                : config.mode === 'typing'
                  ? 'Chế độ Gõ tay'
                  : 'Chế độ Trắc nghiệm'}
            </span>
            <h2 className="mt-2 text-xl sm:text-2xl font-bold text-slate-900">
              {isAborted
                ? 'Kết quả tạm các câu đã làm (Lượt đã hủy)'
                : savedSession
                  ? 'Kết quả lượt chạy trạm'
                  : 'Đối chiếu đáp án & tự chấm điểm'}
            </h2>
            <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
              {config.setName} • {config.stations.length} trạm theo đúng thứ tự đã chạy
            </p>
          </div>

          <div className="flex items-center gap-3">
            <ClawdMascot variant={resultClawdVariant} className="h-16 w-16 sm:h-20 sm:w-20" />
            <div className="rounded-2xl bg-slate-900 px-5 py-3 text-center text-white shadow-sm">
              <div className="text-xs uppercase tracking-wide text-slate-300">Điểm số</div>
              <div className="text-2xl sm:text-3xl font-black tabular-nums">
                {correctCount} / {totalQuestions}
              </div>
              <div className="text-xs font-semibold text-sky-400">{scorePct}%</div>
            </div>
          </div>
        </div>

        {isAborted && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--md-sys-color-error-container)] px-4 py-3 text-[var(--md-sys-color-on-error-container)]">
            <p className="text-xs sm:text-sm font-semibold">
              Lượt thi này đã bị hủy nên kết quả chỉ dùng để xem lại ngay và không được tính vào lịch sử.
            </p>
            <MdButton variant="filled" onClick={onFinishToHome}>
              Về màn hình chính
            </MdButton>
          </div>
        )}

        {!isAborted && !savedSession && (config.mode === 'paper' || config.mode === 'typing') && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3">
            <p className="text-xs sm:text-sm text-amber-900">
              {config.mode === 'typing'
                ? 'Hệ thống đã tự động chấm theo ngữ nghĩa. Bạn có thể kiểm tra lại hoặc chỉnh Đúng/Sai rồi bấm lưu kết quả.'
                : `Đã chấm ${gradedCount} / ${totalQuestions} câu. Hãy bấm Đúng hoặc Sai cho từng câu bên dưới rồi bấm lưu kết quả.`}
            </p>
            <MdButton
              variant="filled"
              disabled={!allGraded || saving}
              onClick={handleSavePaperGrades}
            >
              <Save className="h-4 w-4" />
              {saving ? 'Đang lưu...' : 'Hoàn tất & Lưu kết quả'}
            </MdButton>
          </div>
        )}

        {!isAborted && savedSession && (
          <NewlyUnlockedBadgesBanner badges={newlyUnlockedBadges} />
        )}

        {!isAborted && savedSession && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="h-5 w-5" />
              Đã lưu kết quả vào lịch sử.
            </span>
            <div className="flex flex-wrap gap-2">
              {wrongStations.length > 0 && (
                <MdButton
                  variant="tonal"
                  onClick={handleStartReviewWrong}
                  style={
                    {
                      '--md-filled-tonal-button-container-color': '#ffe4e6',
                      '--md-filled-tonal-button-label-text-color': '#be123c',
                    } as React.CSSProperties
                  }
                >
                  <RotateCcw className="h-4 w-4" />
                  Ôn lại {wrongStations.length} trạm sai
                </MdButton>
              )}
              <MdButton variant="filled" onClick={onFinishToHome}>
                Về màn hình chính
              </MdButton>
            </div>
          </div>
        )}
      </div>

      {/* Chi tiết từng trạm theo đúng thứ tự đã chạy (ô che đã mở) */}
      <div className="space-y-5">
        {config.stations.map((ps, stIdx) => (
          <div
            key={ps.station.id}
            className="paper-sheet rounded-[28px] p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                Trạm {stIdx + 1}: {ps.station.title}
              </h3>
              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                Đã mở ô che nhãn
              </span>
            </div>

            <div className="grid gap-5 lg:grid-cols-12 items-start">
              <div className="lg:col-span-6">
                <StationImageView
                  imageId={ps.station.imageId}
                  annotations={ps.station.annotations}
                  revealMasks={true}
                  maxHeightClass="max-h-[45vh]"
                  alt={ps.station.title}
                />
              </div>

              <div className="lg:col-span-6 space-y-3">
                {ps.questions.map((pq, qIdx) => {
                  const gradeVal = grades[pq.question.id];
                  const selectedChoice = mcqSelections[pq.question.id] ?? null;

                  return (
                    <div
                      key={pq.question.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5"
                    >
                      <div className="text-xs font-bold uppercase text-slate-500">
                        Câu {qIdx + 1}
                      </div>
                      <p className="text-sm sm:text-base font-semibold text-slate-900">
                        {pq.question.prompt || `Câu hỏi ${qIdx + 1}`}
                      </p>

                      <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm">
                        <span className="font-semibold text-emerald-900">Đáp án đúng: </span>
                        <span className="font-bold text-emerald-800">
                          {pq.question.correctAnswer}
                        </span>
                        {pq.question.acceptedAnswers.length > 0 && (
                          <div className="mt-0.5 text-xs text-emerald-700">
                            Cách viết khác được chấp nhận:{' '}
                            {pq.question.acceptedAnswers.join(', ')}
                          </div>
                        )}
                      </div>

                      {config.mode === 'typing' && (
                        <div
                          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold ${
                            gradeVal
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {gradeVal ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                          ) : (
                            <XCircle className="h-4 w-4 shrink-0" />
                          )}
                          <span>
                            Bạn gõ:{' '}
                            {typedAnswers[pq.question.id]?.trim()
                              ? typedAnswers[pq.question.id]
                              : '(Bỏ trống — tính sai)'}
                          </span>
                        </div>
                      )}

                      {config.mode === 'mcq' ? (
                        <div
                          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold ${
                            gradeVal
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {gradeVal ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                          ) : (
                            <XCircle className="h-4 w-4 shrink-0" />
                          )}
                          <span>
                            Bạn chọn:{' '}
                            {selectedChoice ? selectedChoice : '(Bỏ trống — tính sai)'}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={Boolean(savedSession)}
                            onClick={() =>
                              setGrades((prev) => ({ ...prev, [pq.question.id]: true }))
                            }
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-bold transition cursor-pointer ${
                              gradeVal === true
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-emerald-50'
                            }`}
                          >
                            <Check className="h-4 w-4" />
                            Đúng
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(savedSession)}
                            onClick={() =>
                              setGrades((prev) => ({ ...prev, [pq.question.id]: false }))
                            }
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-bold transition cursor-pointer ${
                              gradeVal === false
                                ? 'border-rose-600 bg-rose-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-rose-50'
                            }`}
                          >
                            <X className="h-4 w-4" />
                            Sai
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {ps.station.explanation && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 text-sm text-sky-950">
                    <span className="font-bold">Giải thích: </span>
                    {ps.station.explanation}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {(!isAborted && !savedSession && (config.mode === 'paper' || config.mode === 'typing')) ||
      config.mode === 'paper' ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {config.mode === 'paper' ? (
            <MdButton variant="outlined" onClick={scrollToTop}>
              <ArrowUp className="h-4 w-4" />
              Về đầu trang
            </MdButton>
          ) : (
            <div />
          )}

          {!isAborted && !savedSession && (config.mode === 'paper' || config.mode === 'typing') && (
            <MdButton
              variant="filled"
              disabled={!allGraded || saving}
              onClick={handleSavePaperGrades}
            >
              <Save className="h-5 w-5" />
              {saving ? 'Đang lưu...' : `Hoàn tất & Lưu kết quả (${gradedCount}/${totalQuestions})`}
            </MdButton>
          )}
        </div>
      ) : null}

      {/* Nút nổi về đầu trang nhanh ở chế độ Viết giấy */}
      {config.mode === 'paper' && (
        <button
          type="button"
          onClick={scrollToTop}
          data-testid="paper-scroll-top-fab"
          aria-label="Về lại đầu trang"
          title="Về lại đầu trang"
          className={`fixed bottom-5 right-4 sm:bottom-7 sm:right-7 z-30 overflow-hidden inline-flex items-center gap-2 rounded-full bg-[var(--md-sys-color-primary)] px-4 py-3 text-sm font-bold text-[var(--md-sys-color-on-primary)] shadow-[0_6px_20px_rgba(0,45,115,0.35)] transition-all duration-200 hover:brightness-110 cursor-pointer ${
            showScrollTop
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 translate-y-4 pointer-events-none'
          }`}
        >
          <md-ripple />
          <ArrowUp className="h-4 w-4 shrink-0" />
          <span>Về đầu trang</span>
        </button>
      )}
    </div>
  );
};
