'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { cn } from '@/lib/cn';
import { brand } from '@/config/brand';
import type { Profile } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Switch } from '@/components/ui/controls';
import { IconEdit, IconLock, IconPlus, IconTrash } from '@/components/ui/icon';
import { AVATAR_OPTIONS, ProfileAvatar } from './profile-avatar';
import { useToast } from '@/components/providers/toast-provider';

const COLORS = ['#FF2E4D', '#FF6A2B', '#C6F432', '#3DA5FF', '#B47CFF', '#FF7A8F', '#7CF29B', '#C9CBD6'];

export function ProfilePicker({
  profiles,
  email,
  isDemoAccount,
}: {
  profiles: Profile[];
  email: string;
  isDemoAccount: boolean;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pinFor, setPinFor] = useState<Profile | null>(null);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [creating, setCreating] = useState(false);

  const choose = useCallback(
    async (profile: Profile, suppliedPin?: string) => {
      setPendingId(profile.id);
      setPinError(null);
      try {
        const response = await fetch('/api/profiles/select', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profileId: profile.id, pin: suppliedPin }),
        });
        const body = (await response.json()) as { error?: string };
        if (response.status === 403) {
          setPinFor(profile);
          setPin('');
          setPinError('That PIN is not right.');
          return;
        }
        if (!response.ok) {
          notify(body.error ?? 'Could not open that profile.', 'error');
          return;
        }
        router.push('/home');
        router.refresh();
      } finally {
        setPendingId(null);
      }
    },
    [notify, router],
  );

  return (
    <div className="min-h-dvh bg-ground">
      <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center px-5 py-14">
        <div className="mb-10 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-accent">
            {brand.eyebrow}
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-[2.6rem] sm:leading-[1.08]">
            Who&apos;s watching?
          </h1>
          <p className="mx-auto mt-3 max-w-md text-[13.5px] leading-relaxed text-muted">
            {email}
            {isDemoAccount ? ' · development account' : ''} — pick a profile to continue.
          </p>
        </div>

        <ul className="flex flex-wrap items-start justify-center gap-x-6 gap-y-9 sm:gap-x-9">
          {profiles.map((profile) => (
            <li key={profile.id} className="group relative">
              <button
                type="button"
                onClick={() => {
                  if (profile.pinHash) setPinFor(profile);
                  else void choose(profile);
                }}
                disabled={pendingId === profile.id}
                className="flex w-[7.5rem] flex-col items-center gap-3 rounded-xl p-2 transition-transform duration-200 hover:scale-[1.03] disabled:opacity-60"
              >
                <span className="relative">
                  <ProfileAvatar
                    avatarId={profile.avatarId}
                    colorSeed={profile.colorSeed}
                    name={profile.name}
                    size={104}
                    className="ring-2 ring-white/10 transition-shadow group-hover:ring-white/25"
                  />
                  {profile.pinHash ? (
                    <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-ground bg-chrome text-fg">
                      <IconLock size={13} />
                    </span>
                  ) : null}
                  {profile.kind === 'kids' ? (
                    <span className="absolute -left-1 -top-1 rounded-full border-2 border-ground bg-accent px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-accent-ink">
                      Kids
                    </span>
                  ) : null}
                </span>
                <span className="text-center text-[13.5px] font-medium leading-tight">{profile.name}</span>
              </button>
              <button
                type="button"
                onClick={() => setEditing(profile)}
                aria-label={`Edit ${profile.name}`}
                className={cn(
                  'absolute -right-1 -top-1 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-chrome text-muted',
                  'opacity-0 transition-opacity hover:text-fg focus-visible:opacity-100 group-hover:opacity-100',
                )}
              >
                <IconEdit size={14} />
              </button>
            </li>
          ))}

          {profiles.length < 8 ? (
            <li>
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex w-[7.5rem] flex-col items-center gap-3 rounded-xl p-2 transition-transform duration-200 hover:scale-[1.03]"
              >
                <span className="flex h-[104px] w-[104px] items-center justify-center rounded-[22%] border-2 border-dashed border-line-strong bg-elevated/40 text-muted transition-colors hover:border-accent hover:text-accent">
                  <IconPlus size={30} />
                </span>
                <span className="text-[13.5px] font-medium">Add profile</span>
              </button>
            </li>
          ) : null}
        </ul>

        <div className="mt-12 flex flex-wrap items-center justify-center gap-3 text-[12.5px] text-muted">
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await fetch('/api/auth/signout', { method: 'POST' });
              router.push('/login');
              router.refresh();
            }}
          >
            Switch account
          </Button>
          <span className="text-faint">·</span>
          <Button variant="ghost" size="sm" onClick={() => setEditing(profiles[0] ?? null)} disabled={!profiles[0]}>
            Manage profiles
          </Button>
        </div>
      </div>

      <PinDialog
        profile={pinFor}
        pin={pin}
        error={pinError}
        loading={pendingId === pinFor?.id}
        onPinChange={(value) => {
          setPin(value);
          setPinError(null);
        }}
        onClose={() => {
          setPinFor(null);
          setPin('');
          setPinError(null);
        }}
        onSubmit={() => {
          if (pinFor) void choose(pinFor, pin);
        }}
      />

      <ProfileDialog
        open={creating || editing !== null}
        profile={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={() => {
          setCreating(false);
          setEditing(null);
          router.refresh();
        }}
        onDeleted={() => {
          setCreating(false);
          setEditing(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function PinDialog({
  profile,
  pin,
  error,
  loading,
  onPinChange,
  onClose,
  onSubmit,
}: {
  profile: Profile | null;
  pin: string;
  error: string | null;
  loading: boolean;
  onPinChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Dialog
      open={Boolean(profile)}
      onClose={onClose}
      title={`${profile?.name ?? ''} is locked`}
      description="Enter the 4-digit profile PIN."
      size="sm"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" loading={loading} disabled={pin.length !== 4} onClick={onSubmit}>
            Unlock
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          value={pin}
          onChange={(event) => onPinChange(event.target.value.replace(/\D/g, ''))}
          aria-label="Profile PIN"
          className="w-full rounded-lg border border-line bg-ground/60 py-3 text-center text-2xl font-bold tracking-[0.5em] outline-none focus:border-accent/60"
        />
        {error ? <p className="mt-2 text-center text-[12.5px] text-danger">{error}</p> : null}
        <button type="submit" className="sr-only">
          Unlock
        </button>
      </form>
    </Dialog>
  );
}

function ProfileDialog({
  open,
  profile,
  onClose,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  profile: Profile | null;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}) {
  const { notify } = useToast();
  const [name, setName] = useState('');
  const [avatarId, setAvatarId] = useState('cinexa');
  const [colorSeed, setColorSeed] = useState(COLORS[0]!);
  const [kind, setKind] = useState<'adult' | 'kids'>('adult');
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  // Hydrate the form whenever a different profile (or a new one) is opened.
  const key = profile?.id ?? (open ? 'new' : null);
  if (open && key !== hydratedFor) {
    setHydratedFor(key);
    setName(profile?.name ?? '');
    setAvatarId(profile?.avatarId ?? 'cinexa');
    setColorSeed(profile?.colorSeed ?? COLORS[0]!);
    setKind(profile?.kind ?? 'adult');
    setPin('');
    setError(null);
  }
  if (!open && hydratedFor !== null) setHydratedFor(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/profiles', {
        method: profile ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(profile ? { profileId: profile.id } : {}),
          name,
          avatarId,
          colorSeed,
          kind,
          pin: pin || undefined,
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? 'Could not save the profile.');
        return;
      }
      notify(profile ? 'Profile updated' : 'Profile created');
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!profile) return;
    if (!window.confirm(`Delete the profile “${profile.name}” and everything saved to it?`)) return;
    setSaving(true);
    const response = await fetch(`/api/profiles?id=${encodeURIComponent(profile.id)}`, {
      method: 'DELETE',
    });
    setSaving(false);
    if (response.ok) {
      notify('Profile deleted', 'info');
      onDeleted();
    } else {
      const body = (await response.json()) as { error?: string };
      setError(body.error ?? 'Could not delete the profile.');
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={profile ? `Edit ${profile.name}` : 'Add a profile'}
      description="Profiles keep separate watchlists, downloads and settings."
      footer={
        <>
          {profile ? (
            <Button variant="danger" size="sm" onClick={remove} disabled={saving} className="mr-auto">
              <IconTrash size={15} />
              Delete
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" loading={saving} onClick={save}>
            {profile ? 'Save changes' : 'Create profile'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-3">
          <ProfileAvatar avatarId={avatarId} colorSeed={colorSeed} name={name || 'New'} size={84} />
          <div className="flex flex-wrap justify-center gap-1.5">
            {AVATAR_OPTIONS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setAvatarId(id)}
                aria-label={`Avatar ${id}`}
                aria-pressed={avatarId === id}
                className={cn(
                  'rounded-full transition-transform',
                  avatarId === id ? 'scale-110 ring-2 ring-accent' : 'opacity-70 hover:opacity-100',
                )}
              >
                <ProfileAvatar avatarId={id} colorSeed={colorSeed} name="" size={30} />
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setColorSeed(color)}
                aria-label={`Colour ${color}`}
                aria-pressed={colorSeed === color}
                className={cn(
                  'h-6 w-6 rounded-full border transition-transform',
                  colorSeed === color ? 'scale-110 border-fg' : 'border-transparent',
                )}
                style={{ background: color }}
              />
            ))}
          </div>
        </div>

        <Field label="Profile name" htmlFor="profile-name">
          <Input
            id="profile-name"
            value={name}
            maxLength={40}
            onChange={(event) => setName(event.target.value)}
            placeholder="Alex"
          />
        </Field>

        <Switch
          label="Kids profile"
          description="Kids profiles only browse family-friendly titles and hide adult categories."
          checked={kind === 'kids'}
          onChange={(value) => setKind(value ? 'kids' : 'adult')}
        />

        <Field
          label={profile?.pinHash ? 'Change PIN' : 'Profile PIN (optional)'}
          htmlFor="profile-pin"
          hint="4 digits"
        >
          <Input
            id="profile-pin"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
            placeholder={profile?.pinHash ? '••••' : 'Leave blank for none'}
          />
        </Field>

        {profile?.pinHash ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await fetch('/api/profiles', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ profileId: profile.id, pin: '' }),
              });
              notify('PIN removed', 'info');
              onSaved();
            }}
          >
            Remove PIN
          </Button>
        ) : null}

        {error ? <p className="text-[12.5px] text-danger">{error}</p> : null}
      </div>
    </Dialog>
  );
}