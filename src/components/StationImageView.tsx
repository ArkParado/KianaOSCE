import React, { useState } from 'react';
import type { ImageAnnotation } from '../types';
import { useImageUrl } from '../hooks/useObjectUrl';
import { ClawdMascot } from './ClawdMascot';

interface StationImageViewProps {
  imageId: string | null;
  annotations: ImageAnnotation[];
  revealMasks: boolean;
  maxHeightClass?: string;
  alt?: string;
}

export const StationImageView: React.FC<StationImageViewProps> = ({
  imageId,
  annotations,
  revealMasks,
  maxHeightClass = 'max-h-[60vh]',
  alt = 'Hình ảnh trạm thi',
}) => {
  const imageUrl = useImageUrl(imageId);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 800, h: 500 });

  if (!imageId) {
    return (
      <div className="flex h-48 w-full items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-100 text-sm text-slate-500">
        Trạm này chưa có hình ảnh
      </div>
    );
  }

  if (!imageUrl) {
    return (
      <div className="flex h-48 w-full flex-col items-center justify-center gap-2 rounded-xl bg-[var(--md-sys-color-surface-container-low)] text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
        <ClawdMascot variant="dash" className="h-14 w-14" />
        <span>Đang tải hình ảnh...</span>
      </div>
    );
  }

  const baseScale = Math.max(dims.w, dims.h);
  const strokeWidth = Math.max(3, baseScale * 0.0055);
  const pinRadius = Math.max(14, baseScale * 0.024);
  const pinFontSize = Math.max(14, baseScale * 0.025);

  return (
    <div className="flex w-full justify-center overflow-hidden rounded-xl bg-slate-950/5 p-1">
      <div className="relative inline-block max-w-full">
        <img
          src={imageUrl}
          alt={alt}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setDims({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          className={`block w-auto max-w-full ${maxHeightClass} rounded-lg object-contain select-none`}
          draggable={false}
        />

        <svg
          className="pointer-events-none absolute inset-0 h-full w-full rounded-lg"
          viewBox={`0 0 ${dims.w} ${dims.h}`}
          preserveAspectRatio="none"
        >
          <defs>
            <marker
              id="station-arrowhead"
              markerWidth="10"
              markerHeight="7"
              refX="8.5"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 10 3.5, 0 7" fill="#ef4444" />
            </marker>
          </defs>

          {/* 1. Ô che nhãn đáp án */}
          {annotations
            .filter((a) => a.type === 'mask')
            .map((m) => {
              const x = m.x * dims.w;
              const y = m.y * dims.h;
              const w = m.width * dims.w;
              const h = m.height * dims.h;
              return revealMasks ? (
                <rect
                  key={m.id}
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={4}
                  fill="rgba(34, 197, 94, 0.14)"
                  stroke="#16a34a"
                  strokeWidth={Math.max(2, strokeWidth * 0.6)}
                  strokeDasharray="8 5"
                />
              ) : (
                <rect
                  key={m.id}
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={4}
                  fill="#0f172a"
                  stroke="#f59e0b"
                  strokeWidth={Math.max(2, strokeWidth * 0.5)}
                />
              );
            })}

          {/* 2. Mũi tên */}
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
                  markerEnd="url(#station-arrowhead)"
                />
              </g>
            ))}

          {/* 3. Số chỉ điểm */}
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
        </svg>
      </div>
    </div>
  );
};
