import imageCompression from 'browser-image-compression';
import { QUICK_CAPTURE_MAX_IMAGE_CHARS } from '@shared/quickCapture';

export const QUICK_CAPTURE_TARGET_MB = 1;

const SUPPORTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function getFileName(file: File | null | undefined): string {
  return file?.name || 'Selected file';
}

function validateQuickCaptureImage(file: File): void {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error(`${getFileName(file)} is not an image`);
  }

  if (!SUPPORTED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    throw new Error(
      `${getFileName(file)} is not a supported image format. Use JPEG, PNG, or WebP.`,
    );
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Failed to read ${getFileName(file)} as a data URL`));
      }
    };
    reader.onerror = () => reject(new Error(`Failed to read ${getFileName(file)}`));
    reader.onabort = () => reject(new Error(`Reading ${getFileName(file)} was cancelled`));

    try {
      reader.readAsDataURL(file);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(`Failed to read ${getFileName(file)}`));
    }
  });
}

export async function prepareQuickCaptureImage(file: File): Promise<string> {
  validateQuickCaptureImage(file);

  const compressed = await imageCompression(file, {
    maxSizeMB: QUICK_CAPTURE_TARGET_MB,
    maxWidthOrHeight: 1920,
    useWebWorker: true,
  });

  const dataUrl = await fileToDataUrl(compressed);
  if (dataUrl.length > QUICK_CAPTURE_MAX_IMAGE_CHARS) {
    throw new Error(`${getFileName(file)} is too large after compression`);
  }

  return dataUrl;
}

export async function prepareQuickCaptureImages(files: File[]): Promise<string[]> {
  return Promise.all(files.map((file) => prepareQuickCaptureImage(file)));
}
