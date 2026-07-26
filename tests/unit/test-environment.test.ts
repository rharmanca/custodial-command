import { describe, expect, it } from 'vitest';

describe('unit test environment', () => {
  it('provides a browser-like document', () => {
    const main = document.createElement('main');
    main.setAttribute('aria-label', 'Main content');
    document.body.append(main);
    expect(document.querySelector('main')).toHaveAccessibleName('Main content');
  });
});
