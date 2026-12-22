let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

/**
 * Mở khóa Web Audio API khi người dùng bấm "Bắt đầu".
 */
export async function unlockAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // Trình duyệt có thể từ chối nếu không trong sự kiện tương tác
    }
  }
  // Phát xung im lặng ngắn để đảm bảo mở khóa trên iOS Safari
  try {
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Bỏ qua lỗi phụ
  }
}

/**
 * Phát tiếng chuông hết giờ bằng Web Audio API (không cần file âm thanh ngoài).
 */
export function playBell(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;

  // Âm chuông 2 hồi rõ ràng (tần số chính + hòa âm kim loại)
  const strikes = [0, 0.22];
  for (const offset of strikes) {
    const start = now + offset;
    const partials: Array<{ freq: number; gain: number; decay: number }> = [
      { freq: 880, gain: 0.35, decay: 0.55 },
      { freq: 1760, gain: 0.18, decay: 0.4 },
      { freq: 2637, gain: 0.08, decay: 0.28 },
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, start);

      gainNode.gain.setValueAtTime(0.0001, start);
      gainNode.gain.exponentialRampToValueAtTime(p.gain, start + 0.01);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, start + p.decay);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + p.decay + 0.02);
    }
  }
}
