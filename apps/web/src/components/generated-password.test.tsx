import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GeneratedPassword } from './generated-password';

// Owner, 28 November 2026 ("shorter passwords"): a generated password is shown as one word,
// with no gap and no space, so copying it gives the password as it is typed. Values invented.
describe('a generated password as it is shown', () => {
  it('is one word, with no gap and no space', () => {
    const { container } = render(<GeneratedPassword password="kp7wq2mz" />);
    const shown = container.querySelector('[data-generated-password]');
    expect(shown?.textContent).toBe('kp7wq2mz');
    expect(shown?.children).toHaveLength(0);
    expect(container.textContent).not.toMatch(/\s/);
  });
});
