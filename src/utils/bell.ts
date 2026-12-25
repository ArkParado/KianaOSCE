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

const URGENT_TICK_STORAGE_KEY = 'kianaosce_urgent_tick_v1';

export function readUrgentTickEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  const saved = window.localStorage.getItem(URGENT_TICK_STORAGE_KEY);
  return saved !== '0';
}

export function saveUrgentTickEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(URGENT_TICK_STORAGE_KEY, enabled ? '1' : '0');
}

/**
 * Phát tiếng tích-tắc nhẹ ở 10 giây cuối bằng Web Audio API (0 KB tài nguyên ngoài).
 * - Giây 10..4: luân phiên nhịp "tích" (chẵn) / "tắc" (lẻ) êm tai.
 * - Giây 3..1: cao độ nhỉnh lên kèm nhịp kép nhẹ tạo áp lực phòng thi thật.
 */
export function playUrgentTick(
  remainingSec: number,
  muted: boolean,
  enabled: boolean = true,
): void {
  if (muted || !enabled) return;
  if (!Number.isFinite(remainingSec) || remainingSec < 1 || remainingSec > 10) return;

  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const isFinalThree = remainingSec <= 3;
  const pulses = isFinalThree ? [0, 0.14] : [0];
  const baseFreq = isFinalThree ? 1280 : remainingSec % 2 === 0 ? 1040 : 860;
  const peakGain = isFinalThree ? 0.14 : 0.1;

  for (let i = 0; i < pulses.length; i++) {
    const start = now + pulses[i];
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(i === 0 ? baseFreq : baseFreq * 1.12, start);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, start + 0.045);

    gainNode.gain.setValueAtTime(0.0001, start);
    gainNode.gain.exponentialRampToValueAtTime(i === 0 ? peakGain : peakGain * 0.65, start + 0.004);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(start);
    osc.stop(start + 0.065);
  }
}
