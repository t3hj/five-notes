'use strict';

(function () {
  const L = window.FiveNotesLogic;
  const STORAGE_KEY = 'five-notes:v1';
  const KEYS = ['Q', 'W', 'E', 'R', 'T', 'Y', 'A', 'S', 'D', 'F', 'G', 'H'];
  const WIN_LINES = [
    'First sniff. Remarkable.',
    'Beautifully judged.',
    'A confident nose.',
    'Nicely worked out.',
    'Got there in the end.',
    'On the very last try.',
  ];

  const $ = (id) => document.getElementById(id);
  const els = {
    dateline: $('dateline'),
    clue: $('clueText'),
    streak: $('streakBadge'),
    board: $('board'),
    palette: $('palette'),
    message: $('message'),
    storageNote: $('storageNote'),
    clear: $('clearBtn'),
    del: $('deleteBtn'),
    guess: $('guessBtn'),
    result: $('result'),
    resultTitle: $('resultTitle'),
    resultLine: $('resultLine'),
    answerChips: $('answerChips'),
    share: $('shareBtn'),
    shareFallback: $('shareFallback'),
    countdown: $('countdown'),
    howDialog: $('howDialog'),
    statsDialog: $('statsDialog'),
    statGrid: $('statGrid'),
    distribution: $('distribution'),
    distributionTitle: $('distributionTitle'),
    statsEmpty: $('statsEmpty'),
  };

  /* ---------- state ---------- */

  function loadState(todayKey) {
    let saved = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
    } catch (err) {
      saved = null;
    }
    const usable = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
    const stats = L.sanitiseStats(usable && usable.stats);
    if (usable && L.dateKeyOf(usable.dateKey) === todayKey) {
      // Finished and won are worked out from the guesses, never taken
      // from storage: a stale or edited flag must not share a result
      // that never happened or lock a game that is still playable.
      const repaired = L.sanitiseGuesses(usable.guesses, L.puzzleForDate(todayKey).answer);
      // A finished game whose result never reached the stats (an
      // older save, wiped stats) still counts once: recordResult
      // refuses a date it has already counted, so reloading is safe.
      const counted = repaired.finished
        ? L.recordResult(stats, todayKey, repaired.won, repaired.guesses.length)
        : stats;
      return { dateKey: todayKey, ...repaired, stats: counted, firstVisit: false };
    }
    return {
      dateKey: todayKey,
      guesses: [],
      finished: false,
      won: false,
      stats,
      // A save with no real date in it is not a returning player:
      // junk in storage suppressed the how-to-play dialog for
      // someone who had never seen the game. A date before No. 1
      // or years ahead is the same junk wearing a real date.
      firstVisit: !usable || !L.dateKeyOf(usable.dateKey)
        || L.dateKeyOf(usable.dateKey) < L.EPOCH_KEY
        || L.diffDays(todayKey, L.dateKeyOf(usable.dateKey)) > 7,
    };
  }

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        dateKey: state.dateKey,
        guesses: state.guesses,
        finished: state.finished,
        won: state.won,
        stats: state.stats,
      }));
      els.storageNote.hidden = true;
      return true;
    } catch (err) {
      // Storage unavailable (private mode, full): the game still
      // plays, but guesses and stats die with the tab. Playing on
      // in silence let a streak vanish on reload with no warning
      // it was never being kept.
      els.storageNote.hidden = false;
      return false;
    }
  }

  let puzzle = L.puzzleForDate(L.londonDateKey());
  let state = loadState(puzzle.dateKey);
  let current = [];
  let animateRow = -1;

  /* ---------- rendering ---------- */

  function tileHTML(noteId, stateName, index, animate = false) {
    const note = L.NOTE_BY_ID[noteId];
    // Absent carries the legend's dot: colour and dimming alone
    // left it the one state with no non-colour signal.
    const mark = stateName === 'exact' ? '✓' : stateName === 'present' ? '◐' : stateName === 'absent' ? '·' : '';
    const revealed = animate ? ' tile--revealed' : '';
    return `<div class="tile tile--${stateName}${revealed}" style="--i:${index}" role="gridcell"
      aria-label="${note.name}${stateName === 'filled' ? '' : `, ${stateName === 'exact' ? 'right place' : stateName === 'present' ? 'in the profile, different place' : 'not in the profile'}`}">
      ${mark ? `<span class="tile-mark" aria-hidden="true">${mark}</span>` : ''}
      <span class="tile-dot" style="background:${note.hue}" aria-hidden="true"></span>
      <span class="tile-code" aria-hidden="true">${note.code}</span>
      <span class="tile-name" aria-hidden="true">${note.name}</span>
    </div>`;
  }

  function renderBoard() {
    const rows = [];
    for (let r = 0; r < L.MAX_GUESSES; r += 1) {
      const tiles = [];
      if (r < state.guesses.length) {
        const scored = L.scoreGuess(puzzle.answer, state.guesses[r]);
        state.guesses[r].forEach((id, i) => tiles.push(tileHTML(id, scored[i], i, r === animateRow)));
      } else if (r === state.guesses.length && !state.finished) {
        for (let i = 0; i < L.ANSWER_LENGTH; i += 1) {
          if (current[i]) {
            tiles.push(tileHTML(current[i], 'filled', i).replace('tile--filled', 'tile--filled tile--current'));
          } else {
            tiles.push(`<div class="tile tile--empty tile--current" role="gridcell" aria-label="Empty"></div>`);
          }
        }
      } else {
        for (let i = 0; i < L.ANSWER_LENGTH; i += 1) {
          tiles.push(`<div class="tile tile--empty" role="gridcell" aria-label="Empty"></div>`);
        }
      }
      rows.push(`<div class="board-row" role="row" data-row="${r}">${tiles.join('')}</div>`);
    }
    els.board.innerHTML = rows.join('');
    animateRow = -1;
  }

  function renderPalette() {
    // Rebuilding the palette drops keyboard focus to the page
    // body after every guess; put it back on the same note.
    const focusedNote = document.activeElement
      && els.palette.contains(document.activeElement)
      ? document.activeElement.dataset.note
      : null;
    const states = L.noteStates(puzzle.answer, state.guesses);
    els.palette.innerHTML = L.NOTES.map((note, i) => {
      const s = states[note.id];
      const stateLabel = s === 'exact' ? ', right place in a previous guess'
        : s === 'present' ? ', in the profile, different place'
        : s === 'absent' ? ', not in the profile' : '';
      // A note already in the row being built was marked nowhere:
      // the palette read the same before and after picking it, so
      // a keyboard or screen-reader player could not tell what
      // they had already chosen.
      const picked = current.includes(note.id);
      return `<button type="button" class="note-btn${s ? ` note-btn--${s}` : ''}${picked ? ' note-btn--picked' : ''}"
        data-note="${note.id}" ${state.finished ? 'disabled' : ''}
        aria-label="Add ${note.name}${stateLabel}${picked ? ', already in this guess' : ''}. Key ${KEYS[i]}">
        <span class="note-btn-key" aria-hidden="true">${KEYS[i]}</span>
        ${s ? `<span class="note-btn-mark" aria-hidden="true">${s === 'exact' ? '✓' : s === 'present' ? '◐' : s === 'absent' ? '·' : ''}</span>` : ''}
        <span class="note-btn-name">${note.name}</span>
        <span class="note-btn-meta"><span class="note-btn-dot" style="background:${note.hue}"></span>${note.family}</span>
      </button>`;
    }).join('');
    els.palette.querySelectorAll('.note-btn').forEach((btn) => {
      btn.addEventListener('click', () => addNote(btn.dataset.note));
    });
    if (focusedNote && !state.finished) {
      const again = els.palette.querySelector(`[data-note="${focusedNote}"]`);
      if (again) again.focus({ preventScroll: true });
    }
  }

  function renderHeader() {
    const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short' })
      .format(new Date(`${puzzle.dateKey}T00:00:00Z`));
    els.dateline.textContent = `No. ${puzzle.number} · ${weekday} ${L.prettyDate(puzzle.dateKey)} · London`;
    els.clue.textContent = puzzle.clue;
    const streak = L.liveStreak(state.stats, puzzle.dateKey);
    els.streak.hidden = streak === 0;
    els.streak.textContent = streak === 1 ? '1-day streak' : `${streak}-day streak`;
  }

  function renderControls() {
    const nothingToClear = state.finished || current.length === 0;
    // Pressing Clear (or Delete on the last note) emptied the
    // row and disabled the very button keyboard focus was
    // sitting on: focus fell to the page body and the next Tab
    // restarted from the top. It moves to Guess, or to Share
    // once the game is finished (renderAll shows the result
    // first, so Share is there to receive it). The last Guess
    // disables itself the same way, under the same focus.
    if ((nothingToClear
      && (document.activeElement === els.clear || document.activeElement === els.del))
      || (state.finished && document.activeElement === els.guess)) {
      (state.finished ? els.share : els.guess).focus({ preventScroll: true });
    }
    els.clear.disabled = nothingToClear;
    els.del.disabled = nothingToClear;
    els.guess.disabled = state.finished;
    // Name the try being spent: "Guess" alone never said whether
    // this was the first profile of the day or the last chance.
    els.guess.textContent = state.finished
      ? 'Done for today'
      : `Guess ${state.guesses.length + 1} of ${L.MAX_GUESSES}`;
  }

  function renderResult() {
    els.result.hidden = !state.finished;
    if (!state.finished) return;
    if (state.won) {
      els.resultTitle.textContent = WIN_LINES[state.guesses.length - 1] || 'Solved.';
      els.resultLine.textContent = `You found today's profile in ${state.guesses.length} of ${L.MAX_GUESSES}.`;
    } else {
      els.resultTitle.textContent = 'Out of tries.';
      els.resultLine.textContent = "Today's profile was:";
    }
    els.answerChips.innerHTML = puzzle.answer.map((id, i) => {
      const note = L.NOTE_BY_ID[id];
      return `<span class="chip"><span class="chip-dot" style="background:${note.hue}"></span>${i + 1}. ${note.name}</span>`;
    }).join('');
  }

  function renderAll() {
    renderHeader();
    renderBoard();
    renderPalette();
    // Result before controls: renderControls may hand focus to
    // Share, which must not still be inside a hidden section.
    renderResult();
    renderControls();
  }

  let sayRun = 0;
  function say(text, warn = false) {
    els.message.classList.toggle('message--warn', warn);
    // The same message twice is still a message: setting the
    // live region to the text it already holds announced
    // nothing the second time, so a repeated warning (the
    // duplicate profile, the sixth note) was a shake and
    // silence. It clears and lands again next frame; a newer
    // message in between still wins over the pending repeat.
    if (els.message.textContent === text) {
      const run = ++sayRun;
      els.message.textContent = '';
      window.requestAnimationFrame(() => {
        if (run === sayRun) els.message.textContent = text;
      });
    } else {
      sayRun += 1;
      els.message.textContent = text;
    }
  }

  /* ---------- play ---------- */

  function addNote(id) {
    if (state.finished) return;
    if (current.length >= L.ANSWER_LENGTH) {
      say('That is five notes — press Guess, or delete one.', true);
      shakeCurrentRow();
      return;
    }
    current.push(id);
    // The pick itself was silent: the palette label changed, but
    // nothing announced which note landed or how full the row
    // was, so a screen-reader player built the guess blind.
    say(`${L.NOTE_BY_ID[id].name} added — ${current.length} of ${L.ANSWER_LENGTH}.`);
    renderBoard();
    renderPalette();
    renderControls();
  }

  function removeLast() {
    if (state.finished || current.length === 0) return;
    const removed = current.pop();
    say(`${L.NOTE_BY_ID[removed].name} removed — ${current.length} of ${L.ANSWER_LENGTH}.`);
    renderBoard();
    renderPalette();
    renderControls();
  }

  function clearCurrent() {
    if (state.finished || current.length === 0) return;
    current = [];
    say('Guess cleared.');
    renderBoard();
    renderPalette();
    renderControls();
  }

  function shakeCurrentRow() {
    const row = els.board.querySelector(`[data-row="${state.guesses.length}"]`);
    if (!row) return;
    row.classList.remove('board-row--shake');
    void row.offsetWidth; // restart the animation
    row.classList.add('board-row--shake');
  }

  function submitGuess() {
    if (state.finished) return;
    if (current.length < L.ANSWER_LENGTH) {
      say(`Pick ${L.ANSWER_LENGTH - current.length} more note${L.ANSWER_LENGTH - current.length === 1 ? '' : 's'} first.`, true);
      shakeCurrentRow();
      return;
    }
    // Repeating a guess burns a try for no new information: warn
    // and keep the row editable instead of counting it.
    if (L.isDuplicateGuess(state.guesses, current)) {
      say('You already tried that exact profile — change a note first.', true);
      shakeCurrentRow();
      return;
    }
    const guess = [...current];
    current = [];
    state.guesses.push(guess);
    animateRow = state.guesses.length - 1;

    const scored = L.scoreGuess(puzzle.answer, guess);
    const exact = scored.filter((s) => s === 'exact').length;
    const present = scored.filter((s) => s === 'present').length;

    if (L.isWin(scored)) {
      state.finished = true;
      state.won = true;
    } else if (state.guesses.length >= L.MAX_GUESSES) {
      state.finished = true;
      state.won = false;
    }

    if (state.finished) {
      state.stats = L.recordResult(state.stats, puzzle.dateKey, state.won, state.guesses.length);
      say(state.won ? 'Solved. Share your grid below.' : 'No more tries today — the profile is revealed below.');
    } else {
      const parts = [];
      if (exact) parts.push(`${exact} in the right place`);
      if (present) parts.push(`${present} in the profile, wrong place`);
      if (!exact && !present) parts.push('None of those notes are in today\'s profile');
      say(`${parts.join(', ')}. ${L.MAX_GUESSES - state.guesses.length} ${L.MAX_GUESSES - state.guesses.length === 1 ? 'try' : 'tries'} left.`);
    }

    saveState();
    renderAll();
    if (state.finished) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const forDate = puzzle.dateKey;
      window.setTimeout(() => {
        // Midnight (or another tab) can retire this result inside
        // the animation wait: scrolling to and focusing a hidden
        // yesterday title steals the player's place in today's
        // game. A player who has already tabbed somewhere of
        // their own choosing keeps it, too.
        if (puzzle.dateKey !== forDate || !state.finished) return;
        els.result.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
        const active = document.activeElement;
        if (!active || active === document.body || els.palette.contains(active)
          || active === els.guess) {
          els.resultTitle.focus({ preventScroll: true });
        }
      }, reduceMotion ? 0 : 650);
    }
  }

  /* ---------- share ---------- */

  let shareInFlight = false;
  async function shareResult() {
    // A second tap while the share sheet or clipboard is still
    // working opened a second sheet over the first.
    if (!state.finished || shareInFlight) return;
    shareInFlight = true;
    try {
      await shareResultOnce();
    } finally {
      shareInFlight = false;
    }
  }

  async function shareResultOnce() {
    if (!state.finished) return;
    // Sharing is async and midnight is not: a share that started
    // yesterday and finished after rollover used to refill the
    // fallback box with yesterday's grid (which then reappeared
    // when today's game finished) and announce a copy for a game
    // no longer on screen. Yesterday's result stops travelling
    // the moment the day turns.
    const forDate = puzzle.dateKey;
    const stillCurrent = () => puzzle.dateKey === forDate && state.finished;
    const url = window.location.protocol.startsWith('http')
      ? window.location.href.split(/[?#]/)[0]
      : '';
    const text = L.shareText({
      number: puzzle.number,
      dateKey: puzzle.dateKey,
      answer: puzzle.answer,
      guesses: state.guesses,
      won: state.won,
      url,
    });
    // On a phone the share sheet is the point of the grid; clipboard
    // is the desktop route. Cancelling the sheet is not a failure and
    // must not fall through to copying behind the player's back.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Five Notes', text });
        if (stillCurrent()) say('Shared — see if anyone beats it.');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      if (!stillCurrent()) return;
      els.shareFallback.hidden = true;
      say('Copied — paste your grid anywhere.');
      els.share.textContent = 'Copied';
      window.setTimeout(() => {
        if (puzzle.dateKey === forDate) els.share.textContent = 'Share result';
      }, 2000);
      return;
    } catch (err) {
      /* Clipboard unavailable: show the text so it can be copied by hand. */
    }
    if (!stillCurrent()) return;
    els.shareFallback.value = text;
    els.shareFallback.hidden = false;
    els.shareFallback.focus();
    els.shareFallback.select();
    say('Copy your grid from the box below.', true);
  }

  /* ---------- stats dialog ---------- */

  function renderStats() {
    const s = state.stats;
    const winPct = L.winPercent(s);
    const cells = [
      [s.played, 'Played'],
      [`${winPct}%`, 'Win rate'],
      [L.liveStreak(s, puzzle.dateKey), 'Streak'],
      [s.maxStreak, 'Best streak'],
    ];
    els.statGrid.innerHTML = cells.map(([value, label]) => `
      <div class="stat-cell">
        <div class="stat-value">${value}</div>
        <div class="stat-label">${label}</div>
      </div>`).join('');

    els.statsEmpty.hidden = s.played > 0;
    // No games yet means no distribution to draw: six zero bars
    // under "Guesses to win" sat beside the note saying stats
    // start counting when today's game finishes.
    els.distributionTitle.hidden = s.played === 0;
    if (s.played === 0) { els.distribution.innerHTML = ''; return; }
    // An older save can carry wins with no recorded breakdown
    // (distribution null): say so instead of drawing zero bars
    // under a win rate they cannot account for.
    if (!Array.isArray(s.distribution)) {
      els.distribution.innerHTML = '<p class="dist-unknown">Guess breakdown was not recorded for these wins.</p>';
      return;
    }
    const max = Math.max(1, ...s.distribution);
    els.distribution.innerHTML = s.distribution.map((count, i) => {
      const isToday = state.finished && state.won && state.guesses.length === i + 1;
      // A bucket with no wins draws no bar: the old 8% minimum
      // drew the same bar for zero wins as for a small count.
      const width = count === 0 ? 0 : Math.max(8, Math.round((count / max) * 100));
      // The spoken label says what the colour says: which bar is
      // today's, in words a screen reader can use.
      return `<div class="dist-row">
        <span aria-hidden="true">${i + 1}</span>
        <div class="dist-bar-track">
          <div class="dist-bar${isToday ? ' dist-bar--today' : ''}" style="width:${width}%"
            role="img" aria-label="Won in ${i + 1} guess${i === 0 ? '' : 'es'}: ${count} time${count === 1 ? '' : 's'}${isToday ? ', including today' : ''}"></div>
          <span class="dist-count" aria-hidden="true">${count}</span>
        </div>
      </div>`;
    }).join('');
  }

  /* ---------- countdown & day rollover ---------- */

  function tick() {
    const todayKey = L.londonDateKey();
    // Compare puzzles, not raw dates: a clock set before No. 1
    // clamps to the epoch puzzle, and comparing its date to the
    // raw today reloaded the board (wiping the current guess)
    // every second, forever.
    if (L.puzzleForDate(todayKey).dateKey !== puzzle.dateKey) {
      puzzle = L.puzzleForDate(todayKey);
      state = loadState(puzzle.dateKey);
      saveState();
      current = [];
      // Yesterday's leftovers must not greet today's finish: the
      // share box kept its old grid unhidden inside the result
      // section, so solving today revealed yesterday's share text
      // before Share was ever pressed, and an open stats dialog
      // kept printing yesterday's streak as today's.
      els.shareFallback.hidden = true;
      els.shareFallback.value = '';
      els.share.textContent = 'Share result';
      if (els.statsDialog.open) renderStats();
      say('A new profile has arrived.');
      // Hiding yesterday's result under keyboard focus (Share,
      // the result title, the share box) dropped focus to the
      // page body; Guess is today's first move. A today already
      // finished elsewhere keeps its result, and its focus.
      const focusInResult = els.result.contains(document.activeElement);
      // The other direction strands focus too: yesterday's
      // palette focus, rebuilt disabled because today was
      // already finished elsewhere, fell to the page body.
      const focusInPlay = els.palette.contains(document.activeElement)
        || document.activeElement === els.guess;
      renderAll();
      if (focusInResult && !state.finished) {
        els.guess.focus({ preventScroll: true });
      }
      if (focusInPlay && state.finished) {
        els.share.focus({ preventScroll: true });
      }
      return;
    }
    if (state.finished) {
      const ms = L.msUntilNextLondonMidnight();
      const total = Math.max(0, Math.floor(ms / 1000));
      const pad = (n) => String(n).padStart(2, '0');
      els.countdown.textContent = `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    }
  }

  /* ---------- wiring ---------- */

  els.guess.addEventListener('click', submitGuess);
  els.del.addEventListener('click', removeLast);
  els.clear.addEventListener('click', clearCurrent);
  els.share.addEventListener('click', shareResult);
  // The first-visit dialog opens itself, so there is no
  // opener for the browser to restore focus to: closing it
  // dropped keyboard focus to the page body. That close
  // hands focus to the game's first move; a dialog the
  // player opened themselves keeps the native restore.
  let howAutoOpened = false;
  $('howBtn').addEventListener('click', () => {
    howAutoOpened = false;
    els.howDialog.showModal();
  });
  els.howDialog.addEventListener('close', () => {
    if (!howAutoOpened) return;
    howAutoOpened = false;
    (state.finished ? els.share : els.guess).focus({ preventScroll: true });
  });
  // Stats can be opened from yesterday's result and left open
  // over midnight: rollover hides that result, so closing the
  // dialog would restore focus to a hidden button and drop it
  // to the page body. Remember the opener; a hidden one hands
  // focus to today's first move instead.
  let statsOpener = null;
  const openStats = (opener) => {
    statsOpener = opener;
    renderStats();
    els.statsDialog.showModal();
  };
  $('statsBtn').addEventListener('click', (event) => openStats(event.currentTarget));
  $('resultStatsBtn').addEventListener('click', (event) => openStats(event.currentTarget));
  els.statsDialog.addEventListener('close', () => {
    if (statsOpener && statsOpener.closest('[hidden]')) {
      (state.finished ? els.share : els.guess).focus({ preventScroll: true });
    }
    statsOpener = null;
  });

  document.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // A keystroke composing text with an input method is
    // typing, not playing: Q-W-E-R-T added notes mid-character.
    if (event.isComposing || event.keyCode === 229) return;
    if (els.howDialog.open || els.statsDialog.open) return;
    // Typing in the share fallback box is typing, not playing:
    // Q-W-E-R-T added notes and Backspace deleted one instead.
    const target = event.target;
    if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT'
      || target.tagName === 'SELECT' || target.isContentEditable)) return;
    if (event.repeat && event.key !== 'Backspace' && event.key !== 'Delete') return;
    if (event.key === 'Enter') {
      // Let focused buttons handle their own Enter press.
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      event.preventDefault();
      submitGuess();
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      removeLast();
    } else {
      const idx = KEYS.indexOf(event.key.toUpperCase());
      if (idx >= 0) addNote(L.NOTES[idx].id);
    }
  });

  // Two tabs, one game: finishing in one tab left the other
  // holding yesterday's guesses in memory, and its next guess
  // saved over the finished game and its stats. Adopt the other
  // tab's save for today instead of overwriting it. A save for a
  // different day is the rollover tick's job, not this listener's.
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    let saved = null;
    try { saved = JSON.parse(event.newValue); } catch { return; }
    if (!saved || L.dateKeyOf(saved.dateKey) !== puzzle.dateKey) return;
    const next = loadState(puzzle.dateKey);
    // A stale tab's save must not un-finish this tab's game.
    // Refusing to adopt it protects this tab, but the stale
    // save has already overwritten storage: reloading this tab
    // (or closing it) adopted the stale game and the finish
    // was gone. Where this tab is plainly ahead — finished
    // against unfinished, or the stale rows are a prefix of
    // this tab's — put the real save back. The other tab then
    // adopts the finish or the longer game; it cannot bounce
    // the save back, because it is the unfinished or shorter
    // one. Divergent games of the same length are left alone:
    // neither tab can prove it went first.
    if (L.stateRegresses(state, next, puzzle.dateKey)) {
      const stalePrefix = next.guesses.length < state.guesses.length
        && next.guesses.every((row, i) => row.every((id, j) => id === state.guesses[i][j]));
      if ((state.finished && !next.finished) || stalePrefix) saveState();
      return;
    }
    if (JSON.stringify(next.guesses) === JSON.stringify(state.guesses)
      && JSON.stringify(next.stats) === JSON.stringify(state.stats)) return;
    // Adopting a finish rebuilds the palette disabled and hides
    // the share box: focus on a note, on Guess or in that box
    // fell to the page body. Share is where the result now is.
    const focusInPlay = els.palette.contains(document.activeElement)
      || document.activeElement === els.guess
      || document.activeElement === els.shareFallback;
    state = next;
    if (state.finished) current = [];
    els.shareFallback.hidden = true;
    els.shareFallback.value = '';
    els.share.textContent = 'Share result';
    if (els.statsDialog.open) renderStats();
    renderAll();
    if (focusInPlay && state.finished) els.share.focus({ preventScroll: true });
    say(state.finished
      ? 'Finished in another tab — this is that result.'
      : 'Updated from another tab.');
  });

  saveState();
  renderAll();
  if (state.finished) {
    say(state.won ? 'Already solved today. Back at London midnight.' : 'Already played today. Back at London midnight.');
  } else if (state.guesses.length > 0) {
    say(`Welcome back — ${L.MAX_GUESSES - state.guesses.length} tries left today.`);
  }
  // Where localStorage will not save (private mode, full), no
  // save ever lands, so every reload read as a first visit and
  // this dialog opened over the game again and again. The
  // session remembers it was shown even when the save cannot;
  // where session storage is blocked too, the dialog still
  // shows rather than never teaching the game at all.
  const seenHowThisSession = () => {
    try { return window.sessionStorage.getItem('five-notes:seen-how') === '1'; } catch { return false; }
  };
  if (state.firstVisit && !seenHowThisSession()
    && typeof els.howDialog.showModal === 'function') {
    try { window.sessionStorage.setItem('five-notes:seen-how', '1'); } catch { /* shown anyway */ }
    howAutoOpened = true;
    els.howDialog.showModal();
  }
  window.setInterval(tick, 1000);
  tick();

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is a bonus */ });
    });
  }
})();
