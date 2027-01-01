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

Approved to publish 1 January 2027, subject to the name decision below and
one full phone play-through. Standalone is the default home: its own repo
and link, not a Sillage sub-page. Linking from Sillage later is just a
link in each direction — no code coupling is needed.

1. Run `npm test` — all tests must pass before anything is pushed.
2. On GitHub, create a **public** repo named exactly `drydown` under
   `t3hj`, and leave it completely empty: no README, no .gitignore, no
   licence. An initial commit there would clash with this history.
3. Push this folder's existing `main` history to it, bit by bit — never a
   snapshot/squash upload:
   `git remote add origin https://github.com/t3hj/drydown.git && git push -u origin main`
   (From the 1 Jan 2027 push pack instead: apply every patch in
   `drydown/patches/` in filename order with `git am --keep-cr` onto an
   empty repo, run `npm test`, then push `main`.)
4. In the repo: **Settings → Pages → Build and deployment → Deploy from a
   branch**, branch `main`, folder `/ (root)`. Save. The game files sit at
   the repo root, so no `docs/` folder is involved.
5. Wait for the Pages build, then verify the live game at
   `https://t3hj.github.io/drydown/` — play a guess, check the share grid,
   and confirm the link preview shows the icon. `og:url`, `og:image` and
   `twitter:image` in `index.html` already point at that absolute address;
   if the repo name ever changes, update all three to match.
6. Play one full game on a phone from the live address (install prompt,
   share sheet, clipboard) before posting about it anywhere.
7. Optional later: point a custom domain at it in the same Pages settings
   (the domain itself is the only thing that would ever cost money).

Netlify or Vercel free tiers work just as well — drag the folder in, done.

When shipping an update, bump the cache name in `sw.js` (currently `drydown-v97`) so installed copies pick up the new files.

## Before launch checklist

- [x] Name check done 1 January 2027 (see below) — rename-or-keep call
      still to make before the repo is created.
- [ ] Play one full game on a phone (install prompt, share sheet, clipboard).
- [x] Home decided: standalone link first; link from Sillage profiles later.
- [ ] First posts: share your own grid, invite followers to beat it.

## How it works

| File | Job |
| --- | --- |
| `logic.js` | Pure game logic: seeded daily puzzle, two-pass scoring, share text, streak maths. Runs in the browser and in Node. |
| `app.js` | Board, palette, keyboard, dialogs, localStorage state, countdown. |
| `index.html` / `styles.css` | Page structure and the dark green/gold design. |
| `sw.js` / `manifest.webmanifest` / `icons/` | Offline play and home-screen install. |
| `tests/logic.test.js` | 146 Node tests covering the rules that must never drift. |

The daily answer is a seeded shuffle of the twelve notes keyed by the
London date (`drydown:YYYY-MM-DD`), so it is identical everywhere and
cannot be changed after the fact. Puzzle No. 1 is 1 January 2026.

## Ideas for later (still £0)

- Archive mode: replay past days (streaks unaffected).
- A weekly "hard profile" with a wider note palette.
- Seasonal note sets (summer citrus week, winter amber week).
- Link each day's reveal to matching fragrances in Sillage.

## Name check (1 January 2027)

A practical web/app-store check, not legal advice, and not a search of the
UK trade mark register itself (that register search is a manual step at
gov.uk/search-for-trademark if this ever becomes commercial).

No existing game called Drydown turned up. But the name is already crowded
in exactly this space: **Drydown: Scent Tracker** is a live, paid iOS
fragrance-collection app (drydown.app), and other fragrance apps called
Drydown (a journaling app at drydown.social, a perfume-discovery app) are
in the works. "Drydown" is also the ordinary fragrance term, so it is hard
to own in search or an app store either way.

Recommendation: rename before publishing, while there are no players to
confuse — or keep it only as "Drydown — the daily scent puzzle" and accept
sharing the name with fragrance apps aimed at the same audience. Checked
alternatives with no exact game found on 1 January 2027: **Five Notes**
(describes the game exactly), **Base Notes**, **Note Order**, **Sillage
Daily** (ties to the existing audience, but risks cannibalising the app's
name). Any rename means updating the title, share text, manifest, icons'
alt text, `og:`/`twitter:` URLs and the repo name together, then
re-running the tests.

## Difficulty, measured

Simulated with a clue-aware candidate-elimination solver over 60
sampled days: wins in 1–5 guesses, average 3.1, never a loss. A human
without a solver plays worse than that, so six tries should feel
generous-but-losable — right for a shareable daily, where most grids
posted should be wins. If real play proves too easy, the lever is the
clue (name fewer families), not fewer guesses. Over three years of
seeded days there are no back-to-back repeat answers.

## Decisions for Tehj

1. Keep the name Drydown knowing the fragrance-app overlap above, or
   rename (Five Notes is the cleanest checked alternative) before the
   public repo is created?
2. Phone play-through on the live Pages address once published.
