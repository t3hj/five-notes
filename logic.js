'use strict';

/*
 * Five Notes core logic.
 * Pure functions only: no DOM, no storage, no network.
 * The same file runs in the browser (window.FiveNotesLogic)
 * and in Node for the tests (module.exports).
 */

const NOTES = [
  { id: 'bergamot',    name: 'Bergamot',    code: 'BER', family: 'fresh',    hue: '#d8c95a' },
  { id: 'fig',         name: 'Fig',         code: 'FIG', family: 'green',    hue: '#8fae6b' },
  { id: 'rose',        name: 'Rose',        code: 'ROS', family: 'floral',   hue: '#c96f7d' },
  { id: 'jasmine',     name: 'Jasmine',     code: 'JAS', family: 'floral',   hue: '#e6ddc4' },
  { id: 'iris',        name: 'Iris',        code: 'IRI', family: 'powdery',  hue: '#9a8fc0' },
  { id: 'coffee',      name: 'Coffee',      code: 'COF', family: 'gourmand', hue: '#a97a55' },
  { id: 'vanilla',     name: 'Vanilla',     code: 'VAN', family: 'gourmand', hue: '#e0c184' },
  { id: 'amber',       name: 'Amber',       code: 'AMB', family: 'warm',     hue: '#d99a3d' },
  { id: 'leather',     name: 'Leather',     code: 'LEA', family: 'warm',     hue: '#b06a45' },
  { id: 'cedar',       name: 'Cedar',       code: 'CED', family: 'woody',    hue: '#7d9b76' },
  { id: 'sandalwood',  name: 'Sandalwood',  code: 'SAN', family: 'woody',    hue: '#c8a06a' },
  { id: 'musk',        name: 'Musk',        code: 'MUS', family: 'musky',    hue: '#b9b3a4' },
];

const NOTE_BY_ID = Object.fromEntries(NOTES.map((n) => [n.id, n]));
const ANSWER_LENGTH = 5;
const MAX_GUESSES = 6;
const EPOCH_KEY = '2026-01-01'; // Five Notes No. 1

/* ---------- dates (Europe/London) ---------- */

function londonDateKey(date = new Date()) {
  // An invalid Date threw out of formatToParts and took the whole
  // board with it; a broken clock value means "today" instead.
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) date = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year').padStart(4, '0')}-${get('month')}-${get('day')}`;
}

function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function toKey(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  // Years pad to four digits like months and days: 0999-01-01
  // round-tripped to 999-01-01 and read as a date that never was.
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function addDays(key, days) {
  // Junk in, nothing out: addDays('junk', 1) returned the string
  // 'NaN-NaN-NaN', which then travelled as if it were a date key.
  if (!isDateKey(key) || !Number.isInteger(days)) return '';
  return toKey(parseKey(key) + days * 86400000);
}

function diffDays(fromKey, toKeyValue) {
  if (!isDateKey(fromKey) || !isDateKey(toKeyValue)) return NaN;
  return Math.round((parseKey(toKeyValue) - parseKey(fromKey)) / 86400000);
}

function puzzleNumber(key) {
  return diffDays(EPOCH_KEY, key) + 1;
}

function prettyDate(key) {
  // 2026-02-31 rolled over to 3 Mar and 'junk' threw: a date that
  // never existed has no pretty form to print.
  if (!isDateKey(key)) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(parseKey(key)));
}

/* Milliseconds from `date` until the next London midnight. */
function msUntilNextLondonMidnight(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) date = new Date();
  const todayKey = londonDateKey(date);
  // Find the UTC instant of London midnight tonight by stepping from a
  // known anchor: London is UTC or UTC+1, so probe both candidates.
  const tomorrowUtcMidnight = parseKey(addDays(todayKey, 1));
  for (const offsetHours of [0, 1]) {
    const candidate = tomorrowUtcMidnight - offsetHours * 3600000;
    if (londonDateKey(new Date(candidate)) === addDays(todayKey, 1) &&
        londonDateKey(new Date(candidate - 1000)) === todayKey) {
      return candidate - date.getTime();
    }
  }
  return tomorrowUtcMidnight - date.getTime();
}

/* ---------- deterministic daily puzzle ---------- */

function hashString(str) {
  // FNV-1a, 32-bit.
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/*
 * The day's five notes, in order. Same London date, same puzzle,
 * on every device, forever. Notes never repeat inside an answer.
 */
function puzzleForDate(key) {
  // A key that is not a real date has no puzzle: 2026-02-31
  // generated a second, different answer carrying No. 62, and a
  // null key crashed the board. A broken date value means today,
  // the same fallback a broken clock gets.
  // Before No. 1 there was no puzzle either: a clock set to 2025
  // showed "No. 0" (then negative numbers) for a game the stats
  // and share text already refuse to count.
  if (!isDateKey(key) || key < EPOCH_KEY) key = londonDateKey();
  // The fallback is only as sane as the clock: with the device set
  // to 2025 the fallback itself predates No. 1 and the header
  // printed "No. -6" for a puzzle the stats refuse to count.
  if (key < EPOCH_KEY) key = EPOCH_KEY;
  const rand = mulberry32(hashString(`five-notes:${key}`));
  const pool = NOTES.map((n) => n.id);
  // Fisher-Yates with the seeded generator.
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const answer = pool.slice(0, ANSWER_LENGTH);
  return { dateKey: key, number: puzzleNumber(key), answer, clue: clueFor(answer) };
}

/*
 * A soft hint from the families present, without giving away order.
 * It names every family in the blend and never crowns a tied family
 * as the lean or the edge: with five notes the shapes are 2-2-1,
 * 2-1-1-1 or five different families, and the wording matches.
 */
function clueFor(answer) {
  const counts = new Map();
  // An unknown note has no family to clue: it crashed the header
  // instead of simply not being part of the blend.
  // A repeated note is one note in the blend, not two: duplicates
  // crowned a family the answer only contains once.
  const known = Array.isArray(answer)
    ? [...new Set(answer.filter((id) => Object.hasOwn(NOTE_BY_ID, id)))]
    : [];
  if (!known.length) return 'A mystery profile.';
  for (const id of known) {
    const family = NOTE_BY_ID[id].family;
    counts.set(family, (counts.get(family) || 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const list = (families) => (families.length < 3
    ? families.join(' and ')
    : `${families.slice(0, -1).join(', ')} and ${families[families.length - 1]}`);
  const [top, second] = ranked;
  if (!second) return `A mostly ${top[0]} profile.`;
  if (top[1] === second[1] && ranked.every(([, count]) => count === top[1])) {
    return `An even blend: ${ranked.map(([f]) => f).join(', ')}.`;
  }
  if (top[1] === second[1]) {
    const tied = ranked.filter(([, count]) => count === top[1]).map(([f]) => f);
    const rest = ranked.filter(([, count]) => count !== top[1]).map(([f]) => f);
    return `Split between ${list(tied)}${rest.length ? `, with ${list(rest)} in support` : ''}.`;
  }
  return `Leans ${top[0]}, with ${list(ranked.slice(1).map(([f]) => f))} in support.`;
}

/* ---------- scoring ---------- */

/*
 * Two-pass scoring so repeated notes in a guess are handled fairly:
 * exact positions first, then "present elsewhere" only while the
 * answer still has unmatched copies of that note.
 * Returns an array of 'exact' | 'present' | 'absent'.
 */
function scoreGuess(answer, guess) {
  // Junk in, absent out: a null answer or guess threw, and a
  // guess longer than the answer scored tiles that do not exist.
  if (!Array.isArray(answer)) return [];
  if (!Array.isArray(guess)) guess = [];
  const result = new Array(answer.length).fill('absent');
  const remaining = new Map();

  for (let i = 0; i < answer.length; i += 1) {
    if (guess[i] === answer[i]) {
      result[i] = 'exact';
    } else {
      remaining.set(answer[i], (remaining.get(answer[i]) || 0) + 1);
    }
  }
  for (let i = 0; i < answer.length; i += 1) {
    if (result[i] === 'exact') continue;
    const left = remaining.get(guess[i]) || 0;
    if (left > 0) {
      result[i] = 'present';
      remaining.set(guess[i], left - 1);
    }
  }
  return result;
}

function isWin(scored) {
  // An empty score is not a win: every() on nothing is true, and
  // a blank row would have counted as solved.
  return Array.isArray(scored) && scored.length === ANSWER_LENGTH
    && scored.every((s) => s === 'exact');
}

/* A real answer: five known notes, never repeated. */
function isRealAnswer(answer) {
  return Array.isArray(answer) && answer.length === ANSWER_LENGTH
    && answer.every((id) => Object.hasOwn(NOTE_BY_ID, id))
    && new Set(answer).size === ANSWER_LENGTH;
}

/* The same five notes in the same order again: a guess that can
 * teach the player nothing the first one did not. */
function isDuplicateGuess(guesses, guess) {
  if (!Array.isArray(guesses) || !Array.isArray(guess)
    || guess.length !== ANSWER_LENGTH) return false;
  return guesses.some((row) => Array.isArray(row)
    && row.length === ANSWER_LENGTH
    && row.every((id, i) => id === guess[i]));
}

/* Best-known state per note across all guesses, for the palette. */
function noteStates(answer, guesses) {
  const rank = { absent: 0, present: 1, exact: 2 };
  const states = {};
  // Against a junk answer every known note read as absent, which
  // the palette printed as knowledge nobody had.
  if (!isRealAnswer(answer) || !Array.isArray(guesses)) return states;
  for (const guess of guesses) {
    if (!Array.isArray(guess) || guess.length !== answer.length) continue;
    const scored = scoreGuess(answer, guess);
    guess.forEach((id, i) => {
      // Unknown ids are not notes and get no palette state.
      if (!Object.hasOwn(NOTE_BY_ID, id)) return;
      if (states[id] === undefined || rank[scored[i]] > rank[states[id]]) {
        states[id] = scored[i];
      }
    });
  }
  return states;
}

/* ---------- share text ---------- */

const SHARE_TILES = { exact: '🟩', present: '🟨', absent: '⬛' };

/* A share link must be an address a stranger can open: a game
 * played on localhost or a home-network address shared that
 * private address with the grid, and nobody receiving it could
 * open the game anyway. Reserved and bare intranet names are
 * the same non-address. */
function isPublicShareHost(hostname) {
  // Every trailing dot goes: "localhost.." is localhost wearing
  // punctuation, and one strip left it a public name. But two
  // trailing dots are a malformed host, not a fully qualified
  // name: stripping them judged "example.com.." public and
  // the link shared whole, dots and all.
  if (/\.\.$/.test(String(hostname || ''))) return false;
  const host = String(hostname || '').toLowerCase().replace(/\.+$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost')
    || /\.(?:local|internal|arpa|onion|lan|home|corp|intranet|test|invalid|example|alt|localdomain)$/.test(host)
) return false;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    return !(a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
      || (a === 198 && (b === 18 || b === 19))
      // Documentation and protocol-assignment ranges are not
      // addresses a recipient can open either.
      || (a === 192 && b === 0 && (c === 0 || c === 2))
      || (a === 198 && b === 51 && c === 100)
      || (a === 203 && b === 0 && c === 113)
      || (a === 192 && b === 88 && c === 99)
      // AMT, AS112, direct-delegation and benchmarking ranges
      // are special-use, not addresses a recipient can open.
      || (a === 192 && ((b === 31 && c === 196) || (b === 52 && c === 193)
        || (b === 12 && c === 109) || (b === 175 && c === 48))));
  }
  if (host.startsWith('[')) {
    // Expand the address instead of matching prefixes: the other
    // embeddings of an IPv4 address (6to4 2002:7f00:1:: is
    // 127.0.0.1, Teredo 2001:0000:xxxx:xxxx:: carries its
    // server's IPv4, ::ffff:0:7f00:1 is the translated form, and
    // local-use NAT64 with a group before the embedded address)
    // and the special-use blocks (discard-only, benchmarking,
    // ORCHID, documentation, SRv6, site-local) all shared as
    // public links no recipient could open.
    const inner = host.slice(1, -1);
    const dotted = /^(.*:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(inner);
    const normalised = dotted
      ? `${dotted[1]}${((Number(dotted[2]) << 8) | Number(dotted[3])).toString(16)}:${((Number(dotted[4]) << 8) | Number(dotted[5])).toString(16)}`
      : inner;
    const [left, right] = normalised.split('::');
    const head = left ? left.split(':') : [];
    const tail = right ? right.split(':') : [];
    const groups = normalised.includes('::')
      ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail]
      : head;
    if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return false;
    const value = groups.map((g) => parseInt(g, 16));
    const embeddedV4 = (at = 6) => isPublicShareHost(
      `${value[at] >> 8}.${value[at] & 0xff}.${value[at + 1] >> 8}.${value[at + 1] & 0xff}`);
    if (value.slice(0, 5).every((g) => g === 0) && value[5] === 0xffff) return embeddedV4();
    if (value[0] === 0x64 && value[1] === 0xff9b && value.slice(2, 6).every((g) => g === 0)) {
      return embeddedV4();
    }
    if (value[0] === 0x64 && value[1] === 0xff9b && value[2] === 1) return embeddedV4();
    if (value.slice(0, 4).every((g) => g === 0) && value[4] === 0xffff && value[5] === 0) {
      return embeddedV4();
    }
    if (value[0] === 0x2002) return embeddedV4(1);
    if (value[0] === 0x2001 && value[1] === 0) return embeddedV4(2);
    if (value.slice(0, 6).every((g) => g === 0)) return embeddedV4();
    // Only 2000::/3 is global unicast: 4000::1 and its
    // neighbours shared as public links no recipient could open,
    // however carefully the named special blocks were refused.
    // The embedded-IPv4 forms returned above keep their own
    // judgement; everything else must sit in that block first.
    return (value[0] & 0xe000) === 0x2000
      && !(value.every((g) => g === 0)
      || (value.slice(0, 7).every((g) => g === 0) && value[7] === 1)
      || (value[0] & 0xffc0) === 0xfe80
      || (value[0] & 0xffc0) === 0xfec0
      || (value[0] & 0xfe00) === 0xfc00
      || (value[0] & 0xff00) === 0xff00
      || (value[0] === 0x2001 && value[1] === 0xdb8)
      || (value[0] === 0x100 && value[1] === 0)
      || (value[0] === 0x2001 && value[1] === 2)
      || (value[0] === 0x2001 && (value[1] & 0xfff0) === 0x10)
      || (value[0] === 0x2001 && (value[1] & 0xfff0) === 0x20)
      || (value[0] & 0xfff0) === 0x3ff0
      || value[0] === 0x5f00
      // The anycast and infrastructure blocks beside them:
      // PCP/TURN/DNS-SD anycast, AMT and AS112 (both spellings)
      // shared as public links no recipient could open.
      || (value[0] === 0x2001 && value[1] === 1
        && value.slice(2, 7).every((g) => g === 0) && value[7] >= 1 && value[7] <= 3)
      || (value[0] === 0x2001 && value[1] === 3)
      || (value[0] === 0x2001 && value[1] === 4 && value[2] === 0x112)
      || (value[0] === 0x2620 && value[1] === 0x4f && value[2] === 0x8000));
  }
  // Each label must be a label: "foo..com", "-foo.com" and
  // "foo_bar.com" are well-formed enough for the URL parser and
  // shared as links no recipient could open, as did a numeric
  // or one-letter ending no public suffix has.
  const labels = host.split('.');
  // A punycode ending is a real public suffix: demanding
  // letters only dropped the link from every grid shared
  // from a game hosted on such a domain.
  return labels.length > 1 && host.length <= 253
    && /^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(labels[labels.length - 1])
    && labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function shareText({ number, dateKey, answer, guesses, url } = {}) {
  // Only real guesses share: seven rows shared a 7/6 that no game
  // allows, junk rows crashed the grid, and a win buried mid-list
  // kept sharing rows played after the game had ended. The repair
  // pass already knows what a finished game looks like.
  // A real answer never repeats a note; five copies of rose is a
  // grid no puzzle could produce.
  const realAnswer = isRealAnswer(answer);
  // The answer belongs to the date too: five real notes that are
  // not that day's puzzle, guessed in one, shared a 1/6 win for a
  // game nobody played. A dated share only scores against the
  // puzzle that date actually had; an undated one keeps the grid
  // it was given, with no number or date to lie about.
  const datedAnswer = isDateKey(dateKey) && dateKey >= EPOCH_KEY
    && diffDays(londonDateKey(), dateKey) <= 7;
  const answerIsThatDays = !datedAnswer || (realAnswer
    && puzzleForDate(dateKey).answer.every((id, i) => id === answer[i]));
  const repaired = realAnswer && answerIsThatDays
    ? sanitiseGuesses(guesses, answer)
    : { guesses: [], finished: false, won: false };
  guesses = repaired.guesses;
  // The guesses are the result; a separate won flag that disagrees
  // with them must not share an X for a solved grid (or a score
  // for an unsolved one). An unfinished game has no result at
  // all: sharing X/6 for zero guesses invents a loss, so only
  // the header (and link) travel until the game is finished.
  const won = repaired.won;
  const score = won ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
  const grid = guesses
    .map((guess) => scoreGuess(answer, guess).map((s) => SHARE_TILES[s]).join(''))
    .join('\n');
  // The number belongs to the date, not to whoever assembled the
  // share: a caller passing No. 999 beside 1 Jan would share a
  // puzzle that never existed. Only a web link rides along — a
  // javascript: or data: string in the grid helps nobody.
  // Dates before No. 1 have no number to share: Christmas 2025
  // shared as "No. -6". A date years ahead is a clock set wrong,
  // not a puzzle: it shared as "No. 355382" with a 2999 dateline.
  // A week of skew is tolerated, as in recordResult; beyond that
  // the grid shares without a number or date it cannot prove.
  const dated = datedAnswer;
  const shownNumber = dated ? puzzleNumber(dateKey) : number;
  const header = dated
    ? `Five Notes No. ${shownNumber} — ${prettyDate(dateKey)}`
    : 'Five Notes';
  const lines = repaired.finished ? [header, score, grid] : [header];
  // A link with a newline in it is two lines: the second one could
  // fake a whole other result under the real grid. A link carrying
  // a username and password (a game hosted behind basic auth)
  // would share the credential with the grid, and bidi controls
  // can make the printed link read as a different address. The
  // other invisible marks ride along percent-encoded, so the
  // shared link is not the address it appears to be either.
  let shareUrl = null;
  // Percent-encoding is the same mark in a coat: %E2%80%8B in the
  // path decodes to a zero-width space, %00 to a NUL, and one in
  // the host is silently removed by the URL parser, changing the
  // host the link actually points at. The line and paragraph
  // separators and the C1 controls are the same trick again:
  // %E2%80%A8 and %C2%85 break lines in renderers that decode
  // them, under a grid that promised one link on one line.
  // Decode before judging, and a malformed escape is not a link
  // worth sharing either.
  let decodedUrl = null;
  if (typeof url === 'string') {
    try { decodedUrl = decodeURIComponent(url); } catch { decodedUrl = null; }
  }
  // Schemes are case-insensitive: "HTTPS://EXAMPLE.ORG/game"
  // shared the grid with no link at all.
  if (typeof url === 'string' && decodedUrl !== null && /^https?:\/\/\S+$/i.test(url)
    && !/[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0001}\u{e0020}-\u{e007f}\u{e0100}-\u{e01ef}]/u.test(decodedUrl)) {
    try {
      const parsed = new URL(url);
      // The query and fragment never ride along: a link opened
      // from a tokenised address (?token=…, #access_token=…)
      // would share the credential with the grid. The app strips
      // them already; the share text must not rely on its caller.
      parsed.search = '';
      parsed.hash = '';
      const plain = parsed.toString();
      // The path can carry the credential the query was stripped
      // of: a token segment, an access-token segment or a matrix
      // parameter (";token=…") rode along whole under the grid.
      // A segment that merely contains the word ("secretary"),
      // or names one with nothing after it, is a plain path.
      const credentialName = (name) => {
        // The plural is the same credential: tokens,
        // passwords, backup codes and vouchers rode along
        // whole beside the singular spellings below.
        const folded = name.toLowerCase().replace(/[^a-z0-9]/g, '')
          .replace(/s$/, '');
        // The same credential named a session, an auth or
        // bearer value, a one-time code, a JWT or a
        // subscription key rode along beside the token
        // spelling, as did a jsessionid matrix parameter.
        // A passcode, PIN, nonce, sid, xsrf, csrf, auth or
        // access code, secret key or reset value is the same
        // credential named the way other services name it, as
        // is a recovery or backup code, a TOTP, MFA or 2FA
        // value, an authenticator or magic-link segment, or a
        // password-reset segment.
        return ['token', 'accesstoken', 'authtoken', 'refreshtoken',
          'apikey', 'secret', 'password', 'credential', 'signature',
          'privatekey', 'session', 'sessionid', 'auth', 'bearer',
          'otp', 'jwt', 'subscriptionkey', 'passcode', 'pin',
          'nonce', 'sid', 'xsrf', 'csrf', 'authcode', 'accesscode',
          'secretkey', 'reset', 'pwd', 'securitycode',
          'verificationcode', 'logincode', 'recoverycode',
          'backupcode', 'totp', 'mfa', '2fa', 'authenticator',
          'magiclink', 'passwordreset',
          // Recovery or backup alone, a magic, sign-in, login
          // or reset link, a verification, email or SMS code,
          // an authenticator, TOTP or 2FA code spelled with
          // its code, an auth or master key, or a passphrase
          // is the same credential named the short way.
          'recovery', 'backup', 'magic', 'signin', 'loginlink',
          'resetlink', 'verification', 'emailcode', 'smscode',
          'authenticatorcode', 'totpcode', '2facode',
          'onetimecode', 'authkey', 'masterkey', 'recoverykey',
          'passphrase',
          // An otp, pin, reset, mfa, activation, door, gate,
          // alarm or entry code, a seed, recovery or backup
          // phrase or mnemonic, an activation, licence,
          // license, product, ssh or encryption key, or a
          // sign-in link is the same credential again.
          'otpcode', 'pincode', 'resetcode', 'mfacode',
          'activationcode', 'doorcode', 'gatecode', 'alarmcode',
          'entrycode', 'seedphrase', 'recoveryphrase',
          'backupphrase', 'mnemonic', 'activationkey',
          'licencekey', 'licensekey', 'productkey', 'sshkey',
          'encryptionkey', 'signinlink',
          // A security, backup, hardware or network key, a
          // passkey, a lock, safe, garage, keypad, combination
          // or wifi code, or a verification, one-time, entry,
          // door, alarm or gate pin is the same credential
          // again.
          'securitykey', 'passkey', 'lockcode', 'safecode',
          'garagecode', 'keypadcode', 'combinationcode',
          'wificode', 'backupkey', 'hardwarekey', 'networkkey',
          'verificationpin', 'onetimepin', 'entrypin', 'doorpin',
          'alarmpin', 'gatepin',
          // A spendable code is money in the same segment: an
          // invite, referral, gift, promo, discount, coupon
          // or reward code, a gift card or voucher, or the
          // collection, locker or pickup code that opens the
          // locker rode along whole beside the credentials
          // above, as did a signing key beside the encryption
          // key.
          'invitecode', 'referralcode', 'giftcode', 'promocode',
          'discountcode', 'couponcode', 'rewardcode', 'giftcard',
          'voucher', 'evoucher', 'collectioncode', 'lockercode',
          'pickupcode', 'signingkey',
          // A spendable code named without the word code —
          // an invite, referral, coupon or promo — is the
          // same money, as is the code that opens a lock
          // named an unlock, entry, door or key code, a
          // safe combination or a combination, the key
          // named an authenticator, PGP or GPG key, and a
          // booking, reservation or ticket code.
          'invite', 'referral', 'coupon', 'promo',
          'unlockcode', 'entrykey', 'doorkey', 'keycode',
          'safecombination', 'combination',
          'authenticatorkey', 'pgpkey', 'gpgkey',
          'bookingcode', 'reservationcode',
          'ticketcode',
          // The pin and key spellings of the same lock
          // value: an unlock, lock, safe, garage, keypad,
          // combination, wifi, master, security or card
          // pin, or a lock, safe, garage, keypad, wifi,
          // unlock or combination key, rode along beside
          // the code spellings above.
          'unlockpin', 'lockpin', 'safepin', 'garagepin',
          'keypadpin', 'combinationpin', 'wifipin',
          'masterpin', 'securitypin', 'cardpin',
          'lockkey', 'safekey', 'garagekey', 'keypadkey',
          'wifikey', 'unlockkey',
          'combinationkey',
          // The reference itself, not just its code: an
          // order, receipt, invoice, booking, reservation,
          // ticket, confirmation, transaction, tracking,
          // parcel, shipment, consignment, waybill or
          // reference segment with its value after it rode
          // along beside the booking code above, as did an
          // invitation, a gift certificate, store credit,
          // a credit note or a bare discount.
          'order', 'receipt', 'invoice', 'booking',
          'reservation', 'ticket', 'confirmation',
          'transaction', 'tracking', 'parcel', 'shipment',
          'consignment', 'waybill', 'reference',
          'invitation', 'giftcertificate', 'storecredit',
          'creditnote', 'discount'].includes(folded)
          || ['token', 'secret', 'apikey', 'password', 'accesskey',
            'sessionid', 'secretkey', 'sessionkey']
            .some((suffix) => folded.endsWith(suffix));
      };
      // An encoded slash is a slash wearing a coat:
      // "%2Ftoken%2F…" decoded to one segment no credential
      // name matched, so the decoded text is split again.
      const segments = parsed.pathname.split('/').filter(Boolean)
        .flatMap((segment) => {
          try { return decodeURIComponent(segment).split('/'); } catch { return [segment]; }
        })
        .filter(Boolean);
      const pathCredential = segments.some((segment, i) => {
        const [head, ...matrix] = segment.split(';');
        if (matrix.some((part) => part.includes('=')
          && credentialName(part.split('=')[0]))) return true;
        if (head.includes('=') && credentialName(head.split('=')[0])) return true;
        // A colon gluing the name to its value ("token:…") is
        // the equals sign again, and so is a hyphen before a
        // value carrying a digit ("token-abc123"); a plain
        // hyphenated word ("token-ring") still shares. An
        // underscore, dot or tilde glues it the same way
        // ("token_abc123") and shared whole beside them.
        const glued = /^([A-Za-z][A-Za-z0-9_-]*)([:\-._~])(.+)$/.exec(head);
        if (glued && credentialName(glued[1])
          && (glued[2] === ':' || /\d/.test(glued[3]))) return true;
        return credentialName(head) && i < segments.length - 1;
      });
      // Port zero is not a port a recipient can open, however
      // public the host: the URL parser keeps it and the grid
      // shared a link that goes nowhere.
      if (!parsed.username && !parsed.password && parsed.port !== '0'
        && !pathCredential
        && isPublicShareHost(parsed.hostname) && plain.length <= 500) shareUrl = plain;
    } catch { /* not a link after all */ }
  }
  if (shareUrl) lines.push(shareUrl);
  return lines.join('\n');
}

/* ---------- stats & streaks ---------- */

function emptyStats() {
  return {
    played: 0,
    wins: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastPlayedKey: null,
    lastWinKey: null,
    // Set only while the counts run past today's horizon (a
    // clock set backwards): the date they run through, kept
    // after the last-played day itself is dropped below.
    countsThroughKey: null,
    distribution: [0, 0, 0, 0, 0, 0], // wins in 1..6 guesses
  };
}

/*
 * Fold one finished game into the stats. Pure: returns a new object.
 * Playing the same date twice never double-counts.
 */
function recordResult(stats, dateKey, won, guessCount) {
  // Repair first: junk stats used to crash on the distribution
  // spread, and an impossible date or a win in zero guesses was
  // recorded as fact, leaving wins the distribution could not
  // account for. Neither is a finished game.
  stats = sanitiseStats(stats);
  // No puzzle existed before No. 1, and a truthy string is not a
  // win: both recorded results for games that never happened.
  if (!isDateKey(dateKey) || dateKey < EPOCH_KEY) return stats;
  // A result dated years ahead is hand-edited, not a clock a week
  // out: recording it set lastPlayedKey in 2999 and refused every
  // real game until the far-future repair noticed.
  if (diffDays(londonDateKey(), dateKey) > 7) return stats;
  if (typeof won !== 'boolean') return stats;
  guessCount = countOf(guessCount) || guessCount;
  if (won && !(Number.isInteger(guessCount) && guessCount >= 1 && guessCount <= MAX_GUESSES)) {
    return stats;
  }
  if (!won && guessCount !== undefined && guessCount !== MAX_GUESSES) {
    // A loss takes all six tries; a loss in three is an unfinished
    // game being counted as played.
    return stats;
  }
  if (stats.lastPlayedKey && diffDays(dateKey, stats.lastPlayedKey) > 7) {
    // A last-played day years ahead of the game being recorded is
    // hand-edited data, not a clock set backwards: left in place
    // it refused every real result from then on, forever. The
    // counts stand; the impossible dates and the streak built on
    // them do not. A week of skew is still tolerated below.
    stats = { ...stats, currentStreak: 0, lastPlayedKey: null, lastWinKey: null };
  }
  // Same date twice never double-counts, and a clock set backwards
  // must not replay an earlier date over a later streak.
  if (stats.lastPlayedKey && dateKey <= stats.lastPlayedKey) return stats;
  // Before today's game is counted, at most one game per earlier
  // puzzle can stand: dateless counts at the horizon cap (today's
  // number plus skew) recorded today printed 373 played on day
  // 365. Trim to what the calendar allows, then count the game.
  const earlier = puzzleNumber(dateKey) - 1;
  if (stats.played > earlier) {
    // An unknown breakdown (null, from an older save) stays
    // unknown: spreading it crashed, and inventing buckets for
    // it would cap the wins to the invention on the next load.
    stats = {
      ...stats,
      distribution: Array.isArray(stats.distribution) ? [...stats.distribution] : null,
      played: earlier,
    };
    stats.wins = Math.min(stats.wins, stats.played);
    stats.currentStreak = Math.min(stats.currentStreak, stats.wins);
    stats.maxStreak = Math.min(stats.maxStreak, stats.wins);
    let excess = Array.isArray(stats.distribution)
      ? stats.distribution.reduce((sum, n) => sum + n, 0) - stats.wins
      : 0;
    for (let i = MAX_GUESSES - 1; excess > 0 && i >= 0; i -= 1) {
      const trim = Math.min(excess, stats.distribution[i]);
      stats.distribution[i] -= trim;
      excess -= trim;
    }
    if (stats.wins === 0) {
      stats.lastWinKey = null;
      stats.currentStreak = 0;
      // No wins left means the breakdown is known again: empty.
      stats.distribution = [0, 0, 0, 0, 0, 0];
    }
  }
  const next = {
    ...stats,
    distribution: Array.isArray(stats.distribution) ? [...stats.distribution] : null,
    played: stats.played + 1,
    lastPlayedKey: dateKey,
    // A game recorded against today's calendar settles the
    // counts inside it (the trim above): the marker that kept
    // them past the horizon has nothing left to protect.
    countsThroughKey: null,
  };
  if (won) {
    const continued = stats.lastWinKey !== null && diffDays(stats.lastWinKey, dateKey) === 1;
    next.wins = stats.wins + 1;
    next.currentStreak = continued ? stats.currentStreak + 1 : 1;
    next.maxStreak = Math.max(stats.maxStreak, next.currentStreak);
    next.lastWinKey = dateKey;
    if (Array.isArray(next.distribution)) next.distribution[guessCount - 1] += 1;
  } else {
    next.currentStreak = 0;
  }
  return next;
}

/* ---------- saved-state repair ---------- */

/*
 * Anything in localStorage can be stale, hand-edited or written by an
 * older version, so it is repaired here rather than trusted: unknown
 * notes would crash the board, a lying finished flag would share a
 * result that never happened, and a mangled distribution would render
 * NaN-width bars. The guesses themselves are the source of truth.
 */
function isDateKey(key) {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key)
    && toKey(parseKey(key)) === key;
}

function sanitiseGuesses(value, answer) {
  const guesses = [];
  // Five copies of rose "solved" an answer of five roses: a game
  // no puzzle could produce must not repair into a finished win.
  if (!Array.isArray(value) || !isRealAnswer(answer)) {
    return { guesses, finished: false, won: false };
  }
  for (const rawGuess of value) {
    if (guesses.length >= MAX_GUESSES) break;
    if (!Array.isArray(rawGuess) || rawGuess.length !== ANSWER_LENGTH) continue;
    // A note id spelled with capitals or padding is that note:
    // a hand-written save read as unknown notes and the
    // finished game repaired to no guesses, reopening the day.
    // Invisible marks inside the id are the same respelling:
    // a zero-width space in "bergamot" reopened it again, and
    // so did an accent typed over a letter ("bérgámot").
    const guess = rawGuess.map((id) => {
      if (typeof id !== 'string') return id;
      const spelled = id.normalize('NFKD').replace(/\p{M}/gu, '')
        .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0001}\u{e0020}-\u{e007f}\u{e0100}-\u{e01ef}]/gu, '')
        .trim().toLowerCase()
        // The natural two-word spelling ("sandal wood") and list
        // punctuation ("bergamot.", "(vanilla)") are that note
        // too: both read as unknown and reopened a finished day.
        // Punctuation joining the words ("sandal/wood",
        // "sandal.wood") is the same spelling again, and so is
        // punctuation around the whole name in any shape —
        // "bergamot!", a curly-quoted or bracketed name, an
        // emoji beside it. Letters and digits are the name;
        // everything else is how it was written down.
        .replace(/[^a-z0-9]+/g, '');
      // The tiles print a three-letter code beside every name,
      // so a hand-written save can carry BER for bergamot: the
      // code is that note, not an unknown one.
      const byCode = NOTES.find((note) => note.code.toLowerCase() === spelled);
      return byCode ? byCode.id : spelled;
    });
    if (!guess.every((id) => Object.hasOwn(NOTE_BY_ID, id))) continue;
    // The game itself refuses a repeated guess, so a save carrying
    // the same row six times is edited data, not a finished loss:
    // counting it locked the day and recorded a loss nobody played.
    if (isDuplicateGuess(guesses, guess)) continue;
    guesses.push([...guess]);
    if (isWin(scoreGuess(answer, guess))) break;
  }
  const won = guesses.length > 0 && isWin(scoreGuess(answer, guesses[guesses.length - 1]));
  return { guesses, finished: won || guesses.length >= MAX_GUESSES, won };
}

/* A count written as plain integer text ("5") is the same
 * count in quotes: a hand-written or other-tool save read
 * every count as zero, and the startup save overwrote the
 * real record with the wiped one. Words and fractions are
 * not counts. */
/* Digits are digits in every script: fullwidth folds under
 * NFKC, but Arabic-Indic ("٥") and Devanagari ("५") do not.
 * Each decimal-digit block starts at its zero; map by offset
 * from the nearest zero at or below the code point. */
const DIGIT_ZEROS = [0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66,
  0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0,
  0xf20, 0x1040, 0x1090, 0x17e0, 0x1810, 0x1946, 0x19d0, 0x1a80,
  0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620, 0xa8d0, 0xa900,
  0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10, 0x104a0, 0x10d30, 0x11066,
  0x110f0, 0x11136, 0x111d0, 0x112f0, 0x11450, 0x114d0, 0x11650,
  0x116c0, 0x11730, 0x118e0, 0x11950, 0x11c50, 0x11d50, 0x11da0,
  0x11f50, 0x16a60, 0x16ac0, 0x16b50, 0x1d7ce, 0x1d7d8, 0x1d7e2,
  0x1d7ec, 0x1d7f6, 0x1e140, 0x1e2f0];
function foldDigits(text) {
  return text.replace(/\p{Nd}/gu, (ch) => {
    const cp = ch.codePointAt(0);
    let zero = 0x30;
    for (const candidate of DIGIT_ZEROS) if (candidate <= cp) zero = candidate;
    const value = cp - zero;
    return value >= 0 && value <= 9 ? String(value) : ch;
  });
}

function countOf(n) {
  if (Number.isInteger(n) && n > 0) return n;
  // Compatibility digits are digits: a count written in
  // fullwidth ("５") read as zero and the startup save wiped
  // the record it could not read. Other scripts' digits and
  // an invisible mark inside the count wiped it the same way.
  if (typeof n === 'string') {
    const folded = foldDigits(n.normalize('NFKC')
      .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0001}\u{e0020}-\u{e007f}\u{e0100}-\u{e01ef}]/gu, '')
      .trim());
    // "+5" is the same count with its sign spelled out; a
    // fraction, decimal tail and all, is still not a count.
    if (/^\+?[0-9]+$/.test(folded)) return Number(folded);
  }
  return 0;
}

// A date without its zeros ("2026-6-1") is that date: dropped
// as no date, the last-played day vanished and the same day
// could be recorded twice. A date that never existed stays
// no date either way.
function dateKeyOf(key) {
  if (isDateKey(key)) return key;
  if (typeof key !== 'string') return null;
  // Year-first spellings cannot be misread, whichever
  // separator or stamp another tool wrote them with:
  // "2026/6/1", "2026.06.01", "20260601" and the date inside
  // "2026-06-01T00:00:00Z" are that date. Day-first spellings
  // can be misread, so they stay no date, as does a stamp
  // whose time never existed. Digits in another script, an
  // invisible mark, a typographic dash and a lowercase t/z
  // stamp are the same date again and dropped as no date.
  const text = foldDigits(key.normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u180e\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\ufff9-\ufffb\u{e0001}\u{e0020}-\u{e007f}\u{e0100}-\u{e01ef}]/gu, '')
    .trim());
  const match = /^(\d{4})[-\/.\u2013\u2014](\d{1,2})[-\/.\u2013\u2014](\d{1,2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:[Zz]|([+-])(\d{2})(?::?(\d{2}))?)?)?$/.exec(text)
    || /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (!match) return null;
  if (match[4] !== undefined
    && (Number(match[4]) > 23 || Number(match[5]) > 59
      || (match[6] !== undefined && Number(match[6]) > 59))) return null;
  // The offset may be hours alone ("+01"), the ISO spelling
  // beside "+01:00" and "+0100": it dropped as no date and
  // the last-played day vanished with it.
  // The offset is judged like the time: "+99:99" is a stamp
  // that never existed, and it stood as the last-played day.
  // Real offsets run from -12:00 to +14:00, sign included:
  // judging the hours alone let -13:00 and -14:00 through.
  if (match[7] !== undefined) {
    const limit = match[7] === '-' ? 12 : 14;
    if (Number(match[8]) > limit || Number(match[9] || 0) > 59
      || (Number(match[8]) === limit && Number(match[9] || 0) !== 0)) return null;
  }
  const padded = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  return isDateKey(padded) ? padded : null;
}

function sanitiseStats(value) {
  const stats = emptyStats();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return stats;
  const count = countOf;
  stats.played = count(value.played);
  stats.wins = Math.min(count(value.wins), stats.played);
  stats.currentStreak = Math.min(count(value.currentStreak), stats.wins);
  // A best streak cannot exceed the wins it was built from: a
  // hand-edited 999 beside one win rendered as a real record.
  stats.maxStreak = Math.min(
    Math.max(count(value.maxStreak), stats.currentStreak),
    stats.wins,
  );
  stats.lastPlayedKey = dateKeyOf(value.lastPlayedKey);
  stats.lastWinKey = dateKeyOf(value.lastWinKey);
  stats.countsThroughKey = dateKeyOf(value.countsThroughKey);
  if (stats.countsThroughKey && stats.countsThroughKey < EPOCH_KEY) {
    stats.countsThroughKey = null;
  }
  if (stats.lastWinKey && stats.lastPlayedKey && stats.lastWinKey > stats.lastPlayedKey) {
    stats.lastWinKey = null;
  }
  // No puzzle existed before No. 1, so a last game dated before it
  // is hand-edited: the counts stand, the impossible dates and
  // the streak built on them do not (the far-future repair in
  // recordResult takes the same line).
  if (stats.lastPlayedKey && stats.lastPlayedKey < EPOCH_KEY) stats.lastPlayedKey = null;
  if (stats.lastWinKey && stats.lastWinKey < EPOCH_KEY) stats.lastWinKey = null;
  // The dates and the streak must tell the same story: a last win
  // with no wins behind it, a current streak with no last win, and
  // a streak still standing after a later played day (that day was
  // a loss, or it would be the last win) are all hand-edited
  // contradictions the stats dialog would print as records.
  if (stats.wins === 0) stats.lastWinKey = null;
  // No games played means no last game: a stray lastPlayedKey
  // beside played 0 made recordResult refuse that date for good,
  // so a wiped-but-dated save could never count today's game.
  if (stats.played === 0) stats.lastPlayedKey = null;
  // A last win is also a last played day at the earliest; leaving
  // lastPlayedKey empty beside it let the same win be recorded
  // again as a second game.
  if (stats.lastWinKey && !stats.lastPlayedKey) stats.lastPlayedKey = stats.lastWinKey;
  if (!stats.lastWinKey) stats.currentStreak = 0;
  if (stats.lastWinKey && stats.lastPlayedKey && stats.lastPlayedKey > stats.lastWinKey) {
    stats.currentStreak = 0;
  }
  // One puzzle a day bounds every count: five wins and a 5-day
  // streak by 3 Jan (puzzle No. 3) printed records no calendar
  // allows, and a played count past the last played day's number
  // is the same invention.
  if (stats.lastPlayedKey) {
    stats.played = Math.min(stats.played, puzzleNumber(stats.lastPlayedKey));
    stats.wins = Math.min(stats.wins, stats.played);
  }
  if (stats.lastWinKey) {
    const possible = puzzleNumber(stats.lastWinKey);
    stats.currentStreak = Math.min(stats.currentStreak, possible);
    stats.maxStreak = Math.min(stats.maxStreak, possible);
  }
  // The calendar bounds the counts even when the dates were wiped:
  // 99,999 played and won with no last-played day printed as a
  // record, and a last game dated next June kept its streak and
  // blocked real results until the far-future repair noticed.
  // A week of clock skew is tolerated, as in recordResult.
  // But the recorded dates bound the counts too, and they outrank
  // a clock set backwards: with today reading 2025, a real year of
  // stats (last played 31 Dec 2026) capped to the wrong horizon
  // and the startup save then overwrote the real record with the
  // capped one, permanently. Dated counts are already capped by
  // their own last-played day above; only dateless counts answer
  // to today's horizon alone. Nulling the future dates below
  // then made the counts dateless, so the save written back was
  // capped to the wrong horizon on the very next load and the
  // year was wiped anyway: countsThroughKey remembers the date
  // the counts run through, without letting it stand as a last
  // played or won day, until the calendar catches up.
  const todayHorizon = puzzleNumber(londonDateKey()) + 7;
  const datedThrough = [stats.lastPlayedKey, stats.lastWinKey, stats.countsThroughKey]
    .filter(Boolean).sort().pop() || null;
  const horizon = Math.max(
    todayHorizon,
    datedThrough ? puzzleNumber(datedThrough) : 0,
  );
  if (stats.lastPlayedKey && puzzleNumber(stats.lastPlayedKey) > todayHorizon) {
    stats.lastPlayedKey = null;
  }
  if (stats.lastWinKey && puzzleNumber(stats.lastWinKey) > todayHorizon) {
    stats.lastWinKey = null;
    stats.currentStreak = 0;
  }
  // Nulling a far-future last-played day above left a last win
  // with no last played day: the fill-in earlier in this repair
  // then ran on the next load instead, and capped the counts to
  // the last-win day a day later. Settle it in the same pass.
  if (stats.lastWinKey && !stats.lastPlayedKey) {
    stats.lastPlayedKey = stats.lastWinKey;
    stats.played = Math.min(stats.played, puzzleNumber(stats.lastPlayedKey));
    stats.wins = Math.min(stats.wins, stats.played);
  }
  stats.played = Math.min(stats.played, horizon);
  stats.wins = Math.min(stats.wins, stats.played);
  stats.currentStreak = Math.min(stats.currentStreak, stats.wins);
  stats.maxStreak = Math.min(stats.maxStreak, stats.wins);
  // The marker stands only while the counts need it: once they
  // fit inside today's horizon it is dropped, so an ordinary
  // save never carries one.
  stats.countsThroughKey = stats.played > 0 && stats.played > todayHorizon
    ? datedThrough : null;
  // A distribution that is present but not a list ("junk", an
  // object) is corrupt, not absent: it left ten wins standing
  // over all-zero bars, a 100% win rate the guess distribution
  // could not account for. Only a truly absent one (an older
  // save) leaves the wins standing, below. Null is absent
  // written back: the repair below stores it for "breakdown
  // unknown", because storing all-zero buckets instead capped
  // those same wins to none on the next load.
  if (Array.isArray(value.distribution)
    || ('distribution' in value && value.distribution !== null)) {
    const recorded = Array.isArray(value.distribution) ? value.distribution : [];
    stats.distribution = Array.from({ length: MAX_GUESSES }, (_, i) => count(recorded[i]));
    let excess = stats.distribution.reduce((sum, n) => sum + n, 0) - stats.wins;
    for (let i = MAX_GUESSES - 1; excess > 0 && i >= 0; i -= 1) {
      const trim = Math.min(excess, stats.distribution[i]);
      stats.distribution[i] -= trim;
      excess -= trim;
    }
    // The other direction contradicts too: five wins over an
    // all-zero distribution printed a win rate the guess bars
    // could not account for. A distribution that was recorded
    // caps the wins it can prove; an absent one (an older save)
    // leaves the wins standing.
    const proven = stats.distribution.reduce((sum, n) => sum + n, 0);
    if (proven < stats.wins) {
      stats.wins = proven;
      stats.currentStreak = Math.min(stats.currentStreak, stats.wins);
      stats.maxStreak = Math.min(stats.maxStreak, stats.wins);
      if (stats.wins === 0) {
        stats.lastWinKey = null;
        stats.currentStreak = 0;
      }
    }
  } else if (stats.wins > 0) {
    // Unknown breakdown, written as null so the next load reads
    // the same fact instead of all-zero buckets proving no wins.
    stats.distribution = null;
  }
  // A win as the most recent game is a streak of at least one,
  // and a best streak beside a win is at least one too: a zero
  // in either hid a streak just earned, and the next win then
  // continued from nothing. A later played day was a loss, and
  // its reset stands. Settled last, after the distribution has
  // capped the wins it can prove.
  if (stats.wins > 0 && stats.lastWinKey
    && stats.lastWinKey === stats.lastPlayedKey) {
    stats.currentStreak = Math.min(
      Math.max(stats.currentStreak, 1), stats.wins);
  }
  if (stats.wins > 0) {
    stats.maxStreak = Math.min(
      Math.max(stats.maxStreak, stats.currentStreak, 1), stats.wins);
  }
  return stats;
}

/* The printed win rate: rounding must not invent the record.
 * 199 wins from 200 is not 100%, and one win from 201 is not
 * 0% — only a clean sweep prints 100 and only no wins prints 0. */
function winPercent(stats) {
  const played = stats ? countOf(stats.played) : 0;
  const wins = stats ? countOf(stats.wins) : 0;
  if (played <= 0 || wins <= 0) return 0;
  if (wins >= played) return 100;
  return Math.min(99, Math.max(1, Math.round((wins / played) * 100)));
}

/* A streak only counts as live if the last win was today or yesterday. */
function liveStreak(stats, todayKey) {
  if (!isDateKey(todayKey)) return 0;
  // The streak printed is the repaired one: a hand-edited
  // currentStreak of "99", -5 or 50 beside one win rendered as a
  // record in the header and the stats dialog alike.
  stats = sanitiseStats(stats);
  if (!isDateKey(stats.lastWinKey)) return 0;
  const gap = diffDays(stats.lastWinKey, todayKey);
  // A negative gap is a clock set backwards, not a missed day —
  // up to a week of skew. A last win years in the future is
  // hand-edited data, and it kept a streak on screen forever.
  return gap >= -7 && gap <= 1 ? stats.currentStreak : 0;
}

/*
 * Within one day a real save only ever grows: guesses append, a
 * finished game stays finished, stats counts never fall. A save
 * that goes backwards is a stale tab writing over a newer game —
 * adopting it un-finished today's result and handed its stats
 * back. Divergent rows (two tabs guessing different first rows)
 * are the same stale write wearing the same length.
 */
function stateRegresses(current, next, todayKey) {
  if (!current || !next || !Array.isArray(current.guesses) || !Array.isArray(next.guesses)) {
    return false;
  }
  if (next.guesses.length < current.guesses.length) return true;
  if (current.finished && !next.finished) return true;
  // A finished game cannot change its result either: the same
  // rows arriving with won flipped (and stats to match) rewrote
  // a loss into a win this tab never played.
  if (current.finished && next.finished
    && Boolean(current.won) !== Boolean(next.won)) return true;
  const sameRow = (a, b) => Array.isArray(a) && Array.isArray(b)
    && a.length === b.length && a.every((id, i) => id === b[i]);
  if (!current.guesses.every((row, i) => sameRow(row, next.guesses[i]))) return true;
  const count = (state, key) => (state.stats && Number.isInteger(state.stats[key])
    ? state.stats[key] : 0);
  if (count(next, 'played') < count(current, 'played')
    || count(next, 'wins') < count(current, 'wins')
    || count(next, 'maxStreak') < count(current, 'maxStreak')) return true;
  // A streak reset is progress when a loss was just recorded
  // (played grew); at the same played count a shorter streak is
  // a stale tab handing the record back.
  if (count(next, 'played') === count(current, 'played')
    && count(next, 'currentStreak') < count(current, 'currentStreak')) return true;
  // The same count cannot gain either: only a recorded game moves
  // wins or a streak, and recording one grows played. The same
  // rows arriving with a longer streak (or an extra win) at the
  // same played count printed a record nobody earned.
  if (count(next, 'played') === count(current, 'played')
    && (count(next, 'wins') !== count(current, 'wins')
      || count(next, 'currentStreak') !== count(current, 'currentStreak')
      || count(next, 'maxStreak') !== count(current, 'maxStreak'))) return true;
  // Win buckets only ever fill: a bucket that emptied, or a last
  // played/won day that moved backwards, is the same stale write
  // wearing the same totals. An unknown breakdown (null, from an
  // older save) is not all zeros: reading it as zero made every
  // honest save that knew its buckets look like buckets filling
  // from nothing, and this tab refused the other tab's game.
  // Learning the breakdown is progress; losing a known one is
  // the stale write again.
  const knownCurrent = Boolean(current.stats && Array.isArray(current.stats.distribution));
  const knownNext = Boolean(next.stats && Array.isArray(next.stats.distribution));
  if (knownCurrent && !knownNext) return true;
  const bucketsKnown = knownCurrent && knownNext;
  const bucket = (state, i) => (state.stats && Array.isArray(state.stats.distribution)
    && Number.isInteger(state.stats.distribution[i]) ? state.stats.distribution[i] : 0);
  if (bucketsKnown) {
    for (let i = 0; i < MAX_GUESSES; i += 1) {
      if (bucket(next, i) < bucket(current, i)) return true;
      if (count(next, 'played') === count(current, 'played')
        && bucket(next, i) !== bucket(current, i)) return true;
    }
  }
  // One day holds one game: played growing by more than one, or
  // wins and streaks growing by more than played did, is a save
  // no tab playing today could have written — the same rows
  // arrived with five extra wins printed as a record.
  const playedGrowth = count(next, 'played') - count(current, 'played');
  if (playedGrowth > 1
    || count(next, 'wins') - count(current, 'wins') > playedGrowth
    || count(next, 'currentStreak') - count(current, 'currentStreak') > playedGrowth
    || count(next, 'maxStreak') - count(current, 'maxStreak') > playedGrowth) return true;
  let bucketGrowth = 0;
  if (bucketsKnown) {
    for (let i = 0; i < MAX_GUESSES; i += 1) bucketGrowth += bucket(next, i) - bucket(current, i);
  }
  if (bucketGrowth > count(next, 'wins') - count(current, 'wins')) return true;
  const day = (state, key) => (state.stats && isDateKey(state.stats[key])
    ? state.stats[key] : null);
  for (const key of ['lastPlayedKey', 'lastWinKey']) {
    if (day(current, key) && (!day(next, key) || day(next, key) < day(current, key))) {
      return true;
    }
  }
  // The counts-through marker only moves when a game is recorded
  // (played grows): the same counts arriving without it would be
  // capped to today's horizon on the next load.
  if (count(next, 'played') === count(current, 'played')
    && day(current, 'countsThroughKey')
    && day(next, 'countsThroughKey') !== day(current, 'countsThroughKey')) return true;
  // Played grows only when a game finishes: the same unfinished
  // rows arriving with played, wins and a streak all one higher
  // printed a win nobody played, and a finished game counted a
  // second time for the same last-played day doubled the record.
  // The one honest recount — a finished game whose result never
  // reached the stats — moves the last-played day as it counts.
  if (playedGrowth > 0 && !next.finished) return true;
  if (playedGrowth > 0 && current.finished
    && day(current, 'lastPlayedKey')
    && day(current, 'lastPlayedKey') === day(next, 'lastPlayedKey')) return true;
  // The result and the record must agree: a loss arriving with a
  // win, a longer streak or a filled bucket recorded a win inside
  // a defeat, and a win in two filed under six rewrote the
  // distribution the stats dialog prints.
  if (!next.won && (count(next, 'wins') > count(current, 'wins')
    || count(next, 'currentStreak') > count(current, 'currentStreak')
    || count(next, 'maxStreak') > count(current, 'maxStreak')
    || bucketGrowth > 0)) return true;
  if (next.won && bucketGrowth > 0) {
    for (let i = 0; i < MAX_GUESSES; i += 1) {
      if (i !== next.guesses.length - 1 && bucket(next, i) !== bucket(current, i)) {
        return true;
      }
    }
  }
  // The dates move only when a game is recorded: the same rows
  // arriving with the last win moved a month ahead at the same
  // played count kept a streak alive on a win nobody played,
  // and a loss (played up, wins flat) cannot move the last win
  // either.
  if (count(next, 'played') === count(current, 'played')
    && (day(next, 'lastPlayedKey') !== day(current, 'lastPlayedKey')
      || day(next, 'lastWinKey') !== day(current, 'lastWinKey'))) return true;
  if (count(next, 'wins') === count(current, 'wins')
    && day(next, 'lastWinKey') !== day(current, 'lastWinKey')) return true;
  // One recorded game accounts for itself exactly: a win
  // continuing yesterday's streak arrived claiming streak 1, 3
  // or 5 beside the 6 it earned, a win after a gap claimed the
  // streak the gap had broken, a win grew played without
  // growing wins or filling its bucket, a best streak grew past
  // the streak that set it, and a loss only partly reset the
  // streak. Each printed a record no tab playing today wrote.
  // Dateless legacy stats keep the looser checks above: with no
  // last win on record there is no streak to continue.
  if (playedGrowth === 1 && next.won) {
    if (count(next, 'wins') - count(current, 'wins') !== 1) return true;
    if (bucketsKnown && bucketGrowth !== 1) return true;
    if (day(current, 'lastWinKey')) {
      const continued = day(next, 'lastWinKey')
        && diffDays(day(current, 'lastWinKey'), day(next, 'lastWinKey')) === 1;
      const expectedStreak = continued ? count(current, 'currentStreak') + 1 : 1;
      if (count(next, 'currentStreak') !== expectedStreak
        || count(next, 'maxStreak') !== Math.max(count(current, 'maxStreak'), expectedStreak)
        || !day(next, 'lastWinKey')
        || day(next, 'lastWinKey') !== day(next, 'lastPlayedKey')) return true;
    }
  }
  if (playedGrowth === 1 && !next.won && count(next, 'currentStreak') !== 0) {
    return true;
  }
  // Both tabs share one clock and one puzzle day, so a result
  // recorded in the other tab is dated today: a last-played day
  // jumping six days ahead was adopted, kept a streak alive on
  // a future win, and then refused every real result until
  // that day arrived. A future date already standing in this
  // tab (the clock moved backwards after it was recorded) is
  // not the other tab's doing and stands.
  if (isDateKey(todayKey)) {
    for (const key of ['lastPlayedKey', 'lastWinKey']) {
      if (day(next, key) && day(next, key) > todayKey
        && day(next, key) !== day(current, key)) return true;
    }
    if (playedGrowth === 1 && day(next, 'lastPlayedKey') !== todayKey) return true;
  }
  return false;
}

const api = {
  NOTES,
  NOTE_BY_ID,
  ANSWER_LENGTH,
  MAX_GUESSES,
  EPOCH_KEY,
  londonDateKey,
  addDays,
  diffDays,
  puzzleNumber,
  prettyDate,
  msUntilNextLondonMidnight,
  hashString,
  puzzleForDate,
  clueFor,
  scoreGuess,
  isWin,
  noteStates,
  isDuplicateGuess,
  shareText,
  emptyStats,
  recordResult,
  liveStreak,
  winPercent,
  isDateKey,
  dateKeyOf,
  sanitiseGuesses,
  sanitiseStats,
  stateRegresses,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.FiveNotesLogic = api;
}
