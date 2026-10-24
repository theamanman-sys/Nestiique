import 'server-only';

/**
 * First-run seed. Creates one clearly-labelled development account with a few
 * profiles so the product is explorable immediately, plus any account declared
 * through `CINEXA_BOOTSTRAP_EMAIL` / `CINEXA_BOOTSTRAP_PASSWORD_HASH`.
 *
 * The demo credentials are printed on the sign-in page with an explicit warning:
 * this is a local development account system, not federated production identity.
 */

import { env } from '@/server/env';
import { hashSecret, newId } from '@/server/crypto';
import { makeSettings } from './store';
import { defaultInstructions } from '@/lib/instructions-defaults';
import type { Account } from '@/types/app';
import type { DatabaseShape } from './store-types';

export const DEMO_EMAIL = 'demo@cinexa.stream';
export const DEMO_PASSWORD = 'cinexa';

export function seedDatabase(data: DatabaseShape): DatabaseShape {
  let changed = false;

  if (Object.keys(data.accounts).length === 0) {
    const accountId = newId();
    const now = new Date().toISOString();
    const account: Account = {
      id: accountId,
      email: DEMO_EMAIL,
      passwordHash: hashSecret(DEMO_PASSWORD),
      role: 'admin',
      isDemo: true,
      isGuest: false,
      createdAt: now,
      lastLoginAt: null,
    };
    data.accounts[accountId] = account;

    const profiles = [
      { name: 'Alex', avatarId: 'cinexa', kind: 'adult' as const, colorSeed: '#FF2E4D', genres: ['Action', 'Science Fiction'] },
      { name: 'Sam', avatarId: 'ember', kind: 'adult' as const, colorSeed: '#3DA5FF', genres: ['Drama', 'Thriller'] },
      { name: 'Riley', avatarId: 'kids', kind: 'kids' as const, colorSeed: '#C6F432', genres: ['Animation', 'Family'] },
    ];

    profiles.forEach((profile, index) => {
      const profileId = newId();
      data.profiles[profileId] = {
        id: profileId,
        accountId,
        name: profile.name,
        avatarId: profile.avatarId,
        pinHash: null,
        kind: profile.kind,
        colorSeed: profile.colorSeed,
        favouriteGenres: profile.genres,
        createdAt: now,
        ...(index === 0 ? {} : {}),
      };
      data.settings[profileId] = makeSettings(profileId);
      data.instructions[profileId] = {
        profileId,
        updatedAt: now,
        current: defaultInstructions(),
        history: [],
      };
    });
    changed = true;
  }

  // Older documents predate the role field. They become viewers, never admins.
  for (const account of Object.values(data.accounts)) {
    if (!account.role) {
      account.role = 'viewer';
      changed = true;
    }
  }

  /**
   * A development document with no admin at all would leave /admin
   * unreachable. The seeded demo account is the documented local bootstrap, so
   * promote it only while the deployment has no admin — never demote anyone.
   */
  if (!Object.values(data.accounts).some((account) => account.role === 'admin')) {
    const demo = findAccountByEmail(data, DEMO_EMAIL);
    if (demo?.isDemo) {
      demo.role = 'admin';
      changed = true;
    }
  }

  // Any profile created without settings (e.g. by an older revision) gets defaults.
  for (const profile of Object.values(data.profiles)) {
    if (!data.settings[profile.id]) {
      data.settings[profile.id] = makeSettings(profile.id);
      changed = true;
    }
    if (!data.instructions[profile.id]) {
      data.instructions[profile.id] = {
        profileId: profile.id,
        updatedAt: new Date().toISOString(),
        current: defaultInstructions(),
        history: [],
      };
      changed = true;
    }
  }

  if (env.bootstrapEmail && env.bootstrapPasswordHash && !findAccountByEmail(data, env.bootstrapEmail)) {
    const accountId = newId();
    const now = new Date().toISOString();
    data.accounts[accountId] = {
      id: accountId,
      email: env.bootstrapEmail,
      passwordHash: env.bootstrapPasswordHash,
      role: env.bootstrapEmail.toLowerCase().endsWith('@cinexa.stream') ? 'admin' : 'viewer',
      isDemo: false,
      isGuest: false,
      createdAt: now,
      lastLoginAt: null,
    };
    const profileId = newId();
    data.profiles[profileId] = {
      id: profileId,
      accountId,
      name: 'Owner',
      avatarId: 'cinexa',
      pinHash: null,
      kind: 'adult',
      colorSeed: '#FF2E4D',
      favouriteGenres: [],
      createdAt: now,
    };
    data.settings[profileId] = makeSettings(profileId);
    data.instructions[profileId] = {
      profileId,
      updatedAt: now,
      current: defaultInstructions(),
      history: [],
    };
    changed = true;
  }

  if (data.voteQuestions.length === 0) {
    seedVoteQuestions(data);
    changed = true;
  }

  if (!data.deployment) {
    data.deployment = {
      downloadsEnabled: true,
      assistantEnabled: true,
      announcement: '',
      updatedAt: new Date().toISOString(),
      updatedBy: null,
    };
    changed = true;
  }

  if (changed) console.info('[cinexa] development database seeded');
  return data;
}

/**
 * The opening questions a viewer is asked to settle.
 *
 * These are genuine open decisions for this deployment, not vanity polls: the
 * answers change what gets built. They are written to disk once, then they are
 * the viewer's to answer.
 */
function seedVoteQuestions(data: DatabaseShape): void {
  const now = Date.now();
  const questions = [
    {
      id: 'vote-what-to-build-next',
      kind: 'feature' as const,
      prompt: 'What should we build next?',
      context:
        'This is the only roadmap input that counts. Whichever option leads gets built first, and the result is listed in the Updates tab.',
      autoApply: true,
      options: [
        { id: 'opt-dash', label: 'MPEG-DASH playback', detail: 'Add dash.js so DASH streams play like HLS does today.' },
        { id: 'opt-offline', label: 'Offline downloads that survive closing the tab', detail: 'A service worker so downloads resume in the background.' },
        { id: 'opt-tv', label: 'TV mode', detail: 'A ten-foot interface with bigger type and remote navigation.' },
        { id: 'opt-share', label: 'Watch-party links', detail: 'Share a title and its timestamp with a friend.' },
      ],
    },
    {
      id: 'vote-start-pedal',
      kind: 'settings' as const,
      prompt: 'Should playback start by itself when you open a title?',
      context:
        'Browsers block unmuted autoplay, so starting automatically currently means starting silent. You choose the trade-off.',
      autoApply: true,
      options: [
        { id: 'opt-start-muted', label: 'Start muted, with an Unmute button', detail: 'What most streaming sites do. Plays immediately, silent.' },
        { id: 'opt-start-click', label: 'Wait for my click', detail: 'Never plays unasked. You press play.' },
        { id: 'opt-remember', label: 'Remember my last choice', detail: 'Asks once, then does what you picked.' },
      ],
    },
    {
      id: 'vote-home-length',
      kind: 'design' as const,
      prompt: 'How long should the homepage be?',
      context: 'It currently shows about twelve rows and roughly three hundred cards.',
      autoApply: true,
      options: [
        { id: 'opt-short', label: 'Shorter — six rows', detail: 'Reaches the bottom on a laptop without scrolling much.' },
        { id: 'opt-current', label: 'Leave it as it is', detail: 'Twelve rows, more to discover.' },
        { id: 'opt-long', label: 'Longer, with a jump-to-category bar', detail: 'More rows, but a sticky bar so you can skip down.' },
      ],
    },
  ];

  for (const question of questions) {
    data.voteQuestions.push({ ...question, createdAt: new Date(now).toISOString(), closesAt: null });
  }
}

function findAccountByEmail(data: DatabaseShape, email: string): Account | null {
  const needle = email.toLowerCase();
  return Object.values(data.accounts).find((a) => a.email.toLowerCase() === needle) ?? null;
}

export { hashSecret };