import React, { useEffect, useRef } from 'react';
import '@material/web/button/filled-button.js';
import '@material/web/button/filled-tonal-button.js';
import '@material/web/button/outlined-button.js';
import '@material/web/button/text-button.js';
import '@material/web/progress/linear-progress.js';
import '@material/web/switch/switch.js';
import '@material/web/ripple/ripple.js';

declare global {
  namespace JSX {
    interface IntrinsicElements {
      'md-filled-button': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          disabled?: boolean;
          type?: string;
        },
        HTMLElement
      >;
      'md-filled-tonal-button': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          disabled?: boolean;
          type?: string;
        },
        HTMLElement
      >;
      'md-outlined-button': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          disabled?: boolean;
          type?: string;
        },
        HTMLElement
      >;
      'md-text-button': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          disabled?: boolean;
          type?: string;
        },
        HTMLElement
      >;
      'md-linear-progress': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          value?: number;
          max?: number;
        },
        HTMLElement
      >;
      'md-switch': React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          selected?: boolean;
          disabled?: boolean;
        },
        HTMLElement
      >;
      'md-ripple': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

interface MdButtonProps {
  variant?: 'filled' | 'tonal' | 'outlined' | 'text';
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
  type?: 'button' | 'submit' | 'reset';
  children: React.ReactNode;
  ariaLabel?: string;
  'data-testid'?: string;
}

export const MdButton: React.FC<MdButtonProps> = ({
  variant = 'filled',
  disabled = false,
  onClick,
  className,
  style,
  type = 'button',
  children,
  ariaLabel,
  'data-testid': dataTestId,
}) => {
  const handleClick = () => {
    if (disabled) return;
    onClick?.();
  };

  if (variant === 'tonal') {
    return (
      <md-filled-tonal-button
        disabled={disabled || undefined}
        type={type}
        onClick={handleClick}
        className={className}
        style={style}
        aria-label={ariaLabel}
        data-testid={dataTestId}
      >
        <span className="inline-flex items-center justify-center gap-2">{children}</span>
      </md-filled-tonal-button>
    );
  }
  if (variant === 'outlined') {
    return (
      <md-outlined-button
        disabled={disabled || undefined}
        type={type}
        onClick={handleClick}
        className={className}
        style={style}
        aria-label={ariaLabel}
        data-testid={dataTestId}
      >
        <span className="inline-flex items-center justify-center gap-2">{children}</span>
      </md-outlined-button>
    );
  }
  if (variant === 'text') {
    return (
      <md-text-button
        disabled={disabled || undefined}
        type={type}
        onClick={handleClick}
        className={className}
        style={style}
        aria-label={ariaLabel}
        data-testid={dataTestId}
      >
        <span className="inline-flex items-center justify-center gap-2">{children}</span>
      </md-text-button>
    );
  }
  return (
    <md-filled-button
      disabled={disabled || undefined}
      type={type}
      onClick={handleClick}
      className={className}
      style={style}
      aria-label={ariaLabel}
      data-testid={dataTestId}
    >
      <span className="inline-flex items-center justify-center gap-2">{children}</span>
    </md-filled-button>
  );
};

interface MdSwitchControlProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}

export const MdSwitchControl: React.FC<MdSwitchControlProps> = ({
  checked,
  onChange,
  ariaLabel,
}) => {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current as (HTMLElement & { selected?: boolean }) | null;
    if (!el) return;
    el.selected = checked;
    const handler = () => {
      onChange(Boolean(el.selected));
    };
    el.addEventListener('change', handler);
    return () => {
      el.removeEventListener('change', handler);
    };
  }, [checked, onChange]);

  return <md-switch ref={ref} selected={checked || undefined} aria-label={ariaLabel} />;
};

interface MdProgressProps {
  value: number; // 0..1
  warning?: boolean;
  className?: string;
}

export const MdProgress: React.FC<MdProgressProps> = ({ value, warning = false, className }) => {
  return (
    <md-linear-progress
      value={Math.max(0, Math.min(1, value))}
      className={className}
      style={
        {
          width: '100%',
          '--md-linear-progress-active-indicator-color': warning ? '#fde047' : '#38bdf8',
          '--md-linear-progress-track-color': 'rgba(255,255,255,0.22)',
          '--md-linear-progress-track-height': '8px',
          '--md-linear-progress-active-indicator-height': '8px',
          '--md-linear-progress-track-shape': '999px',
        } as React.CSSProperties
      }
    />
  );
};
