'use client';

import { useCallback, useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatRelativeTime } from '@/lib/format';
import { brand } from '@/config/brand';
import type { ProjectInstruction } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/controls';
import { InlineNotice, Skeleton } from '@/components/ui/states';
import { Dialog } from '@/components/ui/dialog';
import { useToast } from '@/components/providers/toast-provider';
import { IconCopy, IconDownload, IconHistory, IconRetry } from '@/components/ui/icon';

type Payload = Omit<ProjectInstruction['current'], never>;

const FIELDS: Array<{ key: keyof Payload; label: string; hint: string; rows?: number }> = [
  { key: 'goals', label: 'Project goals', hint: 'What does success look like?' },
  { key: 'approach', label: 'Implementation approach', hint: 'Architecture you want held to' },
  { key: 'design', label: 'Design preferences', hint: 'Type, spacing, colour, motion' },
  { key: 'performance', label: 'Performance priorities', hint: 'What must stay fast' },
  { key: 'conventions', label: 'Coding conventions', hint: 'Naming, patterns, tooling' },
  { key: 'nextFeatures', label: 'Features to add next', hint: 'Ordered backlog' },
  { key: 'constraints', label: 'Constraints / avoid', hint: 'Things that must not happen' },
];

/**
 * Build Assistant.
 *
 * Stores, versions, exports and copies project instructions. This is a
 * notepad that a developer (or a coding agent with repo access) reads — it does
 * not and cannot rewrite the running application. The panel says so, and the
 * developer-only path is documented in docs/PROJECT_INSTRUCTIONS.md.
 */
export function BuildAssistant() {
  const { notify } = useToast();
  const [instructions, setInstructions] = useState<ProjectInstruction | null>(null);
  const [draft, setDraft] = useState<Payload | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/instructions', { cache: 'no-store' });
      if (!response.ok) return;
      const body = (await response.json()) as { instructions: ProjectInstruction };
      setInstructions(body.instructions);
      setDraft({ ...body.instructions.current });
      setDirty(false);
    } catch {
      notify('Project instructions could not be loaded.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const update = (key: keyof Payload, value: string) => {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setDirty(true);
  };

  const save = async (snapshot = true) => {
    if (!draft) return;
    setSaving(true);
    try {
      const response = await fetch('/api/instructions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, snapshot }),
      });
      if (!response.ok) throw new Error('save failed');
      const body = (await response.json()) as { instructions: ProjectInstruction };
      setInstructions(body.instructions);
      setDirty(false);
      notify(snapshot ? 'Instructions saved (previous version kept)' : 'Instructions saved', 'success');
    } catch {
      notify('Could not save the instructions.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const asMarkdown = (payload: Payload): string =>
    [
      `# ${payload.label || 'Project instructions'}`,
      '',
      '## Goals',
      payload.goals,
      '',
      '## Approach',
      payload.approach,
      '',
      '## Design',
      payload.design,
      '',
      '## Performance',
      payload.performance,
      '',
      '## Conventions',
      payload.conventions,
      '',
      '## Next features',
      payload.nextFeatures,
      '',
      '## Constraints',
      payload.constraints,
      '',
      '## Free-form',
      payload.freeform,
      '',
    ].join('\n');

  const copy = async () => {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(asMarkdown(draft));
      notify('Instructions copied as Markdown', 'success');
    } catch {
      notify('Clipboard access was refused by the browser.', 'error');
    }
  };

  const exportJson = () => {
    if (!instructions) return;
    const blob = new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), ...instructions }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${brand.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-project-instructions-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    notify('Instructions exported', 'success');
  };

  if (!draft) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <InlineNotice tone="warning">
        <strong>What this does and does not do.</strong> These notes are stored against your profile
        so you can edit, version, copy and export them. They do <em>not</em> execute anything and
        they cannot change this application&apos;s source code — a deployed website has no safe way to
        rewrite itself from a viewer&apos;s browser. To turn instructions into code, hand this file to
        a coding agent with repository access, or run the developer-only integration described in{' '}
        <code className="rounded bg-black/30 px-1">docs/PROJECT_INSTRUCTIONS.md</code>.
      </InlineNotice>

      <Field label="Version label" htmlFor="instruction-label" hint="Shown in the history">
        <Input
          id="instruction-label"
          value={draft.label}
          maxLength={80}
          onChange={(event) => update('label', event.target.value)}
          placeholder="Bigger cards, calmer motion"
        />
      </Field>

      <div className="grid gap-4 lg:grid-cols-2">
        {FIELDS.map((field) => (
          <Field key={field.key} label={field.label} hint={field.hint} htmlFor={`instruction-${field.key}`}>
            <Textarea
              id={`instruction-${field.key}`}
              value={draft[field.key]}
              rows={field.rows ?? 6}
              maxLength={8000}
              onChange={(event) => update(field.key, event.target.value)}
              className="min-h-32 font-mono text-[12.5px]"
            />
          </Field>
        ))}
      </div>

      <Field
        label="Free-form instructions"
        htmlFor="instruction-freeform"
        hint="The big text area"
      >
        <Textarea
          id="instruction-freeform"
          value={draft.freeform}
          rows={10}
          maxLength={20000}
          onChange={(event) => update('freeform', event.target.value)}
          placeholder="Make the movie cards larger, calm the hover animation, use a lighter background, speed up loading, add a dedicated anime shelf, improve search ranking — and keep everything that already works."
          className="min-h-52 font-mono text-[12.5px]"
        />
      </Field>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" loading={saving} disabled={!dirty} onClick={() => void save(true)}>
          Save instructions
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void save(false)}>
          Save without snapshot
        </Button>
        <Button variant="ghost" size="sm" onClick={() => void copy()}>
          <IconCopy size={15} />
          Copy as Markdown
        </Button>
        <Button variant="ghost" size="sm" onClick={exportJson}>
          <IconDownload size={15} />
          Export JSON
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setHistoryOpen(true)}
          disabled={!instructions || instructions.history.length === 0}
        >
          <IconHistory size={15} />
          History ({instructions?.history.length ?? 0})
        </Button>
        <Button variant="danger" size="sm" onClick={() => setResetOpen(true)}>
          <IconRetry size={15} />
          Reset to defaults
        </Button>
        {dirty ? <span className="text-[12px] text-warning">Unsaved changes</span> : null}
      </div>

      <Dialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Instruction history"
        description="Every save keeps the previous version. Select one to restore it."
        size="lg"
      >
        <ul className="space-y-2">
          {instructions?.history.map((version) => (
            <li key={version.id} className="rounded-lg border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[13px] font-medium">{version.label || 'Untitled'}</p>
                  <p className="text-[11.5px] text-faint">{formatRelativeTime(version.createdAt)}</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const { id: _id, createdAt: _createdAt, ...rest } = version;
                    setDraft(rest);
                    setDirty(true);
                    setHistoryOpen(false);
                    notify('Version loaded — review it, then save to keep it', 'info');
                  }}
                >
                  Restore
                </Button>
              </div>
              <p className="mt-2 line-clamp-2 text-[12px] text-muted">{version.freeform}</p>
            </li>
          ))}
        </ul>
      </Dialog>

      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset instructions to defaults?"
        description="Your current version is kept in history first, so nothing is lost permanently."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                const response = await fetch('/api/instructions', { method: 'DELETE' });
                setResetOpen(false);
                if (response.ok) {
                  await load();
                  notify('Instructions reset to defaults', 'info');
                }
              }}
            >
              Reset
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted">
          The defaults describe this project as built today: architecture, design rules, performance
          priorities and coding conventions.
        </p>
      </Dialog>

      {instructions ? (
        <p className={cn('text-[11.5px] text-faint')}>
          Last saved {formatRelativeTime(instructions.updatedAt)} ·{' '}
          {instructions.history.length} version{instructions.history.length === 1 ? '' : 's'} kept
        </p>
      ) : null}
    </div>
  );
}