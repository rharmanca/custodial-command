import { describe, expect, it } from 'vitest';
import {
  QUICK_CAPTURE_MAX_IMAGE_CHARS,
  quickCaptureRequestSchema,
} from '@shared/quickCapture';

const valid = {
  school: ' main-campus ',
  captureLocation: ' Hallway ',
  inspectorName: ' Test Inspector ',
  images: ['data:image/jpeg;base64,AAAA'],
};

describe('Quick Capture request schema', () => {
  it('accepts a valid request and trims bounded text fields', () => {
    const result = quickCaptureRequestSchema.safeParse(valid);

    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.school).toBe('main-campus');
    expect(result.data.captureLocation).toBe('Hallway');
    expect(result.data.inspectorName).toBe('Test Inspector');
  });

  it('requires a nonblank inspector name within the documented limit', () => {
    expect(quickCaptureRequestSchema.safeParse({ ...valid, inspectorName: '   ' }).success).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({
        ...valid,
        inspectorName: 'x'.repeat(101),
      }).success,
    ).toBe(false);
  });

  it('requires one or more supported image data URLs without an artificial count limit', () => {
    expect(quickCaptureRequestSchema.safeParse(valid).success).toBe(true);
    expect(quickCaptureRequestSchema.safeParse({ ...valid, images: [] }).success).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({
        ...valid,
        images: Array.from({ length: 6 }, () => valid.images[0]),
      }).success,
    ).toBe(true);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, images: ['not-an-image'] }).success,
    ).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({
        ...valid,
        images: ['data:image/gif;base64,AAAA'],
      }).success,
    ).toBe(false);
  });

  it('enforces the shared maximum image data URL length', () => {
    const oversizedImage = `data:image/jpeg;base64,${'A'.repeat(QUICK_CAPTURE_MAX_IMAGE_CHARS)}`;

    expect(oversizedImage.length).toBeGreaterThan(QUICK_CAPTURE_MAX_IMAGE_CHARS);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, images: [oversizedImage] }).success,
    ).toBe(false);
  });

  it('accepts only positive integer schedule ids', () => {
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, scheduleId: 12 }).success,
    ).toBe(true);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, scheduleId: '12' }).success,
    ).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, scheduleId: 0 }).success,
    ).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, scheduleId: -1 }).success,
    ).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, scheduleId: 12.5 }).success,
    ).toBe(false);
  });

  it('bounds school and capture location strings', () => {
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, school: 'x'.repeat(101) }).success,
    ).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, captureLocation: 'x'.repeat(201) }).success,
    ).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, school: '   ' }).success,
    ).toBe(false);
    expect(
      quickCaptureRequestSchema.safeParse({ ...valid, captureLocation: '   ' }).success,
    ).toBe(false);
  });
});
