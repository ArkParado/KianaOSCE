import type { StudyProfile } from '../utils/achievements';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Xuất thẻ tổng kết Chuỗi ôn thi & Huy hiệu Clawd dạng ảnh PNG độ phân giải cao (100% offline).
 */
export async function exportStudyProfileCardPng(profile: StudyProfile): Promise<void> {
  const width = 1080;
  const height = 640;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Nền gradient xanh đêm sang trọng + lưới blueprint mờ
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.55, '#172554');
  grad.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Khung thẻ chính
  drawRoundedRect(ctx, 40, 36, width - 80, height - 72, 32);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Header
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 18px "Google Sans", system-ui, sans-serif';
  ctx.fillText('KIANAOSCE • HỒ SƠ CHẠY TRẠM GIẢI PHẪU', 78, 88);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 38px "Google Sans", system-ui, sans-serif';
  ctx.fillText('Thành Tích Ôn Thi & Huy Hiệu Clawd', 78, 134);

  // Ngày xuất
  const dateLabel = new Date().toLocaleDateString('vi-VN');
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 16px "Google Sans", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Cập nhật: ${dateLabel}`, width - 78, 88);
  ctx.textAlign = 'left';

  // 4 ô chỉ số nổi bật
  const stats = [
    {
      label: 'CHUỖI HIỆN TẠI',
      value: `${profile.currentStreak} ngày`,
      sub: `Kỷ lục: ${profile.longestStreak} ngày`,
      accent: '#fb923c',
    },
    {
      label: 'TỔNG TRẠM ĐÃ QUA',
      value: `${profile.totalStations}`,
      sub: `${profile.totalSessions} lượt thi`,
      accent: '#38bdf8',
    },
    {
      label: 'ĐỘ CHÍNH XÁC',
      value: `${profile.accuracyPct}%`,
      sub: `${profile.totalCorrect}/${profile.totalQuestions} câu đúng`,
      accent: '#34d399',
    },
    {
      label: 'HUY HIỆU CLAWD',
      value: `${profile.unlockedCount}/${profile.totalBadges}`,
      sub: profile.unlockedCount === profile.totalBadges ? 'Đã sưu tầm đủ!' : 'Đang mở khóa',
      accent: '#facc15',
    },
  ];

  const cardW = 216;
  const cardGap = 18;
  const startX = 78;
  const statsY = 168;

  stats.forEach((st, i) => {
    const x = startX + i * (cardW + cardGap);
    drawRoundedRect(ctx, x, statsY, cardW, 126, 20);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 13px "Google Sans", system-ui, sans-serif';
    ctx.fillText(st.label, x + 18, statsY + 32);

    ctx.fillStyle = st.accent;
    ctx.font = '900 34px "Google Sans", system-ui, sans-serif';
    ctx.fillText(st.value, x + 18, statsY + 76);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 14px "Google Sans", system-ui, sans-serif';
    ctx.fillText(st.sub, x + 18, statsY + 106);
  });

  // Lịch 7 ngày gần nhất
  const weekY = 324;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 16px "Google Sans", system-ui, sans-serif';
  ctx.fillText('NHỊP ÔN 7 NGÀY GẦN NHẤT', 78, weekY);

  profile.last7Days.forEach((d, idx) => {
    const cx = 114 + idx * 136;
    const cy = weekY + 46;
    drawRoundedRect(ctx, cx - 44, cy - 26, 88, 52, 16);
    ctx.fillStyle = d.sessionsCount > 0 ? 'rgba(16, 185, 129, 0.25)' : 'rgba(51, 65, 85, 0.55)';
    ctx.fill();
    ctx.strokeStyle = d.sessionsCount > 0 ? '#34d399' : d.isToday ? '#38bdf8' : 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = d.isToday ? 2 : 1.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = d.sessionsCount > 0 ? '#a7f3d0' : '#94a3b8';
    ctx.font = '800 15px "Google Sans", system-ui, sans-serif';
    ctx.fillText(d.dayLabel, cx, cy - 3);

    ctx.fillStyle = d.sessionsCount > 0 ? '#ffffff' : '#64748b';
    ctx.font = '700 13px "Google Sans", system-ui, sans-serif';
    ctx.fillText(d.sessionsCount > 0 ? `${d.sessionsCount} lượt` : '—', cx, cy + 17);
  });
  ctx.textAlign = 'left';

  // Danh sách huy hiệu đã mở khóa
  const badgesY = 438;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 16px "Google Sans", system-ui, sans-serif';
  ctx.fillText('HUY HIỆU ĐÃ MỞ KHÓA', 78, badgesY);

  const unlocked = profile.badges.filter((b) => b.unlocked);
  if (unlocked.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 16px "Google Sans", system-ui, sans-serif';
    ctx.fillText('Hoàn thành lượt chạy trạm đầu tiên để nhận huy hiệu Clawd đầu tiên!', 78, badgesY + 40);
  } else {
    let bx = 78;
    let by = badgesY + 22;
    ctx.font = '700 15px "Google Sans", system-ui, sans-serif';
    for (const b of unlocked) {
      const label = `★ ${b.title}`;
      const textW = ctx.measureText(label).width;
      const pillW = textW + 28;
      if (bx + pillW > width - 78) {
        bx = 78;
        by += 44;
      }
      if (by > height - 90) break;

      drawRoundedRect(ctx, bx, by, pillW, 34, 999);
      ctx.fillStyle =
        b.rarity === 'epic'
          ? 'rgba(250, 204, 21, 0.22)'
          : b.rarity === 'rare'
            ? 'rgba(56, 189, 248, 0.22)'
            : 'rgba(52, 211, 153, 0.22)';
      ctx.fill();
      ctx.strokeStyle =
        b.rarity === 'epic' ? '#facc15' : b.rarity === 'rare' ? '#38bdf8' : '#34d399';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, bx + 14, by + 22);
      bx += pillW + 10;
    }
  }

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '600 14px "Google Sans", system-ui, sans-serif';
  ctx.fillText('arkparado.github.io/KianaOSCE', 78, height - 56);

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `KianaOSCE_ThanhTich_${new Date().toISOString().slice(0, 10)}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
