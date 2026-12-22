import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  FileUp,
  Images,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { isStationReady, type Station, type StationSet } from '../types';
import {
  createStation,
  deleteStation,
  duplicateStation,
  listStationsBySet,
  reorderStations,
  saveImageBlob,
} from '../db/repository';
import { importExcalidrawFile } from '../utils/excalidrawImport';
import { useImageUrl } from '../hooks/useObjectUrl';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StationEditor } from '../components/StationEditor';

interface ManageStationsPageProps {
  stationSet: StationSet;
  onBack: () => void;
}

const StationThumb: React.FC<{ imageId: string | null }> = ({ imageId }) => {
  const url = useImageUrl(imageId);
  if (!url) {
    return (
      <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] text-slate-400">
        Không ảnh
      </div>
    );
  }
  return (
    <img
      src={url}
      alt="Ảnh thu nhỏ trạm"
      className="h-16 w-24 shrink-0 rounded-lg border border-slate-200 bg-white object-cover"
    />
  );
};

export const ManageStationsPage: React.FC<ManageStationsPageProps> = ({
  stationSet,
  onBack,
}) => {
  const [stations, setStations] = useState<Station[]>([]);
  const [editingStation, setEditingStation] = useState<Station | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Station | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const loadStations = useCallback(async () => {
    const list = await listStationsBySet(stationSet.id);
    setStations(list);
  }, [stationSet.id]);

  useEffect(() => {
    loadStations();
  }, [loadStations]);

  const handleCreateStation = async () => {
    const created = await createStation(stationSet.id);
    await loadStations();
    setEditingStation(created);
  };

  const handleBulkImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;

    setStatusMessage(null);
    let createdCount = 0;
    let skippedCount = 0;

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        skippedCount += 1;
        continue;
      }
      const imageId = await saveImageBlob(file);
      const cleanName = file.name.replace(/\.[^.]+$/, '') || 'Trạm ảnh mới';
      await createStation(stationSet.id, {
        title: cleanName,
        imageId,
        questions: [],
      });
      createdCount += 1;
    }

    await loadStations();
    e.target.value = '';

    if (createdCount > 0) {
      setStatusMessage({
        type: skippedCount > 0 ? 'warning' : 'success',
        text:
          `Đã tạo ${createdCount} trạm nháp từ ảnh.` +
          (skippedCount > 0 ? ` (Bỏ qua ${skippedCount} file không phải ảnh).` : '') +
          ' Hãy bổ sung đáp án để đưa vào lượt thi.',
      });
    } else {
      setStatusMessage({
        type: 'error',
        text: 'Không có file ảnh hợp lệ nào được chọn.',
      });
    }
  };

  const handleExcalidrawUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setStatusMessage(null);

    try {
      const result = await importExcalidrawFile(file);
      for (const draft of result.drafts) {
        const imageId = await saveImageBlob(draft.blob);
        await createStation(stationSet.id, {
          title: draft.title,
          imageId,
          questions: [],
        });
      }
      await loadStations();
      const warningSuffix =
        result.warnings.length > 0 ? ` Cảnh báo: ${result.warnings.join(' ')}` : '';
      setStatusMessage({
        type: result.warnings.length > 0 ? 'warning' : 'success',
        text: `Đã nhập ${result.drafts.length} trạm nháp từ "${file.name}".${warningSuffix}`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể nhập file Excalidraw. Vui lòng kiểm tra lại định dạng file.',
      });
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= stations.length) return;
    const ids = stations.map((s) => s.id);
    const temp = ids[index];
    ids[index] = ids[targetIndex];
    ids[targetIndex] = temp;
    await reorderStations(ids);
    await loadStations();
  };

  const handleDuplicate = async (station: Station) => {
    await duplicateStation(station.id);
    await loadStations();
    setStatusMessage({
      type: 'success',
      text: `Đã nhân bản trạm "${station.title}".`,
    });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await deleteStation(deleteTarget.id);
    setDeleteTarget(null);
    await loadStations();
  };

  if (editingStation) {
    return (
      <StationEditor
        station={editingStation}
        onSaved={async () => {
          setEditingStation(null);
          await loadStations();
          setStatusMessage({ type: 'success', text: 'Đã lưu thay đổi của trạm.' });
        }}
        onCancel={() => setEditingStation(null)}
      />
    );
  }

  const readyCount = stations.filter(isStationReady).length;
  const draftCount = stations.length - readyCount;

  return (
    <div className="paper-sheet rounded-[28px] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Tất cả bộ trạm
          </button>
          <h2 className="text-xl font-bold text-slate-900">{stationSet.name}</h2>
          <p className="text-xs text-slate-500">
            Tổng {stations.length} trạm • {readyCount} sẵn sàng thi • {draftCount} trạm nháp
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCreateStation}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Thêm trạm
          </button>

          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Images className="h-4 w-4" />
            Tải nhiều ảnh
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleBulkImageUpload}
              className="hidden"
            />
          </label>

          <label
            className={`inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer ${
              importing ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <FileUp className="h-4 w-4" />
            {importing ? 'Đang dựng hình...' : 'Nhập .excalidraw / .excalidrawlib'}
            <input
              type="file"
              accept=".excalidraw,.excalidrawlib,.json"
              onChange={handleExcalidrawUpload}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            statusMessage.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : statusMessage.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {stations.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-700">Bộ này chưa có trạm nào</p>
          <p className="text-xs text-slate-500">
            Bạn có thể thêm từng trạm, tải nhiều ảnh cùng lúc hoặc nhập từ file Excalidraw.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {stations.map((st, idx) => {
            const ready = isStationReady(st);
            return (
              <div
                key={st.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                    {idx + 1}
                  </span>
                  <StationThumb imageId={st.imageId} />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-slate-900">
                        {st.title}
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          ready
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ready ? 'Sẵn sàng' : 'Nháp'}
                      </span>
                      {st.needsReview && (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          Cần ôn lại ({st.consecutiveCorrect}/2)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {st.questions.length} câu hỏi • {st.annotations.length} chú thích trên ảnh
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                    title="Chuyển lên"
                    aria-label="Chuyển trạm lên"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === stations.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                    title="Chuyển xuống"
                    aria-label="Chuyển trạm xuống"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingStation(st)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicate(st)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Nhân bản
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(st)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa trạm?"
        message={`Bạn có chắc muốn xóa trạm "${deleteTarget?.title}"? Hành động này không thể hoàn tác.`}
        confirmLabel="Xóa trạm"
        danger
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
