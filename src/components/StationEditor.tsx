import React, { useState } from 'react';
import { ArrowLeft, ImagePlus, Plus, Save, Trash2 } from 'lucide-react';
import {
  generateId,
  isStationReady,
  type ImageAnnotation,
  type Question,
  type Station,
} from '../types';
import { saveImageBlob, updateStation } from '../db/repository';
import { ImageAnnotator } from './ImageAnnotator';

interface StationEditorProps {
  station: Station;
  onSaved: () => void;
  onCancel: () => void;
}

export const StationEditor: React.FC<StationEditorProps> = ({
  station,
  onSaved,
  onCancel,
}) => {
  const [title, setTitle] = useState(station.title);
  const [imageId, setImageId] = useState<string | null>(station.imageId);
  const [annotations, setAnnotations] = useState<ImageAnnotation[]>(station.annotations);
  const [explanation, setExplanation] = useState(station.explanation);
  const [questions, setQuestions] = useState<Question[]>(
    station.questions.length > 0
      ? station.questions.map((q) => ({
          ...q,
          acceptedAnswers: [...q.acceptedAnswers],
          distractors: [
            q.distractors[0] ?? '',
            q.distractors[1] ?? '',
            q.distractors[2] ?? '',
          ],
        }))
      : [
          {
            id: generateId(),
            prompt: '',
            correctAnswer: '',
            acceptedAnswers: [],
            distractors: ['', '', ''],
          },
        ],
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Vui lòng chọn file hình ảnh hợp lệ.');
      return;
    }
    setErrorMsg(null);
    const newImageId = await saveImageBlob(file);
    setImageId(newImageId);
    e.target.value = '';
  };

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: generateId(),
        prompt: '',
        correctAnswer: '',
        acceptedAnswers: [],
        distractors: ['', '', ''],
      },
    ]);
  };

  const removeQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  const updateQuestionField = <K extends keyof Question>(
    id: string,
    field: K,
    value: Question[K],
  ) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, [field]: value } : q)),
    );
  };

  const updateDistractor = (id: string, idx: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const next = [...q.distractors];
        next[idx] = value;
        return { ...q, distractors: next };
      }),
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const cleanedQuestions: Question[] = questions
        .map((q) => ({
          id: q.id,
          prompt: q.prompt.trim(),
          correctAnswer: q.correctAnswer.trim(),
          acceptedAnswers: q.acceptedAnswers
            .map((a) => a.trim())
            .filter(Boolean),
          distractors: q.distractors.map((d) => d.trim()).filter(Boolean).slice(0, 3),
        }))
        .filter((q) => q.prompt || q.correctAnswer);

      await updateStation(station.id, {
        title: title.trim() || 'Trạm không tiêu đề',
        imageId,
        annotations,
        questions: cleanedQuestions,
        explanation: explanation.trim(),
      });
      onSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu trạm.');
    } finally {
      setSaving(false);
    }
  };

  const previewReady = isStationReady({
    ...station,
    questions,
  });

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách trạm
        </button>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              previewReady
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {previewReady ? 'Sẵn sàng thi' : 'Trạm nháp (chưa có đáp án)'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Đang lưu...' : 'Lưu trạm'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Tiêu đề */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div>
          <label className="block text-sm font-bold text-slate-800">
            Tiêu đề trạm <span className="font-normal text-slate-500">(sẽ bị ẩn khi đang thi)</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Thiết đồ cắt ngang tim..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>

        {/* Ảnh & chú thích */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-bold text-slate-800">Hình ảnh & Chú thích</label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <ImagePlus className="h-4 w-4" />
                {imageId ? 'Đổi ảnh khác' : 'Tải ảnh lên'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </label>
              {imageId && (
                <button
                  type="button"
                  onClick={() => {
                    setImageId(null);
                    setAnnotations([]);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Gỡ ảnh
                </button>
              )}
            </div>
          </div>

          <ImageAnnotator
            imageId={imageId}
            annotations={annotations}
            onChange={setAnnotations}
          />
        </div>
      </div>

      {/* Câu hỏi */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-800">
              Danh sách câu hỏi ({questions.length})
            </h3>
            <p className="text-xs text-slate-500">
              Cả trạm dùng chung 1 đồng hồ 45 giây. Trạm cần ít nhất 1 câu có đáp án đúng để đưa vào lượt thi.
            </p>
          </div>
          <button
            type="button"
            onClick={addQuestion}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Thêm câu hỏi
          </button>
        </div>

        <div className="space-y-4">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                  Câu hỏi {idx + 1}
                </span>
                {questions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeQuestion(q.id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Xóa câu
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Nội dung câu hỏi
                </label>
                <input
                  type="text"
                  value={q.prompt}
                  onChange={(e) => updateQuestionField(q.id, 'prompt', e.target.value)}
                  placeholder="Ví dụ: Chi tiết số (1) là cấu trúc nào?"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Đáp án đúng *
                  </label>
                  <input
                    type="text"
                    value={q.correctAnswer}
                    onChange={(e) =>
                      updateQuestionField(q.id, 'correctAnswer', e.target.value)
                    }
                    placeholder="Nhập đáp án chính xác"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Các cách viết được chấp nhận (phân tách bằng dấu phẩy)
                  </label>
                  <input
                    type="text"
                    value={q.acceptedAnswers.join(', ')}
                    onChange={(e) =>
                      updateQuestionField(
                        q.id,
                        'acceptedAnswers',
                        e.target.value.split(','),
                      )
                    }
                    placeholder="Ví dụ: Nhân, Nucleus"
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  3 đáp án nhiễu cho chế độ Trắc nghiệm (không bắt buộc)
                </label>
                <div className="mt-1 grid gap-2 sm:grid-cols-3">
                  {[0, 1, 2].map((dIdx) => (
                    <input
                      key={dIdx}
                      type="text"
                      value={q.distractors[dIdx] ?? ''}
                      onChange={(e) => updateDistractor(q.id, dIdx, e.target.value)}
                      placeholder={`Đáp án nhiễu ${dIdx + 1}`}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Ghi chú giải thích */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <label className="block text-sm font-bold text-slate-800">
          Ghi chú giải thích <span className="font-normal text-slate-500">(chỉ hiện khi xem đáp án)</span>
        </label>
        <textarea
          rows={3}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Ghi chú kiến thức trọng tâm, mẹo nhớ hoặc giải thích chi tiết..."
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none"
        />
      </div>

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Hủy
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Đang lưu...' : 'Lưu trạm'}
        </button>
      </div>
    </form>
  );
};
