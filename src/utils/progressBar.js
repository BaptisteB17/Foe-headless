// src/utils/progressBar.js
// -----------------------------------------------------------------------------
//  A minimal, reusable progress-bar helper for in-place terminal rendering.
//  Gracefully degrades when stdout is not an interactive TTY (cron/Docker/logs).
// -----------------------------------------------------------------------------
import chalk    from 'chalk';
import readline from 'readline';
import { log }  from '../logger.js';

export class ProgressBar {
  /**
   * @param {string} label – Fixed label printed in front of the bar (e.g. "[Friends]").
   * @param {{color?: string, width?: number}} [opts]
   */
  constructor(label = '', opts = {}) {
    this.label     = label;
    this.width     = opts.width ?? 60;
    this.color     = opts.color ?? 'green';
    this.colorFn   = chalk[this.color] ?? chalk.green;
    this.total     = 0;
    this.done      = 0;
    this._reserved = false;
    this._isTTY    = Boolean(process.stdout?.isTTY);
  }

  /** Reserve a line and paint the empty bar. */
  start(total) {
    this.total = Math.max(1, total);
    this.done  = 0;
    if (this._isTTY && !this._reserved) {
      process.stdout.write('\n');
      this._reserved = true;
    }
    if (this._isTTY) {
      this._render();
    }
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

  /** Finalize the bar. */
  stop() {
    if (this._reserved) {
      this._reserved = false;
    }
  }

  _render() {
    const filled  = Math.round((this.done / this.total) * this.width);
    const empty   = this.width - filled;
    const percent = Math.round((this.done / this.total) * 100);

    if (this._isTTY) {
      readline.moveCursor(process.stdout, 0, -1);
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
    }

    const bar = this.colorFn('■'.repeat(filled)) + chalk.gray('·'.repeat(empty));
    log(
      chalk.white(this.label + ' ') +
      bar + ' ' +
      chalk.yellow(`${percent}%`) + ' ' +
      chalk.white(`(${this.done}/${this.total})`)
    );
  }
}

export const createProgressBar = (label, opts) => new ProgressBar(label, opts);