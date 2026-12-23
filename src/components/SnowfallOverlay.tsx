import React, { useEffect, useRef } from 'react';

interface SnowfallOverlayProps {
  enabled: boolean;
}

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  opacity: number;
  isStar: boolean;
}

function createFlake(width: number, height: number, randomY: boolean): Snowflake {
  const radius = 1.6 + Math.random() * 3.1;
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -10 - Math.random() * 40,
    radius,
    speedY: 22 + Math.random() * 44 + radius * 4,
    driftAmp: 12 + Math.random() * 24,
    driftFreq: 0.45 + Math.random() * 0.85,
    phase: Math.random() * Math.PI * 2,
    opacity: 0.45 + Math.random() * 0.45,
    isStar: radius >= 3.6 && Math.random() > 0.45,
  };
}

function drawStarFlake(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  opacity: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = `rgba(255, 255, 255, ${opacity.toFixed(2)})`;
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, opacity + 0.1).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export const SnowfallOverlay: React.FC<SnowfallOverlayProps> = ({ enabled }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let flakes: Snowflake[] = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = width < 640 ? 36 : width < 1280 ? 56 : 74;
      if (flakes.length < targetCount) {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(width, height, true));
        }
      } else if (flakes.length > targetCount) {
        flakes = flakes.slice(0, targetCount);
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const renderFlakes = (elapsedSec: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        const drawX = f.x + Math.sin(elapsedSec * f.driftFreq + f.phase) * f.driftAmp;
        if (f.isStar) {
          drawStarFlake(ctx, drawX, f.y, f.radius * 1.15, f.opacity);
        } else {
          const grad = ctx.createRadialGradient(drawX, f.y, 0, drawX, f.y, f.radius * 1.4);
          grad.addColorStop(0, `rgba(255, 255, 255, ${f.opacity.toFixed(2)})`);
          grad.addColorStop(0.65, `rgba(255, 252, 248, ${(f.opacity * 0.72).toFixed(2)})`);
          grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(drawX, f.y, f.radius * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    if (reducedMotion) {
      renderFlakes(0);
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const elapsedSec = (now - startTime) / 1000;

      for (const f of flakes) {
        f.y += f.speedY * dt;
        if (f.y > height + 14) {
          f.y = -12;
          f.x = Math.random() * width;
        }
      }

      renderFlakes(elapsedSec);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="snowfall-canvas"
      aria-hidden="true"
      className="fixed inset-0 z-[5] pointer-events-none"
    />
  );
};
