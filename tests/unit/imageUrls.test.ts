import { describe, expect, it } from 'vitest';

import { thumbnailUrlFor } from '@/utils/imageUrls';

describe('thumbnailUrlFor', () => {
  it('leaves data URLs unchanged so their payload remains valid', () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
    expect(thumbnailUrlFor(dataUrl)).toBe(dataUrl);
  });

  it('adds the thumbnail query to ordinary and existing-query URLs', () => {
    expect(thumbnailUrlFor('/uploads/photo.png')).toBe('/uploads/photo.png?thumb=1');
    expect(thumbnailUrlFor('/uploads/photo.png?token=safe')).toBe(
      '/uploads/photo.png?token=safe&thumb=1',
    );
  });
});
