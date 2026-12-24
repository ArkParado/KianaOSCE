import React from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { ClawdMascot } from './ClawdMascot';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scopeLabel?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message || error.name
        : typeof error === 'string'
          ? error
          : 'Lỗi không xác định trong quá trình hiển thị.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[KianaOSCE ErrorBoundary]', this.props.scopeLabel ?? 'app', error, info);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const scopeText = this.props.scopeLabel
      ? `Khu vực "${this.props.scopeLabel}" vừa gặp sự cố hiển thị.`
      : 'Ứng dụng vừa gặp sự cố hiển thị ngoài dự kiến.';

    return (
      <div
        role="alert"
        data-testid="app-error-boundary"
        className="mx-auto my-8 max-w-lg px-4"
      >
        <div className="paper-sheet-lg rounded-[28px] p-6 sm:p-8 text-center">
          <div className="flex justify-center">
            <ClawdMascot variant="panic" className="h-20 w-20" alt="Clawd gặp sự cố" />
          </div>
          <span className="mt-3 inline-flex items-center rounded-full bg-[var(--md-sys-color-error-container)] px-3 py-1 text-xs font-extrabold text-[var(--md-sys-color-on-error-container)]">
            KianaOSCE • Khôi phục an toàn
          </span>
          <h2 className="mt-3 text-lg font-extrabold text-[var(--md-sys-color-on-surface)]">
            Ôi không, có lỗi nhỏ vừa xảy ra!
          </h2>
          <p className="mt-1.5 text-sm text-[var(--md-sys-color-on-surface-variant)]">
            {scopeText} Dữ liệu bộ trạm và lịch sử ôn thi trong máy của bạn vẫn an toàn.
          </p>

          {this.state.errorMessage && (
            <details className="mt-4 rounded-xl border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-3 text-left text-xs text-[var(--md-sys-color-on-surface-variant)]">
              <summary className="cursor-pointer font-bold">Xem chi tiết kỹ thuật</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11px]">
                {this.state.errorMessage}
              </pre>
            </details>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReset}
              data-testid="error-boundary-retry-btn"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-sys-color-primary)] px-5 py-2.5 text-sm font-bold text-[var(--md-sys-color-on-primary)] transition hover:opacity-90 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Thử khôi phục
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] px-5 py-2.5 text-sm font-bold text-[var(--md-sys-color-on-surface)] transition hover:opacity-90 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Tải lại trang
            </button>
          </div>
        </div>
      </div>
    );
  }
}
