import { describe, expect, it, vi } from 'vitest';

const imageCompressionMock = vi.hoisted(() => vi.fn());

vi.mock('browser-image-compression', () => ({
  default: imageCompressionMock,
}));

import {
  QUICK_CAPTURE_TARGET_MB,
  prepareQuickCaptureImage,
  prepareQuickCaptureImages,
} from '@/utils/quickCaptureImages';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function tinyPngBytes(marker = ''): Uint8Array {
  const imageBytes = Uint8Array.from(atob(TINY_PNG_BASE64), (character) => character.charCodeAt(0));
  const markerBytes = new TextEncoder().encode(marker);
  const result = new Uint8Array(imageBytes.length + markerBytes.length);
  result.set(imageBytes);
  result.set(markerBytes, imageBytes.length);
  return result;
}

function imageFile(name: string, type = 'image/png', marker = ''): File {
  return new File([tinyPngBytes(marker)], name, { type });
}

function decodeDataUrl(dataUrl: string): string {
  return atob(dataUrl.split(',', 2)[1]);
}

describe('quick capture image preparation', () => {
  it('exposes the one-megabyte compression target', () => {
    expect(QUICK_CAPTURE_TARGET_MB).toBe(1);
  });

  it('rejects non-image input before compression', async () => {
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });

    await expect(prepareQuickCaptureImage(file)).rejects.toThrow('notes.txt is not an image');
    expect(imageCompressionMock).not.toHaveBeenCalled();
  });

  it('rejects an unexpected missing file with a stable validation error', async () => {
    await expect(prepareQuickCaptureImage(null as unknown as File)).rejects.toThrow(
      'Selected file is not an image',
    );
    expect(imageCompressionMock).not.toHaveBeenCalled();
  });

  it('rejects image formats outside explicit JPEG, PNG, and WebP support', async () => {
    const file = imageFile('animation.gif', 'image/gif');

    await expect(prepareQuickCaptureImage(file)).rejects.toThrow(
      'animation.gif is not a supported image format',
    );
    expect(imageCompressionMock).not.toHaveBeenCalled();
  });

  it('compresses a supported image and returns a data URL', async () => {
    const file = imageFile('capture.png');
    imageCompressionMock.mockResolvedValueOnce(file);

    const dataUrl = await prepareQuickCaptureImage(file);

    expect(imageCompressionMock).toHaveBeenCalledWith(file, {
      maxSizeMB: QUICK_CAPTURE_TARGET_MB,
      maxWidthOrHeight: 1920,
      useWebWorker: true,
    });
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(dataUrl).toContain(TINY_PNG_BASE64);
  });

  it('preserves selected order even when compression resolves out of order', async () => {
    const first = imageFile('first.png', 'image/png', 'first');
    const second = imageFile('second.png', 'image/png', 'second');

    imageCompressionMock.mockImplementation((file: File) => new Promise((resolve) => {
      const delay = file.name === 'first.png' ? 20 : 0;
      setTimeout(() => resolve(file), delay);
    }));

    const dataUrls = await prepareQuickCaptureImages([first, second]);

    expect(dataUrls).toHaveLength(2);
    expect(decodeDataUrl(dataUrls[0])).toContain('first');
    expect(decodeDataUrl(dataUrls[1])).toContain('second');
  });

  it('processes more than five images without an artificial count limit', async () => {
    const files = Array.from({ length: 6 }, (_, index) =>
      imageFile(`capture-${index + 1}.png`),
    );
    imageCompressionMock.mockImplementation((file: File) => Promise.resolve(file));

    const dataUrls = await prepareQuickCaptureImages(files);

    expect(dataUrls).toHaveLength(6);
    expect(imageCompressionMock).toHaveBeenCalledTimes(6);
  });
});
