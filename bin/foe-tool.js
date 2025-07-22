#!/usr/bin/env node
import { Command }              from 'commander';
import { loadConfig }           from '../src/config.js';
import { initSession }          from '../src/session.js';
import { createScheduler }      from '../src/scheduler.js';
import { log }                  from '../src/logger.js';
import taskList                 from '../src/tasks/index.js';
const program = new Command();
program
  .option('-c, --config <file>', 'config file', 'config.yml')
  .option('-t, --task <name>',   'run a single task (or "all")', 'all')
  .parse(process.argv);

(async () => {
    const opts = program.opts();
    const cfg  = loadConfig(opts.config);
    const { play, game, jar } = await initSession(cfg);

    // Single-task mode: bypass scheduler entirely
    if (opts.task !== 'all') {
        const fn = tasks[opts.task];
        if (!fn) {
        console.error(`Unknown task "${opts.task}". Available tasks: ${Object.keys(tasks).join(', ')}`);
        process.exit(1);
        }
        await fn({ cfg, client: game, jar });
        process.exit(0);
    }

  // “All” mode: queue everything with random delays
    const sch = createScheduler(cfg.rateLimit);
        for (const { name, fn } of taskList) {
        sch.add(() => fn({ cfg, client: game, jar }));
    }

    // Wait until every queued task (and its post-delay) completes
    await sch.onIdle();
    log('✅ All tasks finished');
    process.exit(0);
})();
