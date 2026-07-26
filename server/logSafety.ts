const SENSITIVE_KEY_PATTERN = /(?:authorization|cookie|csrf|password|secret|session|token)/i;
const FILE_LOCATION_KEY_PATTERN = /(?:filename|originalname|path|url)$/i;
const IMAGE_DATA_KEY_PATTERN = /(?:images?|photos?|thumbnail|imageData|photoData|base64)$/i;
const DATA_IMAGE_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,/i;

function sanitizeValue(value: unknown, key = ''): unknown {
  if (SENSITIVE_KEY_PATTERN.test(key) || FILE_LOCATION_KEY_PATTERN.test(key)) {
    return '[redacted]';
  }

  if (IMAGE_DATA_KEY_PATTERN.test(key)) {
    return Array.isArray(value) ? { count: value.length } : '[redacted image data]';
  }

  if (typeof value === 'string') {
    if (DATA_IMAGE_PATTERN.test(value)) {
      return '[redacted image data]';
    }
    return value.length > 500 ? `${value.slice(0, 497)}…` : value;
  }

  if (Array.isArray(value)) {
    return value.map(item => sanitizeValue(item));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([nestedKey, nestedValue]) => [
        nestedKey,
        sanitizeValue(nestedValue, nestedKey),
      ]),
    );
  }

  return value;
}

export function sanitizeForLog(value: unknown): unknown {
  return sanitizeValue(value);
}
