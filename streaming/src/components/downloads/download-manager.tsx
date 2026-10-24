'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DownloadJob } from '@/types/app';
import {
  cancelDownload as engineCancel,
  detectCapabilities,
  pauseDownload as enginePause,
  readOpfsFile,
  runDownload,
  storageUsage,
  type DownloadCapabilities,
} from '@/lib/downloads/engine';
import { useToast } from '@/components/providers/toast-provider';

export interface DownloadManagerValue {
  jobs: DownloadJob[];
  capabilities: DownloadCapabilities;
  usage: { usage: number | null; quota: number | null };
  loading: boolean;
  error: string | null;
  start: (input: StartDownloadInput) => Promise<void>;
  pause: (id: string) => void;
  cancel: (id: string) => void;
  retry: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  clearFinished: () => Promise<void>;
  playLocally: (locator: string) => Promise<string | null>;
  refresh: () => Promise<void>;
}

export interface StartDownloadInput {
  titleId: string;
  titleName: string;
  posterUrl: string | null;
  renditionId: string;
  renditionLabel: string;
  url: string;
  mimeType: string;
  fileName: string;
  bytesTotal: number | null;
}

const DownloadContext = createContext<DownloadManagerValue | null>(null);

export function DownloadProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ usage: number | null; quota: number | null }>({
    usage: null,
    quota: null,
  });
  const capabilities = useMemo(() => detectCapabilities(), []);
  const { notify } = useToast();
  const bootstrapped = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/downloads', { cache: 'no-store' });
      if (!response.ok) return;
      const body = (await response.json()) as { downloads: DownloadJob[] };
      setJobs(body.downloads ?? []);
    } catch {
      setError('Could not load your downloads.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;
    void refresh();
    void storageUsage().then(setUsage);
  }, [refresh]);

  const persist = useCallback(async (job: Omit<DownloadJob, 'profileId' | 'updatedAt'>) => {
    // Optimistic local update keeps the UI responsive; the server copy is the
    // record that survives a reload.
    setJobs((current) => {
      const index = current.findIndex((item) => item.id === job.id);
      const merged = { ...job, profileId: 'local', updatedAt: new Date().toISOString() };
      if (index === -1) return [merged, ...current];
      const next = [...current];
      next[index] = merged;
      return next;
    });
    try {
      const response = await fetch('/api/downloads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(job),
      });
      if (!response.ok) throw new Error('save failed');
    } catch {
      setError('A download update could not be saved to your account.');
    }
  }, []);
  /**
   * Read the job row left in state by the optimistic update, so the final
   * persist keeps its identity. Declared above `start`, which depends on it.
   */
  const readCurrentJob = useCallback(
    async (id: string): Promise<Omit<DownloadJob, 'profileId' | 'updatedAt'>> => {
      const job = jobs.find((item) => item.id === id);
      if (job) {
        const { profileId: _profileId, updatedAt: _updatedAt, ...rest } = job;
        return rest;
      }
      return {
        id,
        titleId: '',
        titleName: '',
        posterUrl: null,
        renditionId: '',
        renditionLabel: '',
        url: '',
        status: 'failed',
        bytesTotal: null,
        bytesDone: 0,
        method: 'browser',
        error: 'Job state lost. Retry the download.',
        createdAt: new Date().toISOString(),
        fileName: null,
      };
    },
    [jobs],
  );


  const start = useCallback(
    async (input: StartDownloadInput) => {
      const id = `${input.titleId}::${input.renditionId}`.replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 60);
      const base: Omit<DownloadJob, 'profileId' | 'updatedAt'> = {
        id,
        titleId: input.titleId,
        titleName: input.titleName,
        posterUrl: input.posterUrl,
        renditionId: input.renditionId,
        renditionLabel: input.renditionLabel,
        url: input.url,
        status: 'downloading',
        bytesTotal: input.bytesTotal,
        bytesDone: 0,
        method: capabilities.fileSystemAccess ? 'fsa' : capabilities.opfs ? 'browser' : 'browser',
        error: null,
        createdAt: new Date().toISOString(),
        fileName: input.fileName,
      };
      await persist({ ...base, status: 'queued' });

      const result = await runDownload(
        {
          id,
          url: input.url,
          fileName: input.fileName,
          mimeType: input.mimeType,
          titleName: input.titleName,
          renditionLabel: input.renditionLabel,
        },
        (progress) => {
          setJobs((current) =>
            current.map((job) =>
              job.id === id
                ? {
                    ...job,
                    status:
                      progress.status === 'paused'
                        ? 'paused'
                        : progress.status === 'cancelled'
                          ? 'cancelled'
                          : progress.status === 'failed'
                            ? 'failed'
                            : progress.status === 'completed'
                              ? 'completed'
                              : 'downloading',
                    bytesDone: progress.bytesDone,
                    bytesTotal: progress.bytesTotal ?? job.bytesTotal,
                    method: progress.method === 'opfs' ? 'browser' : progress.method,
                    error: progress.error,
                  }
                : job,
            ),
          );
        },
      );

      const snapshot = await readCurrentJob(id);
      const finalStatus: DownloadJob['status'] =
        result.status === 'paused'
          ? 'paused'
          : result.status === 'failed'
            ? 'failed'
            : result.status === 'cancelled'
              ? 'cancelled'
              : 'completed';
      await persist({
        ...snapshot,
        status: finalStatus,
        bytesDone: result.bytesDone,
        bytesTotal: result.bytesTotal ?? snapshot.bytesTotal,
        method: result.method === 'opfs' ? 'browser' : result.method,
        error: result.error,
        fileName: result.locator ?? snapshot.fileName,
      });

      if (result.status === 'completed') {
        notify(`${input.titleName} is ready`, 'success');
        void storageUsage().then(setUsage);
      } else if (result.status === 'paused') {
        notify('Download paused', 'info');
      } else if (result.status === 'cancelled') {
        notify('Download cancelled', 'info');
      } else if (result.status === 'failed') {
        notify(result.error ?? 'The download failed.', 'error');
      }
    },
    [
      capabilities.fileSystemAccess,
      capabilities.opfs,
      notify,
      persist,
      readCurrentJob,
    ],
  );

  const pause = useCallback((id: string) => {
    enginePause(id);
  }, []);

  const cancel = useCallback(
    async (id: string) => {
      engineCancel(id);
      const job = jobs.find((item) => item.id === id);
      if (!job) return;
      const { profileId: _p, updatedAt: _u, ...rest } = job;
      await persist({ ...rest, status: 'cancelled', error: null });
      setJobs((current) => current.filter((item) => item.id !== id));
    },
    [jobs, persist],
  );

  const retry = useCallback(
    async (id: string) => {
      const job = jobs.find((item) => item.id === id);
      if (!job) return;
      await start({
        titleId: job.titleId,
        titleName: job.titleName,
        posterUrl: job.posterUrl,
        renditionId: job.renditionId,
        renditionLabel: job.renditionLabel,
        url: job.url,
        mimeType: /\.webm($|\?)/i.test(job.url) ? 'video/webm' : 'video/mp4',
        fileName: job.fileName ?? `${job.titleName.replace(/[^\w.-]+/g, '_')}.mp4`,
        bytesTotal: job.bytesTotal,
      });
    },
    [jobs, start],
  );

  const remove = useCallback(
    async (id: string) => {
      engineCancel(id);
      setJobs((current) => current.filter((item) => item.id !== id));
      try {
        await fetch(`/api/downloads?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {
        setError('The removal could not be saved to your account.');
      }
    },
    [],
  );

  const clearFinished = useCallback(async () => {
    const finished = jobs.filter((job) =>
      ['completed', 'cancelled', 'failed'].includes(job.status),
    );
    for (const job of finished) {
      setJobs((current) => current.filter((item) => item.id !== job.id));
    }
    try {
      await fetch('/api/downloads', { method: 'DELETE' });
    } catch {
      setError('Cleanup could not be saved to your account.');
    }
  }, [jobs]);

  const playLocally = useCallback(async (locator: string) => {
    const file = await readOpfsFile(locator);
    return file?.blobUrl ?? null;
  }, []);

  const value = useMemo<DownloadManagerValue>(
    () => ({
      jobs,
      capabilities,
      usage,
      loading,
      error,
      start,
      pause,
      cancel: (id: string) => void cancel(id),
      retry,
      remove,
      clearFinished,
      playLocally,
      refresh,
    }),
    [jobs, capabilities, usage, loading, error, start, pause, cancel, retry, remove, clearFinished, playLocally, refresh],
  );

  return <DownloadContext.Provider value={value}>{children}</DownloadContext.Provider>;
}

export function useDownloads(): DownloadManagerValue {
  const context = useContext(DownloadContext);
  if (!context) throw new Error('useDownloads must be used inside <DownloadProvider>');
  return context;
}
