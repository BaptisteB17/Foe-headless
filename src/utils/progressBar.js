// src/utils/progressBar.js
// -----------------------------------------------------------------------------
//  A minimal, reusable progress‑bar helper for in‑place terminal rendering.
//  Usage:
//      import { ProgressBar } from '../utils/progressBar.js';
//      const bar = new ProgressBar('[Friends]', { color: 'green' });
//      bar.start(total);
//      ...bar.tick();      // on each completed unit
//      bar.stop();         // when finished
// -----------------------------------------------------------------------------
import chalk from 'chalk';
import readline from 'readline';
import { log } from '../logger.js';

/**
 * Simple terminal progress bar.
 */
export class ProgressBar {
  /**
   * @param {string} label – Fixed label printed in front of the bar (e.g. "[Friends]").
   * @param {{color?: string, width?: number}} [opts]
   */
  constructor(label = '', opts = {}) {
    this.label   = label;
    this.width   = opts.width ?? 60;
    this.color   = opts.color ?? 'green';
    this.colorFn = chalk[this.color] ?? chalk.green;
    this.total   = 0;
    this.done    = 0;
    this._reserved = false; // whether we already wrote a dummy line
  }

  /** Reserve a line and paint the empty bar. */
  start(total) {
    this.total = Math.max(1, total);
    this.done  = 0;
    if (!this._reserved) {
      process.stdout.write('\n');
      this._reserved = true;
    }
    this._render();
  }

  /** Increment the bar by `step` (default 1). */
  tick(step = 1) {
    this.done = Math.min(this.done + step, this.total);
    this._render();
  }

  /** Manually set the current done count. */
  update(done) {
    this.done = Math.min(done, this.total);
    this._render();
  }

  /** Final newline so following logs appear below the bar. */
  stop() {
    if (this._reserved) {
      this._reserved = false;
    }
  }

  _render() {
    const filled   = Math.round((this.done / this.total) * this.width);
    const empty    = this.width - filled;
    const percent  = Math.round((this.done / this.total) * 100);

    readline.moveCursor(process.stdout, 0, -1);
    readline.clearLine(process.stdout, 0);
    readline.cursorTo(process.stdout, 0);

    const bar = this.colorFn('■'.repeat(filled)) + chalk.gray('·'.repeat(empty));
    log(
      chalk.white(this.label + ' ') +
      bar + ' ' +
      chalk.yellow(`${percent}%`) + ' ' +
      chalk.white(`(${this.done}/${this.total})`)
    );
  }
}

/** Convenience factory. */
export const createProgressBar = (label, opts) => new ProgressBar(label, opts);