# Project instructions & the Build Assistant

## The distinction that matters

**Settings → Build Assistant stores notes. It does not execute anything and it
cannot change the running application.**

A deployed website has no safe way to rewrite its own source code from a
viewer's browser. Any feature that appeared to do so would need, at minimum, a
server-side agent with repository write access, shell execution, and the
authority to run whatever it produced — exposed to whoever typed in the box.
That is not a feature, it is a remote code execution hole with a nice label.

So the Build Assistant is an honest notepad: structured fields, a large
free-form area, version history, copy as Markdown, export as JSON. Its purpose is
to hand good instructions to something that *can* act on them.

---

## Round trip: instructions become code

### 1. Write the instructions

Settings → Build Assistant. Useful prompts, phrased as goals rather than
imperatives:

- "Make the movie cards 15% larger and calm the hover animation."
- "Cut the homepage to eight shelves; it is too long on a laptop."
- "Use a lighter background by default and keep the dark option."
- "Add a dedicated Korean drama shelf next to Anime."
- "Improve search ranking: exact title matches first, then prefix matches."
- "Stop re-fetching trending on the homepage — cache it for five minutes."

### 2. Export or copy

- **Copy as Markdown** → paste into your agent.
- **Export JSON** → commit to the repository, so instructions survive with the code.

### 3. Apply them with an agent that has repository access

```bash
# OpenCode, Claude Code, Cursor, Copilot — anything with repo + shell access
opencode "Read streaming/docs/BUILD_ASSISTANT.json, then apply the instructions in
the 'freeform' and 'design' sections to the components named in 'nextFeatures'.
Run streaming/npm run verify and report the result."
```

The agent edits files, runs `npm run verify`, and you review the diff. The agent
never runs instructions typed by a viewer over HTTP.

### 4. Save the version

Saving in the UI snapshots the previous version into history, so you can see what
changed and roll back a bad round of changes.

---

## If you genuinely want AI-applied changes

That is a separate, developer-only system. If you build one, it must satisfy
**all** of the following. None of it ships in this repository.

| Requirement | Why |
| --- | --- |
| Keys live only on the server | A browser-visible key is a public key |
| Authentication **plus** an explicit admin role | Any viewer could otherwise queue changes |
| Explicit human approval per change | An autonomous agent writing your repo is unreviewable |
| Branch + pull request, never direct push | Changes stay reviewable and revertible |
| A validated allow-list of files and commands | Prevents `rm -rf` from a prompt injection |
| Hard time and spend limits | Bounded blast radius |
| Full audit log of prompt, diff and author | Accountability |
| No shell interpolation of user text | Prevents injection |
| Dry-run mode that only proposes a diff | The safe default |

A reasonable shape is: a developer triggers a run from their own machine or an
admin-only queue → the agent works in a sandboxed checkout → it opens a pull
request → a human merges it. The website never executes model output.

The `Build Assistant` entries in this app have no connection to such a system,
and nothing in this codebase reads them to generate code.

---

## Where the defaults come from

`src/lib/instructions-defaults.ts` describes the project as built today:
architecture, design rules, performance priorities and coding conventions.
Editing those defaults changes what "Reset to defaults" restores to, which is the
right way to bake your own house style into the product.
