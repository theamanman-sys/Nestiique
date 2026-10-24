import { redirect } from 'next/navigation';
import { getViewer } from '@/server/auth';

/**
 * Entry point.
 *
 * Signed in with a profile → the cinematic homepage.
 * Signed in without a profile → profile selection.
 * Not signed in → sign in / register.
 */
export default async function IndexPage() {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  if (!viewer.active) redirect('/profiles');
  redirect('/home');
}