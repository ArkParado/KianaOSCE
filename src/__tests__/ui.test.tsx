// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../components/ErrorBoundary';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ErrorBoundary khôi phục an toàn khi có lỗi render', () => {
  it('bắt lỗi component con, hiển thị màn hình thân thiện và khôi phục khi bấm thử lại', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let shouldThrow = true;
    const BoomChild: React.FC = () => {
      if (shouldThrow) throw new Error('Simulated crash');
      return <div data-testid="recovered-child">OK</div>;
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      act(() => {
        root.render(
          <ErrorBoundary scopeLabel="Kiểm thử">
            <BoomChild />
          </ErrorBoundary>,
        );
      });

      expect(container.querySelector('[data-testid="app-error-boundary"]')).not.toBeNull();
      expect(container.textContent).toContain('Simulated crash');

      shouldThrow = false;
      const retryBtn = container.querySelector(
        '[data-testid="error-boundary-retry-btn"]',
      ) as HTMLButtonElement | null;
      expect(retryBtn).not.toBeNull();

      act(() => {
        retryBtn?.click();
      });

      expect(container.querySelector('[data-testid="app-error-boundary"]')).toBeNull();
      expect(container.querySelector('[data-testid="recovered-child"]')?.textContent).toBe('OK');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
      errSpy.mockRestore();
    }
  });
});
