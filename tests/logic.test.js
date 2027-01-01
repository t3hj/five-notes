'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

// Six distinct losing rows from one wrong row: the game refuses a
// repeated guess, so a finished loss cannot be one row six times.
function losingGuesses(wrong) {
  const rows = Array.from({ length: 5 }, (_, i) => wrong.map((_, j) => wrong[(j + i) % 5]));
  const other = L.NOTES.map((n) => n.id).find((id) => !wrong.includes(id));
  rows.push([...wrong.slice(0, 4), other]);
  return rows;
}

test('daily puzzle is deterministic for a London date', () => {
  const a = L.puzzleForDate('2026-12-31');
  const b = L.puzzleForDate('2026-12-31');
  assert.deepEqual(a, b);
  assert.equal(a.answer.length, 5);
  assert.equal(new Set(a.answer).size, 5, 'answer notes never repeat');
  for (const id of a.answer) assert.ok(L.NOTE_BY_ID[id], `known note: ${id}`);
});

test('different dates give different puzzles (sampled across a year)', () => {
  const seen = new Set();
  let key = '2026-01-01';
  for (let i = 0; i < 365; i += 1) {
    seen.add(L.puzzleForDate(key).answer.join(','));
    key = L.addDays(key, 1);
  }
  // 12P5 = 95040 possible answers; a year of days should be near-unique.
  assert.ok(seen.size >= 350, `expected near-unique puzzles, got ${seen.size}`);
});

test('London date key respects the timezone, including BST', () => {
  // 23:30 UTC on 31 Dec is still 31 Dec in London (GMT).
  assert.equal(L.londonDateKey(new Date('2026-12-31T23:30:00Z')), '2026-12-31');
  // 23:30 UTC on 1 Jul is already 2 Jul in London (BST, UTC+1).
  assert.equal(L.londonDateKey(new Date('2026-07-01T23:30:00Z')), '2026-07-02');
  assert.equal(L.londonDateKey(new Date('2026-07-01T22:59:00Z')), '2026-07-01');
});

test('puzzle numbers count from 1 Jan 2026', () => {
  assert.equal(L.puzzleNumber('2026-01-01'), 1);
  assert.equal(L.puzzleNumber('2026-12-31'), 365);
  assert.equal(L.puzzleNumber('2027-01-01'), 366);
});

test('time to next London midnight is sane in GMT and BST', () => {
  const gmt = L.msUntilNextLondonMidnight(new Date('2026-12-31T21:58:00Z'));
  assert.ok(Math.abs(gmt - (2 * 60 + 2) * 60000) < 1000, `GMT: ${gmt}`);
  const bst = L.msUntilNextLondonMidnight(new Date('2026-07-01T21:58:00Z'));
  assert.ok(Math.abs(bst - 62 * 60000) < 1000, `BST: ${bst}`);
});

test('scoring: exact, present and absent', () => {
  const answer = ['rose', 'amber', 'cedar', 'musk', 'fig'];
  assert.deepEqual(
    L.scoreGuess(answer, ['rose', 'cedar', 'amber', 'vanilla', 'fig']),
    ['exact', 'present', 'present', 'absent', 'exact'],
  );
  assert.ok(L.isWin(L.scoreGuess(answer, answer)));
});

test('scoring: repeated notes in a guess are not over-credited', () => {
  const answer = ['rose', 'amber', 'cedar', 'musk', 'fig'];
  // Rose appears once in the answer, so only one of the three roses scores.
  assert.deepEqual(
    L.scoreGuess(answer, ['rose', 'rose', 'rose', 'rose', 'rose']),
    ['exact', 'absent', 'absent', 'absent', 'absent'],
  );
  // No exact hit: the first rose is present, the rest are absent.
  assert.deepEqual(
    L.scoreGuess(answer, ['amber', 'rose', 'rose', 'rose', 'rose']),
    ['present', 'present', 'absent', 'absent', 'absent'],
  );
});

test('note states keep the best result per note', () => {
  const answer = ['rose', 'amber', 'cedar', 'musk', 'fig'];
  const states = L.noteStates(answer, [
    ['amber', 'vanilla', 'cedar', 'musk', 'fig'],
    ['rose', 'amber', 'cedar', 'musk', 'fig'],
  ]);
  assert.equal(states.amber, 'exact');
  assert.equal(states.vanilla, 'absent');
  assert.equal(states.rose, 'exact');
});

test('share text has header, score and emoji grid, no spoilers', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const text = L.shareText({
    number: 365,
    dateKey: '2026-12-31',
    answer,
    guesses: [
      [answer[1], answer[0], answer[2], answer[3], answer[4]],
      answer,
    ],
    won: true,
  });
  const lines = text.split('\n');
  assert.equal(lines[0], 'Five Notes No. 365 — 31 Dec 2026');
  assert.equal(lines[1], '2/6');
  assert.equal(lines[2], '🟨🟨🟩🟩🟩');
  assert.equal(lines[3], '🟩🟩🟩🟩🟩');
  assert.ok(!new RegExp(answer.join('|'), 'i').test(text), 'share text must not name notes');
});

test('share text marks a loss as X/6 and can carry a link', () => {
  const answer = L.puzzleForDate('2026-01-01').answer;
  const guesses = losingGuesses(['vanilla', 'iris', 'coffee', 'leather', 'jasmine']);
  const text = L.shareText({
    number: 1,
    dateKey: '2026-01-01',
    answer,
    guesses,
    won: false,
    url: 'https://example.github.io/five-notes/',
  });
  assert.match(text, /\nX\/6\n/);
  assert.ok(text.endsWith('https://example.github.io/five-notes/'));
  assert.equal(text.split('\n').length, 9);
});

test('stats: wins, distribution and streaks', () => {
  let s = L.emptyStats();
  s = L.recordResult(s, '2026-12-29', true, 4);
  s = L.recordResult(s, '2026-12-30', true, 3);
  s = L.recordResult(s, '2026-12-31', true, 6);
  assert.equal(s.played, 3);
  assert.equal(s.wins, 3);
  assert.equal(s.currentStreak, 3);
  assert.equal(s.maxStreak, 3);
  assert.deepEqual(s.distribution, [0, 0, 1, 1, 0, 1]);
  assert.equal(L.liveStreak(s, '2026-12-31'), 3);
  assert.equal(L.liveStreak(s, '2027-01-01'), 3, 'streak survives until end of next day');
  assert.equal(L.liveStreak(s, '2027-01-02'), 0, 'streak lapses after a missed day');
});

test('stats: a loss breaks the streak, a gap restarts it, no double-count', () => {
  let s = L.emptyStats();
  s = L.recordResult(s, '2026-12-29', true, 2);
  s = L.recordResult(s, '2026-12-30', false, 6);
  assert.equal(s.currentStreak, 0);
  assert.equal(s.maxStreak, 1);
  s = L.recordResult(s, '2027-01-05', true, 5); // gap of days
  assert.equal(s.currentStreak, 1);
  const again = L.recordResult(s, '2027-01-05', true, 5);
  assert.equal(again.played, s.played, 'same date never counts twice');
});

test('clue mentions families, never note names', () => {
  const clue = L.clueFor(['amber', 'leather', 'cedar', 'sandalwood', 'musk']);
  assert.match(clue, /warm|woody/);
  assert.ok(!/\b(amber|leather|cedar|sandalwood|musk)\b/i.test(clue));
});

test('clue never crowns a tied family as the lean or the edge', () => {
  // 2 warm + 2 woody + 1 musky: an even split, not a warm lean.
  assert.equal(
    L.clueFor(['amber', 'leather', 'cedar', 'sandalwood', 'musk']),
    'Split between warm and woody, with musky in support.',
  );
  // 2 woody + fresh, powdery and warm singles: no single "edge".
  assert.equal(
    L.clueFor(['iris', 'bergamot', 'cedar', 'sandalwood', 'amber']),
    'Leans woody, with fresh, powdery and warm in support.',
  );
  // Five different families stay an even blend naming all five.
  assert.equal(
    L.clueFor(['fig', 'rose', 'leather', 'bergamot', 'coffee']),
    'An even blend: floral, fresh, gourmand, green, warm.',
  );
});

test('saved guesses are repaired, and finished/won come from the guesses', () => {
  const answer = ['rose', 'amber', 'cedar', 'musk', 'fig'];
  // Unknown notes and short guesses drop out instead of crashing the board.
  const repaired = L.sanitiseGuesses([
    ['rose', 'amber', 'cedar', 'musk', 'nope'],
    ['rose', 'amber'],
    ['amber', 'rose', 'cedar', 'musk', 'fig'],
  ], answer);
  assert.deepEqual(repaired.guesses, [['amber', 'rose', 'cedar', 'musk', 'fig']]);
  assert.equal(repaired.finished, false);
  assert.equal(repaired.won, false);
  // Guesses after a win are trimmed; the win itself finishes the game.
  const won = L.sanitiseGuesses([answer, answer, answer], answer);
  assert.equal(won.guesses.length, 1);
  assert.deepEqual([won.finished, won.won], [true, true]);
  // Six losing guesses finish the game, a seventh is ignored.
  const lost = L.sanitiseGuesses(
    [...losingGuesses(['vanilla', 'iris', 'coffee', 'leather', 'jasmine']), answer],
    answer,
  );
  assert.equal(lost.guesses.length, 6);
  assert.deepEqual([lost.finished, lost.won], [true, false]);
  assert.deepEqual(L.sanitiseGuesses('junk', answer), { guesses: [], finished: false, won: false });
});

test('saved stats are repaired instead of trusted', () => {
  const stats = L.sanitiseStats({
    played: 2, wins: 9, currentStreak: 7, maxStreak: 1,
    lastPlayedKey: '2026-02-30', lastWinKey: 'not-a-date',
    distribution: [5, -1, 'x', 2.5, 0, 0, 99],
  });
  assert.equal(stats.played, 2);
  assert.equal(stats.wins, 2, 'wins cannot exceed games played');
  assert.equal(stats.currentStreak, 0, 'no valid last-win date, no current streak');
  assert.ok(stats.maxStreak >= stats.currentStreak);
  assert.equal(stats.lastPlayedKey, null, 'impossible dates are dropped');
  assert.equal(stats.lastWinKey, null);
  assert.equal(stats.distribution.length, 6);
  assert.ok(stats.distribution.reduce((a, b) => a + b, 0) <= stats.wins);
  assert.deepEqual(L.sanitiseStats(null), L.emptyStats());
  assert.deepEqual(L.sanitiseStats([1, 2]), L.emptyStats());
});

test('stats: a clock set backwards cannot replay over a streak', () => {
  let s = L.emptyStats();
  s = L.recordResult(s, '2026-12-30', true, 3);
  s = L.recordResult(s, '2026-12-31', true, 3);
  const replayed = L.recordResult(s, '2026-12-29', true, 3);
  assert.equal(replayed.played, 2);
  assert.equal(replayed.currentStreak, 2);
  assert.equal(replayed.lastWinKey, '2026-12-31');
  assert.equal(L.liveStreak(s, '2026-12-28'), 2, 'clock skew does not kill a streak');
});

test('repaired stats cannot claim a best streak beyond the wins', () => {
  const stats = L.sanitiseStats({ played: 2, wins: 1, currentStreak: 1, maxStreak: 999 });
  assert.equal(stats.maxStreak, 1);
});

test('share score comes from the guesses, not a flag beside them', () => {
  const answer = L.puzzleForDate('2026-01-01').answer;
  const solved = L.shareText({
    number: 1, dateKey: '2026-01-01', answer, guesses: [answer], won: false,
  });
  assert.match(solved, /\n1\/6\n/);
  const wrong = ['fig', 'iris', 'musk', 'cedar', 'amber'];
  const unsolved = L.shareText({
    number: 1, dateKey: '2026-01-01', answer,
    guesses: losingGuesses(wrong), won: true,
  });
  assert.match(unsolved, /\nX\/6\n/);
  // One unsolved guess is an unfinished game, not a loss.
  const partial = L.shareText({
    number: 1, dateKey: '2026-01-01', answer, guesses: [wrong], won: true,
  });
  assert.ok(!partial.includes('/6'), partial);
});

test('repaired stats cannot contradict their own dates', () => {
  // A later played day after the last win was a loss: no streak
  // survives it, however the stored currentStreak reads.
  const afterLoss = L.sanitiseStats({
    played: 2, wins: 1, currentStreak: 1, maxStreak: 1,
    lastPlayedKey: '2026-01-02', lastWinKey: '2026-01-01',
    distribution: [1, 0, 0, 0, 0, 0],
  });
  assert.equal(afterLoss.currentStreak, 0);
  assert.equal(afterLoss.maxStreak, 1);
  // No wins, no last win; no last win, no current streak.
  const noWins = L.sanitiseStats({
    played: 1, wins: 0, currentStreak: 1,
    lastPlayedKey: '2026-01-01', lastWinKey: '2026-01-01',
  });
  assert.equal(noWins.lastWinKey, null);
  assert.equal(noWins.currentStreak, 0);
  const noDate = L.sanitiseStats({ played: 5, wins: 5, currentStreak: 5, maxStreak: 5 });
  assert.equal(noDate.currentStreak, 0);
  assert.equal(noDate.maxStreak, 5, 'best streak can stand without its dates');
});

test('recording a result repairs junk and refuses impossible games', () => {
  assert.deepEqual(L.recordResult({}, '2026-02-31', true, 1), L.emptyStats());
  assert.deepEqual(L.recordResult(null, '2026-01-01', true, 0), L.emptyStats());
  assert.deepEqual(L.recordResult(null, '2026-01-01', true, 7), L.emptyStats());
  const counted = L.recordResult(null, '2026-01-01', true, 3);
  assert.equal(counted.played, 1);
  assert.deepEqual(counted.distribution, [0, 0, 1, 0, 0, 0]);
});

test('share header number comes from the date, link must be a web link', () => {
  const answer = L.puzzleForDate('2026-01-01').answer;
  const text = L.shareText({
    number: 999, dateKey: '2026-01-01', answer, guesses: [answer],
    url: 'javascript:alert(1)',
  });
  assert.match(text, /^Five Notes No\. 1 — 1 Jan 2026\n1\/6\n/);
  assert.ok(!text.includes('javascript:'));
});

test('share grid cannot invent a seventh guess or a second result', () => {
  const { answer } = L.puzzleForDate('2026-12-31');
  const seven = L.shareText({ dateKey: '2026-12-31', answer, guesses: Array(7).fill(answer) });
  assert.ok(seven.includes('\n1/6\n'), seven);
  assert.equal(seven.split('\n').filter((line) => line.includes('🟩')).length, 1);
  const injected = L.shareText({
    dateKey: '2026-12-31', answer, guesses: [answer],
    url: 'https://x.example/\nFive Notes No. 1 — fake\n1/6',
  });
  assert.ok(!injected.includes('fake'), injected);
  const spaced = L.shareText({ dateKey: '2026-12-31', answer, guesses: [answer], url: 'https://x.example/a b' });
  assert.ok(!spaced.includes('x.example'), spaced);
});

test('share with a junk date or junk guesses still shares a grid', () => {
  const { answer } = L.puzzleForDate('2026-12-31');
  assert.equal(L.prettyDate('2026-02-31'), '');
  assert.equal(L.prettyDate('junk'), '');
  const text = L.shareText({ dateKey: 'junk', answer, guesses: [answer] });
  assert.ok(text.startsWith('Five Notes\n1/6\n'), text);
  // An unfinished game has no result to share: no invented X/6.
  assert.equal(L.shareText({ dateKey: '2026-12-31', answer, guesses: null }), 'Five Notes No. 365 — 31 Dec 2026');
  assert.equal(L.shareText({ dateKey: '2026-12-31', answer: null, guesses: [answer] }), 'Five Notes No. 365 — 31 Dec 2026');
  assert.equal(L.shareText(), 'Five Notes');
});

test('repaired stats cannot block a game that was never played', () => {
  const wiped = L.sanitiseStats({ played: 0, wins: 0, lastPlayedKey: '2026-12-31' });
  assert.equal(wiped.lastPlayedKey, null);
  const counted = L.recordResult(wiped, '2026-12-31', true, 2);
  assert.equal(counted.played, 1);
  assert.equal(counted.wins, 1);
  const winOnly = L.sanitiseStats({
    played: 5, wins: 5, currentStreak: 5, maxStreak: 5,
    lastWinKey: '2026-12-31', lastPlayedKey: null, distribution: [0, 0, 5, 0, 0, 0],
  });
  assert.equal(winOnly.lastPlayedKey, '2026-12-31');
  assert.equal(L.recordResult(winOnly, '2026-12-31', true, 3).played, 5);
});

test('a streak from the far future is not a live streak', () => {
  assert.equal(L.liveStreak(null, '2026-12-31'), 0);
  assert.equal(L.liveStreak({ lastWinKey: '2999-01-01', currentStreak: 5 }, '2026-12-31'), 0);
  assert.equal(L.liveStreak({
    played: 5, wins: 5, currentStreak: 5, maxStreak: 5,
    lastPlayedKey: '2027-01-01', lastWinKey: '2027-01-01',
    distribution: [5, 0, 0, 0, 0, 0],
  }, '2026-12-31'), 5);
  assert.equal(L.liveStreak({ lastWinKey: 'junk', currentStreak: 5 }, '2026-12-31'), 0);
});

test('clue, win check and palette states survive junk', () => {
  assert.equal(L.clueFor([]), 'A mystery profile.');
  assert.equal(L.clueFor(['nope']), 'A mystery profile.');
  assert.equal(L.clueFor(null), 'A mystery profile.');
  assert.equal(L.isWin([]), false);
  assert.equal(L.isWin(null), false);
  assert.equal(L.isWin(['exact', 'exact', 'exact', 'exact']), false);
  assert.deepEqual(L.noteStates(null, null), {});
  assert.deepEqual(L.noteStates(L.puzzleForDate('2026-12-31').answer, [null, 'junk']), {});
});

test('a far-future last-played day cannot block every real game', () => {
  const edited = {
    played: 1, wins: 1, currentStreak: 1, maxStreak: 1,
    lastPlayedKey: '2999-01-01', lastWinKey: '2999-01-01',
    distribution: [1, 0, 0, 0, 0, 0],
  };
  const counted = L.recordResult(edited, '2026-12-31', true, 3);
  assert.equal(counted.played, 2);
  assert.equal(counted.lastPlayedKey, '2026-12-31');
  assert.equal(counted.currentStreak, 1);
  // A week of clock skew still cannot replay over a streak.
  const skewed = { ...edited, lastPlayedKey: '2027-01-03', lastWinKey: '2027-01-03' };
  assert.equal(L.recordResult(skewed, '2026-12-31', true, 3).played, 1);
});

test('no result records before the first puzzle or without a real outcome', () => {
  assert.deepEqual(L.recordResult(null, '2025-12-31', true, 3), L.emptyStats());
  assert.deepEqual(L.recordResult(null, '2026-12-31', 'yes', 3), L.emptyStats());
  assert.deepEqual(L.recordResult(null, '2026-12-31', false, 3), L.emptyStats());
  assert.equal(L.recordResult(null, '2026-12-31', false, 6).played, 1);
});

test('share cannot invent a loss, a negative number or a repeated answer', () => {
  const { answer } = L.puzzleForDate('2026-12-31');
  const wrong = L.NOTES.map((n) => n.id).filter((id) => !answer.includes(id)).slice(0, 5);
  const partial = L.shareText({ dateKey: '2026-12-31', answer, guesses: [wrong, wrong] });
  assert.ok(!partial.includes('X/6'), partial);
  const lost = L.shareText({ dateKey: '2026-12-31', answer, guesses: losingGuesses(wrong) });
  assert.ok(lost.includes('X/6'), lost);
  const early = L.shareText({ dateKey: '2025-12-25', answer, guesses: [answer] });
  assert.ok(!early.includes('No. -'), early);
  const repeated = L.shareText({
    dateKey: '2026-12-31',
    answer: ['rose', 'rose', 'rose', 'rose', 'rose'],
    guesses: [['rose', 'rose', 'rose', 'rose', 'rose']],
  });
  assert.ok(!repeated.includes('1/6'), repeated);
});

test('junk cannot crash scoring or print a streak nobody earned', () => {
  assert.deepEqual(L.scoreGuess(null, ['rose']), []);
  assert.deepEqual(
    L.scoreGuess(['rose', 'fig', 'iris', 'musk', 'amber'], null),
    ['absent', 'absent', 'absent', 'absent', 'absent'],
  );
  const answer = L.puzzleForDate('2026-12-31').answer;
  assert.deepEqual(L.noteStates(answer, [['__proto__', 'nope', 'x', 'y', 'z', 'extra']]), {});
  assert.equal(L.clueFor(['rose', 'rose', 'jasmine', 'fig', 'iris']),
    L.clueFor(['rose', 'jasmine', 'fig', 'iris']));
  assert.equal(L.liveStreak({ lastWinKey: '2026-12-31', currentStreak: '99' }, '2026-12-31'), 0);
  assert.equal(L.liveStreak({
    played: 1, wins: 1, currentStreak: 50, maxStreak: 50,
    lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31',
    distribution: [1, 0, 0, 0, 0, 0],
  }, '2026-12-31'), 1);
  assert.match(L.londonDateKey(new Date('junk')), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(L.msUntilNextLondonMidnight(new Date('junk')) > 0);
});

test('a date that never existed has no puzzle of its own', () => {
  // 2026-02-31 used to generate a second answer carrying No. 62,
  // and a null key crashed outright. Both mean today instead.
  assert.equal(L.puzzleForDate('2026-02-31').dateKey, L.londonDateKey());
  assert.equal(L.puzzleForDate(null).dateKey, L.londonDateKey());
  assert.equal(L.addDays('junk', 1), '');
  assert.equal(L.addDays('2026-01-01', 1.5), '');
  assert.ok(Number.isNaN(L.diffDays('junk', '2026-01-01')));
  assert.equal(L.prettyDate('0999-01-01'), '1 Jan 999');
});

test('only a real answer can be won, and stats prove their wins', () => {
  assert.deepEqual(
    L.sanitiseGuesses([['rose', 'rose', 'rose', 'rose', 'rose']],
      ['rose', 'rose', 'rose', 'rose', 'rose']),
    { guesses: [], finished: false, won: false },
  );
  assert.deepEqual(L.noteStates(['x', 'x', 'x', 'x', 'x'],
    [['rose', 'fig', 'iris', 'musk', 'amber']]), {});
  const unproven = L.sanitiseStats({
    played: 5, wins: 5, currentStreak: 5, maxStreak: 5,
    lastPlayedKey: '2026-01-05', lastWinKey: '2026-01-05',
    distribution: [0, 0, 0, 0, 0, 0],
  });
  assert.equal(unproven.wins, 0);
  assert.equal(unproven.currentStreak, 0);
  assert.equal(unproven.lastWinKey, null);
  const preEpoch = L.sanitiseStats({
    played: 1, wins: 1, currentStreak: 1, maxStreak: 1,
    lastPlayedKey: '2020-01-01', lastWinKey: '2020-01-01',
    distribution: [1, 0, 0, 0, 0, 0],
  });
  assert.equal(preEpoch.lastPlayedKey, null);
  assert.equal(preEpoch.lastWinKey, null);
  assert.equal(preEpoch.currentStreak, 0);
});

test('a share link carries no password and no bidi tricks', () => {
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  assert.ok(!L.shareText({ ...base, url: 'https://user:secret@example.com/game' })
    .includes('secret'));
  assert.ok(!L.shareText({ ...base, url: 'https://example.com/\u202eabc' })
    .includes('example.com'));
  assert.ok(L.shareText({ ...base, url: 'https://example.com/game' })
    .endsWith('https://example.com/game'));
});

test('the service worker only touches its own caches and shell', () => {
  // Cache storage is origin-wide: on GitHub Pages every project
  // site shares it, so deleting "every other cache" wiped other
  // apps' offline copies, and caching any same-origin GET let a
  // variant page overwrite a shell file.
  const sw = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'sw.js'), 'utf8');
  assert.match(sw, /\/\^five-notes-v\\d\+\$\/\.test\(k\)/);
  assert.match(sw, /SHELL\.includes/);
  assert.match(sw, /cacheName: CACHE/);
  assert.ok(!/keys\.filter\(\(k\) => k !== CACHE\)/.test(sw));
  // Stale-while-revalidate only revalidates if the worker lives
  // long enough to store the fresh copy.
  assert.match(sw, /event\.waitUntil\(network/);
});

test('midnight clears yesterday\'s share box and stats', () => {
  // The share fallback lives inside the result section: left
  // unhidden with yesterday's grid, it reappeared the moment
  // today's game finished, before Share was pressed.
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /shareFallback\.hidden = true;\s+els\.shareFallback\.value = '';/);
  assert.match(app, /if \(els\.statsDialog\.open\) renderStats\(\);/);
});

test('a share link carries no token in its query or fragment', () => {
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  const shared = L.shareText({ ...base, url: 'https://example.com/game?token=abc#access_token=xyz' });
  assert.ok(shared.endsWith('https://example.com/game'), shared);
  assert.ok(!shared.includes('abc') && !shared.includes('xyz'), shared);
});

test('records cannot outrun the calendar that produced them', () => {
  const impossible = L.sanitiseStats({
    played: 5, wins: 5, currentStreak: 5, maxStreak: 5,
    lastPlayedKey: '2026-01-03', lastWinKey: '2026-01-03',
    distribution: [5, 0, 0, 0, 0, 0],
  });
  assert.equal(impossible.played, 3);
  assert.ok(impossible.wins <= 3);
  assert.ok(impossible.currentStreak <= 3);
  assert.equal(L.recordResult(L.emptyStats(), '2999-01-01', true, 1).played, 0);
  assert.equal(L.puzzleForDate('2025-12-31').dateKey, L.londonDateKey());
});

test('dateless records still cannot outrun the calendar', () => {
  const horizon = L.puzzleNumber(L.londonDateKey()) + 7;
  const invented = L.sanitiseStats({
    played: 99999, wins: 99999, currentStreak: 0, maxStreak: 99999,
    distribution: [99999, 0, 0, 0, 0, 0],
  });
  assert.ok(invented.played <= horizon, String(invented.played));
  assert.ok(invented.wins <= horizon);
  assert.ok(invented.maxStreak <= horizon);
  const future = L.sanitiseStats({
    played: 5, wins: 5, currentStreak: 5, maxStreak: 5,
    lastPlayedKey: '2999-06-01', lastWinKey: '2999-06-01',
    distribution: [5, 0, 0, 0, 0, 0],
  });
  assert.equal(future.lastPlayedKey, null);
  assert.equal(future.lastWinKey, null);
  assert.equal(future.currentStreak, 0);
});

test('a share link carries no invisible marks either', () => {
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  for (const url of [
    'https://example.com/dry\u200bdown',
    'https://exam\u200bple.com/game',
    'https://example.com/game\u00ad',
    'https://example.com/\u{e0020}game',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('example.com'), url);
  }
  assert.ok(L.shareText({ ...base, url: 'https://example.com/game' })
    .endsWith('https://example.com/game'));
});

test('a future puzzle has no number to share', () => {
  const answer = L.puzzleForDate('2026-01-01').answer;
  const shared = L.shareText({ dateKey: '2999-01-01', answer, guesses: [answer] });
  assert.ok(shared.startsWith('Five Notes\n1/6'), shared);
  assert.ok(!shared.includes('2999'), shared);
});

test('a junk distribution proves no wins', () => {
  // Null is not junk here: it is how an unknown breakdown is
  // written back, and it leaves the wins standing (see below).
  for (const distribution of ['junk', {}, 42]) {
    const stats = L.sanitiseStats({
      played: 10, wins: 10, currentStreak: 10, maxStreak: 10,
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31', distribution,
    });
    assert.equal(stats.wins, 0, String(distribution));
    assert.equal(stats.currentStreak, 0, String(distribution));
    assert.equal(stats.lastWinKey, null, String(distribution));
  }
});

test('recording today cannot outrun the calendar either', () => {
  const today = L.londonDateKey();
  const horizon = L.puzzleNumber(today) + 7;
  const recorded = L.recordResult({
    played: horizon, wins: horizon, currentStreak: 0, maxStreak: horizon,
    distribution: [0, 0, 0, 0, 0, horizon],
  }, today, true, 1);
  assert.equal(recorded.played, L.puzzleNumber(today));
  assert.ok(recorded.wins <= recorded.played);
  assert.ok(recorded.distribution.reduce((a, b) => a + b, 0) <= recorded.wins);
  assert.ok(recorded.maxStreak <= recorded.wins);
});

test('an encoded invisible mark does not ride in a share link', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  for (const url of [
    'https://example.com/%E2%80%8Bfive-notes',
    'https://exam%E2%80%8Bple.com/',
    'https://example.com/%E2%80%AEevil',
    'https://example.com/%00',
    'https://example.com/%0AFive Notes',
    'https://example.com/%zz',
  ]) {
    const shared = L.shareText({ dateKey: '2026-12-31', answer, guesses: [answer], url });
    assert.ok(!shared.includes('example.com'), url);
  }
  const plain = L.shareText({
    dateKey: '2026-12-31', answer, guesses: [answer],
    url: 'https://example.com/dry%20down',
  });
  assert.ok(plain.includes('https://example.com/dry%20down'), plain);
});

test('a clock set backwards does not wipe a real year of stats', () => {
  const RealDate = Date;
  const fixed = RealDate.parse('2025-06-01T12:00:00Z');
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  };
  try {
    const stats = L.sanitiseStats({
      played: 365, wins: 100, currentStreak: 5, maxStreak: 20,
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31',
      distribution: [10, 20, 30, 20, 10, 10],
    });
    assert.equal(stats.played, 365);
    assert.equal(stats.wins, 100);
    assert.equal(stats.maxStreak, 20);
    // The dates still cannot stand against a 2025 today.
    assert.equal(stats.lastPlayedKey, null);
    assert.equal(stats.currentStreak, 0);
  } finally {
    globalThis.Date = RealDate;
  }
});

test('a clock before No. 1 still gets No. 1, not No. -6', () => {
  const RealDate = Date;
  const fixed = RealDate.parse('2025-12-25T12:00:00Z');
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  };
  try {
    const puzzle = L.puzzleForDate(L.londonDateKey());
    assert.equal(puzzle.dateKey, '2026-01-01');
    assert.equal(puzzle.number, 1);
  } finally {
    globalThis.Date = RealDate;
  }
});

test('a repeated guess is recognised before it burns a try', () => {
  const row = ['rose', 'iris', 'musk', 'cedar', 'amber'];
  assert.equal(L.isDuplicateGuess([row], [...row]), true);
  assert.equal(L.isDuplicateGuess([row], [...row].reverse()), false);
  assert.equal(L.isDuplicateGuess([], row), false);
  assert.equal(L.isDuplicateGuess([row], row.slice(0, 4)), false);
  assert.equal(L.isDuplicateGuess(null, row), false);
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /isDuplicateGuess\(state\.guesses, current\)/);
});

test('a share that finishes after midnight stays yesterday\'s', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /shareInFlight/);
  assert.match(app, /const stillCurrent = \(\) => puzzle\.dateKey === forDate && state\.finished;/);
  assert.match(app, /if \(!stillCurrent\(\)\) return;\s+els\.shareFallback\.value = text;/);
});

test('another tab finishing is adopted, not overwritten', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /addEventListener\('storage'/);
  assert.match(app, /L\.dateKeyOf\(saved\.dateKey\) !== puzzle\.dateKey/);
  assert.match(app, /Finished in another tab/);
});

test('a dated share scores only against that day puzzle', () => {
  const today = L.londonDateKey();
  const real = L.puzzleForDate(today).answer;
  const fake = [real[1], real[0], real[2], real[3], real[4]];
  const shared = L.shareText({ dateKey: today, answer: fake, guesses: [fake] });
  assert.ok(!shared.includes('1/6'), shared);
  assert.ok(!shared.includes('🟩'), shared);
  const honest = L.shareText({ dateKey: today, answer: real, guesses: [real] });
  assert.ok(honest.includes('1/6'), honest);
});

test('a browser that will not save says so', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(app, /els\.storageNote\.hidden = false;/);
  assert.match(page, /id="storageNote"[^>]*hidden/);
  assert.match(page, /will not survive a reload/);
});

test('the result focus timer does not outlive the result', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /if \(puzzle\.dateKey !== forDate \|\| !state\.finished\) return;\s+els\.result\.scrollIntoView/);
});

test('a repeated guess in a save is not a finished loss', () => {
  const today = L.londonDateKey();
  const answer = L.puzzleForDate(today).answer;
  const wrong = L.NOTES.map((n) => n.id).filter((id) => !answer.includes(id)).slice(0, 5);
  const repaired = L.sanitiseGuesses(Array(6).fill(wrong), answer);
  assert.equal(repaired.guesses.length, 1);
  assert.equal(repaired.finished, false);
  const shared = L.shareText({ dateKey: today, answer, guesses: Array(6).fill(wrong) });
  assert.ok(!shared.includes('X/6'), shared);
});

test('a stale tab save does not un-finish the game', () => {
  const row = ['fig', 'rose', 'iris', 'coffee', 'amber'];
  const other = ['musk', 'cedar', 'vanilla', 'jasmine', 'leather'];
  const finished = { guesses: [row, other], finished: true, won: true, stats: { played: 3, wins: 2 } };
  assert.equal(L.stateRegresses(finished, { guesses: [row], finished: false, stats: { played: 2, wins: 1 } }), true);
  assert.equal(L.stateRegresses(finished, { guesses: [other, row], finished: true, stats: { played: 3, wins: 2 } }), true);
  assert.equal(L.stateRegresses(
    { guesses: [row], finished: false, stats: { played: 2, wins: 1 } },
    finished,
  ), false);
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /if \(L\.stateRegresses\(state, next, puzzle\.dateKey\)\) \{/);
});

test('a stale tab save does not hand the streak back', () => {
  const row = ['fig', 'rose', 'iris', 'coffee', 'amber'];
  const stats = {
    played: 10, wins: 5, currentStreak: 3, maxStreak: 5,
    lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31',
    distribution: [1, 1, 1, 1, 1, 0],
  };
  const current = { guesses: [row], finished: true, stats };
  // Same totals, shorter streaks, wins moved to another bucket.
  assert.equal(L.stateRegresses(current, {
    guesses: [row], finished: true,
    stats: { ...stats, currentStreak: 1, maxStreak: 1, distribution: [5, 0, 0, 0, 0, 0] },
  }), true);
  // A loss recorded in the other tab resets the streak honestly:
  // played grew, so that adoption is progress, not regression.
  assert.equal(L.stateRegresses(
    { guesses: [row], finished: false, stats },
    { guesses: [row], finished: true, stats: { ...stats, played: 11, currentStreak: 0 } },
  ), false);
});

test('a junk save does not suppress the how to play dialog', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /firstVisit: !usable \|\| !L\.dateKeyOf\(usable\.dateKey\)/);
  assert.match(app, /L\.dateKeyOf\(usable\.dateKey\) < L\.EPOCH_KEY/);
  assert.match(app, /L\.diffDays\(todayKey, L\.dateKeyOf\(usable\.dateKey\)\) > 7/);
});

test('a variation selector does not ride in a share link either', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  for (const url of [
    'https://example.com/game\ufe0f',
    'https://example.com/game\u206a',
    'https://example.com/game\u{e0100}',
    'https://example.com/%EF%B8%8F',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('example.com'), url);
  }
});

test('the service worker answers only inside its own scope', () => {
  // On the shared origin, a wider-scoped worker intercepting a
  // sibling app's navigation would serve the Five Notes shell
  // offline where that app should have been.
  const sw = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'sw.js'), 'utf8');
  assert.match(sw, /pathname\.startsWith\(scopePath\)/);
});

test('a share link is a public address or no link at all', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  for (const url of [
    'http://localhost:4173/', 'https://127.0.0.1:4173/five-notes/',
    'https://192.168.1.5/game', 'https://10.0.0.2/game',
    'https://[::1]/game', 'https://[fe80::1]/game',
    'https://[::ffff:127.0.0.1]/game', 'https://example.test/game',
    'https://printer/game',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('http'), url);
  }
  assert.ok(L.shareText({ ...base, url: 'https://t3hj.github.io/five-notes/' })
    .includes('https://t3hj.github.io/five-notes/'));
});

test('a finished game cannot flip its result in another tab', () => {
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const stats = { played: 1, wins: 0, currentStreak: 0, maxStreak: 0,
    distribution: [0, 0, 0, 0, 0, 0], lastPlayedKey: '2026-12-31', lastWinKey: null };
  const loss = { guesses: [row], finished: true, won: false, stats };
  const flipped = { guesses: [row], finished: true, won: true,
    stats: { ...stats, wins: 1, currentStreak: 1, maxStreak: 1,
      distribution: [1, 0, 0, 0, 0, 0], lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(loss, flipped), true);
  assert.equal(L.stateRegresses(loss, loss), false);
});

test('a reserved or documentation address is not a share link', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  for (const url of [
    'https://192.0.2.10/game', 'https://198.51.100.7/game',
    'https://203.0.113.9/game', 'https://[2001:db8::1]/game',
    'https://localhost../game', 'https://foo.arpa/game',
    'https://[64:ff9b:1::7f00:1]/game',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('http'), url);
  }
  assert.ok(L.shareText({ ...base, url: 'https://t3hj.github.io/five-notes/' })
    .includes('https://t3hj.github.io/five-notes/'));
});

test('the same played count cannot gain a streak in another tab', () => {
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const stats = { played: 5, wins: 5, currentStreak: 1, maxStreak: 2,
    distribution: [0, 0, 5, 0, 0, 0], lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' };
  const current = { guesses: [row], finished: true, won: true, stats };
  const inflated = { guesses: [row], finished: true, won: true,
    stats: { ...stats, currentStreak: 5, maxStreak: 5 } };
  assert.equal(L.stateRegresses(current, inflated), true);
  const bucketMoved = { guesses: [row], finished: true, won: true,
    stats: { ...stats, distribution: [5, 0, 0, 0, 0, 0] } };
  assert.equal(L.stateRegresses(current, bucketMoved), true);
  assert.equal(L.stateRegresses(current, current), false);
});

test('a special-use or embedded address is not a share link', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  for (const url of [
    'https://192.31.196.1/game', 'https://192.52.193.1/game',
    'https://192.12.109.1/game', 'https://192.175.48.1/game',
    'https://[2002:7f00:1::]/game', 'https://[2001:0:7f00:1::]/game',
    'https://[::ffff:0:7f00:1]/game', 'https://[100::1]/game',
    'https://[2001:2::1]/game', 'https://[2001:10::1]/game',
    'https://[2001:20::1]/game', 'https://[3fff::1]/game',
    'https://[5f00::1]/game', 'https://[fec0::1]/game',
    'https://[64:ff9b:1:1::7f00:1]/game',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('http'), url);
  }
  assert.ok(L.shareText({ ...base, url: 'https://t3hj.github.io/five-notes/' })
    .includes('https://t3hj.github.io/five-notes/'));
  assert.ok(L.shareText({ ...base, url: 'https://[2606:4700:4700::1111]/game' })
    .includes('2606:4700'));
});

test('a malformed host name is not a share link', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  for (const url of [
    'https://foo..com/game', 'https://.foo.com/game',
    'https://-foo.com/game', 'https://foo-.com/game',
    'https://foo_bar.com/game', 'https://foo.com-/game',
    'https://foo.123/game', 'https://foo.x/game',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('http'), url);
  }
  assert.ok(L.shareText({ ...base, url: 'https://t3hj.github.io/five-notes/' })
    .includes('https://t3hj.github.io/five-notes/'));
});

test('one day cannot gain five wins in another tab', () => {
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const stats = { played: 5, wins: 3, currentStreak: 2, maxStreak: 2,
    distribution: [0, 0, 3, 0, 0, 0], lastPlayedKey: '2026-12-30', lastWinKey: '2026-12-30' };
  const current = { guesses: [], finished: false, won: false, stats };
  const inflated = { guesses: [row], finished: true, won: true,
    stats: { ...stats, played: 6, wins: 8, currentStreak: 7, maxStreak: 7,
      distribution: [5, 0, 3, 0, 0, 0], lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, inflated), true);
  const playedJump = { guesses: [row], finished: true, won: true,
    stats: { ...stats, played: 15, lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, playedJump), true);
  // The one real game today still lands: one more played, one
  // more win, a streak one longer, one bucket filled.
  const real = { guesses: [row], finished: true, won: true,
    stats: { ...stats, played: 6, wins: 4, currentStreak: 3, maxStreak: 3,
      distribution: [1, 0, 3, 0, 0, 0], lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, real), false);
});

test('a share link on port zero is not a share link', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  assert.ok(!L.shareText({ ...base, url: 'https://t3hj.github.io:0/five-notes/' }).includes('http'));
  assert.ok(L.shareText({ ...base, url: 'https://t3hj.github.io:443/five-notes/' })
    .includes('https://t3hj.github.io/five-notes/'));
});

test('the last win cannot move without a game in another tab', () => {
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const stats = { played: 5, wins: 3, currentStreak: 2, maxStreak: 2,
    distribution: [0, 0, 3, 0, 0, 0], lastPlayedKey: '2026-12-30', lastWinKey: '2026-12-30' };
  const current = { guesses: [row], finished: true, won: true, stats };
  const moved = { ...current,
    stats: { ...stats, lastPlayedKey: '2027-01-30', lastWinKey: '2027-01-30' } };
  assert.equal(L.stateRegresses(current, moved), true);
  const lossMovedWin = { guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 6, currentStreak: 0,
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(
    { guesses: [], finished: false, won: false, stats }, lossMovedWin), true);
  // The one real win today still lands, dates and all.
  const real = { guesses: [row], finished: true, won: true,
    stats: { ...stats, played: 6, wins: 4, currentStreak: 3, maxStreak: 3,
      distribution: [1, 0, 3, 0, 0, 0],
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(
    { guesses: [], finished: false, won: false, stats }, real), false);
});

test('a note already in the guess is marked in the palette', () => {
  const app = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.ok(app.includes('already in this guess'));
  // Add is not a toggle: a picked note pressed again is added
  // again, so it must not claim to be pressed/unpressed.
  assert.ok(!app.includes('aria-pressed'));
  assert.ok(app.includes('note-btn--picked'));
});

test('played cannot grow without a finished game in another tab', () => {
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const stats = { played: 5, wins: 3, currentStreak: 2, maxStreak: 2,
    distribution: [3, 0, 0, 0, 0, 0], lastPlayedKey: '2026-12-30', lastWinKey: '2026-12-30' };
  const current = { guesses: [], finished: false, won: false, stats };
  const invented = { guesses: [], finished: false, won: false,
    stats: { ...stats, played: 6, wins: 4, currentStreak: 3, maxStreak: 3,
      distribution: [4, 0, 0, 0, 0, 0],
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, invented), true);
  // A finished game counted twice for the same day doubles it.
  const finished = { guesses: [row], finished: true, won: true,
    stats: { ...stats, played: 6, wins: 4, currentStreak: 3, maxStreak: 3,
      distribution: [4, 0, 0, 0, 0, 0],
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  const doubled = { ...finished,
    stats: { ...finished.stats, played: 7, wins: 5, currentStreak: 4, maxStreak: 4,
      distribution: [5, 0, 0, 0, 0, 0] } };
  assert.equal(L.stateRegresses(finished, doubled), true);
  // The honest recount still lands: the result reaches the stats
  // and the last-played day moves with it.
  const uncounted = { guesses: [row], finished: true, won: true, stats };
  assert.equal(L.stateRegresses(uncounted, finished), false);
});

test('a loss cannot gain a win in another tab', () => {
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const other = ['musk', 'cedar', 'vanilla', 'jasmine', 'leather'];
  const stats = { played: 5, wins: 3, currentStreak: 2, maxStreak: 2,
    distribution: [3, 0, 0, 0, 0, 0], lastPlayedKey: '2026-12-30', lastWinKey: '2026-12-30' };
  const current = { guesses: [row], finished: false, won: false, stats };
  const lossWin = { guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 6, wins: 4, currentStreak: 3, maxStreak: 3,
      distribution: [4, 0, 0, 0, 0, 0],
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, lossWin), true);
  const lossStreak = { guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 6, currentStreak: 3, lastPlayedKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, lossStreak), true);
  // A win in two filed under six rewrites the distribution.
  const wrongBucket = { guesses: [row, other], finished: true, won: true,
    stats: { ...stats, played: 6, wins: 4, currentStreak: 3, maxStreak: 3,
      distribution: [3, 0, 0, 0, 0, 1],
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, wrongBucket), true);
  const rightBucket = { ...wrongBucket,
    stats: { ...wrongBucket.stats, distribution: [3, 1, 0, 0, 0, 0] } };
  assert.equal(L.stateRegresses(current, rightBucket), false);
  // An honest loss still lands: played up, streak reset.
  const loss = { guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 6, currentStreak: 0, lastPlayedKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, loss), false);
});

test('how to play shows a worked example and a way in', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  // A first-time player met three abstract swatches and a lone
  // close cross; the dialog now reads one example guess back in
  // words and ends with a Start button, not just an exit.
  assert.match(page, /One guess, read back:/);
  assert.match(page, /example-tile--exact[^>]*><span aria-hidden="true">✓<\/span>Bergamot/);
  assert.match(page, /Bergamot is exactly right\. Rose and Vanilla belong somewhere else/);
  assert.match(page, /<button class="btn btn--primary dialog-start" type="submit">Start playing<\/button>/);
  // The example must only use notes the palette actually offers.
  for (const name of ['Bergamot', 'Rose', 'Musk', 'Cedar', 'Vanilla']) {
    assert.ok(L.NOTES.some((n) => n.name === name), `example note exists: ${name}`);
  }
});

test('the guess button names the try being spent', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /Guess \$\{state\.guesses\.length \+ 1\} of \$\{L\.MAX_GUESSES\}/);
  assert.match(app, /'Done for today'/);
});

test('palette marks and the share box keep their styles', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  // A stray quote before a selector makes the browser drop the
  // whole rule: the exact/present mark on palette buttons and
  // the copy-by-hand share box rendered unstyled.
  assert.doesNotMatch(css, /^"/m);
  assert.match(css, /^\.note-btn-mark \{/m);
  assert.match(css, /^\.share-fallback \{/m);
});

test('empty stats say so instead of showing a wall of zeroes', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  // A first-time player opening stats met 0 played, 0% and six
  // empty bars with nothing saying the game had not started yet.
  assert.match(page, /id="statsEmpty"[^>]*>No finished games yet/);
  assert.match(app, /statsEmpty\.hidden = s\.played > 0/);
});

test('touch players are not taught keyboard shortcuts', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  // The first-play dialog on a phone spent a paragraph on Q-Y
  // keys the player does not have, pushing Start playing down.
  assert.match(page, /<p class="keyboard-note">Keyboard:/);
  assert.match(css, /@media \(hover: none\) and \(pointer: coarse\) \{\s*\.keyboard-note \{ display: none; \}/);
});

test('repairing stats settles in one pass', () => {
  // A last-played day far in the future was nulled on the first
  // load and saved; on the next load the last-win day filled it
  // back in and the counts were capped to that day, so the same
  // save printed one record today and a smaller one tomorrow.
  const tampered = {
    played: 209, wins: 46, currentStreak: 0, maxStreak: 1,
    distribution: [4, 1, 6, 19, 12, 4],
    lastPlayedKey: '2027-06-01', lastWinKey: '2026-01-01',
  };
  const once = L.sanitiseStats(tampered);
  assert.deepEqual(L.sanitiseStats(once), once);
});

test('readme counts the tests and cache that exist', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const cache = /const CACHE = '(five-notes-v\d+)'/.exec(sw)[1];
  // The readme said five-notes-v29 while sw.js shipped v32, and
  // counted 75 tests after the 76th landed: the launch checklist
  // told the owner to bump a cache name that was already gone.
  assert.ok(readme.includes(`currently \`${cache}\``), cache);
  const own = fs.readFileSync(__filename, 'utf8');
  const count = (own.match(/^test\(/gm) || []).length;
  assert.ok(readme.includes(`${count} Node tests`), `${count} tests`);
});

test('an older save with no distribution keeps its wins across loads', () => {
  // Absent distribution left the wins standing on first load,
  // but the save written back carried all-zero buckets, so the
  // next load capped the wins to what the buckets proved: none.
  const older = {
    played: 10, wins: 6, currentStreak: 2, maxStreak: 4,
    lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31',
  };
  const once = L.sanitiseStats(older);
  assert.equal(once.wins, 6);
  assert.deepEqual(L.sanitiseStats(once), once);
  assert.deepEqual(L.sanitiseStats({ ...older, distribution: null }), once);
  // Recording the next game must not invent a breakdown either:
  // one new bucket beside six unbucketed wins would cap the
  // total to the bucket on the following load.
  const recorded = L.recordResult(once, '2027-01-01', true, 3);
  assert.equal(recorded.wins, 7);
  assert.deepEqual(L.sanitiseStats(recorded), recorded);
});

test('the how to play dialog does not greet every reload', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  // Where localStorage will not save (private mode, full), no
  // save ever lands, so every reload read as a first visit and
  // the dialog opened over the game again and again. The
  // session remembers it was shown even when the save cannot.
  assert.match(app, /sessionStorage\.getItem\('five-notes:seen-how'\)/);
  assert.match(app, /sessionStorage\.setItem\('five-notes:seen-how', '1'\)/);
  assert.match(app, /state\.firstVisit && !seenHowThisSession\(\)/);
});

test('a win as the last game carries at least a one-day streak', () => {
  // The last played day was also the last win, yet the streak
  // beside it read zero and the best streak could read zero
  // beside a win: the header hid a streak the player had just
  // earned, and the next win continued from nothing.
  const today = L.londonDateKey();
  const save = {
    played: 3, wins: 1, currentStreak: 0, maxStreak: 0,
    lastPlayedKey: today, lastWinKey: today,
    distribution: [0, 1, 0, 0, 0, 0],
  };
  const repaired = L.sanitiseStats(save);
  assert.equal(repaired.currentStreak, 1);
  assert.equal(repaired.maxStreak, 1);
  assert.equal(L.liveStreak(save, today), 1);
  assert.deepEqual(L.sanitiseStats(repaired), repaired);
  // A later played day was a loss: the streak stays reset.
  const lostSince = L.sanitiseStats({
    ...save, played: 4, currentStreak: 0,
    lastPlayedKey: today, lastWinKey: L.addDays(today, -1),
  });
  assert.equal(lostSince.currentStreak, 0);
  assert.equal(lostSince.maxStreak, 1);
});

test('an unknown breakdown does not veto an honest save from another tab', () => {
  // An older save carries distribution null: the breakdown is
  // unknown, not all zeros. Reading the unknown buckets as zero
  // made every honest save that knew its breakdown look like
  // buckets filling from nothing, so this tab refused the other
  // tab's finished game and kept its own stale board.
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const stats = { played: 5, wins: 3, currentStreak: 2, maxStreak: 2,
    distribution: null, lastPlayedKey: '2026-12-30', lastWinKey: '2026-12-30' };
  const current = { guesses: [], finished: false, won: false, stats };
  const real = { guesses: [row], finished: true, won: true,
    stats: { ...stats, played: 6, wins: 4, currentStreak: 3, maxStreak: 3,
      distribution: [1, 0, 3, 0, 0, 0],
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' } };
  assert.equal(L.stateRegresses(current, real), false);
  // Learning the breakdown at the same totals is knowledge
  // gained, not a stale write either.
  const learned = { guesses: [], finished: false, won: false,
    stats: { ...stats, distribution: [0, 0, 3, 0, 0, 0] } };
  assert.equal(L.stateRegresses(current, learned), false);
  // Losing a known breakdown is still a regression: a stale tab
  // handing the record back with the buckets wiped.
  const known = { guesses: [], finished: false, won: false,
    stats: { ...stats, distribution: [0, 0, 3, 0, 0, 0] } };
  assert.equal(L.stateRegresses(known, current), true);
});

test('a recorded game accounts for itself exactly in another tab', () => {
  // Played growing by one is one recorded game, and its result
  // has exactly one honest accounting: a win continuing
  // yesterday's streak arrived claiming streak 1, 3 or 5 beside
  // the 6 it earned, a win after a gap claimed the streak the
  // gap had broken, a win filed in no bucket, a best streak
  // growing past the streak that set it, and a loss that only
  // partly reset the streak all printed as records.
  const row = ['rose', 'fig', 'iris', 'musk', 'amber'];
  const stats = { played: 20, wins: 15, currentStreak: 5, maxStreak: 10,
    distribution: [0, 0, 15, 0, 0, 0],
    lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31' };
  const current = { guesses: [], finished: false, won: false, stats };
  const win = (over) => ({ guesses: [row], finished: true, won: true,
    stats: { ...stats, played: 21, wins: 16, currentStreak: 6,
      distribution: [1, 0, 15, 0, 0, 0],
      lastPlayedKey: '2027-01-01', lastWinKey: '2027-01-01', ...over } });
  assert.equal(L.stateRegresses(current, win({})), false);
  for (const currentStreak of [1, 3, 5]) {
    assert.equal(L.stateRegresses(current, win({ currentStreak })), true, `streak ${currentStreak}`);
  }
  assert.equal(L.stateRegresses(current, win({ wins: 15 })), true);
  assert.equal(L.stateRegresses(current, win({ distribution: [0, 0, 15, 0, 0, 0] })), true);
  assert.equal(L.stateRegresses(current, win({ maxStreak: 11 })), true);
  assert.equal(L.stateRegresses(current, win({ lastWinKey: '2026-12-31' })), true);
  // A gap breaks the streak: the honest win after one claims 1.
  const gapped = { guesses: [], finished: false, won: false,
    stats: { ...stats, lastPlayedKey: '2026-12-29', lastWinKey: '2026-12-29' } };
  assert.equal(L.stateRegresses(gapped, win({ currentStreak: 1 })), false);
  assert.equal(L.stateRegresses(gapped, win({})), true);
  // A loss resets the streak to nothing, not part-way.
  const loss = { guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 21, currentStreak: 0, lastPlayedKey: '2027-01-01' } };
  assert.equal(L.stateRegresses(current, loss), false);
  assert.equal(L.stateRegresses(current,
    { ...loss, stats: { ...loss.stats, currentStreak: 3 } }), true);
});

test('the win rate never rounds a loss away or a win out', () => {
  // 199 wins from 200 printed a 100% win rate over a loss, and
  // one win from 201 printed 0% over a win: rounding invented
  // the perfect and the winless record alike.
  assert.equal(L.winPercent({ played: 200, wins: 199 }), 99);
  assert.equal(L.winPercent({ played: 201, wins: 1 }), 1);
  assert.equal(L.winPercent({ played: 200, wins: 200 }), 100);
  assert.equal(L.winPercent({ played: 200, wins: 0 }), 0);
  assert.equal(L.winPercent({ played: 3, wins: 2 }), 67);
  assert.equal(L.winPercent({ played: 0, wins: 0 }), 0);
  assert.equal(L.winPercent(null), 0);
  const fs = require('node:fs');
  const app = fs.readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /L\.winPercent\(s\)/);
});

test('the service worker answers only for its own shell files', () => {
  // Scope alone is not enough on the shared origin: a worker
  // registered at the root has every sibling app inside its
  // scope, so it intercepted their pages too and its offline
  // fallback served the Five Notes shell where a sibling should
  // have been. Only the shell files are Five Notes's to answer for.
  const sw = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'sw.js'), 'utf8');
  const fetchHandler = sw.slice(sw.indexOf("addEventListener('fetch'"));
  assert.match(fetchHandler, /if \(!SHELL\.includes\(path === '' \? '\.' : path\)\) return;/);
  assert.ok(fetchHandler.indexOf('SHELL.includes') < fetchHandler.indexOf('respondWith'),
    'the shell check must come before respondWith');
});

test('an anycast or infrastructure address is not a share link', () => {
  // The discard, benchmarking, ORCHID, documentation and SRv6
  // blocks were refused, but the anycast and infrastructure
  // blocks beside them shared as public links: PCP/TURN/DNS-SD
  // anycast (2001:1::1-3), AMT (2001:3::/32), AS112
  // (2001:4:112::/48 and 2620:4f:8000::/48).
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  for (const url of [
    'https://[2001:1::1]/game', 'https://[2001:1::2]/game',
    'https://[2001:1::3]/game', 'https://[2001:3::1]/game',
    'https://[2001:4:112::1]/game', 'https://[2620:4f:8000::1]/game',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('http'), url);
  }
  assert.ok(L.shareText({ ...base, url: 'https://[2001:4860:4860::8888]/game' })
    .includes('2001:4860'));
});

test('clear and delete do not disable themselves under focus', () => {
  // Pressing Clear (or Delete on the last note) emptied the row
  // and disabled the very button keyboard focus was sitting on:
  // focus fell to the page body and the next Tab restarted from
  // the top. Focus moves to Guess, or to Share once finished.
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /document\.activeElement === els\.clear \|\| document\.activeElement === els\.del/);
  assert.match(app, /\(state\.finished \? els\.share : els\.guess\)\.focus\(\{ preventScroll: true \}\)/);
});

test('midnight does not strand focus in yesterday\'s result', () => {
  // Rollover hid the result section while keyboard focus sat on
  // Share, the result title or the share box inside it: focus
  // fell to the page body and the next Tab restarted from the
  // top of today's game. It moves to Guess, today's first move.
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  const tick = app.slice(app.indexOf('function tick()'), app.indexOf('/* ---------- wiring'));
  assert.match(tick, /els\.result\.contains\(document\.activeElement\)/);
  assert.match(tick, /els\.guess\.focus\(\{ preventScroll: true \}\)/);
});

test('stats bars say what the colours say', () => {
  // Today's bar is coloured differently and the count sits beside
  // it, but the spoken label never said which bar was today's and
  // read "Won in 1 guesses: 1 times". With no games played, six
  // zero bars still drew under "Guesses to win" beside the
  // no-finished-games note.
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(app, /guess\$\{i === 0 \? '' : 'es'\}/);
  assert.match(app, /time\$\{count === 1 \? '' : 's'\}/);
  assert.match(app, /isToday \? ', including today' : ''/);
  assert.match(page, /id="distributionTitle"/);
  assert.match(app, /distributionTitle\.hidden = s\.played === 0/);
  assert.match(app, /if \(s\.played === 0\) \{ els\.distribution\.innerHTML = ''; return; \}/);
});

test('closing stats after midnight does not strand focus', () => {
  // Stats opened from yesterday's result, left open over
  // midnight: rollover hid the result (and the Stats button that
  // opened the dialog), so closing the dialog restored focus to
  // a hidden button and it fell to the page body. The opener is
  // remembered, and a hidden opener hands focus to today's game.
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /let statsOpener = null;/);
  assert.match(app, /statsOpener = opener;/);
  assert.match(app, /els\.statsDialog\.addEventListener\('close'/);
  assert.match(app, /statsOpener\.closest\('\[hidden\]'\)/);
  assert.match(app, /\(state\.finished \? els\.share : els\.guess\)\.focus\(\{ preventScroll: true \}\)/);
});

test('a finish from another tab does not strand focus', () => {
  // Finishing in another tab rebuilt this tab's palette with
  // every note disabled: focus sitting on a note button fell to
  // the page body, and the share box was hidden under focus the
  // same way. Rollover into a today already finished elsewhere
  // did the same to yesterday's palette focus. Both hand focus
  // to Share, where the result now is.
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const tick = app.slice(app.indexOf('function tick()'), app.indexOf('/* ---------- wiring'));
  assert.match(tick, /const focusInPlay = els\.palette\.contains\(document\.activeElement\)/);
  assert.match(tick, /if \(focusInPlay && state\.finished\) \{\s+els\.share\.focus\(\{ preventScroll: true \}\);\s+\}/);
  const storage = app.slice(app.indexOf("window.addEventListener('storage'"));
  assert.match(storage, /const focusInPlay = els\.palette\.contains\(document\.activeElement\)/);
  assert.match(storage, /document\.activeElement === els\.shareFallback/);
  assert.match(storage, /if \(focusInPlay && state\.finished\) els\.share\.focus\(\{ preventScroll: true \}\);/);
});

test('a clock set backwards keeps its stats across reloads', () => {
  // The repair kept a real year's counts against a 2025 clock
  // but dropped the dates that proved them, and the startup
  // save wrote that dateless record back: the next load capped
  // it to the 2025 horizon and the year was gone.
  const RealDate = Date;
  const fixed = RealDate.parse('2025-06-01T12:00:00Z');
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [fixed])); }
    static now() { return fixed; }
  };
  try {
    const repaired = L.sanitiseStats({
      played: 365, wins: 100, currentStreak: 5, maxStreak: 20,
      lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31',
      distribution: [10, 20, 30, 20, 10, 10],
    });
    assert.equal(repaired.played, 365);
    assert.equal(repaired.lastPlayedKey, null);
    assert.deepEqual(L.sanitiseStats(repaired), repaired);
    assert.equal(L.sanitiseStats(L.sanitiseStats(repaired)).played, 365);
  } finally {
    globalThis.Date = RealDate;
  }
  // Far-future dated counts settle in one pass the same way,
  // and recording a real game trims them back to the calendar
  // and drops the marker.
  const future = L.sanitiseStats({
    played: 99999, wins: 3, currentStreak: 0, maxStreak: 3,
    lastPlayedKey: '2999-01-01', lastWinKey: null,
    distribution: [0, 0, 0, 0, 0, 3],
  });
  assert.deepEqual(L.sanitiseStats(future), future);
  const today = L.londonDateKey();
  const recorded = L.recordResult(future, today, true, 1);
  assert.equal(recorded.played, L.puzzleNumber(today));
  assert.equal(recorded.countsThroughKey, null);
});

test('another tab cannot date its result days ahead', () => {
  // Both tabs share one clock: a finish arriving with its
  // last-played day six days ahead kept a streak alive on a
  // future win and refused every real result until then.
  const row = ['fig', 'rose', 'iris', 'coffee', 'amber'];
  const stats = {
    played: 10, wins: 5, currentStreak: 3, maxStreak: 5,
    lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31',
    distribution: [1, 1, 1, 1, 1, 0],
  };
  const current = { guesses: [row], finished: false, won: false, stats };
  const futureLoss = {
    guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 11, currentStreak: 0, lastPlayedKey: '2027-01-06' },
  };
  assert.equal(L.stateRegresses(current, futureLoss, '2027-01-01'), true);
  const yesterdayLoss = {
    guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 11, currentStreak: 0 },
  };
  assert.equal(L.stateRegresses(current, yesterdayLoss, '2027-01-01'), true,
    'a game recorded today is dated today');
  const honestLoss = {
    guesses: [row], finished: true, won: false,
    stats: { ...stats, played: 11, currentStreak: 0, lastPlayedKey: '2027-01-01' },
  };
  assert.equal(L.stateRegresses(current, honestLoss, '2027-01-01'), false);
  // A future date already standing here (clock moved backwards
  // after it was recorded) is not the other tab's doing.
  const futureStats = { ...stats, lastPlayedKey: '2027-01-06', lastWinKey: '2027-01-06' };
  assert.equal(L.stateRegresses(
    { guesses: [row], finished: false, won: false, stats: futureStats },
    { guesses: [row, row], finished: false, won: false, stats: futureStats },
    '2027-01-01',
  ), false);
});

test('a stale tab overwrite does not survive a reload', () => {
  // Refusing the stale save protected the finished tab, but
  // storage already held the stale game: reloading adopted it
  // and the finish was gone. The ahead tab writes its save
  // back; the stale tab, unfinished or shorter, cannot bounce
  // it back in return.
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  const storage = app.slice(app.indexOf("window.addEventListener('storage'"));
  assert.match(storage, /const stalePrefix = next\.guesses\.length < state\.guesses\.length/);
  assert.match(storage, /if \(\(state\.finished && !next\.finished\) \|\| stalePrefix\) saveState\(\);/);
});

test('a line separator does not ride in a share link either', () => {
  const answer = L.puzzleForDate('2026-12-31').answer;
  const base = { dateKey: '2026-12-31', answer, guesses: [answer] };
  for (const url of [
    'https://example.com/five-notes/%E2%80%A8',
    'https://example.com/five-notes/%E2%80%A9',
    'https://example.com/five-notes/%C2%85',
    'https://example.com/five-notes/%C2%9B',
  ]) {
    assert.ok(!L.shareText({ ...base, url }).includes('example.com'), url);
  }
  assert.ok(L.shareText({ ...base, url: 'https://example.com/five-notes/' })
    .endsWith('https://example.com/five-notes/'));
});

test('small text keeps AA contrast in every state', () => {
  // Opacity fades took the 8-10px tile names under 4.5:1 in
  // every state, the palette family label to 3.6:1 on the
  // exact/present fills, and a crossed-off note's label under
  // 2:1. The marks are the non-colour signal; they do not fade.
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'styles.css'), 'utf8');
  const vars = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)]
    .map((m) => [m[1], m[2].slice(1)]));
  const lum = (hex) => hex.match(/\w\w/g).map((x) => parseInt(x, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  for (const [fg, bg] of [
    [vars.muted, vars.bg], [vars.muted, vars.absent],
    ['f4fbf2', vars.exact], ['fff8e6', vars.present],
    ['ffffff', vars.exact], ['ffffff', vars.present],
    [vars['cream-dim'], vars.bg], [vars.muted, vars['bg-raise']],
    [vars.gold, vars.bg], [vars.danger, vars.bg],
  ]) {
    assert.ok(ratio(fg, bg) >= 4.5, `#${fg} on #${bg} is ${ratio(fg, bg).toFixed(2)}:1`);
  }
  for (const rule of ['.tile-name', '.tile-mark', '.note-btn--absent', '.footer-small']) {
    const body = new RegExp(`\\${rule} \\{([^}]*)\\}`).exec(css)[1];
    assert.ok(!/opacity/.test(body), `${rule} fades its text: ${body}`);
  }
  assert.match(css, /\.note-btn--present \.note-btn-meta[^{]*\{ color: #fff; \}/);
});

test('stats counts in quotes are still the record', () => {
  // A save written by hand or another tool carries "5" where
  // this game writes 5: every count read as zero and the
  // startup save then overwrote the real record with the
  // wiped one. Plain integer text is the same count; words,
  // fractions and booleans still record nothing.
  const stats = L.sanitiseStats({
    played: '5', wins: '3', currentStreak: '2', maxStreak: '2',
    lastPlayedKey: '2026-12-31', lastWinKey: '2026-12-31',
    distribution: ['1', '1', '1', 0, 0, 0],
  });
  assert.equal(stats.played, 5);
  assert.equal(stats.wins, 3);
  assert.equal(stats.currentStreak, 2);
  assert.deepEqual(stats.distribution, [1, 1, 1, 0, 0, 0]);
  assert.equal(L.sanitiseStats({ played: 'five', wins: 2.5 }).played, 0);
  const recorded = L.recordResult(L.emptyStats(), '2026-12-31', true, '3');
  assert.equal(recorded.played, 1);
  assert.equal(recorded.wins, 1);
  assert.equal(recorded.distribution[2], 1);
  assert.equal(L.winPercent({ played: '10', wins: '5' }), 50);
});

test('one missing shell file does not kill offline support', () => {
  // cache.addAll is atomic: a single 404 among the icons
  // rejected the whole install, so the game had no offline
  // copy at all rather than a shell missing one picture.
  const sw = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(!/addAll/.test(sw), 'install must not cache the shell atomically');
  assert.match(sw, /Promise\.allSettled/);
});

test('typing with an input method does not play notes', () => {
  // Keystrokes that are composing text (an input method
  // building a character) reached the game keys: Q-W-E-R-T
  // added notes while the player was still typing. The
  // answer chips also carried a label on a plain div, which
  // assistive tech ignores without a role.
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /event\.isComposing/);
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(page, /id="answerChips" role="group" aria-label=/);
});

test('a note id spelled with capitals is still that note', () => {
  // A hand-written or other-tool save spelling ids "Rose" or
  // padded read as unknown notes: the finished game repaired
  // to no guesses at all and the day reopened.
  const answer = L.puzzleForDate('2026-06-01').answer;
  const respelled = answer.map((id) => ` ${id[0].toUpperCase()}${id.slice(1)} `);
  const repaired = L.sanitiseGuesses([respelled], answer);
  assert.deepEqual(repaired.guesses, [answer]);
  assert.equal(repaired.finished, true);
  assert.equal(repaired.won, true);
  // The same row respelled is still the same row twice.
  assert.equal(L.sanitiseGuesses([answer, respelled], answer).guesses.length, 1);
});

test('a stats date without its zeros is still that date', () => {
  // "2026-6-1" dropped as no date at all: the last-played day
  // vanished, so the same day could be recorded a second time
  // and the streak built on it read as nothing.
  const stats = L.sanitiseStats({
    played: 3, wins: 2, currentStreak: 2, maxStreak: 2,
    lastPlayedKey: '2026-6-1', lastWinKey: '2026-6-1',
    distribution: [0, 2, 0, 0, 0, 0],
  });
  assert.equal(stats.lastPlayedKey, '2026-06-01');
  assert.equal(stats.lastWinKey, '2026-06-01');
  assert.equal(stats.currentStreak, 2);
  const again = L.recordResult(stats, '2026-06-01', true, 2);
  assert.equal(again.played, 3);
  // A date that never existed stays no date, zeros or not.
  assert.equal(L.sanitiseStats({ played: 1, wins: 0, lastPlayedKey: '2026-2-31' }).lastPlayedKey, null);
});

test('a note id carrying invisible marks is still that note', () => {
  // Capitals and padding folded, but a zero-width space inside
  // "be\u200brgamot" (or a soft hyphen, or a word joiner between
  // every letter) read as an unknown note: the finished game
  // repaired to no guesses and the day reopened.
  const answer = L.puzzleForDate('2026-06-01').answer;
  for (const spell of [
    (id) => `${id.slice(0, 2)}\u200b${id.slice(2)}`,
    (id) => `${id}\u00ad`,
    (id) => id.split('').join('\u2060'),
    (id) => `\ufeff${id}\u202e`,
  ]) {
    const repaired = L.sanitiseGuesses([answer.map(spell)], answer);
    assert.deepEqual(repaired.guesses, [answer]);
    assert.equal(repaired.finished, true);
    assert.equal(repaired.won, true);
  }
});

test('a stats date in another unambiguous spelling is still that date', () => {
  // Unpadded dashes folded, but a spreadsheet's "2026/6/1" and
  // another tool's ISO stamp "2026-06-01T00:00:00Z" dropped as
  // no date: the last-played day vanished and could be recorded
  // twice. Year-first spellings cannot be misread; day-first
  // ones can, so they stay no date.
  for (const spelled of ['2026/6/1', '2026.06.01', '2026-06-01T00:00:00Z',
    '2026-06-01 23:59:59', '20260601']) {
    const stats = L.sanitiseStats({
      played: 3, wins: 2, currentStreak: 2, maxStreak: 2,
      lastPlayedKey: spelled, lastWinKey: spelled,
      distribution: [0, 2, 0, 0, 0, 0],
    });
    assert.equal(stats.lastPlayedKey, '2026-06-01', spelled);
    assert.equal(stats.currentStreak, 2, spelled);
    assert.equal(L.recordResult(stats, '2026-06-01', true, 2).played, 3, spelled);
  }
  for (const junk of ['01/06/2026', '2026/2/31', '2026-06-01T25:00:00Z', '20261301']) {
    assert.equal(
      L.sanitiseStats({ played: 1, wins: 0, lastPlayedKey: junk }).lastPlayedKey,
      null, junk);
  }
});

test('a count in fullwidth digits is still that count', () => {
  // Note ids and dates fold their spellings, but a count
  // written "５" read as zero: the startup save then overwrote
  // the real record with the wiped one.
  const stats = L.sanitiseStats({
    played: '５', wins: '３', currentStreak: '２', maxStreak: '２',
    lastPlayedKey: '2026-06-01', lastWinKey: '2026-06-01',
    distribution: ['０', '３', '０', '０', '０', '０'],
  });
  assert.equal(stats.played, 5);
  assert.equal(stats.wins, 3);
  assert.equal(stats.currentStreak, 2);
  assert.equal(L.recordResult(L.emptyStats(), '2026-06-01', true, '２').wins, 1);
});

test('a count in another digit script is still that count', () => {
  // Fullwidth folded, but Arabic-Indic and Devanagari digits
  // are not compatibility spellings: a count written "٥" read
  // as zero and the startup save wiped the whole record, the
  // same wipe fullwidth caused before it folded. An invisible
  // mark inside the count did the same.
  const stats = L.sanitiseStats({
    played: '٥', wins: '३', currentStreak: '٢', maxStreak: '२',
    lastPlayedKey: '2026-06-01', lastWinKey: '2026-06-01',
    distribution: ['٠', '٣', '٠', '٠', '٠', '٠'],
  });
  assert.equal(stats.played, 5);
  assert.equal(stats.wins, 3);
  assert.equal(stats.currentStreak, 2);
  assert.equal(L.sanitiseStats({ played: '5\u200b', wins: 0 }).played, 5);
  assert.equal(L.recordResult(L.emptyStats(), '2026-06-01', true, '٣').wins, 1);
  // Words and fractions are still not counts.
  assert.equal(L.sanitiseStats({ played: 'five', wins: 0 }).played, 0);
  assert.equal(L.sanitiseStats({ played: '5.0', wins: 0 }).played, 0);
});

test('a stats date in another digit script is still that date', () => {
  // Year-first spellings fold, but only in ASCII digits: a
  // last-played day written in fullwidth or Arabic-Indic
  // digits, with an invisible mark on it, an en dash for the
  // hyphen or a lowercase t/z stamp dropped as no date, so
  // the same day could be recorded twice.
  for (const spelled of ['２０２６-０６-０１', '٢٠٢٦-٠٦-٠١',
    '2026-06-01\u200b', '2026–06–01', '2026—06—01',
    '2026-06-01t00:00:00z']) {
    const stats = L.sanitiseStats({
      played: 3, wins: 2, currentStreak: 2, maxStreak: 2,
      lastPlayedKey: spelled, lastWinKey: spelled,
      distribution: [0, 2, 0, 0, 0, 0],
    });
    assert.equal(stats.lastPlayedKey, '2026-06-01', spelled);
    assert.equal(L.recordResult(stats, '2026-06-01', true, 2).played, 3, spelled);
  }
});

test('an accented note id does not reopen the day', () => {
  // Capitals, padding and invisible marks fold in note ids,
  // but an accent typed over a letter ("bérgámot") read as an
  // unknown note, so the finished game repaired to no guesses
  // and the day reopened.
  const answer = L.puzzleForDate('2026-06-01').answer;
  const accented = answer.map((id) => id.replace('e', 'é').replace('a', 'á'));
  const repaired = L.sanitiseGuesses([accented], answer);
  assert.deepEqual(repaired.guesses, [answer]);
  assert.equal(repaired.finished, true);
  assert.equal(repaired.won, true);
});

test('a share link in capital letters is still a link', () => {
  // Schemes and hosts are case-insensitive, but the link
  // check was not: "HTTPS://EXAMPLE.ORG/game" shared the grid
  // with no way back to the game.
  const answer = L.puzzleForDate('2026-06-01').answer;
  const text = L.shareText({
    dateKey: '2026-06-01', answer, guesses: [answer],
    url: 'HTTPS://EXAMPLE.ORG/game',
  });
  assert.ok(text.endsWith('https://example.org/game'), text);
});

test('a share link on a punycode domain is still a link', () => {
  // The public-host check demanded a letters-only ending, so a
  // game hosted on a punycode domain shared the grid with no
  // way back to it, though the address opens fine.
  const answer = L.puzzleForDate('2026-06-01').answer;
  for (const url of ['https://example.xn--p1ai/game',
    'https://xn--mnchen-3ya.de/game']) {
    const text = L.shareText({ dateKey: '2026-06-01', answer, guesses: [answer], url });
    assert.ok(text.endsWith(url), text);
  }
});

test('a count with a plus sign is still that count', () => {
  // A count in quotes, fullwidth or another digit script read
  // as the record, but "+5" read as zero, and the startup
  // save overwrote the real record with the wiped one.
  const stats = L.sanitiseStats({
    played: '+5', wins: '+5', currentStreak: '+5', maxStreak: '+5',
    lastPlayedKey: '2026-06-01', lastWinKey: '2026-06-01',
    distribution: [0, 0, 0, 0, 0, '+5'],
  });
  assert.equal(stats.played, 5);
  assert.equal(stats.wins, 5);
  assert.equal(stats.currentStreak, 5);
  assert.deepEqual(stats.distribution, [0, 0, 0, 0, 0, 5]);
  // A fraction is not a count, however it is written.
  assert.equal(L.sanitiseStats({ played: '5.5' }).played, 0);
});

test('a stats stamp with an impossible offset is not that date', () => {
  // A stamp whose time never existed stayed no date, but the
  // offset was never judged: "+99:99" read as 1 Jun and stood
  // as the last-played day, refusing the real game that day.
  const stats = L.sanitiseStats({
    played: 1, wins: 1, currentStreak: 1, maxStreak: 1,
    lastPlayedKey: '2026-06-01T00:00:00+99:99',
    lastWinKey: '2026-06-01T00:00:00+15:00',
    distribution: [1, 0, 0, 0, 0, 0],
  });
  assert.equal(stats.lastPlayedKey, null);
  assert.equal(stats.lastWinKey, null);
  const real = L.sanitiseStats({
    played: 1, wins: 1, currentStreak: 1, maxStreak: 1,
    lastPlayedKey: '2026-06-01T00:00:00+14:00',
    lastWinKey: '2026-06-01T00:00:00-12:00',
    distribution: [1, 0, 0, 0, 0, 0],
  });
  assert.equal(real.lastPlayedKey, '2026-06-01');
  assert.equal(real.lastWinKey, '2026-06-01');
});

test('building a guess is announced, not silent', () => {
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  // Picking, deleting and clearing only changed labels and tiles:
  // the live region said nothing, so the row being built was
  // invisible to a screen-reader player until they guessed.
  assert.match(app, /added — \$\{current\.length\} of/);
  assert.match(app, /removed — \$\{current\.length\} of/);
  assert.match(app, /say\('Guess cleared\.'\)/);
});

test('a guess written in tile codes is still that guess', () => {
  // The tiles print BER/ROS/... beside the names, so a
  // hand-written save can carry the codes: they read as unknown
  // notes and the finished game repaired to no guesses.
  const { answer } = L.puzzleForDate('2026-06-01');
  const coded = answer.map((id) => L.NOTE_BY_ID[id].code);
  const repaired = L.sanitiseGuesses([coded], answer);
  assert.deepEqual(repaired.guesses, [answer]);
  assert.equal(repaired.won, true);
  const lower = L.sanitiseGuesses([coded.map((c) => c.toLowerCase())], answer);
  assert.deepEqual(lower.guesses, [answer]);
});


test('a save dated in another spelling is still today', () => {
  // Stats dates fold respellings, but the save's own dateKey was
  // compared raw: "2026-6-1" or fullwidth digits lost today's
  // guesses and reopened the how-to dialog for a returning player.
  assert.equal(L.dateKeyOf('2026-6-1'), '2026-06-01');
  assert.equal(L.dateKeyOf('２０２６-０６-０１'), '2026-06-01');
  assert.equal(L.dateKeyOf('2026/06/01'), '2026-06-01');
  assert.equal(L.dateKeyOf('01/06/2026'), null);
  assert.equal(L.dateKeyOf('2026-02-31'), null);
  const app = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /L\.dateKeyOf\(usable\.dateKey\) === todayKey/);
  assert.match(app, /L\.dateKeyOf\(saved\.dateKey\) !== puzzle\.dateKey/);
});

test('a note name written as words is still that note', () => {
  // Capitals, accents, invisible marks and tile codes all fold,
  // but the natural two-word spelling "sandal wood" (and a
  // trailing full stop from a hand-written list) read as unknown
  // notes and the finished game repaired to no guesses.
  const answer = ['sandalwood', 'bergamot', 'rose', 'vanilla', 'musk'];
  const spelled = ['Sandal Wood', 'bergamot.', 'rose,', '(vanilla)', 'MUS.'];
  const repaired = L.sanitiseGuesses([spelled], answer);
  assert.deepEqual(repaired.guesses, [answer]);
  assert.equal(repaired.won, true);
});

test('an IPv6 address outside global unicast is not a share link', () => {
  // Link-local, unique-local and the named special blocks were
  // refused one by one, but 4000::1 and its neighbours — outside
  // 2000::/3, the only global-unicast block — shared as public
  // links no recipient could open. The embedded-IPv4 forms
  // outside that block keep their own judgement above.
  const { answer } = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer, guesses: [answer], url,
  });
  for (const url of ['https://[4000::1]/game', 'https://[6000::1]/game',
    'https://[a000::1]/game', 'https://[c000::1]/game']) {
    assert.doesNotMatch(share(url), /https:/, url);
  }
  assert.match(share('https://[2606:4700:4700::1111]/game'), /2606:4700/);
  assert.match(share('https://[64:ff9b::808:808]/game'), /64:ff9b/);
});

test('a stamp west of the last real offset is not that date', () => {
  // The offset check judged the hours without their sign, so
  // -13:00 and -14:00 — offsets no place on Earth keeps, real
  // ones run -12:00 to +14:00 — read as 1 Jun and stood as the
  // last-played day. The boundary itself is a real offset.
  for (const stamp of ['2026-06-01T00:00:00-12:01',
    '2026-06-01T00:00:00-13:00', '2026-06-01T00:00:00-14:00']) {
    assert.equal(L.dateKeyOf(stamp), null, stamp);
  }
  assert.equal(L.dateKeyOf('2026-06-01T00:00:00-12:00'), '2026-06-01');
  assert.equal(L.dateKeyOf('2026-06-01T00:00:00+14:00'), '2026-06-01');
});

test('a note name joined by punctuation is still that note', () => {
  // Spaces, hyphens and underscores folded, and punctuation
  // around a note folded, but punctuation joining the words
  // of one — "sandal/wood", "sandal.wood" — read as an unknown
  // note and a finished game repaired to no guesses.
  const { answer } = L.puzzleForDate('2026-06-01');
  const guess = ['sandal/wood', 'sandal.wood', 'sandal, wood',
    'bergamot', 'musk'];
  const repaired = L.sanitiseGuesses([guess], answer);
  assert.deepEqual(repaired.guesses,
    [['sandalwood', 'sandalwood', 'sandalwood', 'bergamot', 'musk']]);
});

test('punctuation around a note name is still that note', () => {
  // Round 71 folded punctuation joining a note's words, but
  // punctuation around the whole name in other shapes —
  // "bergamot!", a curly-quoted name, brackets, asterisks, an
  // emoji beside it — still read as an unknown note and a
  // finished game repaired to no guesses, as did a plus or
  // colon joining the words. A digit is not punctuation:
  // "bergamot2" is still no note.
  const { answer } = L.puzzleForDate('2026-06-01');
  const wrap = [(id) => `${id}!`, (id) => `“${id}”`,
    (id) => `[${id}]`, (id) => `*${id}*`, (id) => `${id}🌿`];
  const guess = answer.map((id, i) => wrap[i](id));
  assert.deepEqual(L.sanitiseGuesses([guess], answer).guesses, [answer]);
  const joined = ['sandal+wood', 'sandal:wood', 'bergamot', 'musk', 'rose'];
  assert.deepEqual(L.sanitiseGuesses([joined], answer).guesses,
    [['sandalwood', 'sandalwood', 'bergamot', 'musk', 'rose']]);
  assert.deepEqual(L.sanitiseGuesses(
    [['bergamot2', 'vanilla', 'sandalwood', 'jasmine', 'leather']], answer).guesses, []);
});

test('an offset written as hours alone is still that date', () => {
  // An ISO stamp may carry its offset as hours alone ("+01",
  // "-05"): that spelling dropped as no date, and the
  // last-played day vanished with it, while "+01:00" and
  // "+0100" beside it counted. An hour-only offset past the
  // last real one is still no date.
  assert.equal(L.dateKeyOf('2026-06-01T12:00:00+01'), '2026-06-01');
  assert.equal(L.dateKeyOf('2026-06-01T12:00:00-05'), '2026-06-01');
  assert.equal(L.dateKeyOf('2026-06-01T12:00:00+14'), '2026-06-01');
  assert.equal(L.dateKeyOf('2026-06-01T12:00:00-12'), '2026-06-01');
  assert.equal(L.dateKeyOf('2026-06-01T12:00:00+15'), null);
  assert.equal(L.dateKeyOf('2026-06-01T12:00:00-13'), null);
});

test('an absent tile carries its mark like the legend', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const page = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  // The legend and the worked example mark an absent note
  // with a middle dot, but the board tile and palette button
  // carried no mark at all: absent was the one state told by
  // colour and dimming alone, for a player who cannot rely
  // on either. The dot is the non-colour signal there too.
  assert.match(page, /swatch--absent" aria-hidden="true">·</);
  assert.match(app, /stateName === 'present' \? '◐' : stateName === 'absent' \? '·' : ''/);
  assert.match(app, /s === 'absent' \? '·'/);
});

test('a credential in the share link path does not travel', () => {
  // The query and fragment are stripped before sharing, but a
  // credential carried in the path itself — a token segment,
  // an access-token segment, a matrix parameter — rode along
  // whole under the grid. A plain path, and a segment that
  // merely contains the word, still share.
  const puzzle = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer: puzzle.answer,
    guesses: [puzzle.answer], url,
  });
  for (const url of [
    'https://example.org/token/abc123/game',
    'https://example.org/access-token/abc123/',
    'https://example.org/game;token=abc123',
    'https://example.org/api-key/abc123/game',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
    assert.ok(!share(url).includes('abc123'), url);
  }
  assert.ok(share('https://example.org/game').includes('https://example.org/game'));
  assert.ok(share('https://example.org/secretary/game').includes('secretary'));
  assert.ok(share('https://example.org/token').includes('https://example.org/token'));
});

test('a session in the share link path does not travel', () => {
  // A token segment was dropped, but the same credential named
  // a session, an auth or bearer value, a one-time code, a JWT
  // or a subscription key — as a path segment or a matrix
  // parameter — rode along whole under the grid. A segment
  // that merely contains the word still shares.
  const puzzle = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer: puzzle.answer,
    guesses: [puzzle.answer], url,
  });
  for (const url of [
    'https://example.org/session/abc123/game',
    'https://example.org/auth/abc123/game',
    'https://example.org/bearer/abc123/game',
    'https://example.org/otp/123456/game',
    'https://example.org/jwt/abc123/game',
    'https://example.org/subscription-key/abc123/game',
    'https://example.org/game;session=abc123',
    'https://example.org/game;jsessionid=abc123',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
    assert.ok(!share(url).includes('abc123'), url);
  }
  assert.ok(share('https://example.org/authors/game').includes('authors'));
  assert.ok(share('https://example.org/game').includes('https://example.org/game'));
});

test('the service worker deletes only its own versioned caches', () => {
  // Cache storage is shared by every app on the origin, and
  // "five-notes-" is a prefix another app can share: a sibling
  // cache named five-notes-journal-v1 was deleted on activate
  // beside Five Notes's own old versions. Only the versioned
  // names this worker itself writes are its to delete.
  const fs = require('node:fs');
  const path = require('node:path');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.match(sw, /\/\^five-notes-v\\d\+\$\/\.test\(k\)/);
  assert.ok(!/startsWith\('five-notes-'\)/.test(sw));
});

test('an encoded slash does not hide a share credential', () => {
  // A token segment was dropped, but the same segment behind
  // an encoded slash ("%2Ftoken%2F…") decoded to one segment
  // no name matched and rode along whole, as did a passcode,
  // PIN, nonce, sid, xsrf, csrf, auth/access code, secret key
  // or reset value, and a colon or hyphen gluing the name to
  // its value. A plain hyphenated word still shares.
  const puzzle = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer: puzzle.answer,
    guesses: [puzzle.answer], url,
  });
  for (const url of [
    'https://example.org/%2Ftoken%2Fabc123/game',
    'https://example.org/passcode/abc123/game',
    'https://example.org/pin/1234/game',
    'https://example.org/nonce/abc123/game',
    'https://example.org/sid/abc123/game',
    'https://example.org/xsrf/abc123/game',
    'https://example.org/csrf/abc123/game',
    'https://example.org/auth-code/abc123/game',
    'https://example.org/access-code/abc123/game',
    'https://example.org/secret-key/abc123/game',
    'https://example.org/reset/abc123/game',
    'https://example.org/token:abc123/game',
    'https://example.org/token-abc123/game',
    'https://example.org/game;sid=abc123',
    'https://example.org/game;csrf=abc123',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
    assert.ok(!share(url).includes('abc123'), url);
  }
  assert.ok(share('https://example.org/token-ring/game').includes('token-ring'));
  assert.ok(share('https://example.org/game').includes('https://example.org/game'));
});

test('a half-failed shell install does not replace the working copy', () => {
  // Caching the shell file by file kept one missing icon from
  // rejecting the whole install, but it also let an update
  // whose core files failed install anyway: activate then
  // deleted the previous, working cache, and the offline game
  // was the incomplete one. The core shell must land whole
  // or the install fails and the old copy stands.
  const fs = require('node:fs');
  const path = require('node:path');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.match(sw, /CORE/);
  assert.match(sw, /throw new Error\('core shell incomplete'\)/);
});

test('an underscore does not hide a share credential', () => {
  // A colon or hyphen gluing the name to its value dropped
  // the link, but the same segment glued with an underscore,
  // dot or tilde ("token_abc123") shared whole under the
  // grid, as did a pwd, session key or security code segment.
  // A plain hyphenated word still shares.
  const answer = L.puzzleForDate('2026-12-31').answer;
  const share = (url) => L.shareText({
    dateKey: '2026-12-31', answer, guesses: [answer], url,
  });
  for (const url of [
    'https://example.org/token_abc123/game',
    'https://example.org/token.abc123/game',
    'https://example.org/token~abc123/game',
    'https://example.org/pwd/abc123/game',
    'https://example.org/session_key/abc123/game',
    'https://example.org/security_code/123456/game',
    'https://example.org/game;pwd=abc123',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
    assert.ok(!share(url).includes('abc123'), url);
  }
  assert.ok(share('https://example.org/token-ring/game').includes('token-ring'));
  assert.ok(share('https://example.org/secretary/game').includes('secretary'));
});

test('a finished palette is not faded out', () => {
  // The palette disables when the game ends, and 55% opacity
  // took its exact/present/absent names to about 3:1 — the
  // record of what was learned, faded exactly when the player
  // reads it back. The controls faded the same way at 45%.
  // Disabled is said with cursor and colour, not opacity.
  const fs = require('node:fs');
  const path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.doesNotMatch(css, /\.note-btn:disabled\s*\{[^}]*opacity/);
  assert.doesNotMatch(css, /\.btn:disabled\s*\{[^}]*opacity/);
});

test('a query variant does not overwrite the cached shell', () => {
  // The revalidation fetch carried the visit's query, and its
  // answer was stored under the plain shell path: a variant
  // the host answers differently (?preview=, a redirect to a
  // login page) replaced the offline shell with itself. Only
  // a plain, unredirected shell answer is cached; the variant
  // still serves the visit that asked for it.
  const fs = require('node:fs');
  const path = require('node:path');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.match(sw, /response\.ok && !response\.redirected && !new URL\(request\.url\)\.search/);
});

test('the key badge stays readable on a scored note', () => {
  // The family label on an exact or present note was fixed to
  // solid white for AA contrast, but the keyboard badge in
  // the corner kept the muted colour: about 1.5:1 on both
  // fills, so the key that picks a scored note was the one
  // label nobody could read.
  const fs = require('node:fs');
  const path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.match(css, /\.note-btn--exact \.note-btn-key[^{]*\{[^}]*color:\s*#fff/);
  assert.match(css, /\.note-btn--present \.note-btn-key/);
});

test('a repeated message is announced again', () => {
  // Pressing Guess twice on the same duplicate profile, or
  // tapping a sixth note twice, set the live region to the
  // text it already held: a screen reader announced nothing
  // the second time, and the shake was the only signal. The
  // message clears and lands again so it is heard each time,
  // and a newer message still wins over a pending repeat.
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /els\.message\.textContent === text/);
  assert.match(app, /els\.message\.textContent = ''/);
  assert.match(app, /requestAnimationFrame/);
  assert.match(app, /sayRun/);
});

test('the first-visit dialog hands focus to the game', () => {
  // The how-to dialog opens itself on a first visit, so
  // there is no opener for the browser to restore focus to:
  // closing it dropped keyboard focus to the page body and
  // the next Tab restarted from the top. A dialog the player
  // opened themselves keeps the native restore.
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /howAutoOpened/);
  assert.match(app, /els\.howDialog\.addEventListener\('close'/);
  assert.match(app, /state\.finished \? els\.share : els\.guess/);
});

test('a recovery code in the share link path does not travel', () => {
  // Token, session and OTP segments were dropped, but the same
  // credential named a recovery or backup code, a TOTP, MFA or
  // 2FA value, an authenticator or magic-link segment, or a
  // password-reset segment rode along whole under the grid.
  // A segment that merely contains the word still shares.
  const puzzle = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer: puzzle.answer,
    guesses: [puzzle.answer], url,
  });
  for (const url of [
    'https://example.org/recovery-code/abc123/game',
    'https://example.org/backup-code/abc123/game',
    'https://example.org/totp/123456/game',
    'https://example.org/mfa/123456/game',
    'https://example.org/2fa/123456/game',
    'https://example.org/authenticator/123456/game',
    'https://example.org/magic-link/abc123/game',
    'https://example.org/password-reset/abc123/game',
    'https://example.org/game;totp=123456',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
    assert.ok(!share(url).includes('abc123'), url);
  }
  assert.ok(share('https://example.org/recovery-road/game').includes('recovery-road'));
  assert.ok(share('https://example.org/game').includes('https://example.org/game'));
});

test('a bare recovery segment in the share link does not travel', () => {
  // A recovery-code segment was dropped, but the same
  // credential named recovery or backup alone, a magic,
  // sign-in, login or reset link, a verification, email or
  // SMS code, an authenticator, TOTP or 2FA code spelled
  // with its code, an auth or master key, or a passphrase
  // rode along whole under the grid. A segment that merely
  // contains the word still shares.
  const puzzle = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer: puzzle.answer,
    guesses: [puzzle.answer], url,
  });
  for (const url of [
    'https://example.org/recovery/abc123/game',
    'https://example.org/backup/abc123/game',
    'https://example.org/magic/abc123/game',
    'https://example.org/signin/abc123/game',
    'https://example.org/login-link/abc123/game',
    'https://example.org/reset-link/abc123/game',
    'https://example.org/verification/123456/game',
    'https://example.org/email-code/123456/game',
    'https://example.org/sms-code/123456/game',
    'https://example.org/authenticator-code/123456/game',
    'https://example.org/totp-code/123456/game',
    'https://example.org/2fa-code/123456/game',
    'https://example.org/one-time-code/123456/game',
    'https://example.org/auth-key/abc123/game',
    'https://example.org/master-key/abc123/game',
    'https://example.org/recovery-key/abc123/game',
    'https://example.org/passphrase/abc123/game',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
    assert.ok(!share(url).includes('abc123'), url);
  }
  assert.ok(share('https://example.org/recovery-road/game').includes('recovery-road'));
  assert.ok(share('https://example.org/token-ring/game').includes('token-ring'));
});

test('the last guess does not disable Guess under focus', () => {
  // Pressing Guess for the final try disabled Guess itself
  // while keyboard focus sat on it: focus fell to the page
  // body for the whole reveal animation, and a Tab in that
  // window restarted from the top instead of landing on
  // Share. Clear and Delete already hand focus over; the
  // finished Guess does the same.
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(app, /state\.finished && document\.activeElement === els\.guess/);
  assert.match(app, /els\.share\.focus\(\{ preventScroll: true \}\)/);
});

test('the result title shows where focus landed', () => {
  // Finishing hands keyboard focus to the result title, but
  // its outline was removed outright: a keyboard player
  // landed on the heading with no visible sign of where
  // focus was, beside every button keeping its gold ring.
  const fs = require('node:fs');
  const path = require('node:path');
  const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
  assert.doesNotMatch(css, /\.result h2:focus\s*\{\s*outline:\s*none/);
  assert.match(css, /\.result h2:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--gold-bright\)/);
});

test('a redirected shell file does not install as the game', () => {
  // The fetch handler refuses to cache a redirect's landing
  // page, but install cached the shell with cache.add, which
  // follows redirects: a host answering index.html with a
  // redirect to a login page installed that page as the
  // offline game, and the core check saw a response and
  // passed. Install fetches each file and caches only a
  // plain, unredirected answer, as revalidation already does.
  const fs = require('node:fs');
  const path = require('node:path');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const install = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
  assert.doesNotMatch(install, /cache\.add\(/);
  assert.match(install, /response\.ok && !response\.redirected/);
  assert.match(install, /cache\.put\(path, response\)/);
});

test('an otp code segment in the share link does not travel', () => {
  // A recovery-code segment was dropped, but the same
  // credential named an otp, pin, reset, mfa, activation,
  // door, gate, alarm or entry code, a seed, recovery or
  // backup phrase or mnemonic, an activation, licence,
  // license, product, ssh or encryption key, or a sign-in
  // link rode along whole under the grid. A segment that
  // merely contains the word still shares.
  const puzzle = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer: puzzle.answer,
    guesses: [puzzle.answer], url,
  });
  for (const url of [
    'https://example.org/otp-code/482913/game',
    'https://example.org/pin-code/482913/game',
    'https://example.org/reset-code/482913/game',
    'https://example.org/mfa-code/482913/game',
    'https://example.org/activation-code/482913/game',
    'https://example.org/door-code/482913/game',
    'https://example.org/gate-code/482913/game',
    'https://example.org/alarm-code/482913/game',
    'https://example.org/entry-code/482913/game',
    'https://example.org/seed-phrase/alpha-bravo/game',
    'https://example.org/recovery-phrase/alpha-bravo/game',
    'https://example.org/backup-phrase/alpha-bravo/game',
    'https://example.org/mnemonic/alpha-bravo/game',
    'https://example.org/activation-key/abc123/game',
    'https://example.org/licence-key/abc123/game',
    'https://example.org/license-key/abc123/game',
    'https://example.org/product-key/abc123/game',
    'https://example.org/ssh-key/abc123/game',
    'https://example.org/encryption-key/abc123/game',
    'https://example.org/sign-in-link/abc123/game',
    'https://example.org/game;otp-code=482913',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
  }
  assert.ok(share('https://example.org/doorway/game').includes('doorway'));
  assert.ok(share('https://example.org/game').includes('https://example.org/game'));
});

test('a security key segment in the share link does not travel', () => {
  // An otp code segment was dropped, but the same credential
  // named a security, backup, hardware or network key, a
  // passkey, a lock, safe, garage, keypad, combination or wifi
  // code, or a verification, one-time, entry, door, alarm or
  // gate pin rode along whole under the grid. A segment that
  // merely contains the word still shares.
  const puzzle = L.puzzleForDate('2026-06-01');
  const share = (url) => L.shareText({
    dateKey: '2026-06-01', answer: puzzle.answer,
    guesses: [puzzle.answer], url,
  });
  for (const url of [
    'https://example.org/security-key/abc123/game',
    'https://example.org/passkey/abc123/game',
    'https://example.org/lock-code/482913/game',
    'https://example.org/safe-code/482913/game',
    'https://example.org/garage-code/482913/game',
    'https://example.org/keypad-code/482913/game',
    'https://example.org/combination-code/482913/game',
    'https://example.org/wifi-code/abc123/game',
    'https://example.org/backup-key/abc123/game',
    'https://example.org/hardware-key/abc123/game',
    'https://example.org/network-key/abc123/game',
    'https://example.org/verification-pin/482913/game',
    'https://example.org/one-time-pin/482913/game',
    'https://example.org/entry-pin/482913/game',
    'https://example.org/door-pin/482913/game',
    'https://example.org/alarm-pin/482913/game',
    'https://example.org/gate-pin/482913/game',
    'https://example.org/game;lock-code=482913',
  ]) {
    assert.ok(!share(url).includes('example.org'), url);
  }
  assert.ok(share('https://example.org/doorway/game').includes('doorway'));
  assert.ok(share('https://example.org/game').includes('https://example.org/game'));
});

test('an html fallback page does not install as a shell file', () => {
  // A redirect's landing page is refused, but a host with an
  // SPA fallback answers logic.js itself with index.html:
  // 200, unredirected, text/html. Install cached that page
  // as the script and the core check saw a response and
  // passed; revalidation overwrote a good cached script the
  // same way. HTML is only the shell's own pages.
  const fs = require('node:fs');
  const path = require('node:path');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.match(sw, /shellTypeMismatch/);
  assert.match(sw, /text\/html/);
  const install = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
  assert.match(install, /!shellTypeMismatch\(path, response\)/);
  const fetchHandler = sw.slice(sw.indexOf("addEventListener('fetch'"));
  assert.match(fetchHandler, /!shellTypeMismatch\(path === '' \? '\.' : path, response\)/);
});

test('a json fallback does not install as the game either', async () => {
  // The HTML fallback is refused, but an API fallback answers
  // logic.js itself as application/json: 200, unredirected.
  // Install cached that answer as the script, the core check
  // saw a response and passed, and the offline game could not
  // run. A shell file answered as something it is not is a
  // fallback, whatever the type; the real types still install.
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const installWith = async (scriptType) => {
    const handlers = {};
    const store = new Map();
    const cache = {
      put: async (key, value) => store.set(String(key), value),
      match: async (key) => store.get(String(key)),
    };
    const types = {
      '.': 'text/html', 'index.html': 'text/html',
      'styles.css': 'text/css', 'logic.js': scriptType,
      'app.js': 'text/javascript',
      'manifest.webmanifest': 'application/manifest+json',
      'icons/icon.svg': 'image/svg+xml',
      'icons/icon-192.png': 'image/png',
      'icons/icon-512.png': 'image/png',
    };
    const self = {
      addEventListener: (name, fn) => { handlers[name] = fn; },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      registration: { scope: 'https://example.org/game/' },
      location: { origin: 'https://example.org' },
    };
    const caches = {
      open: async () => cache,
      keys: async () => [],
      delete: async () => true,
      match: async (key) => store.get(String(key)),
    };
    const fetch = async (file) => ({
      ok: true, redirected: false,
      headers: { get: () => types[file] },
      clone() { return this; },
    });
    vm.runInNewContext(sw, { self, caches, fetch, URL, console });
    let installed;
    handlers.install({ waitUntil: (promise) => { installed = promise; } });
    await installed;
    return store;
  };
  await assert.rejects(installWith('application/json'),
    /core shell incomplete/);
  await assert.rejects(installWith('text/html'),
    /core shell incomplete/);
  const store = await installWith('text/javascript; charset=utf-8');
  assert.ok(store.has('logic.js'));
  assert.ok(store.has('index.html'));
});

test('a spendable code does not travel in the share link', () => {
  // A security key segment was dropped, but the same value
  // named an invite, referral, gift, promo, discount, coupon
  // or reward code, a gift card, a voucher, or a collection,
  // locker or pickup code rode along whole under the shared
  // grid — spendable money, or the code that opens the
  // locker, shared with anyone who sees the grid. A signing
  // key is the credential beside the encryption key. A
  // segment that merely contains the word still shares.
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  for (const segment of ['invite-code', 'referral-code',
    'gift-code', 'promo-code', 'discount-code', 'coupon-code',
    'reward-code', 'gift-card', 'voucher', 'e-voucher',
    'collection-code', 'locker-code', 'pickup-code',
    'signing-key']) {
    const shared = L.shareText({
      ...base, url: `https://example.com/${segment}/abc123`,
    });
    assert.ok(!shared.includes('example.com'), segment);
    assert.ok(!shared.includes('abc123'), segment);
  }
  assert.ok(L.shareText({ ...base, url: 'https://example.com/doorway' })
    .endsWith('https://example.com/doorway'));
});

test('a host with two trailing dots is not a share link', () => {
  // One trailing dot is a fully qualified name and shares;
  // two is a malformed host no recipient can open, but the
  // trailing dots were stripped before judging and the link
  // rode out whole under the grid.
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  assert.ok(!L.shareText({ ...base, url: 'https://example.com../game' })
    .includes('example.com'));
  assert.ok(!L.shareText({ ...base, url: 'https://8.8.8.8../game' })
    .includes('8.8.8.8'));
  assert.ok(L.shareText({ ...base, url: 'https://example.com./game' })
    .endsWith('https://example.com./game'));
});

test('a plural credential segment does not travel in the share link', () => {
  // Every credential name was judged in the singular, so
  // the same segment in the plural — tokens, passwords,
  // backup codes, invite codes, vouchers, gift cards —
  // rode along whole under the shared grid beside the
  // singular spellings already dropped.
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  for (const segment of [
    'tokens', 'passwords', 'secrets', 'passcodes', 'pins',
    'vouchers', 'gift-cards', 'invite-codes', 'promo-codes',
    'otp-codes', 'door-codes', 'api-keys', 'private-keys',
    'seed-phrases', 'magic-links', 'reset-links', 'sessions',
    'credentials', 'passkeys', 'lock-codes', 'safe-codes',
    'wifi-codes', 'signing-keys', 'encryption-keys',
    'recovery-keys', 'master-keys', 'auth-codes',
    'access-codes', 'verification-codes', 'login-codes',
    'activation-codes', 'licence-keys', 'product-keys',
    'ssh-keys', 'backup-keys', 'hardware-keys',
    'network-keys', 'security-keys', 'collection-codes',
    'locker-codes', 'pickup-codes', 'discount-codes',
    'coupon-codes', 'reward-codes', 'referral-codes',
    'gift-codes', 'entry-codes', 'gate-codes', 'alarm-codes',
    'garage-codes', 'keypad-codes', 'combination-codes',
    'backup-codes', 'recovery-codes',
  ]) {
    const shared = L.shareText({
      ...base, url: `https://example.com/${segment}/abc123`,
    });
    assert.ok(!shared.includes('example.com'), segment);
    assert.ok(!shared.includes('abc123'), segment);
  }
  // A plural that is not a credential still shares.
  assert.ok(L.shareText({ ...base, url: 'https://example.com/games' })
    .endsWith('https://example.com/games'));
  assert.ok(L.shareText({ ...base, url: 'https://example.com/doorway' })
    .endsWith('https://example.com/doorway'));
});

test('an invite without the word code does not travel in the share link', () => {
  // A spendable code named without the word code — an
  // invite, referral, coupon or promo segment with its
  // value after it — rode along whole beside the invite
  // code and voucher spellings already dropped, as did
  // the code that opens a lock named an unlock, entry,
  // door or key code, a safe combination or a combination,
  // the key named an authenticator, PGP or GPG key, and a
  // booking, reservation or ticket code.
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  for (const segment of [
    'invite', 'referral', 'coupon', 'promo', 'unlock-code',
    'entry-key', 'door-key', 'key-code', 'safe-combination',
    'combination', 'authenticator-key', 'pgp-key', 'gpg-key',
    'booking-code', 'reservation-code', 'ticket-code',
  ]) {
    const shared = L.shareText({
      ...base, url: `https://example.com/${segment}/abc123`,
    });
    assert.ok(!shared.includes('example.com'), segment);
    assert.ok(!shared.includes('abc123'), segment);
  }
  // The plain word with nothing after it still shares.
  assert.ok(L.shareText({ ...base, url: 'https://example.com/invite' })
    .endsWith('https://example.com/invite'));
  assert.ok(L.shareText({ ...base, url: 'https://example.com/doorway' })
    .endsWith('https://example.com/doorway'));
});

test('a lock pin or a wifi key does not travel in the share link', () => {
  // The code that opens a lock was dropped named a lock,
  // safe, garage, keypad, combination or wifi code, and
  // the pin named a verification, one-time, entry, door,
  // alarm or gate pin — but the same value named an
  // unlock, lock, safe, garage, keypad, combination,
  // wifi, master, security or card pin, or a lock, safe,
  // garage, keypad, wifi, unlock or combination key,
  // rode along whole under the shared grid.
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  for (const segment of [
    'unlock-pin', 'lock-pin', 'safe-pin', 'garage-pin',
    'keypad-pin', 'combination-pin', 'wifi-pin',
    'master-pin', 'security-pin', 'card-pin',
    'lock-key', 'safe-key', 'garage-key', 'keypad-key',
    'wifi-key', 'unlock-key', 'combination-key',
  ]) {
    const shared = L.shareText({
      ...base, url: `https://example.com/${segment}/abc123`,
    });
    assert.ok(!shared.includes('example.com'), segment);
    assert.ok(!shared.includes('abc123'), segment);
  }
  assert.ok(L.shareText({ ...base, url: 'https://example.com/doorway' })
    .endsWith('https://example.com/doorway'));
});

test('an order reference does not travel in the share link', () => {
  // A booking, reservation or ticket code was dropped,
  // but the reference itself named an order, receipt,
  // invoice, booking, reservation, ticket, confirmation,
  // transaction, tracking, parcel, shipment, consignment
  // or waybill segment with its value after it rode along
  // whole under the shared grid, as did an invitation, a
  // gift certificate, store credit or a bare discount.
  const answer = L.puzzleForDate('2026-01-01').answer;
  const base = { dateKey: '2026-01-01', answer, guesses: [answer] };
  for (const segment of [
    'order', 'receipt', 'invoice', 'booking', 'reservation',
    'ticket', 'confirmation', 'transaction', 'tracking',
    'parcel', 'shipment', 'consignment', 'waybill',
    'reference', 'invitation', 'gift-certificate',
    'store-credit', 'credit-note', 'discount',
  ]) {
    const shared = L.shareText({
      ...base, url: `https://example.com/${segment}/abc123`,
    });
    assert.ok(!shared.includes('example.com'), segment);
    assert.ok(!shared.includes('abc123'), segment);
  }
  // The plain word with nothing after it still shares.
  assert.ok(L.shareText({ ...base, url: 'https://example.com/order' })
    .endsWith('https://example.com/order'));
  assert.ok(L.shareText({ ...base, url: 'https://example.com/games' })
    .endsWith('https://example.com/games'));
});

test('the canonical address matches the preview address', () => {
  // og:url named the published address, but no canonical
  // link did: a mirror, a query string or the index.html
  // spelling could be indexed as a second copy of the game.
  const page = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
  const og = /<meta property="og:url" content="([^"]+)">/.exec(page);
  assert.ok(og, 'og:url present');
  const canonical = [...page.matchAll(/<link rel="canonical" href="([^"]+)">/g)];
  assert.equal(canonical.length, 1, 'exactly one canonical link');
  assert.equal(canonical[0][1], og[1]);
});

test('printing the game does not print cream on white', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'styles.css'), 'utf8');
  // Browsers drop backgrounds when printing, so the cream
  // board text landed on white paper at about 1.2:1 and the
  // result printed blank.
  assert.match(css, /@media print \{/);
  assert.match(css, /body \{ background: #fff; color: #14201a; \}/);
  assert.match(css, /\.glow, \.controls, \.icon-btn, \.share-fallback, \.result-actions,/);
  // The ghost Stats button and an open dialog were still cream
  // on white: buttons hide, dialog text goes dark.
  assert.match(css, /\.dialog \{ background: #fff; color: #14201a;/);
  assert.match(css, /\.message--warn \{ color: #8c3b2a; \}/);
  // The how-to example tiles, legend swatches, key badges and
  // stats counts were still cream/gold on dropped backgrounds.
  assert.match(css, /\.example-tile--exact, \.swatch--exact \{ background: #dcefe2; color: #123d24; \}/);
  assert.match(css, /\.example-tile--present, \.swatch--present \{ background: #f3e5c3; color: #4d3a08; \}/);
  assert.match(css, /\.dist-row, \.dist-count \{ color: #14201a; \}/);
  assert.match(css, /kbd \{ color: #14201a;/);
});

test('forced colours keep exact, present and absent apart', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'styles.css'), 'utf8');
  // No forced-colours block existed: High Contrast dropped every
  // fill, so exact and present tiles read the same and the
  // distribution bars vanished entirely.
  const forced = css.slice(css.indexOf('@media (forced-colors: active)'));
  assert.match(forced, /\.tile--exact, \.note-btn--exact, \.example-tile--exact, \.swatch--exact \{\s*background: Highlight; color: HighlightText;/);
  assert.match(forced, /\.tile--present, \.note-btn--present, \.example-tile--present, \.swatch--present \{\s*border: 2px dashed Highlight;/);
  assert.match(forced, /\.dist-bar \{ background: Highlight; \}/);
  assert.match(forced, /\.btn--primary \{ background: Highlight; color: HighlightText;/);
});
