import React, { useEffect, useLayoutEffect, useRef } from 'react';
import bgChristmasUrl from '../assets/bg-christmas.webp';
import bgChristmasElementsUrl from '../assets/bg-christmas-elements.webp';
import type { AppTheme } from './Layout';

export interface ThemeTransitionState {
  id: number;
  from: AppTheme;
  to: AppTheme;
}

interface ThemeTransitionOverlayProps {
  transition: ThemeTransitionState | null;
  onMidpoint: (to: AppTheme) => void;
  onComplete: (to: AppTheme) => void;
}

interface StickerRect {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  delay: number; // 0..1 normalized stagger
  isMajor: boolean;
  clipCorner?: 'top-right' | 'bottom-left';
}

const IMG_W = 1920;
const IMG_H = 1080;

// Tọa độ chính xác các họa tiết Giáng sinh tách từ okumono_christmas026018.png (1920x1080)
const CHRISTMAS_STICKERS: StickerRect[] = [
  // 2 dải ruy-băng góc (có clip tam giác để không chồng lên bánh gừng / lá nhựa ruồi)
  { x: 1392, y: 0, w: 528, h: 524, cx: 1656, cy: 262, delay: 0.15, isMajor: true, clipCorner: 'top-right' },
  { x: 0, y: 770, w: 460, h: 310, cx: 185, cy: 960, delay: 0.18, isMajor: true, clipCorner: 'bottom-left' },
  // Các họa tiết chính (không chồng lấn)
  { x: 176, y: 384, w: 220, h: 288, cx: 286, cy: 528, delay: 0.0, isMajor: true }, // Cây thông
  { x: 240, y: 772, w: 204, h: 252, cx: 342, cy: 898, delay: 0.08, isMajor: true }, // Bánh gừng
  { x: 1332, y: 68, w: 212, h: 216, cx: 1438, cy: 176, delay: 0.04, isMajor: true }, // Lá nhựa ruồi
  { x: 256, y: 40, w: 176, h: 200, cx: 344, cy: 140, delay: 0.06, isMajor: true }, // Hộp quà xanh
  { x: 512, y: 704, w: 180, h: 208, cx: 602, cy: 808, delay: 0.12, isMajor: true }, // Mũ ông già Noel
  { x: 1168, y: 700, w: 304, h: 252, cx: 1320, cy: 826, delay: 0.1, isMajor: true }, // Nơ xanh dưới phải
  { x: 548, y: 88, w: 296, h: 248, cx: 696, cy: 212, delay: 0.05, isMajor: true }, // Nơ xanh trên trái
  { x: 1520, y: 792, w: 128, h: 228, cx: 1584, cy: 906, delay: 0.14, isMajor: true }, // Cây nến
  { x: 1660, y: 608, w: 116, h: 116, cx: 1718, cy: 666, delay: 0.16, isMajor: true }, // Ngôi sao vàng phải
  { x: 112, y: 220, w: 116, h: 116, cx: 170, cy: 278, delay: 0.09, isMajor: true }, // Ngôi sao vàng trái
  { x: 1088, y: 44, w: 116, h: 112, cx: 1146, cy: 100, delay: 0.02, isMajor: true }, // Ngôi sao vàng giữa trên
  { x: 456, y: 284, w: 100, h: 96, cx: 506, cy: 332, delay: 0.11, isMajor: true }, // Ngôi sao xanh trái
  { x: 1456, y: 500, w: 100, h: 100, cx: 1506, cy: 550, delay: 0.13, isMajor: true }, // Ngôi sao xanh phải
  // Các ngôi sao & quả cầu tuyết nhỏ rải đều (gồm cả dải giữa cho màn hình mobile)
  { x: 1072, y: 972, w: 48, h: 48, cx: 1096, cy: 996, delay: 0.07, isMajor: false },
  { x: 1376, y: 380, w: 44, h: 44, cx: 1398, cy: 402, delay: 0.12, isMajor: false },
  { x: 616, y: 520, w: 40, h: 44, cx: 636, cy: 542, delay: 0.1, isMajor: false },
  { x: 508, y: 980, w: 44, h: 44, cx: 530, cy: 1002, delay: 0.16, isMajor: false },
  { x: 1808, y: 864, w: 44, h: 40, cx: 1830, cy: 884, delay: 0.19, isMajor: false },
  { x: 900, y: 180, w: 48, h: 44, cx: 924, cy: 202, delay: 0.04, isMajor: false },
  { x: 108, y: 724, w: 44, h: 44, cx: 130, cy: 746, delay: 0.15, isMajor: false },
  { x: 636, y: 44, w: 48, h: 48, cx: 660, cy: 68, delay: 0.06, isMajor: false },
  { x: 1268, y: 564, w: 48, h: 48, cx: 1292, cy: 588, delay: 0.11, isMajor: false },
  { x: 432, y: 652, w: 48, h: 48, cx: 456, cy: 676, delay: 0.13, isMajor: false },
  { x: 920, y: 788, w: 48, h: 48, cx: 944, cy: 812, delay: 0.08, isMajor: false },
  { x: 56, y: 536, w: 36, h: 40, cx: 74, cy: 556, delay: 0.17, isMajor: false },
  { x: 1220, y: 212, w: 44, h: 40, cx: 1242, cy: 232, delay: 0.09, isMajor: false },
];

// Cache sẵn ảnh ở bộ nhớ để bấm nút đổi theme chạy ngay tức thì ở khung hình đầu tiên
let cachedBgImg: HTMLImageElement | null = null;
let cachedElemImg: HTMLImageElement | null = null;
let preloadPromise: Promise<[HTMLImageElement, HTMLImageElement]> | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function preloadChristmasTransitionAssets(): Promise<[HTMLImageElement, HTMLImageElement]> {
  if (cachedBgImg && cachedElemImg) {
    return Promise.resolve([cachedBgImg, cachedElemImg]);
  }
  if (!preloadPromise) {
    preloadPromise = Promise.all([
      loadImage(bgChristmasUrl),
      loadImage(bgChristmasElementsUrl),
    ]).then(([bg, elem]) => {
      cachedBgImg = bg;
      cachedElemImg = elem;
      return [bg, elem];
    });
  }
  return preloadPromise;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Spring overshoot kiểu pop-in/out vui mắt
function easeOutBack(t: number): number {
  const c1 = 1.75;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const ThemeTransitionOverlay: React.FC<ThemeTransitionOverlayProps> = ({
  transition,
  onMidpoint,
  onComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onMidpointRef = useRef(onMidpoint);
  const onCompleteRef = useRef(onComplete);
  onMidpointRef.current = onMidpoint;
  onCompleteRef.current = onComplete;

  useEffect(() => {
    preloadChristmasTransitionAssets().catch(() => {});
  }, []);

  useLayoutEffect(() => {
    if (!transition) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const involvesChristmas = transition.from === 'christmas' || transition.to === 'christmas';

    if (reducedMotion || !involvesChristmas) {
      onMidpointRef.current(transition.to);
      onCompleteRef.current(transition.to);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let cleanupResize: (() => void) | null = null;

    const startAnimation = (bgImg: HTMLImageElement, elemImg: HTMLImageElement) => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) {
        onMidpointRef.current(transition.to);
        onCompleteRef.current(transition.to);
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onMidpointRef.current(transition.to);
        onCompleteRef.current(transition.to);
        return;
      }

      const toChristmas = transition.to === 'christmas';
      const TOTAL_MS = 1040;
      const MIDPOINT_MS = toChristmas ? 540 : 440;
      let midpointFired = false;

      // Offscreen canvas dùng để mask phần nền Giáng sinh lan/thu từ các họa tiết
      const maskCanvas = document.createElement('canvas');
      const maskCtx = maskCanvas.getContext('2d');
      if (!maskCtx) {
        onMidpointRef.current(transition.to);
        onCompleteRef.current(transition.to);
        return;
      }

      let vw = window.innerWidth;
      let vh = window.innerHeight;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);

      const syncSize = () => {
        vw = window.innerWidth;
        vh = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(vw * dpr);
        canvas.height = Math.floor(vh * dpr);
        canvas.style.width = `${vw}px`;
        canvas.style.height = `${vh}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        maskCanvas.width = Math.floor(vw * dpr);
        maskCanvas.height = Math.floor(vh * dpr);
        maskCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      syncSize();
      window.addEventListener('resize', syncSize);
      cleanupResize = () => window.removeEventListener('resize', syncSize);

      // Tính bán kính tối đa để các vòng tròn từ tâm họa tiết phủ kín 100% 4 góc màn hình
      const computeCoverAndRadius = () => {
        const scale = Math.max(vw / IMG_W, vh / IMG_H);
        const drawW = IMG_W * scale;
        const drawH = IMG_H * scale;
        const ox = (vw - drawW) / 2;
        const oy = (vh - drawH) / 2;

        const centers = CHRISTMAS_STICKERS.map((s) => ({
          sx: ox + s.cx * scale,
          sy: oy + s.cy * scale,
          st: s,
        }));

        let needed = 0;
        const gridX = 8;
        const gridY = 6;
        for (let gx = 0; gx <= gridX; gx++) {
          for (let gy = 0; gy <= gridY; gy++) {
            const px = (vw * gx) / gridX;
            const py = (vh * gy) / gridY;
            let minDist = Infinity;
            for (const c of centers) {
              const dist = Math.hypot(px - c.sx, py - c.sy);
              if (dist < minDist) minDist = dist;
            }
            if (minDist > needed) needed = minDist;
          }
        }

        return { scale, drawW, drawH, ox, oy, centers, maxRadius: needed + 90 };
      };

      const drawStickerClip = (
        context: CanvasRenderingContext2D,
        st: StickerRect,
        scale: number,
        ox: number,
        oy: number,
      ) => {
        if (st.clipCorner === 'top-right') {
          context.beginPath();
          context.moveTo(ox + 1385 * scale, oy + 0);
          context.lineTo(ox + IMG_W * scale, oy + 0);
          context.lineTo(ox + IMG_W * scale, oy + 530 * scale);
          context.lineTo(ox + 1570 * scale, oy + 460 * scale);
          context.lineTo(ox + 1535 * scale, oy + 240 * scale);
          context.closePath();
          context.clip();
        } else if (st.clipCorner === 'bottom-left') {
          context.beginPath();
          context.moveTo(ox + 0, oy + 760 * scale);
          context.lineTo(ox + 195 * scale, oy + 805 * scale);
          context.lineTo(ox + 265 * scale, oy + 995 * scale);
          context.lineTo(ox + 465 * scale, oy + IMG_H * scale);
          context.lineTo(ox + 0, oy + IMG_H * scale);
          context.closePath();
          context.clip();
        }
      };

      const startMs = performance.now();

      const drawAt = (elapsed: number) => {
        const { scale, drawW, drawH, ox, oy, centers, maxRadius } = computeCoverAndRadius();
        ctx.clearRect(0, 0, vw, vh);

        // 1. Tính tiến độ lan / thu của lớp nền Giáng sinh
        // - Default -> Noel: họa tiết bật ra trước (0..380ms), rồi nền lan từ tâm họa tiết ra toàn màn (300..1010ms)
        // - Noel -> Default: nền thu từ toàn màn vào tâm họa tiết trước (0..620ms), rồi họa tiết thu nhỏ biến mất (540..1010ms)
        let bgExpand = 0;
        if (toChristmas) {
          bgExpand = easeInOutCubic(clamp01((elapsed - 300) / 710));
        } else {
          bgExpand = 1 - easeInOutCubic(clamp01(elapsed / 620));
        }

        if (bgExpand > 0.002) {
          maskCtx.clearRect(0, 0, vw, vh);
          if (bgExpand >= 0.998) {
            maskCtx.globalCompositeOperation = 'source-over';
            maskCtx.drawImage(bgImg, ox, oy, drawW, drawH);
          } else {
            maskCtx.globalCompositeOperation = 'source-over';
            maskCtx.fillStyle = '#ffffff';
            maskCtx.beginPath();
            for (const { sx, sy, st } of centers) {
              const localRaw = toChristmas
                ? clamp01((elapsed - (280 + st.delay * 150)) / 620)
                : clamp01(1 - (elapsed - st.delay * 110) / 530);
              const localEased = easeInOutCubic(localRaw);
              const radius = localEased * maxRadius * (st.isMajor ? 1.05 : 0.72);
              if (radius > 0.5) {
                maskCtx.moveTo(sx + radius, sy);
                maskCtx.arc(sx, sy, radius, 0, Math.PI * 2);
              }
            }
            maskCtx.fill();

            maskCtx.globalCompositeOperation = 'source-in';
            maskCtx.drawImage(bgImg, ox, oy, drawW, drawH);
            maskCtx.globalCompositeOperation = 'source-over';
          }

          ctx.drawImage(maskCanvas, 0, 0, vw, vh);
        }

        // 2. Vẽ các họa tiết Giáng sinh nổi lên trên
        for (const { sx, sy, st } of centers) {
          let popScale = 1;
          let alpha = 1;
          let rotDeg = 0;

          if (toChristmas) {
            const localT = clamp01((elapsed - st.delay * 170) / 310);
            if (localT <= 0) continue;
            popScale = easeOutBack(localT);
            alpha = clamp01(localT * 2.4);
            rotDeg = (1 - localT) * (st.cx < IMG_W / 2 ? -10 : 10);
          } else {
            const hideStart = 530 + st.delay * 160;
            const localHide = clamp01((elapsed - hideStart) / 320);
            if (localHide >= 1) continue;
            if (localHide > 0) {
              const remain = 1 - localHide;
              popScale = easeOutBack(remain);
              alpha = clamp01(remain * 2.2);
              rotDeg = localHide * (st.cx < IMG_W / 2 ? -12 : 12);
            }
          }

          if (popScale <= 0.01 || alpha <= 0.01) continue;

          ctx.save();
          ctx.globalAlpha = alpha;

          if (st.clipCorner) {
            drawStickerClip(ctx, st, scale, ox, oy);
          }

          ctx.translate(sx, sy);
          if (rotDeg !== 0) {
            ctx.rotate((rotDeg * Math.PI) / 180);
          }
          ctx.scale(popScale, popScale);

          const dx = (st.x - st.cx) * scale;
          const dy = (st.y - st.cy) * scale;
          ctx.drawImage(
            elemImg,
            st.x,
            st.y,
            st.w,
            st.h,
            dx,
            dy,
            st.w * scale,
            st.h * scale,
          );
          ctx.restore();
        }
      };

      // Vẽ ngay khung hình 0 đồng bộ trước lần paint đầu tiên để không bị nháy 1 frame
      drawAt(0);

      const renderFrame = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startMs;

        if (!midpointFired && elapsed >= MIDPOINT_MS) {
          midpointFired = true;
          onMidpointRef.current(transition.to);
        }

        drawAt(elapsed);

        if (elapsed < TOTAL_MS) {
          rafId = window.requestAnimationFrame(renderFrame);
        } else {
          cleanupResize?.();
          cleanupResize = null;
          if (!midpointFired) {
            midpointFired = true;
            onMidpointRef.current(transition.to);
          }
          onCompleteRef.current(transition.to);
        }
      };

      rafId = window.requestAnimationFrame(renderFrame);
    };

    if (cachedBgImg && cachedElemImg) {
      startAnimation(cachedBgImg, cachedElemImg);
    } else {
      preloadChristmasTransitionAssets()
        .then(([bgImg, elemImg]) => startAnimation(bgImg, elemImg))
        .catch(() => {
          if (!cancelled) {
            onMidpointRef.current(transition.to);
            onCompleteRef.current(transition.to);
          }
        });
    }

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      cleanupResize?.();
    };
  }, [transition]);

  if (!transition) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="theme-transition-canvas"
      data-transition-to={transition.to}
      aria-hidden="true"
      className="fixed inset-0 z-[5] pointer-events-none"
    />
  );
};
