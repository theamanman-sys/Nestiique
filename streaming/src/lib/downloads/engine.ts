'use client';

/**
 * Download engine.
 *
 * Three honest strategies, chosen from what the browser actually supports:
 *
 *  1. **File System Access API** — the user picks a destination, we stream the
 *     response into it with real byte progress, and support pause/resume via
 *     HTTP `Range`. The browser grants write access only to the file the user
 *     chose, so no arbitrary folder is ever touched.
 *  2. **OPFS (Origin Private File System)** — no prompt, private to the origin,
 *     real progress, and the file stays playable offline inside the app.
 *  3. **Plain browser download** — an anchor with `download`. The browser owns
 *     the transfer; progress is genuinely unknown, and the UI says so instead
 *     of faking a percentage.
 *
 * Nothing here bypasses DRM, and none of it is presented as an offline licence
 * for protected content.
 */

export type DownloadMethod = 'fsa' | 'opfs' | 'browser';

export interface DownloadRequest {
  /** Stable id so progress survives a re-render. */
  id: string;
  url: string;
  fileName: string;
  mimeType: string;
  titleName: string;
  renditionLabel: string;
}

export interface DownloadProgress {
  bytesDone: number;
  bytesTotal: number | null;
  /** 0–100 when the total is known, otherwise null. */
  percent: number | null;
  status: 'starting' | 'downloading' | 'paused' | 'completed' | 'failed' | 'cancelled';
  error: string | null;
  method: DownloadMethod;
  /** Opfs locator, when the bytes landed in the private file system. */
  locator: string | null;
}

export interface DownloadCapabilities {
  fileSystemAccess: boolean;
  opfs: boolean;
  storageEstimate: boolean;
  /** True when a plain download still gives the user a file they can keep. */
  browserDownload: boolean;
}

export function detectCapabilities(): DownloadCapabilities {
  if (typeof window === 'undefined') {
    return {
      fileSystemAccess: false,
      opfs: false,
      storageEstimate: false,
      browserDownload: false,
    };
  }
  const globalScope = window as unknown as {
    showSaveFilePicker?: unknown;
    showDirectoryPicker?: unknown;
    storage?: { getDirectory?: unknown };
    navigator?: Navigator & { storage?: { estimate?: unknown } };
  };
  return {
    fileSystemAccess: typeof globalScope.showSaveFilePicker === 'function',
    opfs: typeof globalScope.storage?.getDirectory === 'function',
    storageEstimate: typeof globalScope.navigator?.storage?.estimate === 'function',
    browserDownload: true,
  };
}

interface FileSystemWritableStreamLike {
  write: (data: BufferSource | Blob) => Promise<void>;
  close: () => Promise<void>;
  abort?: () => Promise<void>;
  seek?: (position: number) => Promise<void>;
}

interface FileSystemFileHandleLike {
  createWritable: (options?: { keepExistingData?: boolean }) => Promise<FileSystemWritableStreamLike>;
  name?: string;
}

type Controls = {
  abort: AbortController;
  paused: boolean;
  resume: (() => void) | null;
};

const controls = new Map<string, Controls>();

export function pauseDownload(id: string): void {
  const control = controls.get(id);
  if (!control) return;
  control.paused = true;
  control.abort.abort();
}

export function cancelDownload(id: string): void {
  const control = controls.get(id);
  if (!control) return;
  control.paused = false;
  control.abort.abort();
  controls.delete(id);
}

export function isPaused(id: string): boolean {
  return controls.get(id)?.paused ?? false;
}

export async function readContentLength(url: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const response = await fetch(url, { method: 'HEAD', signal });
    const header = response.headers.get('content-length');
    const value = header ? Number(header) : Number.NaN;
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

async function opfsDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const storage = (navigator as unknown as { storage?: { getDirectory?: () => Promise<FileSystemDirectoryHandle> } })
    .storage;
  if (!storage?.getDirectory) return null;
  try {
    const root = await storage.getDirectory();
    return await root.getDirectoryHandle('cinexa-downloads', { create: true });
  } catch {
    return null;
  }
}

export interface OpfsPlayableFile {
  blobUrl: string;
  bytes: number;
}

/** Read a completed OPFS download back so it can be played offline. */
export async function readOpfsFile(locator: string): Promise<OpfsPlayableFile | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
  try {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('cinexa-downloads', { create: true });
    const [name] = locator.split('/');
    if (!name) return null;
    const handle = await directory.getFileHandle(name);
    const file = await handle.getFile();
    return { blobUrl: URL.createObjectURL(file), bytes: file.size };
  } catch {
    return null;
  }
}

export async function deleteOpfsFile(locator: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return false;
  try {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('cinexa-downloads', { create: true });
    const [name] = locator.split('/');
    if (!name) return false;
    await directory.removeEntry(name);
    return true;
  } catch {
    return false;
  }
}

/**
 * Run a download. `startOffset` lets a retry resume a partial transfer through
 * the File System Access API (which can seek); OPFS and browser downloads
 * always start from zero.
 */
export async function runDownload(
  request: DownloadRequest,
  onProgress: (progress: DownloadProgress) => void,
  options: {
    preferFileSystem?: boolean;
    existingHandle?: FileSystemFileHandleLike | null;
    startOffset?: number;
  } = {},
): Promise<DownloadProgress> {
  const capabilities = detectCapabilities();
  const abort = new AbortController();
  const control: Controls = { abort, paused: false, resume: null };
  controls.set(request.id, control);

  const emit = (partial: Partial<DownloadProgress> & Pick<DownloadProgress, 'status' | 'method'>) => {
    onProgress({
      bytesDone: 0,
      bytesTotal: null,
      percent: null,
      error: null,
      locator: null,
      ...partial,
    });
  };

  const fail = (error: unknown): DownloadProgress => {
    const message =
      error instanceof DOMException && error.name === 'AbortError'
        ? control.paused
          ? 'Paused'
          : 'Cancelled'
        : error instanceof Error
          ? error.message
          : 'Download failed';
    const progress: DownloadProgress = {
      bytesDone: control.paused ? 0 : 0,
      bytesTotal: null,
      percent: null,
      status: control.paused ? 'paused' : 'cancelled',
      error: null,
      method: 'browser',
      locator: null,
      ...(message === 'Paused' ? {} : { status: 'cancelled', error: message }),
    };
    return progress;
  };

  try {
    // --- Strategy 1: File System Access API -------------------------------
    if (capabilities.fileSystemAccess && options.preferFileSystem !== false) {
      let handle = options.existingHandle ?? null;
      if (!handle) {
        const picker = (
          window as unknown as {
            showSaveFilePicker: (init: unknown) => Promise<FileSystemFileHandleLike>;
          }
        ).showSaveFilePicker;
        handle = await picker({
          suggestedName: request.fileName,
          types: [
            {
              description: `${request.renditionLabel} video`,
              accept: { [request.mimeType]: ['.mp4', '.m4v', '.webm'] },
            },
          ],
        });
      }

      const total = await readContentLength(request.url, abort.signal);
      emit({ status: 'starting', method: 'fsa', bytesTotal: total });

      await streamToFile(request, handle, abort.signal, control, total, options.startOffset ?? 0, (bytesDone, bytesTotal) =>
        emit({ status: 'downloading', method: 'fsa', bytesDone, bytesTotal }),
      );

      const finished: DownloadProgress = {
        bytesDone: total ?? 0,
        bytesTotal: total,
        percent: 100,
        status: 'completed',
        error: null,
        method: 'fsa',
        locator: null,
      };
      controls.delete(request.id);
      return finished;
    }

    // --- Strategy 2: OPFS --------------------------------------------------
    if (capabilities.opfs) {
      const directory = await opfsDirectory();
      if (directory) {
        const total = await readContentLength(request.url, abort.signal);
        emit({ status: 'starting', method: 'opfs', bytesTotal: total });

        const fileHandle = await directory.getFileHandle(request.fileName, { create: true });
        await streamToFile(
          request,
          fileHandle,
          abort.signal,
          control,
          total,
          0,
          (bytesDone, bytesTotal) => emit({ status: 'downloading', method: 'opfs', bytesDone, bytesTotal }),
        );

        const finished: DownloadProgress = {
          bytesDone: total ?? 0,
          bytesTotal: total,
          percent: 100,
          status: 'completed',
          error: null,
          method: 'opfs',
          locator: `cinexa-downloads/${request.fileName}`,
        };
        controls.delete(request.id);
        return finished;
      }
    }

    // --- Strategy 3: plain browser download --------------------------------
    emit({ status: 'starting', method: 'browser' });
    triggerBrowserDownload(request);
    const completed: DownloadProgress = {
      bytesDone: 0,
      bytesTotal: null,
      percent: null,
      status: 'completed',
      error: null,
      method: 'browser',
      locator: null,
    };
    controls.delete(request.id);
    return completed;
  } catch (error) {
    const progress = fail(error);
    controls.delete(request.id);
    return progress;
  }
}

async function streamToFile(
  request: DownloadRequest,
  handle: FileSystemFileHandleLike,
  signal: AbortSignal,
  control: Controls,
  total: number | null,
  startOffset: number,
  onTick: (bytesDone: number, bytesTotal: number | null) => void,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (startOffset > 0) headers.Range = `bytes=${startOffset}-`;

  const response = await fetch(request.url, { headers, signal });
  if (!response.ok && response.status !== 206) {
    throw new Error(`The media server replied ${response.status}.`);
  }

  const acceptedRange = response.status === 206;
  const offset = acceptedRange ? startOffset : 0;
  const declaredTotal =
    total ?? (response.headers.get('content-length') ? Number(response.headers.get('content-length')) : null);
  const bytesTotal = declaredTotal != null ? (acceptedRange ? offset + declaredTotal : declaredTotal) : null;

  const writable = await handle.createWritable({ keepExistingData: acceptedRange && offset > 0 });
  if (acceptedRange && offset > 0 && writable.seek) {
    await writable.seek(offset);
  }

  if (!response.body) {
    // No streaming support: buffer the whole file (still correct, just slower).
    const blob = await response.blob();
    await writable.write(blob);
    await writable.close();
    onTick(offset + blob.size, bytesTotal);
    return;
  }

  const reader = response.body.getReader();
  let bytesDone = offset;
  let lastTick = 0;

  const writeChunk = async (chunk: Uint8Array): Promise<void> => {
    // Copy into a fresh ArrayBuffer-backed view: streams reject views whose
    // buffer may be a SharedArrayBuffer.
    const view = new Uint8Array(chunk.byteLength);
    view.set(chunk);
    const done = () => {
      bytesDone += view.byteLength;
      const now = performance.now();
      if (now - lastTick > 120) {
        lastTick = now;
        onTick(bytesDone, bytesTotal);
      }
    };
    if (writable.write.length >= 2) {
      // Streams that accept (chunk, { at }) let us append without seeking.
      await (
        writable.write as unknown as (c: Uint8Array, o: { at: number }) => Promise<void>
      )(view, { at: bytesDone });
    } else {
      await writable.write(view);
    }
    done();
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) await writeChunk(value);
    if (control.paused) throw new DOMException('Paused', 'AbortError');
  }

  await writable.close();
  onTick(bytesDone, bytesTotal);
}

function triggerBrowserDownload(request: DownloadRequest): void {
  const anchor = document.createElement('a');
  anchor.href = request.url;
  anchor.download = request.fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function storageUsage(): Promise<{ usage: number | null; quota: number | null }> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usage: null, quota: null };
  }
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? null, quota: estimate.quota ?? null };
  } catch {
    return { usage: null, quota: null };
  }
}

/** Make the browser ask to keep this origin's data rather than evict it. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}