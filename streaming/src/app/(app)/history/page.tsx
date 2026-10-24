import type { Metadata } from 'next';
import { LibraryView } from '@/components/library/library-view';
import { loadLibrary } from '@/server/library';

export const metadata: Metadata = { title: 'History' };
export const dynamic = 'force-dynamic';

export default async function HistoryPage() {
  const data = await loadLibrary();
  if (!data) return null;
  return <LibraryView data={data} initialTab="history" />;
}