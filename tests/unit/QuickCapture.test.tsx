import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QuickCapturePage, { parseQuickCaptureQuery } from '@/pages/quick-capture';

const imageCompressionMock = vi.hoisted(() => vi.fn());

vi.mock('browser-image-compression', () => ({
  default: imageCompressionMock,
}));

vi.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({
    isOnline: true,
    wasOffline: false,
    lastChecked: new Date(),
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/utils/csrf', () => ({
  getCsrfToken: () => null,
  refreshCsrfTokenIfNeeded: vi.fn().mockResolvedValue(null),
}));

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function tinyPngFile(name = 'capture.png', type = 'image/png'): File {
  const bytes = Uint8Array.from(atob(TINY_PNG_BASE64), (character) => character.charCodeAt(0));
  return new File([bytes], name, { type });
}

async function completeCaptureWithoutInspector(user: ReturnType<typeof userEvent.setup>) {
  const school = screen.getByRole('combobox', { name: 'Select school' });
  school.focus();
  await user.keyboard('{ArrowDown}');
  await user.click(screen.getByRole('option', { name: 'Main Campus' }));
  await user.click(screen.getByRole('button', { name: 'Hallway' }));

  await user.upload(screen.getByLabelText(/Take Photo/i), tinyPngFile());
  await waitFor(() => expect(screen.getByText('1 photo selected')).toBeInTheDocument());
}

describe('Quick Capture Inspector Name', () => {
  beforeEach(() => {
    localStorage.clear();
    imageCompressionMock.mockReset();
    imageCompressionMock.mockImplementation((file: File) => Promise.resolve(file));
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('accepts only positive safe integer schedule ids from the URL', () => {
    expect(parseQuickCaptureQuery('?school=main-campus&location=Main+Hall&scheduleId=12')).toEqual({
      school: 'main-campus',
      location: 'Main Hall',
      scheduleId: 12,
    });
    expect(parseQuickCaptureQuery('?scheduleId=0')).toEqual({
      scheduleId: undefined,
    });
    expect(parseQuickCaptureQuery('?scheduleId=-1')).toEqual({
      scheduleId: undefined,
    });
    expect(parseQuickCaptureQuery('?scheduleId=12.5')).toEqual({
      scheduleId: undefined,
    });
  });

  it('requires and remembers inspector name', async () => {
    const user = userEvent.setup();
    render(<QuickCapturePage onBack={() => undefined} />);

    const inspector = screen.getByRole('textbox', { name: /Inspector Name/i });
    expect(inspector).toBeRequired();

    await user.type(inspector, '  Rob Test  ');
    fireEvent.blur(inspector);

    expect(localStorage.getItem('inspectorName')).toBe('Rob Test');
  });

  it('keeps Save disabled when inspector name is blank', async () => {
    const user = userEvent.setup();
    render(<QuickCapturePage onBack={() => undefined} />);

    await completeCaptureWithoutInspector(user);

    expect(screen.getByRole('button', { name: 'Save Quick Capture' })).toBeDisabled();
  });

  it('sends the trimmed inspector name and retains it after a successful save', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<QuickCapturePage onBack={() => undefined} />);

    const inspector = screen.getByRole('textbox', { name: /Inspector Name/i });
    await user.type(inspector, '  Rob Test  ');
    fireEvent.blur(inspector);
    await completeCaptureWithoutInspector(user);

    const saveButton = screen.getByRole('button', { name: 'Save Quick Capture' });
    expect(saveButton).toBeEnabled();
    await user.click(saveButton);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/inspections/quick-capture',
      expect.objectContaining({
        body: expect.stringContaining('"inspectorName":"Rob Test"'),
      }),
    ));
    expect(localStorage.getItem('inspectorName')).toBe('Rob Test');
  });

  it('shows a stable error when a failed save has no readable JSON response', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: vi.fn().mockRejectedValue(new Error('invalid response body')),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<QuickCapturePage onBack={() => undefined} />);
    await user.type(screen.getByRole('textbox', { name: /Inspector Name/i }), 'Rob Test');
    await completeCaptureWithoutInspector(user);
    await user.click(screen.getByRole('button', { name: 'Save Quick Capture' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Unknown error'));
    expect(screen.getByRole('button', { name: 'Save Quick Capture' })).toBeEnabled();
  });

  it('prefills a scheduled location from the URL and submits its valid schedule id', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/quick-capture?school=main-campus&location=Main+Hall&scheduleId=12');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({}),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<QuickCapturePage onBack={() => undefined} />);

    expect(screen.getByRole('combobox', { name: 'Select school' })).toHaveTextContent('Main Campus');
    const scheduledLocation = screen.getByRole('button', { name: 'Scheduled location: Main Hall' });
    expect(scheduledLocation).toBeVisible();
    expect(scheduledLocation).toHaveAttribute('aria-pressed', 'true');

    await user.type(screen.getByRole('textbox', { name: /Inspector Name/i }), 'Rob Test');
    await user.upload(screen.getByLabelText(/Take Photo/i), tinyPngFile());
    await waitFor(() => expect(screen.getByText('1 photo selected')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Save Quick Capture' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/inspections/quick-capture',
      expect.objectContaining({
        body: expect.stringContaining('"scheduleId":12'),
      }),
    ));
  });

  it('shows a per-file error without dropping valid photos', async () => {
    render(<QuickCapturePage onBack={() => undefined} />);

    const input = screen.getByLabelText(/Take Photo/i);
    fireEvent.change(input, {
      target: {
        files: [
      tinyPngFile('accepted.png'),
      tinyPngFile('unsupported.gif', 'image/gif'),
        ],
      },
    });

    await waitFor(() => expect(screen.getByText('1 photo selected')).toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/unsupported\.gif is not a supported image format/i));
  });

  it('shows processing state and disables photo input and Save until compression finishes', async () => {
    const user = userEvent.setup();
    render(<QuickCapturePage onBack={() => undefined} />);
    const input = screen.getByLabelText(/Take Photo/i);

    await user.upload(input, tinyPngFile('existing.png'));
    await waitFor(() => expect(screen.getByText('1 photo selected')).toBeInTheDocument());

    let resolveCompression: ((file: File) => void) | undefined;
    imageCompressionMock.mockImplementationOnce((file: File) => new Promise<File>((resolve) => {
      resolveCompression = resolve;
    }));

    await user.upload(input, tinyPngFile('processing.png'));

    expect(screen.getByText('Processing photos...')).toBeInTheDocument();
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove photo 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save Quick Capture' })).toBeDisabled();

    await waitFor(() => expect(resolveCompression).toBeTypeOf('function'));
    resolveCompression?.(tinyPngFile('processing.png'));
    await waitFor(() => expect(screen.getByText('2 photos selected')).toBeInTheDocument());
  });

  it('accepts more than five selected photos without an artificial count limit', async () => {
    const user = userEvent.setup();
    render(<QuickCapturePage onBack={() => undefined} />);

    await user.upload(screen.getByLabelText(/Take Photo/i), Array.from({ length: 6 }, (_, index) =>
      tinyPngFile(`capture-${index + 1}.png`),
    ));

    await waitFor(() => expect(screen.getByText('6 photos selected')).toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(imageCompressionMock.mock.calls.filter(([file]) =>
      (file as File).name.startsWith('capture-'),
    )).toHaveLength(6);
  });

  it('allows removing a photo and adding a replacement', async () => {
    const user = userEvent.setup();
    render(<QuickCapturePage onBack={() => undefined} />);
    const input = screen.getByLabelText(/Take Photo/i);

    await user.upload(input, tinyPngFile('first.png'));
    await waitFor(() => expect(screen.getByText('1 photo selected')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Remove photo 1' }));
    expect(screen.getByText('0 photos selected')).toBeInTheDocument();

    await user.upload(input, tinyPngFile('replacement.png'));
    await waitFor(() => expect(screen.getByText('1 photo selected')).toBeInTheDocument());
  });
});
