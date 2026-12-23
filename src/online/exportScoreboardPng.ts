import type { OnlineRoomSnapshot, PlayerResultSummary } from '../shared/onlineProtocol';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export async function exportScoreboardToPng(snapshot: OnlineRoomSnapshot): Promise<void> {
  const results: PlayerResultSummary[] = [...(snapshot.results ?? [])].sort(
    (a, b) => a.rank - b.rank || a.slot - b.slot,
  );
  const hardest = (snapshot.hardestItems ?? []).slice(0, 3);
  const hasPodium = results.length >= 1;

  const W = 1080;
  const PAD = 48;
  const HEADER_H = 164;
  const PODIUM_H = hasPodium ? 240 : 0;
  const TABLE_HEADER_H = 44;
  const ROW_H = 46;
  const TABLE_H = TABLE_HEADER_H + Math.max(1, results.length) * ROW_H + 24;
  const HARDEST_H = hardest.length > 0 ? 74 + hardest.length * 52 : 0;
  const FOOTER_H = 56;
  const H = PAD + HEADER_H + (hasPodium ? PODIUM_H + 20 : 0) + TABLE_H + (HARDEST_H ? HARDEST_H + 24 : 0) + FOOTER_H;

  const DPR = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xuất ảnh Canvas.');
  }
  ctx.scale(DPR, DPR);

  const fontFamily = '"Google Sans", system-ui, -apple-system, sans-serif';

  // Nền giấy kem sang trọng
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(1, '#1e293b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Tờ bảng điểm chính
  const cardX = PAD - 12;
  const cardY = 24;
  const cardW = W - (PAD - 12) * 2;
  const cardH = H - 48;
  roundRect(ctx, cardX, cardY, cardW, cardH, 28);
  ctx.fillStyle = '#fffcf7';
  ctx.fill();

  // Header gradient
  roundRect(ctx, cardX, cardY, cardW, HEADER_H, 28);
  const headGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + HEADER_H);
  headGrad.addColorStop(0, '#b91c1c');
  headGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = headGrad;
  ctx.fill();
  // Vuông góc dưới header
  ctx.fillRect(cardX, cardY + HEADER_H - 28, cardW, 28);

  const modeLabel = snapshot.settings.mode === 'mcq' ? 'Trắc nghiệm 4 lựa chọn' : 'Gõ tay ngữ nghĩa';
  const avg =
    results.length > 0
      ? (results.reduce((s, r) => s + r.score10, 0) / results.length).toFixed(2)
      : '0.00';
  const max = results.length > 0 ? Math.max(...results.map((r) => r.score10)) : 0;
  const nowStr = new Date().toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `700 15px ${fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText('KIANA OSCE • BẢNG ĐIỂM THI ĐẤU CHẠY TRẠM ONLINE', PAD + 16, cardY + 42);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 38px ${fontFamily}`;
  ctx.fillText(`Phòng ${snapshot.roomCode}  •  ${results.length} thí sinh`, PAD + 16, cardY + 92);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = `600 16px ${fontFamily}`;
  ctx.fillText(
    `${snapshot.effectiveStationCount} trạm  •  ${modeLabel}  •  TB lớp: ${avg}/10  •  Cao nhất: ${max}/10`,
    PAD + 16,
    cardY + 128,
  );
  ctx.textAlign = 'right';
  ctx.font = `500 14px ${fontFamily}`;
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.fillText(nowStr, cardX + cardW - 28, cardY + 42);

  let curY = cardY + HEADER_H + 24;

  // Bục vinh danh Top 3
  if (hasPodium) {
    const podiumSlots: Array<{
      item: PlayerResultSummary | undefined;
      x: number;
      h: number;
      label: string;
      bg: string;
      border: string;
      text: string;
    }> = [
      {
        item: results[1],
        x: cardX + 34,
        h: 158,
        label: 'HẠNG 2',
        bg: '#f1f5f9',
        border: '#94a3b8',
        text: '#334155',
      },
      {
        item: results[0],
        x: cardX + 34 + 318,
        h: 196,
        label: 'VÔ ĐỊCH #1',
        bg: '#fef3c7',
        border: '#d97706',
        text: '#78350f',
      },
      {
        item: results[2],
        x: cardX + 34 + 636,
        h: 140,
        label: 'HẠNG 3',
        bg: '#ffedd5',
        border: '#ea580c',
        text: '#7c2d12',
      },
    ];

    const colW = 296;
    const baseLine = curY + PODIUM_H - 16;

    for (const p of podiumSlots) {
      if (!p.item) continue;
      const py = baseLine - p.h;
      roundRect(ctx, p.x, py, colW, p.h, 20);
      ctx.fillStyle = p.bg;
      ctx.fill();
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = p.text;
      ctx.font = `900 14px ${fontFamily}`;
      ctx.fillText(p.label, p.x + colW / 2, py + 30);

      ctx.fillStyle = '#0f172a';
      ctx.font = `800 21px ${fontFamily}`;
      ctx.fillText(
        truncateText(ctx, `P${p.item.slot} • ${p.item.name}`, colW - 28),
        p.x + colW / 2,
        py + 66,
      );

      ctx.fillStyle = '#b91c1c';
      ctx.font = `900 32px ${fontFamily}`;
      ctx.fillText(`${p.item.score10}/10`, p.x + colW / 2, py + 112);

      ctx.fillStyle = '#475569';
      ctx.font = `700 14px ${fontFamily}`;
      ctx.fillText(
        `${p.item.correctCount}/${p.item.totalQuestions} câu đúng`,
        p.x + colW / 2,
        py + 138,
      );
    }
    curY += PODIUM_H + 10;
  }

  // Bảng xếp hạng đầy đủ
  const tX = cardX + 28;
  const tW = cardW - 56;
  roundRect(ctx, tX, curY, tW, TABLE_H, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  roundRect(ctx, tX, curY, tW, TABLE_HEADER_H, 16);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.fillRect(tX, curY + TABLE_HEADER_H - 16, tW, 16);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#475569';
  ctx.font = `800 13px ${fontFamily}`;
  ctx.fillText('HẠNG', tX + 20, curY + 27);
  ctx.fillText('THÍ SINH', tX + 104, curY + 27);
  ctx.textAlign = 'right';
  ctx.fillText('ĐÚNG / TỔNG', tX + tW - 140, curY + 27);
  ctx.fillText('ĐIỂM', tX + tW - 24, curY + 27);

  let rowY = curY + TABLE_HEADER_H + 8;
  results.forEach((row, idx) => {
    if (idx % 2 === 1) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(tX + 4, rowY, tW - 8, ROW_H);
    }
    const textY = rowY + 29;
    ctx.textAlign = 'left';
    ctx.fillStyle =
      row.rank === 1 ? '#b45309' : row.rank === 2 ? '#475569' : row.rank === 3 ? '#c2410c' : '#64748b';
    ctx.font = `900 15px ${fontFamily}`;
    ctx.fillText(`#${row.rank}`, tX + 20, textY);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 16px ${fontFamily}`;
    ctx.fillText(
      truncateText(ctx, `P${row.slot} — ${row.name}`, tW - 340),
      tX + 104,
      textY,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = `700 15px ${fontFamily}`;
    ctx.fillText(`${row.correctCount}/${row.totalQuestions}`, tX + tW - 140, textY);

    ctx.fillStyle = '#b91c1c';
    ctx.font = `900 16px ${fontFamily}`;
    ctx.fillText(`${row.score10}`, tX + tW - 24, textY);

    rowY += ROW_H;
  });

  curY += TABLE_H + 20;

  // Top 3 Câu tử thần cả phòng
  if (hardest.length > 0) {
    roundRect(ctx, tX, curY, tW, HARDEST_H, 16);
    ctx.fillStyle = '#fff1f2';
    ctx.fill();
    ctx.strokeStyle = '#fecdd3';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#9f1239';
    ctx.font = `900 15px ${fontFamily}`;
    ctx.fillText('🔥 TOP CÂU TỬ THẦN CẢ PHÒNG', tX + 20, curY + 34);

    let hy = curY + 58;
    for (const h of hardest) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `800 14px ${fontFamily}`;
      ctx.textAlign = 'left';
      ctx.fillText(
        truncateText(
          ctx,
          `Trạm ${h.stationNumber} (#${h.detailNumber}): ${h.correctAnswer}`,
          tW - 210,
        ),
        tX + 20,
        hy + 12,
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = '#be123c';
      ctx.font = `800 14px ${fontFamily}`;
      ctx.fillText(
        `${h.wrongCount}/${h.totalAttempted} sai (${h.wrongRatePercent}%)`,
        tX + tW - 20,
        hy + 12,
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = '#64748b';
      ctx.font = `500 12px ${fontFamily}`;
      ctx.fillText(truncateText(ctx, h.stationTitle, tW - 200), tX + 20, hy + 30);
      hy += 52;
    }
    curY += HARDEST_H + 14;
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = `600 13px ${fontFamily}`;
  ctx.fillText('arkparado.github.io/KianaOSCE • Mục tiêu là qua môn', W / 2, H - 36);

  await new Promise<void>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Không thể tạo file ảnh PNG.'));
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KianaOSCE_BangDiem_${snapshot.roomCode}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve();
    }, 'image/png');
  });
}
