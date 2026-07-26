import { z } from 'zod';

export const QUICK_CAPTURE_MAX_IMAGE_CHARS = 2_000_000;

const QUICK_CAPTURE_IMAGE_DATA_URL = new RegExp(
  '^data:image\\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$',
  'i',
);

export const quickCaptureRequestSchema = z.object({
  school: z.string().trim().min(1, 'School is required').max(100, 'School name is too long'),
  captureLocation: z.string().trim().min(1, 'Capture location is required').max(200, 'Capture location is too long'),
  inspectorName: z.string().trim().min(1, 'Inspector name is required').max(100, 'Inspector name is too long'),
  quickNotes: z.string().trim().max(200, 'Quick notes must be 200 characters or less').optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  scheduleId: z.number().int().positive().optional(),
  images: z.array(
    z.string()
      .max(QUICK_CAPTURE_MAX_IMAGE_CHARS, 'Image is too large')
      .regex(QUICK_CAPTURE_IMAGE_DATA_URL, 'Image must be a JPEG, PNG, or WebP data URL'),
  ).min(1, 'At least one image is required'),
});

export type QuickCaptureRequest = z.infer<typeof quickCaptureRequestSchema>;
