import React from 'react';
import { getSlotClawdGif } from '../shared/clawdGifCatalog';
import { resolvePublicAssetUrl } from './onlineConfig';

// Bảng màu nhấn lấy cảm hứng từ nhãn hội thoại Disco Elysium
const DISCO_ACCENTS = [
  { color: '#60a5fa', skill: 'LOGIC' },
  { color: '#c084fc', skill: 'PSYCHE' },
  { color: '#f87171', skill: 'PHYSIQUE' },
  { color: '#34d399', skill: 'EMPATHY' },
  { color: '#22d3ee', skill: 'PERCEPTION' },
  { color: '#fbbf24', skill: 'COMPOSURE' },
] as const;

export interface SlotDiscoAccent {
  color: string;
  prefix: string;
  shortBadge: string;
  skill: string;
}

export function getSlotDiscoAccent(slot: number): SlotDiscoAccent {
  if (slot === 0) {
    return {
      color: '#f59e0b',
      prefix: 'GIÁM THỊ',
      shortBadge: 'GT',
      skill: 'AUTHORITY',
    };
  }
  const idx = Math.max(0, (slot - 1) % DISCO_ACCENTS.length);
  const accent = DISCO_ACCENTS[idx];
  return {
    color: accent.color,
    prefix: `P${slot}`,
    shortBadge: `P${slot}`,
    skill: accent.skill,
  };
}

interface ClawdSlotAvatarProps {
  roomCode: string;
  slot: number;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Chân dung GIF Clawd vuông viền màu nhấn theo phong cách Disco Elysium,
 * ánh xạ deterministically không trùng lặp theo (roomCode, slot) và kèm badge góc P1..P20 / GT.
 */
export const ClawdSlotAvatar: React.FC<ClawdSlotAvatarProps> = ({
  roomCode,
  slot,
  name,
  size = 'md',
  className = '',
}) => {
  const accent = getSlotDiscoAccent(slot);
  const gif = getSlotClawdGif(roomCode, slot);
  const boxSize =
    size === 'sm' ? 'h-10 w-10' : size === 'lg' ? 'h-16 w-16 sm:h-20 sm:w-20' : 'h-12 w-12';
  const badgeText =
    size === 'sm' ? 'text-[9px] px-1' : size === 'lg' ? 'text-[11px] px-1.5' : 'text-[10px] px-1.5';

  return (
    <div
      className={`relative shrink-0 ${boxSize} rounded-lg bg-[#111318] shadow-[0_2px_8px_rgba(0,0,0,0.35)] ${className}`}
      style={{ border: `2px solid ${accent.color}` }}
      title={`${accent.prefix}${name ? ` • ${name}` : ''} [${accent.skill}]`}
    >
      <img
        src={resolvePublicAssetUrl(`clawd-gifs/${gif.file}`)}
        alt={name ? `${accent.prefix} ${name}` : accent.prefix}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="clawd-pixel h-full w-full rounded-[6px] object-contain p-0.5 select-none pointer-events-none"
      />
      <span
        className={`absolute -bottom-1 -right-1 rounded font-black leading-none py-0.5 text-slate-950 shadow-sm ring-1 ring-[#15171c] tabular-nums ${badgeText}`}
        style={{ backgroundColor: accent.color }}
      >
        {accent.shortBadge}
      </span>
    </div>
  );
};
