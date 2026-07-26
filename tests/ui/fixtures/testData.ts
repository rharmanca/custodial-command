import type { QuickCaptureRequest } from '../../../shared/quickCapture';

const ONE_PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

let markerSequence = 0;

export type QuickCaptureOverrides = Partial<QuickCaptureRequest> & {
  workerIndex?: number;
};

export interface QuickCaptureTestData {
  marker: string;
  payload: QuickCaptureRequest;
}

export function buildQuickCaptureTestData(
  overrides: QuickCaptureOverrides = {},
): QuickCaptureTestData {
  const workerIndex = overrides.workerIndex ?? 0;
  const marker = `E2E-${workerIndex}-${Date.now()}-${markerSequence++}`;
  const { workerIndex: _workerIndex, ...payloadOverrides } = overrides;

  return {
    marker,
    payload: {
      school: 'Test Academy',
      captureLocation: `Fixture Room ${workerIndex}`,
      inspectorName: 'E2E Inspector',
      quickNotes: marker,
      tags: ['e2e-fixture'],
      images: [ONE_PIXEL_PNG],
      ...payloadOverrides,
    },
  };
}
