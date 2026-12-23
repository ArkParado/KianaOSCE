import React from 'react';
import doctorGif from '../assets/clawd/doctor.gif';
import sprintGif from '../assets/clawd/sprint.gif';
import dashGif from '../assets/clawd/dash.gif';
import thinkGif from '../assets/clawd/think.gif';
import typingGif from '../assets/clawd/typing.gif';
import panicGif from '../assets/clawd/panic.gif';
import podiumGif from '../assets/clawd/podium.gif';
import thumbsUpGif from '../assets/clawd/thumbs-up.gif';
import sobGif from '../assets/clawd/sob.gif';
import readGif from '../assets/clawd/read.gif';

export type ClawdVariant =
  | 'doctor'
  | 'sprint'
  | 'dash'
  | 'think'
  | 'typing'
  | 'panic'
  | 'podium'
  | 'thumbsUp'
  | 'sob'
  | 'read';

const CLAWD_SRC: Record<ClawdVariant, string> = {
  doctor: doctorGif,
  sprint: sprintGif,
  dash: dashGif,
  think: thinkGif,
  typing: typingGif,
  panic: panicGif,
  podium: podiumGif,
  thumbsUp: thumbsUpGif,
  sob: sobGif,
  read: readGif,
};

interface ClawdMascotProps {
  variant: ClawdVariant;
  className?: string;
  alt?: string;
}

export const ClawdMascot: React.FC<ClawdMascotProps> = ({
  variant,
  className = 'h-14 w-14',
  alt = '',
}) => {
  return (
    <img
      src={CLAWD_SRC[variant]}
      alt={alt}
      aria-hidden={alt === '' ? true : undefined}
      draggable={false}
      className={`clawd-pixel select-none pointer-events-none shrink-0 object-contain ${className}`}
    />
  );
};
