import React, { useCallback, useEffect, useState } from 'react';
import { Flame, Play, RefreshCw } from 'lucide-react';
import type { CrowdTrapItem } from '../shared/onlineProtocol';
import { getReadySpecsForDeck } from '../shared/defaultCatalog';
import { classifyStructureCategory, buildMcqChoices, type CatalogAnswerPoolEntry } from '../shared/grading';
import { generateId, type ActiveExamConfig, type PreparedExamStation } from '../types';
import { listAllStations } from '../db/repository';
import { resolveOnlineImageUrl } from './onlineConfig';
import { fetchCrowdTraps } from './backendApi';
import { StationImageView } from '../components/StationImageView';
import { ClawdMascot } from '../components/ClawdMascot';
import { MdButton } from '../components/md3';

interface CrowdTrapsPanelProps {
  serverUrl: string;
  onStartTrapExam?: (config: ActiveExamConfig) => void;
}

export const CrowdTrapsPanel: React.FC<CrowdTrapsPanelProps> = ({
  serverUrl,
  onStartTrapExam,
}) => {
  const [items, setItems] = useState<CrowdTrapItem[]>([]);
  const [totalRecorded, setTotalRecorded] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [starting, setStarting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadTraps = useCallback(async () => {
    if (!serverUrl) {
      setError('Chưa cấu hình địa chỉ máy chủ.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCrowdTraps(serverUrl, 20, 1);
      setItems(data.items);
      setTotalRecorded(data.totalRecordedAnswers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được thống kê.');
    } finally {
      setLoading(false);
    }
  }, [serverUrl]);

  useEffect(() => {
    void loadTraps();
  }, [loadTraps]);

  const handlePracticeTraps = async () => {
    if (!onStartTrapExam || items.length === 0 || starting) return;
    setStarting(true);
    try {
      const localStations = await listAllStations();
      const byTitle = new Map(
        localStations.map((st) => [st.title.trim().toLowerCase(), st]),
      );
      const specs = getReadySpecsForDeck('full_mix');
      const specByPath = new Map(specs.map((s) => [s.imagePath, s]));
      const pool: CatalogAnswerPoolEntry[] = [];
      for (const sp of specs) {
        for (const it of sp.items) {
          pool.push({
            answer: it.answer,
            acceptedAnswers: it.accepted ?? [],
            stationKey: sp.imagePath,
            category: classifyStructureCategory(it.answer),
          });
        }
      }

      const picked = items.slice(0, 10);
      const prepared: PreparedExamStation[] = [];

      for (const trap of picked) {
        const localMatch = byTitle.get(trap.stationTitle.trim().toLowerCase());
        const spec = specByPath.get(trap.imagePath);
        const itemSpec = spec?.items.find((x) => x.num === trap.detailNum);
        const prompt =
          itemSpec?.prompt?.trim() || `Chi tiết số (${trap.detailNum}) là cấu trúc nào?`;
        const accepted = itemSpec?.accepted ?? [];
        const choices = buildMcqChoices(
          trap.correctAnswer,
          accepted,
          trap.imagePath,
          pool,
          Math.random,
        );

        prepared.push({
          station: {
            id: localMatch?.id ?? `trap-${trap.itemKey}`,
            setId: localMatch?.setId ?? 'crowd-traps',
            order: prepared.length,
            title: `${trap.stationTitle} — Chi tiết (${trap.detailNum})`,
            imageId: localMatch?.imageId ?? null,
            annotations: localMatch?.annotations ?? [],
            questions: [
              {
                id: generateId(),
                prompt,
                correctAnswer: trap.correctAnswer,
                acceptedAnswers: accepted,
                distractors: choices.filter((c) => c !== trap.correctAnswer),
              },
            ],
            explanation: `Tỷ lệ sai cộng đồng: ${trap.wrongCount}/${trap.totalAttempts} lượt (${trap.wrongRatePercent}%).`,
            needsReview: false,
            consecutiveCorrect: 0,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          },
          questions: [
            {
              question: {
                id: generateId(),
                prompt,
                correctAnswer: trap.correctAnswer,
                acceptedAnswers: accepted,
                distractors: choices.filter((c) => c !== trap.correctAnswer),
              },
              choices,
            },
          ],
        });
      }

      onStartTrapExam({
        setId: 'crowd-traps',
        setName: 'Luyện Top Câu Bẫy Cộng Đồng',
        mode: 'mcq',
        isReviewSession: false,
        stations: prepared,
      });
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="paper-sheet-lg rounded-[28px] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-rose-100">
              <Flame className="h-9 w-9 text-rose-600" />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-3 py-0.5 text-xs font-extrabold text-rose-800">
                Thống kê ẩn danh toàn lớp
              </span>
              <h2 className="mt-1 text-xl font-black text-[var(--md-sys-color-on-surface)] sm:text-2xl">
                Bản Đồ Chi Tiết Hay Sai Nhất
              </h2>
              <p className="mt-1 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                Tổng hợp hoàn toàn ẩn danh từ các lượt Thi đấu Online và Thử thách Ngày (
                <strong>{totalRecorded.toLocaleString('vi-VN')}</strong> lượt trả lời đã ghi nhận).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadTraps()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-3.5 py-2 text-xs font-bold text-[var(--md-sys-color-on-surface)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
            {onStartTrapExam && items.length > 0 && (
              <MdButton
                variant="filled"
                disabled={starting}
                onClick={handlePracticeTraps}
                data-testid="practice-crowd-traps-btn"
              >
                <Play className="mr-1.5 inline h-4 w-4" />
                Luyện {Math.min(10, items.length)} câu bẫy
              </MdButton>
            )}
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-[var(--md-sys-color-error-container)] px-4 py-2.5 text-xs font-bold text-[var(--md-sys-color-on-error-container)]">
            {error}
          </div>
        )}
      </section>

      {items.length === 0 && !loading ? (
        <div className="paper-sheet rounded-[28px] p-10 text-center space-y-3">
          <ClawdMascot variant="think" className="mx-auto h-20 w-20" />
          <p className="text-sm font-bold text-[var(--md-sys-color-on-surface)]">
            Chưa có dữ liệu thống kê bẫy cộng đồng
          </p>
          <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
            Hãy thử làm 1 lượt Thử thách Ngày hoặc kết thúc 1 phòng Thi đấu Online — hệ thống sẽ tự
            tổng hợp các chi tiết hay sai nhất vào đây!
          </p>
        </div>
      ) : (
        <div
          data-testid="crowd-traps-grid"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {items.map((trap, idx) => (
            <article
              key={trap.itemKey}
              className="paper-sheet flex flex-col justify-between rounded-[24px] p-4 space-y-2.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-extrabold text-[var(--md-sys-color-primary)]">
                    <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                      #{idx + 1}
                    </span>
                    Số ({trap.detailNum})
                  </span>
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-black text-rose-800 tabular-nums">
                    {trap.wrongCount}/{trap.totalAttempts} sai ({trap.wrongRatePercent}%)
                  </span>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-rose-100">
                  <div
                    className="h-full rounded-full bg-rose-600"
                    style={{ width: `${trap.wrongRatePercent}%` }}
                  />
                </div>

                <div className="mt-2.5">
                  <StationImageView
                    imageId={null}
                    directSrc={resolveOnlineImageUrl(trap.imagePath, serverUrl)}
                    annotations={[]}
                    revealMasks
                    maxHeightClass="max-h-36"
                    alt={`${trap.stationTitle} — Chi tiết (${trap.detailNum})`}
                    enableZoom
                  />
                </div>
              </div>

              <div>
                <p className="text-[11px] font-semibold text-[var(--md-sys-color-on-surface-variant)] line-clamp-1">
                  {trap.stationTitle}
                </p>
                <p className="mt-0.5 text-sm font-black text-[var(--md-sys-color-on-surface)]">
                  {trap.correctAnswer}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
