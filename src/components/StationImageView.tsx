import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ImageAnnotation } from '../types';
import { useImageUrl } from '../hooks/useObjectUrl';
import { ClawdMascot } from './ClawdMascot';

interface StationImageViewProps {
  imageId: string | null;
  /** Cho phép truyền trực tiếp URL ảnh tĩnh (dùng cho chế độ Thi đấu Online không cần lưu Blob IndexedDB) */
  directSrc?: string | null;
  annotations: ImageAnnotation[];
  revealMasks: boolean;
  maxHeightClass?: string;
  alt?: string;
  enableZoom?: boolean;
  lightboxHeaderExtra?: React.ReactNode;
  lightboxFooterExtra?: React.ReactNode;
}

const MIN_SCALE = 1;
const MAX_SCALE = 5;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function renderAnnotationSvg(
  annotations: ImageAnnotation[],
  dims: { w: number; h: number },
  revealMasks: boolean,
  markerId: string,
) {
  const baseScale = Math.max(dims.w, dims.h);
  const strokeWidth = Math.max(3, baseScale * 0.0055);
  const pinRadius = Math.max(14, baseScale * 0.024);
  const pinFontSize = Math.max(14, baseScale * 0.025);

  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full rounded-lg"
      viewBox={`0 0 ${dims.w} ${dims.h}`}
      preserveAspectRatio="none"
    >
      <defs>
        <marker
          id={markerId}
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
              markerEnd={`url(#${markerId})`}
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
  );
}

interface ImageZoomLightboxProps {
  imageUrl: string;
  alt: string;
  dims: { w: number; h: number };
  annotations: ImageAnnotation[];
  revealMasks: boolean;
  headerExtra?: React.ReactNode;
  footerExtra?: React.ReactNode;
  initialScale?: number;
  initialOffset?: { x: number; y: number };
  onViewChange?: (scale: number, offset: { x: number; y: number }) => void;
  onClose: () => void;
}

const ImageZoomLightbox: React.FC<ImageZoomLightboxProps> = ({
  imageUrl,
  alt,
  dims,
  annotations,
  revealMasks,
  headerExtra,
  footerExtra,
  initialScale = 1,
  initialOffset = { x: 0, y: 0 },
  onViewChange,
  onClose,
}) => {
  const markerId = useId();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgWrapRef = useRef<HTMLDivElement | null>(null);

  const [scale, setScale] = useState<number>(initialScale);
  const [offset, setOffset] = useState<{ x: number; y: number }>(initialOffset);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;

  useEffect(() => {
    onViewChange?.(scale, offset);
  }, [scale, offset, onViewChange]);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    scale: number;
    midX: number;
    midY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  } | null>(null);
  const lastTapMsRef = useRef<number>(0);

  const clampOffset = useCallback(
    (nextX: number, nextY: number, nextScale: number) => {
      if (nextScale <= 1.001) return { x: 0, y: 0 };
      const stage = stageRef.current;
      const wrap = imgWrapRef.current;
      const baseW = wrap?.offsetWidth || (stage ? stage.clientWidth * 0.85 : 800);
      const baseH = wrap?.offsetHeight || (stage ? stage.clientHeight * 0.85 : 600);
      const maxX = Math.max(120, (baseW * (nextScale - 1)) / 2 + 60);
      const maxY = Math.max(120, (baseH * (nextScale - 1)) / 2 + 60);
      return {
        x: clamp(nextX, -maxX, maxX),
        y: clamp(nextY, -maxY, maxY),
      };
    },
    [],
  );

  const zoomToAtPoint = useCallback(
    (targetScale: number, clientX?: number, clientY?: number) => {
      const prevScale = scaleRef.current;
      const nextScale = clamp(Number(targetScale.toFixed(3)), MIN_SCALE, MAX_SCALE);
      if (nextScale <= 1.001) {
        setScale(1);
        setOffset({ x: 0, y: 0 });
        return;
      }

      const stage = stageRef.current;
      if (stage && clientX !== undefined && clientY !== undefined) {
        const rect = stage.getBoundingClientRect();
        const cx = clientX - (rect.left + rect.width / 2);
        const cy = clientY - (rect.top + rect.height / 2);
        const ratio = nextScale / prevScale;
        const nextX = cx - (cx - offsetRef.current.x) * ratio;
        const nextY = cy - (cy - offsetRef.current.y) * ratio;
        setScale(nextScale);
        setOffset(clampOffset(nextX, nextY, nextScale));
      } else {
        const ratio = nextScale / prevScale;
        setScale(nextScale);
        setOffset(
          clampOffset(
            offsetRef.current.x * ratio,
            offsetRef.current.y * ratio,
            nextScale,
          ),
        );
      }
    },
    [clampOffset],
  );

  const handleZoomIn = useCallback(() => {
    zoomToAtPoint(scaleRef.current + 0.75);
  }, [zoomToAtPoint]);

  const handleZoomOut = useCallback(() => {
    zoomToAtPoint(scaleRef.current - 0.75);
  }, [zoomToAtPoint]);

  const handleReset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  // Khóa cuộn nền & hỗ trợ phím tắt Escape / + / - / 0
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleReset();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleReset, handleZoomIn, handleZoomOut, onClose]);

  // Lắng nghe wheel với passive: false để zoom mượt theo vị trí con trỏ
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomToAtPoint(scaleRef.current * factor, e.clientX, e.clientY);
    };
    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      stage.removeEventListener('wheel', handleWheel);
    };
  }, [zoomToAtPoint]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Không chặn nút trên thanh công cụ
    if ((e.target as HTMLElement).closest('button')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = {
        dist: Math.max(1, dist),
        scale: scaleRef.current,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        offsetX: offsetRef.current.x,
        offsetY: offsetRef.current.y,
      };
      dragStartRef.current = null;
      setIsDragging(true);
      return;
    }

    if (activePointersRef.current.size === 1) {
      dragStartRef.current = {
        pointerX: e.clientX,
        pointerY: e.clientY,
        offsetX: offsetRef.current.x,
        offsetY: offsetRef.current.y,
        moved: false,
      };
      if (scaleRef.current > 1.001) {
        setIsDragging(true);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Chụm 2 ngón phóng to & di chuyển trên mobile/touch
    if (activePointersRef.current.size === 2 && pinchStartRef.current && stageRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const start = pinchStartRef.current;
      const nextScale = clamp(start.scale * (dist / start.dist), MIN_SCALE, MAX_SCALE);

      const rect = stageRef.current.getBoundingClientRect();
      const startCx = start.midX - (rect.left + rect.width / 2);
      const startCy = start.midY - (rect.top + rect.height / 2);
      const curCx = midX - (rect.left + rect.width / 2);
      const curCy = midY - (rect.top + rect.height / 2);
      const ratio = nextScale / start.scale;

      const nextX = curCx - (startCx - start.offsetX) * ratio;
      const nextY = curCy - (startCy - start.offsetY) * ratio;

      setScale(nextScale);
      setOffset(clampOffset(nextX, nextY, nextScale));
      return;
    }

    // Kéo 1 ngón / chuột để soi chi tiết khi đang phóng to
    if (activePointersRef.current.size === 1 && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.pointerX;
      const dy = e.clientY - dragStartRef.current.pointerY;
      if (Math.hypot(dx, dy) > 4) {
        dragStartRef.current.moved = true;
      }
      if (scaleRef.current > 1.001) {
        setOffset(
          clampOffset(
            dragStartRef.current.offsetX + dx,
            dragStartRef.current.offsetY + dy,
            scaleRef.current,
          ),
        );
      }
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    const wasSingleTap =
      activePointersRef.current.size === 1 &&
      dragStartRef.current &&
      !dragStartRef.current.moved;

    activePointersRef.current.delete(e.pointerId);

    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setIsDragging(false);
      dragStartRef.current = null;
    }

    // Xử lý nhấn đúp nhanh trên touch / chuột để phóng nhanh 2.5x hoặc thu về 1x
    if (wasSingleTap && e.type === 'pointerup') {
      const now = Date.now();
      const clickedOnBackdrop = e.target === stageRef.current;
      if (now - lastTapMsRef.current < 280) {
        lastTapMsRef.current = 0;
        if (!clickedOnBackdrop) {
          zoomToAtPoint(scaleRef.current > 1.2 ? 1 : 2.5, e.clientX, e.clientY);
        }
      } else {
        lastTapMsRef.current = now;
        if (clickedOnBackdrop && scaleRef.current <= 1.01) {
          onClose();
        }
      }
    }
  };

  const pct = Math.round(scale * 100);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Phóng to soi hình ảnh"
      data-testid="image-zoom-lightbox"
      className="fixed inset-0 z-[60] flex flex-col bg-slate-950/92 text-white select-none"
    >
      {/* Thanh điều khiển nổi phía trên */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5 sm:py-3 bg-slate-950/85 border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          {headerExtra}
          {!headerExtra && (
            <span className="hidden sm:inline truncate text-xs font-semibold text-slate-300">
              {alt}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex items-center rounded-full bg-white/10 p-1 border border-white/15">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={scale <= MIN_SCALE}
              aria-label="Thu nhỏ"
              title="Thu nhỏ (-)"
              data-testid="zoom-out-btn"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white transition hover:bg-white/15 disabled:opacity-35 cursor-pointer"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <span
              data-testid="zoom-level-label"
              className="min-w-[52px] text-center text-xs font-bold tabular-nums text-white"
            >
              {pct}%
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={scale >= MAX_SCALE}
              aria-label="Phóng to"
              title="Phóng to (+)"
              data-testid="zoom-in-btn"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white transition hover:bg-white/15 disabled:opacity-35 cursor-pointer"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleReset}
            disabled={scale <= 1.01 && offset.x === 0 && offset.y === 0}
            aria-label="Đặt lại kích thước gốc"
            title="Đặt lại 100% (0)"
            data-testid="zoom-reset-btn"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 border border-white/15 text-white transition hover:bg-white/20 disabled:opacity-35 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng xem ảnh"
            title="Đóng (Esc)"
            data-testid="close-image-zoom-btn"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-extrabold text-slate-900 shadow-sm transition hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
            <span>Đóng</span>
          </button>
        </div>
      </div>

      {/* Khu vực ảnh có thể phóng to & kéo soi */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        className={`relative flex-1 flex items-center justify-center overflow-hidden p-3 sm:p-6 ${
          scale > 1.01
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : 'cursor-zoom-in'
        }`}
        style={{ touchAction: 'none' }}
      >
        <div
          ref={imgWrapRef}
          className="keep-light-surface relative inline-block max-h-full max-w-full rounded-2xl bg-white p-1.5 shadow-2xl will-change-transform"
          style={{
            transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
            transition: isDragging ? 'none' : 'transform 140ms cubic-bezier(0.2, 0, 0, 1)',
          }}
        >
          <img
            src={imageUrl}
            alt={alt}
            draggable={false}
            className="block max-h-[82vh] max-w-[92vw] w-auto h-auto rounded-xl object-contain select-none pointer-events-none"
          />
          {renderAnnotationSvg(annotations, dims, revealMasks, markerId)}
        </div>
      </div>

      {/* Thanh thao tác / chọn đáp án nhanh dưới cùng */}
      {footerExtra ? (
        <div className="relative z-10 px-3 py-2.5 sm:px-5 bg-slate-950/90 border-t border-white/15">
          {footerExtra}
        </div>
      ) : (
        <div className="pointer-events-none px-4 py-2 text-center text-[11px] sm:text-xs font-medium text-slate-300/90 bg-slate-950/60 border-t border-white/10">
          Cuộn chuột hoặc chụm 2 ngón để phóng to (tới 500%) • Kéo để soi chi tiết • Nhấn đúp để phóng nhanh
        </div>
      )}
    </div>,
    document.body,
  );
};

export const StationImageView: React.FC<StationImageViewProps> = ({
  imageId,
  directSrc = null,
  annotations,
  revealMasks,
  maxHeightClass = 'max-h-[60vh]',
  alt = 'Hình ảnh trạm thi',
  enableZoom = true,
  lightboxHeaderExtra,
  lightboxFooterExtra,
}) => {
  const inlineMarkerId = useId();
  const blobUrl = useImageUrl(directSrc ? null : imageId);
  const imageUrl = directSrc || blobUrl;
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 800, h: 500 });
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // Ghi nhớ mức zoom & vị trí soi trong cùng 1 trạm để đóng mở lại không bị reset về 100%
  const savedViewRef = useRef<{ scale: number; offset: { x: number; y: number } }>({
    scale: 1,
    offset: { x: 0, y: 0 },
  });

  // Tự động đóng chế độ phóng to và reset vùng soi khi chuyển sang ảnh trạm khác
  useEffect(() => {
    setLightboxOpen(false);
    savedViewRef.current = { scale: 1, offset: { x: 0, y: 0 } };
  }, [imageId, directSrc, enableZoom]);

  const handleLightboxViewChange = useCallback(
    (nextScale: number, nextOffset: { x: number; y: number }) => {
      savedViewRef.current = { scale: nextScale, offset: nextOffset };
    },
    [],
  );

  if (!imageId && !directSrc) {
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

  const openLightbox = () => {
    if (!enableZoom) return;
    setLightboxOpen(true);
  };

  return (
    <>
      <div className="keep-light-surface flex w-full justify-center overflow-hidden rounded-xl bg-white p-1 border border-[var(--md-sys-color-outline-variant)]">
        <div
          className={`group relative inline-block max-w-full ${
            enableZoom ? 'cursor-zoom-in' : ''
          }`}
          onClick={openLightbox}
          role={enableZoom ? 'button' : undefined}
          tabIndex={enableZoom ? 0 : undefined}
          aria-label={enableZoom ? 'Mở ảnh toàn màn hình để phóng to soi chi tiết' : undefined}
          onKeyDown={(e) => {
            if (enableZoom && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              openLightbox();
            }
          }}
        >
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

          {renderAnnotationSvg(annotations, dims, revealMasks, inlineMarkerId)}

          {enableZoom && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openLightbox();
              }}
              data-testid="open-image-zoom-btn"
              aria-label="Mở ảnh phóng to để soi"
              title="Mở ảnh phóng to để soi"
              className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-slate-900/90 px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-white shadow-md transition group-hover:bg-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary)] cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5 shrink-0" />
              <span>Soi ảnh</span>
            </button>
          )}
        </div>
      </div>

      {lightboxOpen && enableZoom && (
        <ImageZoomLightbox
          imageUrl={imageUrl}
          alt={alt}
          dims={dims}
          annotations={annotations}
          revealMasks={revealMasks}
          headerExtra={lightboxHeaderExtra}
          footerExtra={lightboxFooterExtra}
          initialScale={savedViewRef.current.scale}
          initialOffset={savedViewRef.current.offset}
          onViewChange={handleLightboxViewChange}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );
};
