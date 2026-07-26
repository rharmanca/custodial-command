import { useEffect } from 'react';
import { render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useAccessibilityTester } from '@/components/ui/AccessibilityEnhancements';

function AuditHarness({ onReady }: { onReady: (runAudit: () => unknown) => void }) {
  const { runQuickAudit } = useAccessibilityTester();

  useEffect(() => {
    onReady(runQuickAudit);
  }, [onReady, runQuickAudit]);

  return (
    <main>
      <h1>Accessible test page</h1>
      <img alt="Fixture" src="/icon-192x192.svg" />
      <form>
        <label htmlFor="fixture-name">Name</label>
        <input id="fixture-name" />
      </form>
    </main>
  );
}

describe('useAccessibilityTester', () => {
  it('runs its audit callback without calling React hooks outside render', async () => {
    const onReady = vi.fn<(runAudit: () => unknown) => void>();
    render(<AuditHarness onReady={onReady} />);

    await waitFor(() => expect(onReady).toHaveBeenCalledOnce());
    const runAudit = onReady.mock.calls[0]?.[0];

    expect(runAudit).toBeTypeOf('function');
    expect(() => runAudit?.()).not.toThrow();
  });
});
