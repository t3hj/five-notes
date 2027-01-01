# Drydown

The daily scent puzzle. Every day there is one hidden fragrance profile —
**five notes, in order** — and you have **six guesses** to find them.

- 🟩 Right note, right place
- 🟨 In today's profile, but a different place
- ⬛ Not in today's profile

The five notes never repeat, but your guesses can. A daily clue hints at the
families in the blend (fresh, floral, woody, warm…) without giving away the
order. A new profile arrives at **London midnight**, and the share grid never
spoils the notes:

```
Drydown No. 365 — 31 Dec 2026
4/6
🟨⬛🟩⬛🟨
⬛🟨🟩🟨⬛
🟩🟩⬛🟨🟩
🟩🟩🟩🟩🟩
```

## Why this game

- **One puzzle a day** — the habit loop that makes daily games shareable,
  with a spoiler-free emoji grid for group chats and stories.
- **Fragrance-native** — built for the Sillage audience, but anyone can play:
  it is a code-breaking game first, no perfume knowledge needed.
- **Original** — its own name, look and mechanics (note sequences, not
  five-letter words). "Drydown" is the everyday fragrance term for how a
  scent settles on skin.
- **£0 to run** — static files only. No backend, no database, no accounts,
  no analytics, no ads. Stats and streaks live in the player's browser.

## Features

- Deterministic daily puzzle from the London date — same profile for
  everyone, on every device, with no server.
- Six guesses, twelve notes (bergamot to musk), family clue each day.
- Touch palette and full keyboard play (`Q`–`Y`, `A`–`H`, Enter, Backspace).
- Share-sheet / clipboard emoji grid, streaks, win rate, guess distribution.
- Installable PWA: manifest, icons, offline play via service worker.
- Accessible: labelled tiles and buttons, live-region feedback, marks as
  well as colours, visible focus, reduced-motion support.
- Dark green and gold design to sit alongside Sillage.

## Run it locally

```sh
npm run serve        # http://localhost:4173
npm test             # node tests: determinism, scoring, share, streaks
```

No build step and no dependencies. Opening `index.html` from disk also
works, except offline install and clipboard need a real web address.

## Publish for £0 (GitHub Pages)

1. Create a public GitHub repo, e.g. `drydown`.
2. Push this folder's `main` branch to it:
   `git remote add origin https://github.com/t3hj/drydown.git && git push -u origin main`
3. In the repo: **Settings → Pages → Build and deployment → Deploy from a
   branch**, branch `main`, folder `/ (root)`. Save.
4. After a minute the game is live at `https://t3hj.github.io/drydown/`.
   The share text picks up that address automatically.
5. Optional later: point a custom domain at it in the same Pages settings
   (the domain itself is the only thing that would ever cost money).

Netlify or Vercel free tiers work just as well — drag the folder in, done.

When shipping an update, bump the cache name in `sw.js` (currently `drydown-v82`) so installed copies pick up the new files.

## Before launch checklist

- [ ] Quick name check: search app stores / trademark registers for
      "Drydown" games, and confirm the repo name is free.
- [ ] Play one full game on a phone (install prompt, share sheet, clipboard).
- [ ] Decide the home: standalone link, or linked from Sillage profiles.
- [ ] First posts: share your own grid, invite followers to beat it.

## How it works

| File | Job |
| --- | --- |
| `logic.js` | Pure game logic: seeded daily puzzle, two-pass scoring, share text, streak maths. Runs in the browser and in Node. |
| `app.js` | Board, palette, keyboard, dialogs, localStorage state, countdown. |
| `index.html` / `styles.css` | Page structure and the dark green/gold design. |
| `sw.js` / `manifest.webmanifest` / `icons/` | Offline play and home-screen install. |
| `tests/logic.test.js` | 132 Node tests covering the rules that must never drift. |

The daily answer is a seeded shuffle of the twelve notes keyed by the
London date (`drydown:YYYY-MM-DD`), so it is identical everywhere and
cannot be changed after the fact. Puzzle No. 1 is 1 January 2026.

## Ideas for later (still £0)

- Archive mode: replay past days (streaks unaffected).
- A weekly "hard profile" with a wider note palette.
- Seasonal note sets (summer citrus week, winter amber week).
- Link each day's reveal to matching fragrances in Sillage.

## Name options (checked in this workspace only)

"Drydown" appears elsewhere in the workspace only as the ordinary
fragrance term, never as another product or game. Alternatives if a
trademark/app-store check (not done here) rules it out: **Sillage
Daily** (ties to the existing audience, but risks cannibalising the
app's name), **Five Notes**, **The Dry Down**, **Note Order**,
**Base Notes**. Drydown stays the pick: short, ownable, and it means
exactly what the game does — a scent revealing itself over time.

## Difficulty, measured

Simulated with a clue-aware candidate-elimination solver over 60
sampled days: wins in 1–5 guesses, average 3.1, never a loss. A human
without a solver plays worse than that, so six tries should feel
generous-but-losable — right for a shareable daily, where most grids
posted should be wins. If real play proves too easy, the lever is the
clue (name fewer families), not fewer guesses. Over three years of
seeded days there are no back-to-back repeat answers.

## Decisions for Tehj

1. Publish as-is on GitHub Pages (steps above), or hold until Sillage
   can link it on launch day?
2. Standalone name (Drydown) or Sillage-branded?
3. After publishing, make `og:image` an absolute URL so link previews
   show the icon everywhere.
