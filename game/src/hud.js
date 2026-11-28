// hud.js - everything the player reads over the world: score, crystals, mined blocks, the
// flip clock, the gravity badge and the five-slot hotbar, plus the title, pause and
// game-over cards and the big banner and flash a gravity flip throws across the screen.

import { BLOCK_INFO, HOTBAR_BLOCKS } from './world.js';

const BEST_KEY = 'upfall-isles-best';

function readBest() {
  try {
    const stored = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10);
    return Number.isFinite(stored) ? stored : 0;
  } catch {
    return 0;
  }
}

function writeBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    /* private browsing or a hosted page without storage: the best score is just not kept */
  }
}

export function createHud({ onStart, onRestart, onResume }) {
  const $ = (id) => document.getElementById(id);
  const scoreEl = $('score');
  const crystalsEl = $('crystals');
  const minedEl = $('blocks-mined');
  const flipEl = $('flip-countdown');
  const gravityEl = $('hud-gravity');
  const gravityDirEl = $('gravity-direction');
  const arrowEl = $('gravity-arrow');
  const hotbarEl = $('hotbar');
  const titleEl = $('title-overlay');
  const gameoverEl = $('gameover-overlay');
  const pauseEl = $('pause-overlay');
  const bannerEl = $('banner');
  const flashEl = $('flash');
  const overTitleEl = $('gameover-title');
  const overReasonEl = $('gameover-reason');
  const overScoreEl = $('gameover-score');
  const overBestEl = $('gameover-best');

  const slots = [...hotbarEl.querySelectorAll('.slot')];
  slots.forEach((slot, index) => {
    const block = HOTBAR_BLOCKS[index];
    const info = BLOCK_INFO[block];
    const swatch = slot.querySelector('.swatch');
    if (info) {
      swatch.style.background = `#${info.color.toString(16).padStart(6, '0')}`;
      if (info.glow > 0) swatch.style.boxShadow = `0 0 12px #${info.color.toString(16).padStart(6, '0')}`;
      slot.title = info.name;
    }
  });

  let best = readBest();
  let bannerTimer = 0;
  let flashTimer = 0;

  titleEl.addEventListener('click', () => onStart());
  gameoverEl.addEventListener('click', () => onRestart());
  pauseEl.addEventListener('click', () => onResume());

  function update(view) {
    scoreEl.textContent = String(view.score);
    crystalsEl.textContent = `${view.crystals} / ${view.crystalTotal}`;
    minedEl.textContent = String(view.mined);

    const seconds = Math.max(0, Math.ceil(view.flipRemaining));
    flipEl.textContent = `${seconds}s`;
    flipEl.classList.toggle('urgent', seconds <= 10);

    const flipped = view.up < 0;
    gravityDirEl.textContent = flipped ? 'UP' : 'DOWN';
    arrowEl.textContent = flipped ? '\u2191' : '\u2193';
    gravityEl.classList.toggle('down', !flipped);

    for (let i = 0; i < slots.length; i += 1) {
      const slot = slots[i];
      const entry = view.inventory[i] ?? { count: 0 };
      slot.classList.toggle('selected', i === view.selected);
      slot.classList.toggle('empty', entry.count <= 0);
      slot.querySelector('.count').textContent = String(entry.count);
    }
  }

  function showTitle() {
    titleEl.hidden = false;
    gameoverEl.hidden = true;
    pauseEl.hidden = true;
  }

  function hideTitle() {
    titleEl.hidden = true;
  }

  function showPause(paused) {
    pauseEl.hidden = !paused;
  }

  function showGameOver({ score, reason, won }) {
    if (score > best) {
      best = score;
      writeBest(best);
    }
    overTitleEl.textContent = won ? 'Isles Cleared' : 'You Fell';
    overReasonEl.textContent = reason;
    overScoreEl.textContent = String(score);
    overBestEl.textContent = `Best ${best}`;
    gameoverEl.classList.toggle('win', Boolean(won));
    gameoverEl.hidden = false;
  }

  function hideGameOver() {
    gameoverEl.hidden = true;
  }

  function banner(text, duration = 1700) {
    bannerEl.textContent = text;
    bannerEl.hidden = false;
    // Force a reflow so the transition runs even on back-to-back flips.
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
    window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => {
      bannerEl.classList.remove('show');
      bannerTimer = window.setTimeout(() => {
        bannerEl.hidden = true;
      }, 260);
    }, duration);
  }

  function flash(color) {
    flashEl.style.background = color || '#bfe9ff';
    flashEl.style.transition = 'none';
    flashEl.style.opacity = '0.55';
    void flashEl.offsetWidth;
    flashEl.style.transition = 'opacity 0.5s ease';
    flashEl.style.opacity = '0';
    window.clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => {
      flashEl.style.opacity = '0';
    }, 520);
  }

  function getBest() {
    return best;
  }

  return {
    update,
    showTitle,
    hideTitle,
    showPause,
    showGameOver,
    hideGameOver,
    banner,
    flash,
    getBest,
  };
}
