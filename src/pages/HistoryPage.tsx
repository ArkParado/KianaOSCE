import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, Trash2, XCircle } from 'lucide-react';
import type { ExamSession } from '../types';
import { deleteExamSession, listExamSessions } from '../db/repository';
import { ScoreChart } from '../components/ScoreChart';
import { StationImageView } from '../components/StationImageView';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ClawdMascot } from '../components/ClawdMascot';

export const HistoryPage: React.FC = () => {
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<ExamSession | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamSession | null>(null);

  const loadSessions = useCallback(async () => {
    const list = await listExamSessions();
    setSessions(list);
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteExamSession(deleteTarget.id);
    if (selectedSession?.id === deleteTarget.id) {
      setSelectedSession(null);
    }
    setDeleteTarget(null);
    await loadSessions();
  };

  if (selectedSession) {
    const pct =
      selectedSession.totalQuestions > 0
        ? Math.round((selectedSession.correctCount / selectedSession.totalQuestions) * 100)
        : 0;

    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setSelectedSession(null)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại lịch sử
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{selectedSession.setName}</h2>
            <p className="text-xs text-slate-500 mt-1">
              {new Date(selectedSession.completedAt).toLocaleString('vi-VN')} • Chế độ{' '}
              {selectedSession.mode === 'paper'
                ? 'Viết giấy'
                : selectedSession.mode === 'typing'
                  ? 'Gõ tay'
                  : 'Trắc nghiệm'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900 px-4 py-2 text-center text-white">
            <div className="text-xl font-black">
              {selectedSession.correctCount}/{selectedSession.totalQuestions}
            </div>
            <div className="text-xs text-sky-400 font-semibold">{pct}%</div>
          </div>
        </div>

        <div className="space-y-4">
          {selectedSession.stationResults.map((sr, idx) => (
            <div
              key={`${sr.stationId}-${idx}`}
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
            >
              <h3 className="text-base font-bold text-slate-900">
                Trạm {idx + 1}: {sr.stationTitle}
              </h3>

              <div className="grid gap-4 lg:grid-cols-12 items-start">
                <div className="lg:col-span-5">
                  <StationImageView
                    imageId={sr.imageId}
                    annotations={sr.annotations}
                    revealMasks={true}
                    maxHeightClass="max-h-[40vh]"
                    alt={sr.stationTitle}
                  />
                </div>
                <div className="lg:col-span-7 space-y-3">
                  {sr.questionResults.map((qr, qIdx) => (
                    <div
                      key={`${qr.questionId}-${qIdx}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          Câu {qIdx + 1}: {qr.prompt || '(Không có nội dung câu hỏi)'}
                        </p>
                        {qr.isCorrect ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Đúng
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                            <XCircle className="h-3.5 w-3.5" />
                            Sai
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-emerald-800">
                        <strong>Đáp án đúng:</strong> {qr.correctAnswer}
                        {qr.acceptedAnswers.length > 0
                          ? ` (${qr.acceptedAnswers.join(', ')})`
                          : ''}
                      </p>
                      {selectedSession.mode === 'mcq' && (
                        <p className="text-xs text-slate-600">
                          <strong>Đã chọn:</strong> {qr.selectedAnswer ?? '(Bỏ trống)'}
                        </p>
                      )}
                      {selectedSession.mode === 'typing' && (
                        <p className="text-xs text-slate-600">
                          <strong>Đã gõ:</strong> {qr.typedAnswer?.trim() || '(Bỏ trống)'}
                        </p>
                      )}
                    </div>
                  ))}
                  {sr.explanation && (
                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs sm:text-sm text-sky-950">
                      <strong>Giải thích:</strong> {sr.explanation}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="paper-sheet rounded-[28px] p-5 sm:p-6 space-y-6">
      <ScoreChart sessions={sessions} />

      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Danh sách lượt thi ({sessions.length})
        </h2>

        {sessions.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 space-y-3">
            <ClawdMascot variant="read" className="h-20 w-20 mx-auto" />
            <p>
              Chưa có lượt thi nào được lưu. Kết quả sẽ xuất hiện ở đây sau khi bạn hoàn thành và chấm xong lượt chạy trạm.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => {
              const pct =
                s.totalQuestions > 0
                  ? Math.round((s.correctCount / s.totalQuestions) * 100)
                  : 0;
              return (
                <div
                  key={s.id}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900">
                        {s.setName}
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {s.mode === 'paper'
                          ? 'Viết giấy'
                          : s.mode === 'typing'
                            ? 'Gõ tay'
                            : 'Trắc nghiệm'}
                      </span>
                      {s.isReviewSession && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          Ôn trạm sai
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {new Date(s.completedAt).toLocaleString('vi-VN')} • {s.stationOrder.length}{' '}
                      trạm
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-base font-black text-slate-900 tabular-nums">
                        {s.correctCount}/{s.totalQuestions}
                      </div>
                      <div className="text-xs font-semibold text-sky-700">{pct}%</div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedSession(s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Chi tiết
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label="Xóa lượt thi"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa lượt thi khỏi lịch sử?"
        message={`Bạn có chắc muốn xóa lượt thi "${deleteTarget?.setName}" không?`}
        confirmLabel="Xóa"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
