import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  FastForward,
  Filter,
  Flame,
  Layers,
  Play,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import {
  getReadyQuestions,
  isStationReady,
  type ActiveExamConfig,
  type ExamMode,
  type ExamSession,
  type Station,
  type StationSet,
} from '../types';
import {
  matchesStructureFilter,
  STRUCTURE_FILTER_OPTIONS,
  type StructureFilterTag,
} from '../shared/grading';
import { listAllStations, listExamSessions, listStationSets } from '../db/repository';
import { computeStudyProfile } from '../utils/achievements';
import { StudyStreakBanner } from '../components/StudyBadgesPanel';
import { shuffleArray } from '../utils/shuffle';
import {
  countReadyQuestions,
  FULL_MIX_SET_ID,
  FULL_MIX_SET_NAME,
  getFullMixReadyStations,
} from '../utils/fullMix';
import { prepareMcqStations, type ExcludedMcqQuestion } from '../utils/mcq';
import { pickOneRandomQuestionPerStation } from '../utils/typing';
import { unlockAudio } from '../utils/bell';
import { MdButton, MdSwitchControl } from '../components/md3';
import { ClawdMascot } from '../components/ClawdMascot';

interface ExamSetupPageProps {
  onStartExam: (config: ActiveExamConfig) => void;
  onGoToManage: () => void;
  onGoToHistory?: () => void;
  onGoToOnlineSubTab?: (subTab: 'daily' | 'traps') => void;
  onOpenStudyMode: (setId: string, structureFilter: StructureFilterTag) => void;
}

export const ExamSetupPage: React.FC<ExamSetupPageProps> = ({
  onStartExam,
  onGoToManage,
  onGoToHistory,
  onGoToOnlineSubTab,
  onOpenStudyMode,
}) => {
  const [sets, setSets] = useState<StationSet[]>([]);
  const [allStations, setAllStations] = useState<Station[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [selectedSetId, setSelectedSetId] = useState<string>('');
  const [structureFilter, setStructureFilter] = useState<StructureFilterTag>('all');
  const [stationCount, setStationCount] = useState<number>(10);
  const [shuffleEnabled, setShuffleEnabled] = useState<boolean>(true);
  const [oneDetailPerStation, setOneDetailPerStation] = useState<boolean>(true);
  const [fastMode, setFastMode] = useState<boolean>(false);
  const [mode, setMode] = useState<ExamMode>('paper');
  const [mcqWarning, setMcqWarning] = useState<{
    excluded: ExcludedMcqQuestion[];
    pendingConfig: ActiveExamConfig;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastSingleSetIdRef = useRef<string>('');

  const load = useCallback(async () => {
    const [sList, stList, sesList] = await Promise.all([
      listStationSets(),
      listAllStations(),
      listExamSessions(),
    ]);
    setSets(sList);
    setAllStations(stList);
    setSessions(sesList);
    if (sList.length > 0) {
      setSelectedSetId((prev) => {
        if (prev === FULL_MIX_SET_ID) return prev;
        const valid = prev && sList.some((s) => s.id === prev) ? prev : sList[0].id;
        lastSingleSetIdRef.current = valid;
        return valid;
      });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isFullMix = selectedSetId === FULL_MIX_SET_ID;

  const selectedSet = useMemo(
    () => (isFullMix ? null : sets.find((s) => s.id === selectedSetId) ?? null),
    [isFullMix, sets, selectedSetId],
  );

  const allReadyStations = useMemo(
    () => getFullMixReadyStations(sets, allStations),
    [sets, allStations],
  );

  const allReadyQuestionsCount = useMemo(
    () => countReadyQuestions(allReadyStations),
    [allReadyStations],
  );

  const setsWithReadyCount = useMemo(
    () => new Set(allReadyStations.map((st) => st.setId)).size,
    [allReadyStations],
  );

  const setStations = useMemo(
    () =>
      isFullMix
        ? allStations
        : allStations
            .filter((st) => st.setId === selectedSetId)
            .sort((a, b) => a.order - b.order),
    [allStations, isFullMix, selectedSetId],
  );

  const unfilteredReadyStations = useMemo(
    () => (isFullMix ? allReadyStations : setStations.filter(isStationReady)),
    [allReadyStations, isFullMix, setStations],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<StructureFilterTag, number> = {
      all: 0,
      vascular: 0,
      nerve: 0,
      bone: 0,
      muscle_gland: 0,
    };
    for (const st of unfilteredReadyStations) {
      for (const q of getReadyQuestions(st)) {
        counts.all++;
        for (const opt of STRUCTURE_FILTER_OPTIONS) {
          if (opt.id !== 'all' && matchesStructureFilter(q.correctAnswer, opt.id)) {
            counts[opt.id]++;
          }
        }
      }
    }
    return counts;
  }, [unfilteredReadyStations]);

  const readyStations = useMemo(() => {
    if (structureFilter === 'all') return unfilteredReadyStations;
    return unfilteredReadyStations
      .map((st) => ({
        ...st,
        questions: getReadyQuestions(st).filter((q) =>
          matchesStructureFilter(q.correctAnswer, structureFilter),
        ),
      }))
      .filter((st) => st.questions.length > 0);
  }, [unfilteredReadyStations, structureFilter]);

  const wrongStationsInSet = useMemo(
    () => readyStations.filter((st) => st.needsReview),
    [readyStations],
  );

  const allWrongStations = useMemo(
    () => allReadyStations.filter((st) => st.needsReview),
    [allReadyStations],
  );

  const quickCountPresets = useMemo(() => {
    const max = readyStations.length;
    if (max <= 1) return [];
    const base = [10, 20].filter((n) => n < max);
    return [...base, max];
  }, [readyStations.length]);

  const handleToggleFullMix = (enabled: boolean) => {
    if (enabled) {
      if (selectedSetId && selectedSetId !== FULL_MIX_SET_ID) {
        lastSingleSetIdRef.current = selectedSetId;
      }
      setSelectedSetId(FULL_MIX_SET_ID);
      setShuffleEnabled(true);
    } else {
      const fallbackId =
        lastSingleSetIdRef.current && sets.some((s) => s.id === lastSingleSetIdRef.current)
          ? lastSingleSetIdRef.current
          : (sets[0]?.id ?? '');
      setSelectedSetId(fallbackId);
    }
  };

  const handleSelectSetChange = (value: string) => {
    if (value === FULL_MIX_SET_ID) {
      handleToggleFullMix(true);
    } else {
      lastSingleSetIdRef.current = value;
      setSelectedSetId(value);
    }
  };

  useEffect(() => {
    setStationCount(readyStations.length > 0 ? Math.min(10, readyStations.length) : 1);
    setMcqWarning(null);
    setErrorMsg(null);
  }, [selectedSetId, structureFilter, readyStations.length]);

  const launchStations = async (
    targetStations: Station[],
    poolStations: Station[],
    setId: string,
    setName: string,
    isReviewSession: boolean,
  ) => {
    setErrorMsg(null);
    setMcqWarning(null);

    if (targetStations.length === 0) {
      setErrorMsg('Không có trạm hợp lệ (đã có đáp án) để bắt đầu.');
      return;
    }

    const ordered = shuffleEnabled ? shuffleArray(targetStations) : [...targetStations];
    const limited = isReviewSession
      ? ordered
      : ordered.slice(0, Math.max(1, Math.min(stationCount, ordered.length)));

    await unlockAudio();

    if (mode === 'paper' || mode === 'typing') {
      const rawPrepared = limited.map((st) => ({
        station: st,
        questions: getReadyQuestions(st).map((q) => ({ question: q })),
      }));
      const prepared = oneDetailPerStation
        ? pickOneRandomQuestionPerStation(rawPrepared)
        : rawPrepared;
      onStartExam({
        setId,
        setName,
        mode,
        isReviewSession,
        fastMode,
        stations: prepared,
      });
      return;
    }

    // Chế độ trắc nghiệm: chuẩn bị 4 lựa chọn & kiểm tra thiếu đáp án nhiễu
    const mcqResult = prepareMcqStations(limited, poolStations);

    if (mcqResult.preparedStations.length === 0) {
      setErrorMsg(
        'Không đủ đáp án nhiễu khác nhau cho bất kỳ câu hỏi nào trong lượt này (cần ít nhất 3 đáp án nhiễu khác đáp án đúng). Hãy bổ sung đáp án nhiễu hoặc chọn chế độ Viết giấy / Gõ tay.',
      );
      return;
    }

    const finalMcqStations = oneDetailPerStation
      ? pickOneRandomQuestionPerStation(mcqResult.preparedStations)
      : mcqResult.preparedStations;

    const config: ActiveExamConfig = {
      setId,
      setName,
      mode: 'mcq',
      isReviewSession,
      fastMode,
      stations: finalMcqStations,
    };

    if (mcqResult.excludedQuestions.length > 0) {
      setMcqWarning({
        excluded: mcqResult.excludedQuestions,
        pendingConfig: config,
      });
      return;
    }

    onStartExam(config);
  };

  const handleStartNormal = () => {
    if (isFullMix) {
      launchStations(allReadyStations, allStations, FULL_MIX_SET_ID, FULL_MIX_SET_NAME, false);
      return;
    }
    if (!selectedSet) return;
    launchStations(readyStations, setStations, selectedSet.id, selectedSet.name, false);
  };

  const handleStartReviewWrong = () => {
    if (!isFullMix && wrongStationsInSet.length > 0 && selectedSet) {
      launchStations(
        wrongStationsInSet,
        setStations,
        selectedSet.id,
        `Ôn trạm sai — ${selectedSet.name}`,
        true,
      );
    } else if (allWrongStations.length > 0) {
      launchStations(
        allWrongStations,
        allStations,
        'review-all',
        'Ôn lại trạm sai (Tất cả bộ)',
        true,
      );
    }
  };

  const studyProfile = useMemo(() => computeStudyProfile(sessions), [sessions]);

  if (sets.length === 0) {
    return (
      <div className="paper-sheet rounded-[28px] p-8 text-center space-y-4">
        <ClawdMascot variant="read" className="h-20 w-20 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Chưa có bộ trạm nào</h2>
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
          Hãy vào mục Quản lý bộ trạm để tạo bộ mới hoặc nhập dữ liệu.
        </p>
        <MdButton variant="filled" onClick={onGoToManage}>
          Đến Quản lý bộ trạm
        </MdButton>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <StudyStreakBanner profile={studyProfile} onOpenHistory={onGoToHistory} />

      {onGoToOnlineSubTab && (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onGoToOnlineSubTab('daily')}
            data-testid="shortcut-daily-btn"
            className="paper-sheet flex items-center justify-center gap-2 rounded-2xl px-3 py-2.5 text-xs font-extrabold text-[var(--md-sys-color-primary)] transition hover:opacity-90 cursor-pointer sm:text-sm"
          >
            <Calendar className="h-4 w-4 shrink-0" />
            <span>Thử thách Ngày</span>
          </button>
          <button
            type="button"
            onClick={() => onGoToOnlineSubTab('traps')}
            data-testid="shortcut-traps-btn"
            className="paper-sheet flex items-center justify-center gap-2 rounded-2xl px-3 py-2.5 text-xs font-extrabold text-rose-700 transition hover:opacity-90 cursor-pointer sm:text-sm"
          >
            <Flame className="h-4 w-4 shrink-0" />
            <span>Bẫy Cả Lớp</span>
          </button>
        </div>
      )}

      <div className="paper-sheet-lg rounded-[28px] p-5 sm:p-7 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Thiết lập lượt chạy trạm</h2>
            <p className="mt-1 text-sm text-slate-500">
              Mỗi trạm kéo dài đúng 45 giây. Hết giờ sẽ reo chuông và tự động chuyển trạm.
            </p>
          </div>
          <ClawdMascot variant="doctor" className="h-14 w-14 sm:h-16 sm:w-16" />
        </div>

        {/* Chọn bộ trạm */}
        <div className="space-y-2.5">
          <label htmlFor="select-set" className="block text-sm font-bold text-slate-800">
            Chọn bộ trạm
          </label>
          <select
            id="select-set"
            value={selectedSetId}
            onChange={(e) => handleSelectSetChange(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          >
            {sets.length > 1 && (
              <option value={FULL_MIX_SET_ID}>
                Trộn full — Tất cả bộ trạm ({allReadyStations.length} trạm sẵn sàng • {setsWithReadyCount} bộ)
              </option>
            )}
            {sets.map((s) => {
              const readyList = allStations.filter(
                (st) => st.setId === s.id && isStationReady(st),
              );
              const qCount = countReadyQuestions(readyList);
              return (
                <option key={s.id} value={s.id}>
                  {s.name} ({readyList.length} trạm sẵn sàng • {qCount} chi tiết)
                </option>
              );
            })}
          </select>

          {/* Chế độ trộn full: gộp toàn bộ các bộ trạm */}
          {sets.length > 1 && (
            <div
              data-testid="full-mix-card"
              className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition-colors ${
                isFullMix
                  ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/55 text-[var(--md-sys-color-on-primary-container)]'
                  : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-slate-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <Layers className="h-4 w-4 mt-0.5 shrink-0 text-[var(--md-sys-color-primary)]" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span>Chế độ trộn full</span>
                    {isFullMix && (
                      <span className="rounded-full bg-[var(--md-sys-color-primary)] px-2 py-0.5 text-[11px] font-bold text-[var(--md-sys-color-on-primary)]">
                        Đang bật
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-normal text-[var(--md-sys-color-on-surface-variant)]">
                    Gộp và xáo trộn toàn bộ {allReadyStations.length} trạm sẵn sàng ({allReadyQuestionsCount} chi tiết) từ {setsWithReadyCount} bộ trạm; trắc nghiệm lấy nhiễu cùng nhóm trên toàn kho.
                  </p>
                </div>
              </div>
              <MdSwitchControl
                checked={isFullMix}
                onChange={handleToggleFullMix}
                ariaLabel="Bật chế độ trộn full tất cả bộ trạm"
              />
            </div>
          )}

          {setStations.length > unfilteredReadyStations.length && (
            <p className="text-xs text-amber-700">
              Lưu ý: Có {setStations.length - unfilteredReadyStations.length} trạm nháp chưa có đáp
              án sẽ không được đưa vào lượt thi.
            </p>
          )}
        </div>

        {/* Lọc theo nhóm cấu trúc */}
        <div className="space-y-2">
          <span className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
            <Filter className="h-4 w-4 text-[var(--md-sys-color-primary)]" />
            Lọc theo nhóm cấu trúc
          </span>
          <div className="flex flex-wrap gap-1.5">
            {STRUCTURE_FILTER_OPTIONS.map((opt) => {
              const active = structureFilter === opt.id;
              const cnt = filterCounts[opt.id];
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={opt.id !== 'all' && cnt === 0}
                  data-testid={`offline-filter-${opt.id}`}
                  onClick={() => setStructureFilter(opt.id)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                      : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-slate-800 hover:bg-[var(--md-sys-color-primary-container)]/50'
                  }`}
                >
                  {opt.shortLabel} ({cnt})
                </button>
              );
            })}
          </div>
        </div>

        {/* Số trạm & Xáo trộn */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="station-count" className="block text-sm font-bold text-slate-800">
              Số trạm chạy (tối đa {readyStations.length})
            </label>
            <input
              id="station-count"
              type="number"
              min={1}
              max={Math.max(1, readyStations.length)}
              disabled={readyStations.length === 0}
              value={stationCount}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!Number.isNaN(val)) {
                  setStationCount(
                    Math.max(1, Math.min(readyStations.length, Math.floor(val))),
                  );
                }
              }}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-medium focus:border-sky-500 focus:outline-none"
            />
            {quickCountPresets.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {quickCountPresets.map((preset) => {
                  const active = stationCount === preset;
                  const isAll = preset === readyStations.length;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setStationCount(preset)}
                      className={`rounded-full px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                        active
                          ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                          : 'bg-[var(--md-sys-color-surface-container-low)] text-slate-700 border border-[var(--md-sys-color-outline-variant)] hover:bg-[var(--md-sys-color-primary-container)]/50'
                      }`}
                    >
                      {isAll ? `Tất cả (${preset})` : `${preset} trạm`}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-bold text-slate-800">Xáo trộn thứ tự</span>
            <div className="flex w-full items-center justify-between rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-4 py-2 text-sm font-semibold text-slate-800">
              <span className="inline-flex items-center gap-2">
                <Shuffle className="h-4 w-4 text-[var(--md-sys-color-primary)]" />
                {shuffleEnabled ? 'Đang bật xáo trộn' : 'Giữ đúng thứ tự bộ'}
              </span>
              <MdSwitchControl
                checked={shuffleEnabled}
                onChange={setShuffleEnabled}
                ariaLabel="Xáo trộn thứ tự trạm"
              />
            </div>
          </div>
        </div>

        {/* Tùy chọn 1 chi tiết ngẫu nhiên mỗi trạm */}
        <div className="space-y-2">
          <span className="block text-sm font-bold text-slate-800">Số câu hỏi trên mỗi trạm</span>
          <div className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-4 py-3 text-left text-sm font-semibold text-slate-900">
            <div>
              <div>
                {oneDetailPerStation
                  ? `Chọn ngẫu nhiên 1 chi tiết trên mỗi hình (tổng ${Math.min(stationCount, readyStations.length)} câu hỏi)`
                  : 'Hỏi toàn bộ các chi tiết của mỗi trạm'}
              </div>
              <p className="mt-0.5 text-xs font-normal text-[var(--md-sys-color-on-surface-variant)]">
                {oneDetailPerStation
                  ? 'Mỗi trạm chọn ngẫu nhiên 1 hình và 1 số đánh dấu duy nhất, đúng cấu trúc thi chạy trạm.'
                  : 'Hiển thị tất cả câu hỏi đã nhập trong từng trạm.'}
              </p>
            </div>
            <MdSwitchControl
              checked={oneDetailPerStation}
              onChange={setOneDetailPerStation}
              ariaLabel="Chọn ngẫu nhiên 1 chi tiết mỗi hình"
            />
          </div>
        </div>

        {/* Chế độ tăng tốc: cho phép skip nhanh thời gian chờ */}
        <div className="space-y-2">
          <span className="block text-sm font-bold text-slate-800">Chế độ tăng tốc</span>
          <div className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-4 py-3 text-left text-sm font-semibold text-slate-900">
            <div className="flex items-start gap-2.5">
              <FastForward className="h-4 w-4 mt-0.5 shrink-0 text-[var(--md-sys-color-primary)]" />
              <div>
                <div>{fastMode ? 'Đang bật chế độ tăng tốc' : 'Thi chuẩn 45 giây (không bỏ qua)'}</div>
                <p className="mt-0.5 text-xs font-normal text-[var(--md-sys-color-on-surface-variant)]">
                  {fastMode
                    ? 'Hiển thị nút chuyển trạm ngay để bỏ qua thời gian chờ còn lại khi đã trả lời xong.'
                    : 'Giữ đúng luật thi thật: chờ hết 45 giây để tự động chuyển trạm.'}
                </p>
              </div>
            </div>
            <MdSwitchControl
              checked={fastMode}
              onChange={setFastMode}
              ariaLabel="Bật chế độ tăng tốc bỏ qua thời gian chờ"
            />
          </div>
        </div>

        {/* Chế độ thi */}
        <div className="space-y-2">
          <span className="block text-sm font-bold text-slate-800">Chế độ chạy trạm</span>
          <div className="grid gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                setMode('paper');
                setMcqWarning(null);
              }}
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                mode === 'paper'
                  ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/50 ring-2 ring-[var(--md-sys-color-primary)]/20'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-sm font-bold text-slate-900">Viết giấy</span>
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  Mặc định
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Không có ô nhập lúc thi. Hết lượt mới hiện đáp án, mở ô che và tự chấm Đúng/Sai.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('typing');
                setMcqWarning(null);
              }}
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                mode === 'typing'
                  ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/50 ring-2 ring-[var(--md-sys-color-primary)]/20'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-sm font-bold text-slate-900">Gõ tay</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Tự nhập
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Gõ đáp án trực tiếp trong 45 giây (không lộ đúng sai lúc thi). Tự đối chiếu đáp án ở cuối lượt.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('mcq');
                setMcqWarning(null);
              }}
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                mode === 'mcq'
                  ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/50 ring-2 ring-[var(--md-sys-color-primary)]/20'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-sm font-bold text-slate-900">Trắc nghiệm</span>
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  4 lựa chọn
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Chọn đáp án trong 45 giây (không lộ đúng sai lúc thi). Chấm điểm tự động ở cuối lượt.
              </p>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        {mcqWarning && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-amber-900">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <p className="font-bold">
                  Có {mcqWarning.excluded.length} câu hỏi không đủ 3 đáp án nhiễu khác nhau và sẽ bị loại khỏi lượt Trắc nghiệm này:
                </p>
                <ul className="list-disc pl-5 text-xs space-y-1">
                  {mcqWarning.excluded.map((ex) => (
                    <li key={ex.questionId}>
                      <span className="font-semibold">{ex.stationTitle}:</span> {ex.questionPrompt}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                onClick={() => setMcqWarning(null)}
                className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="button"
                onClick={async () => {
                  await unlockAudio();
                  onStartExam(mcqWarning.pendingConfig);
                }}
                className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
              >
                Tiếp tục với {mcqWarning.pendingConfig.stations.length} trạm hợp lệ
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <MdButton
            variant="filled"
            disabled={readyStations.length === 0}
            onClick={handleStartNormal}
            className="flex-1 min-w-[200px]"
            style={{ height: '48px' }}
          >
            <Play className="h-5 w-5 fill-current" />
            Bắt đầu chạy trạm
          </MdButton>

          <MdButton
            variant="outlined"
            disabled={unfilteredReadyStations.length === 0}
            onClick={() => onOpenStudyMode(selectedSetId, structureFilter)}
            data-testid="open-study-mode-btn"
            style={{ height: '48px' }}
          >
            <BookOpen className="h-4 w-4" />
            Học hình tự do
          </MdButton>

          {(wrongStationsInSet.length > 0 || allWrongStations.length > 0) && (
            <MdButton
              variant="tonal"
              onClick={handleStartReviewWrong}
              style={
                {
                  height: '48px',
                  '--md-filled-tonal-button-container-color': '#ffe4e6',
                  '--md-filled-tonal-button-label-text-color': '#be123c',
                } as React.CSSProperties
              }
            >
              <RotateCcw className="h-4 w-4" />
              Ôn lại trạm sai (
              {wrongStationsInSet.length > 0
                ? wrongStationsInSet.length
                : allWrongStations.length}
              )
            </MdButton>
          )}
        </div>
      </div>
    </div>
  );
};
