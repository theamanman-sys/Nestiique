import type { Metadata } from 'next';
import { DownloadsView } from '@/components/downloads/downloads-view';

export const metadata: Metadata = { title: 'Downloads' };
export const dynamic = 'force-dynamic';

export default function DownloadsPage() {
  return <DownloadsView />;
}