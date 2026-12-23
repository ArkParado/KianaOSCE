import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Filter,
  Play,
  Search,
  Shuffle,
} from 'lucide-react';
import { listAllStations, listStationSets, updateStation } from '../db/repository';
import {
  getStructureFilterTagForAnswer,
  matchesStructureFilter,
  STRUCTURE_FILTER_OPTIONS,
  type StructureFilterTag,
} from '../shared/grading';
import {
  getReadyQuestions,
  isStationReady,
  type Station,
  type StationSet,
} from '../types';
import { FULL_MIX_SET_ID, getFullMixReadyStations } from '../utils/fullMix';
import { shuffleArray } from '../utils/shuffle';
import { StationImageView } from '../components/StationImageView';
import { ClawdMascot } from '../components/ClawdMascot';
import { MdButton } from '../components/md3';

interface StudyModePageProps {
  initialSetId?: string;
  initialStructureFilter?: StructureFilterTag;
  onBack: () => void;
  onStartExamFromSet: (setId: string) => void;
}

const FILTER_BADGE_CLASS: Record<Exclude<StructureFilterTag, 'all'>, string> = {
  vascular: 'bg-rose-100 text-rose-800',
  nerve: 'bg-amber-100 text-amber-900',
  bone: 'bg-slate-200 text-slate-800',
  muscle_gland: 'bg-emerald-100 text-emerald-800',
};

export const StudyModePage: React.FC<StudyModePageProps> = ({
  initialSetId = '',
  initialStructureFilter = 'all',
  onBack,
  onStartExamFromSet,
}) => {
  const [sets, setSets] = useState<StationSet[]>([]);
  const [allStations, setAllStations] = useState<Station[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string>(initialSetId);
  const [structureFilter, setStructureFilter] =
    useState<StructureFilterTag>(initialStructureFilter);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [showImageMasks, setShowImageMasks] = useState<boolean>(false);
  const [shuffledIds, setShuffledIds] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    const [sList, stList] = await Promise.all([listStationSets(), listAllStations()]);
    setSets(sList);
    setAllStations(stList);
    setSelectedSetId((prev) => {
      if (prev === FULL_MIX_SET_ID) return prev;
      if (prev && sList.some((s) => s.id === prev)) return prev;
      return sList[0]?.id ?? '';
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const baseStations = useMemo(() => {
    const isFullMix = selectedSetId === FULL_MIX_SET_ID;
    const raw = isFullMix
      ? getFullMixReadyStations(sets, allStations)
      : allStations
          .filter((st) => st.setId === selectedSetId && isStationReady(st))
          .sort((a, b) => a.order - b.order);

    if (structureFilter === 'all') return raw;
    return raw.filter((st) =>
      getReadyQuestions(st).some((q) => matchesStructureFilter(q.correctAnswer, structureFilter)),
    );
  }, [sets, allStations, selectedSetId, structureFilter]);

  const orderedStations = useMemo(() => {
    if (!shuffledIds) return baseStations;
    const byId = new Map(baseStations.map((s) => [s.id, s]));
    const ordered = shuffledIds.map((id) => byId.get(id)).filter((x): x is Station => Boolean(x));
    const missing = baseStations.filter((s) => !shuffledIds.includes(s.id));
    return [...ordered, ...missing];
  }, [baseStations, shuffledIds]);

  const safeIndex =
    orderedStations.length === 0 ? 0 : Math.max(0, Math.min(currentIndex, orderedStations.length - 1));
  const currentStation = orderedStations[safeIndex] ?? null;

  useEffect(() => {
    setCurrentIndex(0);
    setRevealedIds(new Set());
  }, [selectedSetId, structureFilter]);

  const currentQuestions = useMemo(() => {
    if (!currentStation) return [];
    const base = getReadyQuestions(currentStation);
    const byFilter =
      structureFilter === 'all'
        ? base
        : base.filter((q) => matchesStructureFilter(q.correctAnswer, structureFilter));
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byFilter;
    return byFilter.filter(
      (item) =>
        item.prompt.toLowerCase().includes(q) ||
        item.correctAnswer.toLowerCase().includes(q) ||
        item.acceptedAnswers.some((a) => a.toLowerCase().includes(q)),
    );
  }, [currentStation, structureFilter, searchQuery]);

  const allRevealed =
    currentQuestions.length > 0 && currentQuestions.every((q) => revealedIds.has(q.id));

  const toggleRevealOne = (questionId: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  };

  const toggleRevealAll = useCallback(() => {
    if (currentQuestions.length === 0) return;
    setRevealedIds((prev) => {
      const next = new Set(prev);
      const everyShown = currentQuestions.every((q) => next.has(q.id));
      for (const q of currentQuestions) {
        if (everyShown) next.delete(q.id);
        else next.add(q.id);
      }
      return next;
    });
  }, [currentQuestions]);

  const goPrev = useCallback(() => {
    setCurrentIndex((i) => Math.max(0, i - 1));
    setRevealedIds(new Set());
  }, []);

  const goNext = useCallback(() => {
    setCurrentIndex((i) => Math.min(Math.max(0, orderedStations.length - 1), i + 1));
    setRevealedIds(new Set());
  }, [orderedStations.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[data-testid="image-zoom-lightbox"]')) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.code === 'Space') {
        e.preventDefault();
        toggleRevealAll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext, toggleRevealAll]);

  const handleToggleNeedsReview = async () => {
    if (!currentStation) return;
    const nextFlag = !currentStation.needsReview;
    await updateStation(currentStation.id, {
      needsReview: nextFlag,
      consecutiveCorrect: 0,
    });
    setAllStations((prev) =>
      prev.map((s) =>
        s.id === currentStation.id ? { ...s, needsReview: nextFlag, consecutiveCorrect: 0 } : s,
      ),
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:px-4" data-testid="study-mode-page">
      {/* Thanh điều khiển trên cùng */}
      <section className="paper-sheet-lg rounded-[28px] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại
            </button>
            <div>
              <h2 className="text-base font-black text-[var(--md-sys-color-on-surface)] sm:text-lg">
                Học hình tự do (Flashcard)
              </h2>
              <p className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                Không tính giờ • Phím tắt: <strong>← / →</strong> đổi hình, <strong>Space</strong>{' '}
                lật tất cả
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShuffledIds(shuffleArray(baseStations.map((s) => s.id)));
                setCurrentIndex(0);
                setRevealedIds(new Set());
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              Trộn hình
            </button>
            <MdButton
              variant="filled"
              onClick={() => onStartExamFromSet(selectedSetId)}
              style={{ height: '36px' }}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Vào thi 45s
            </MdButton>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <select
            aria-label="Chọn bộ trạm để học tự do"
            value={selectedSetId}
            onChange={(e) => {
              setSelectedSetId(e.target.value);
              setShuffledIds(null);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 md:col-span-5"
          >
            {sets.length > 1 && (
              <option value={FULL_MIX_SET_ID}>Trộn full — Tất cả bộ trạm</option>
            )}
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="relative md:col-span-7">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nhanh tên chi tiết trên hình hiện tại..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs font-medium text-slate-900 focus:border-[var(--md-sys-color-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--md-sys-color-on-surface-variant)]">
            <Filter className="h-3 w-3" />
            Lọc:
          </span>
          {STRUCTURE_FILTER_OPTIONS.map((opt) => {
            const active = structureFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStructureFilter(opt.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                  active
                    ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                    : 'border-[var(--md-sys-color-outline-variant)] bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>
      </section>

      {!currentStation ? (
        <div className="paper-sheet rounded-[28px] p-10 text-center space-y-3">
          <ClawdMascot variant="think" className="mx-auto h-20 w-20" />
          <p className="text-sm font-bold text-slate-700">
            Không có hình nào khớp bộ lọc nhóm cấu trúc hiện tại.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          {/* Cột trái: Ảnh phóng to 500% */}
          <section className="paper-sheet-lg rounded-[28px] p-4 sm:p-5 lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="rounded-full bg-[var(--md-sys-color-primary-container)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--md-sys-color-on-primary-container)]">
                  Hình {safeIndex + 1} / {orderedStations.length}
                </span>
                <h3 className="mt-1 text-base font-extrabold text-slate-900">
                  {currentStation.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={handleToggleNeedsReview}
                data-testid="study-bookmark-review-btn"
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  currentStation.needsReview
                    ? 'border-rose-400 bg-rose-100 text-rose-800'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark
                  className={`h-3.5 w-3.5 ${currentStation.needsReview ? 'fill-rose-600' : ''}`}
                />
                {currentStation.needsReview ? 'Đã đánh dấu cần ôn' : 'Đánh dấu cần ôn'}
              </button>
            </div>

            <StationImageView
              imageId={currentStation.imageId}
              annotations={currentStation.annotations}
              revealMasks={!showImageMasks}
              maxHeightClass="max-h-[60vh]"
              alt={currentStation.title}
              enableZoom
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeIndex <= 0}
                  onClick={goPrev}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Hình trước
                </button>
                <button
                  type="button"
                  disabled={safeIndex >= orderedStations.length - 1}
                  onClick={goNext}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 disabled:opacity-40 cursor-pointer"
                >
                  Hình sau
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {currentStation.annotations.some((a) => a.type === 'mask') && (
                <button
                  type="button"
                  onClick={() => setShowImageMasks((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  {showImageMasks ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {showImageMasks ? 'Mở ô che nhãn' : 'Che ô nhãn'}
                </button>
              )}
            </div>
          </section>

          {/* Cột phải: Thẻ lật từng chi tiết */}
          <section className="paper-sheet-lg rounded-[28px] p-4 sm:p-5 lg:col-span-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--md-sys-color-outline-variant)] pb-3">
              <h3 className="text-sm font-extrabold text-slate-900 sm:text-base">
                Danh sách chi tiết ({currentQuestions.length})
              </h3>
              <button
                type="button"
                onClick={toggleRevealAll}
                data-testid="study-toggle-all-btn"
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary-container)] px-3 py-1.5 text-xs font-extrabold text-[var(--md-sys-color-on-primary-container)] cursor-pointer"
              >
                {allRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {allRevealed ? 'Ẩn tất cả' : 'Hiện tất cả'}
              </button>
            </div>

            {currentQuestions.length === 0 ? (
              <p className="py-8 text-center text-xs font-medium text-slate-500">
                Không có chi tiết nào khớp từ khóa tìm kiếm.
              </p>
            ) : (
              <div className="space-y-2 max-h-[64vh] overflow-y-auto pr-1">
                {currentQuestions.map((q) => {
                  const revealed = revealedIds.has(q.id);
                  const tag = getStructureFilterTagForAnswer(q.correctAnswer);
                  const tagLabel =
                    STRUCTURE_FILTER_OPTIONS.find((o) => o.id === tag)?.shortLabel ?? '';
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => toggleRevealOne(q.id)}
                      className={`flex w-full flex-col gap-1 rounded-2xl border px-3.5 py-3 text-left transition cursor-pointer ${
                        revealed
                          ? 'border-emerald-300 bg-emerald-50/65'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-700">{q.prompt}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${FILTER_BADGE_CLASS[tag]}`}
                        >
                          {tagLabel}
                        </span>
                      </div>
                      {revealed ? (
                        <div className="pt-0.5">
                          <div className="text-sm font-black text-emerald-900">
                            {q.correctAnswer}
                          </div>
                          {q.acceptedAnswers.length > 0 && (
                            <div className="text-[11px] font-medium text-emerald-800/80">
                              Chấp nhận: {q.acceptedAnswers.join(' • ')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs font-semibold italic text-slate-400">
                          Chạm để lật đáp án...
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {currentStation.explanation.trim() && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
                <strong className="block mb-0.5">Ghi chú giải thích:</strong>
                {currentStation.explanation}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
