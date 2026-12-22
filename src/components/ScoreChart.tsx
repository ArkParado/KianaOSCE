import React from 'react';
import type { ExamSession } from '../types';

interface ScoreChartProps {
  sessions: ExamSession[];
}

export const ScoreChart: React.FC<ScoreChartProps> = ({ sessions }) => {
  // Sắp xếp tăng dần theo thời gian để vẽ từ trái sang phải
  const ordered = [...sessions].sort((a, b) => a.completedAt - b.completedAt).slice(-20);

  if (ordered.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
        Chưa có dữ liệu điểm để hiển thị biểu đồ.
      </div>
    );
  }

  const width = 680;
  const height = 220;
  const padLeft = 44;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const points = ordered.map((s, idx) => {
    const pct = s.totalQuestions > 0 ? (s.correctCount / s.totalQuestions) * 100 : 0;
    const x =
      ordered.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (ordered.length - 1)) * plotW;
    const y = padTop + plotH - (pct / 100) * plotH;
    return {
      x,
      y,
      pct: Math.round(pct),
      label: new Date(s.completedAt).toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
      }),
      id: s.id,
    };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-800">Biểu đồ điểm theo thời gian (%)</h3>
        <span className="text-xs text-slate-500">{ordered.length} lượt gần nhất</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-52 w-full min-w-[300px]"
        role="img"
        aria-label="Biểu đồ điểm theo thời gian"
      >
        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padTop + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="4 4"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#64748b"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#0284c7"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {points.map((p, idx) => (
          <g key={p.id}>
            <circle cx={p.x} cy={p.y} r="5" fill="#0284c7" stroke="#ffffff" strokeWidth="2" />
            <text
              x={p.x}
              y={Math.max(12, p.y - 10)}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="#0f172a"
            >
              {p.pct}%
            </text>
            {(points.length <= 8 || idx === 0 || idx === points.length - 1 || idx % 2 === 0) && (
              <text
                x={p.x}
                y={height - 10}
                textAnchor="middle"
                fontSize="10"
                fill="#64748b"
              >
                {p.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
};
