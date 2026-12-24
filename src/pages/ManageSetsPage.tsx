import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { isStationReady, type Station, type StationSet } from '../types';
import {
  createStationSet,
  deleteStationSet,
  duplicateStationSet,
  listAllStations,
  listStationSets,
  reorderStationSets,
  updateStationSet,
} from '../db/repository';
import { exportAllData, importAllData } from '../db/backup';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ManageStationsPage } from './ManageStationsPage';

export const ManageSetsPage: React.FC = () => {
  const [sets, setSets] = useState<StationSet[]>([]);
  const [allStations, setAllStations] = useState<Station[]>([]);
  const [selectedSet, setSelectedSet] = useState<StationSet | null>(null);
  const [newSetName, setNewSetName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingText, setRenamingText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StationSet | null>(null);
  const [pendingImportJson, setPendingImportJson] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadData = useCallback(async () => {
    const [sList, stList] = await Promise.all([listStationSets(), listAllStations()]);
    setSets(sList);
    setAllStations(stList);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateSet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSetName.trim()) return;
    await createStationSet(newSetName.trim());
    setNewSetName('');
    await loadData();
    setNotice({ type: 'success', text: 'Đã tạo bộ trạm mới.' });
  };

  const handleSaveRename = async (id: string) => {
    if (!renamingText.trim()) return;
    await updateStationSet(id, { name: renamingText.trim() });
    setRenamingId(null);
    await loadData();
  };

  const handleMoveSet = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= sets.length) return;
    const ids = sets.map((s) => s.id);
    const tmp = ids[index];
    ids[index] = ids[target];
    ids[target] = tmp;
    await reorderStationSets(ids);
    await loadData();
  };

  const handleDuplicateSet = async (setItem: StationSet) => {
    await duplicateStationSet(setItem.id);
    await loadData();
    setNotice({ type: 'success', text: `Đã nhân bản bộ "${setItem.name}".` });
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await deleteStationSet(deleteTarget.id);
    setDeleteTarget(null);
    await loadData();
    setNotice({ type: 'success', text: 'Đã xóa bộ trạm.' });
  };

  const handleExportBackup = async () => {
    try {
      const payload = await exportAllData();
      const json = JSON.stringify(payload);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `chay-tram-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setNotice({
        type: 'success',
        text: `Đã xuất sao lưu (${payload.stationSets.length} bộ, ${payload.stations.length} trạm, ${payload.images.length} ảnh, ${payload.examSessions.length} lượt thi).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Lỗi khi xuất sao lưu.',
      });
    }
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setPendingImportJson(text);
    } catch {
      setNotice({ type: 'error', text: 'Không thể đọc file sao lưu.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImportJson) return;
    try {
      const res = await importAllData(pendingImportJson);
      setPendingImportJson(null);
      await loadData();
      setNotice({
        type: 'success',
        text: `Đã khôi phục thành công: ${res.setsCount} bộ, ${res.stationsCount} trạm, ${res.imagesCount} ảnh, ${res.sessionsCount} lượt thi.`,
      });
    } catch (err) {
      setPendingImportJson(null);
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'File sao lưu không hợp lệ.',
      });
    }
  };

  if (selectedSet) {
    return (
      <ManageStationsPage
        stationSet={selectedSet}
        onBack={() => {
          setSelectedSet(null);
          loadData();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Tạo bộ trạm mới & Sao lưu */}
      <div className="grid gap-4 lg:grid-cols-3">
        <form
          onSubmit={handleCreateSet}
          className="paper-sheet lg:col-span-2 rounded-[28px] p-5 space-y-3"
        >
          <h2 className="text-base font-bold text-slate-900">Tạo bộ trạm mới</h2>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newSetName}
              onChange={(e) => setNewSetName(e.target.value)}
              placeholder="Nhập tên bộ trạm (VD: Giải phẫu chi trên)..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--md-sys-color-primary)] px-4 py-2.5 text-sm font-bold text-[var(--md-sys-color-on-primary)] hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Thêm bộ
            </button>
          </div>
        </form>

        <div className="paper-sheet rounded-[28px] p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900">Sao lưu & Khôi phục</h2>
          <p className="text-xs text-slate-500">
            Xuất hoặc nhập toàn bộ bộ trạm, ảnh và lịch sử thi ra một file duy nhất.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Xuất file
            </button>
            <label className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer">
              <Upload className="h-4 w-4" />
              Nhập file
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleSelectImportFile}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            notice.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Danh sách bộ trạm */}
      <div className="paper-sheet rounded-[28px] p-5 space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Danh sách bộ trạm ({sets.length})
        </h2>

        {sets.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            Chưa có bộ trạm nào. Hãy tạo bộ trạm đầu tiên ở trên.
          </div>
        ) : (
          <div className="space-y-3">
            {sets.map((s, idx) => {
              const setStations = allStations.filter((st) => st.setId === s.id);
              const readyCount = setStations.filter(isStationReady).length;
              const draftCount = setStations.length - readyCount;
              const reviewCount = setStations.filter((st) => st.needsReview && isStationReady(st)).length;

              return (
                <div
                  key={s.id}
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {renamingId === s.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={renamingText}
                          onChange={(e) => setRenamingText(e.target.value)}
                          className="rounded-lg border border-sky-400 px-3 py-1.5 text-sm focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRename(s.id)}
                          className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          Lưu
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{s.name}</h3>
                        {s.isSample && (
                          <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                            Dữ liệu mẫu
                          </span>
                        )}
                      </div>
                    )}
                    <p className="text-xs text-slate-500">
                      {setStations.length} trạm ({readyCount} sẵn sàng, {draftCount} nháp)
                      {reviewCount > 0 ? ` • ${reviewCount} trạm cần ôn lại` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveSet(idx, -1)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                      aria-label="Chuyển bộ lên"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sets.length - 1}
                      onClick={() => handleMoveSet(idx, 1)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                      aria-label="Chuyển bộ xuống"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedSet(s)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--md-sys-color-primary)] px-3 py-2 text-xs font-bold text-[var(--md-sys-color-on-primary)] hover:opacity-90 cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Mở trạm
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(s.id);
                        setRenamingText(s.name);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Đổi tên
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateSet(s)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Nhân bản
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(s)}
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
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa bộ trạm?"
        message={`Xóa bộ "${deleteTarget?.name}" sẽ xóa toàn bộ các trạm bên trong. Bạn có chắc chắn không?`}
        confirmLabel="Xóa bộ"
        danger
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingImportJson)}
        title="Khôi phục từ file sao lưu?"
        message="Dữ liệu hiện tại trên trình duyệt (bộ trạm, ảnh và lịch sử thi) sẽ được thay thế bằng dữ liệu trong file sao lưu."
        confirmLabel="Khôi phục dữ liệu"
        danger
        onConfirm={handleConfirmImport}
        onCancel={() => setPendingImportJson(null)}
      />
    </div>
  );
};
