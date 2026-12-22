import React, { useRef, useState } from 'react';
import { Eye, EyeOff, MapPin, MoveUpRight, Square, Trash2 } from 'lucide-react';
import { generateId, type ImageAnnotation } from '../types';
import { useImageUrl } from '../hooks/useObjectUrl';

type ToolMode = 'arrow' | 'pin' | 'mask';

interface ImageAnnotatorProps {
  imageId: string | null;
  annotations: ImageAnnotation[];
  onChange: (next: ImageAnnotation[]) => void;
}

export const ImageAnnotator: React.FC<ImageAnnotatorProps> = ({
  imageId,
  annotations,
  onChange,
}) => {
  const imageUrl = useImageUrl(imageId);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<ToolMode>('arrow');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 800, h: 500 });
  const [draftShape, setDraftShape] = useState<
    | { type: 'arrow'; x1: number; y1: number; x2: number; y2: number }
    | { type: 'mask'; x1: number; y1: number; x2: number; y2: number }
    | null
  >(null);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = getNormalizedPoint(e);
    if (!pt) return;

    if (tool === 'pin') {
      const existingPins = annotations.filter((a) => a.type === 'pin');
      const nextNum =
        existingPins.reduce((max, p) => Math.max(max, p.number), 0) + 1;
      onChange([
        ...annotations,
        { id: generateId(), type: 'pin', x: pt.x, y: pt.y, number: nextNum },
      ]);
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    setDraftShape({
      type: tool,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftShape) return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    setDraftShape({ ...draftShape, x2: pt.x, y2: pt.y });
  };

  const handlePointerUp = () => {
    if (!draftShape) return;
    const dx = Math.abs(draftShape.x2 - draftShape.x1);
    const dy = Math.abs(draftShape.y2 - draftShape.y1);

    if (draftShape.type === 'arrow' && Math.hypot(dx, dy) > 0.015) {
      onChange([
        ...annotations,
        {
          id: generateId(),
          type: 'arrow',
          x1: draftShape.x1,
          y1: draftShape.y1,
          x2: draftShape.x2,
          y2: draftShape.y2,
        },
      ]);
    } else if (draftShape.type === 'mask' && dx > 0.015 && dy > 0.015) {
      onChange([
        ...annotations,
        {
          id: generateId(),
          type: 'mask',
          x: Math.min(draftShape.x1, draftShape.x2),
          y: Math.min(draftShape.y1, draftShape.y2),
          width: dx,
          height: dy,
        },
      ]);
    }

    setDraftShape(null);
  };

  const removeAnnotation = (id: string) => {
    onChange(annotations.filter((a) => a.id !== id));
  };

  if (!imageId || !imageUrl) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
        Hãy tải ảnh lên trước để đặt mũi tên, số chỉ điểm hoặc ô che nhãn đáp án.
      </div>
    );
  }

  const baseScale = Math.max(dims.w, dims.h);
  const strokeWidth = Math.max(3, baseScale * 0.0055);
  const pinRadius = Math.max(14, baseScale * 0.024);
  const pinFontSize = Math.max(14, baseScale * 0.025);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 p-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setTool('arrow')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tool === 'arrow'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-200'
            }`}
          >
            <MoveUpRight className="h-4 w-4" />
            Mũi tên (kéo)
          </button>
          <button
            type="button"
            onClick={() => setTool('pin')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tool === 'pin'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-200'
            }`}
          >
            <MapPin className="h-4 w-4" />
            Số chỉ điểm (chạm)
          </button>
          <button
            type="button"
            onClick={() => setTool('mask')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              tool === 'mask'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-white text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Square className="h-4 w-4" />
            Ô che nhãn (kéo)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            {previewOpen ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {previewOpen ? 'Đang mở ô che' : 'Đang đóng ô che'}
          </button>
          {annotations.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa hết
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Chú thích được lưu thành lớp phủ riêng, không chỉnh sửa ảnh gốc. Ô che sẽ tự động mở khi xem đáp án.
      </p>

      <div className="flex justify-center rounded-xl border border-slate-200 bg-slate-900/5 p-2">
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative inline-block max-w-full cursor-crosshair touch-none select-none"
        >
          <img
            src={imageUrl}
            alt="Ảnh chỉnh sửa chú thích"
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setDims({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            className="block max-h-[55vh] w-auto max-w-full rounded-lg object-contain pointer-events-none"
            draggable={false}
          />

          <svg
            className="pointer-events-none absolute inset-0 h-full w-full rounded-lg"
            viewBox={`0 0 ${dims.w} ${dims.h}`}
            preserveAspectRatio="none"
          >
            <defs>
              <marker
                id="editor-arrowhead"
                markerWidth="10"
                markerHeight="7"
                refX="8.5"
                refY="3.5"
                orient="auto"
              >
                <polygon points="0 0, 10 3.5, 0 7" fill="#ef4444" />
              </marker>
            </defs>

            {annotations
              .filter((a) => a.type === 'mask')
              .map((m) => (
                <rect
                  key={m.id}
                  x={m.x * dims.w}
                  y={m.y * dims.h}
                  width={m.width * dims.w}
                  height={m.height * dims.h}
                  rx={4}
                  fill={previewOpen ? 'rgba(34, 197, 94, 0.14)' : '#0f172a'}
                  stroke={previewOpen ? '#16a34a' : '#f59e0b'}
                  strokeWidth={Math.max(2, strokeWidth * 0.55)}
                  strokeDasharray={previewOpen ? '8 5' : undefined}
                />
              ))}

            {annotations
              .filter((a) => a.type === 'arrow')
              .map((a) => (
                <g key={a.id}>
                  <line
                    x1={a.x1 * dims.w}
                    y1={a.y1 * dims.h}
                    x2={a.x2 * dims.w}
                    y2={a.y2 * dims.h}
                    stroke="#ffffff"
                    strokeWidth={strokeWidth * 1.65}
                    strokeLinecap="round"
                    opacity={0.85}
                  />
                  <line
                    x1={a.x1 * dims.w}
                    y1={a.y1 * dims.h}
                    x2={a.x2 * dims.w}
                    y2={a.y2 * dims.h}
                    stroke="#ef4444"
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    markerEnd="url(#editor-arrowhead)"
                  />
                </g>
              ))}

            {annotations
              .filter((a) => a.type === 'pin')
              .map((p) => (
                <g key={p.id}>
                  <circle
                    cx={p.x * dims.w}
                    cy={p.y * dims.h}
                    r={pinRadius}
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth={Math.max(2.5, strokeWidth * 0.7)}
                  />
                  <text
                    x={p.x * dims.w}
                    y={p.y * dims.h}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#ffffff"
                    fontSize={pinFontSize}
                    fontWeight="bold"
                    fontFamily="system-ui, sans-serif"
                  >
                    {p.number}
                  </text>
                </g>
              ))}

            {draftShape?.type === 'arrow' && (
              <line
                x1={draftShape.x1 * dims.w}
                y1={draftShape.y1 * dims.h}
                x2={draftShape.x2 * dims.w}
                y2={draftShape.y2 * dims.h}
                stroke="#ef4444"
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                markerEnd="url(#editor-arrowhead)"
                opacity={0.8}
              />
            )}

            {draftShape?.type === 'mask' && (
              <rect
                x={Math.min(draftShape.x1, draftShape.x2) * dims.w}
                y={Math.min(draftShape.y1, draftShape.y2) * dims.h}
                width={Math.abs(draftShape.x2 - draftShape.x1) * dims.w}
                height={Math.abs(draftShape.y2 - draftShape.y1) * dims.h}
                rx={4}
                fill="rgba(15, 23, 42, 0.75)"
                stroke="#f59e0b"
                strokeWidth={Math.max(2, strokeWidth * 0.55)}
              />
            )}
          </svg>
        </div>
      </div>

      {annotations.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {annotations.map((ann, idx) => (
            <span
              key={ann.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
            >
              {ann.type === 'arrow' && `Mũi tên #${idx + 1}`}
              {ann.type === 'pin' && `Số chỉ điểm (${ann.number})`}
              {ann.type === 'mask' && `Ô che #${idx + 1}`}
              <button
                type="button"
                onClick={() => removeAnnotation(ann.id)}
                className="text-slate-400 hover:text-red-600 cursor-pointer"
                aria-label="Xóa chú thích"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
