#!/usr/bin/env node
import chalk                                  from 'chalk';
import { Command }                            from 'commander';
import { loadConfig }                         from '../src/config.js';
import { initSession, joinWorld }             from '../src/session.js';
import { createScheduler }                    from '../src/scheduler.js';
import { log, err }                           from '../src/logger.js';
import { sleepBetween }                       from '../src/utils/sleep.js';
import { closeActiveSocket }                  from '../src/transport/socketClient.js';
import { startPacketLog, closePacketLog }     from '../src/utils/packetLogger.js';
import {
  defaultTaskList,
  taskRegistry,
  resolveWorldTasks
} from '../src/tasks/index.js';

const program = new Command();
program
  .option('-c, --config <file>',    'config file', 'config.yml')
  .option('-t, --task <name>',      'run a single task, comma-separated tasks, or "all"', 'all')
  .option('-w, --world <world>',    'override target world (e.g. "fr5", "fr4,fr5", or "all")')
  .option('-r, --record-log [file]','record all HTTP & WebSocket exchanges to a redacted JSONL file')
  .option('--recordlog [file]',     'alias for --record-log')
  .option('--list-tasks',           'list available tasks and exit')
  .parse(process.argv);

(async () => {
  const opts = program.opts();

  if (opts.listTasks) {
    log('Default pipeline (matching FoE-Tool):');
    for (const t of defaultTaskList) {
      console.log(`  - ${chalk.cyan(t.name)}`);
    }
    console.log('');
    log('All available task names & aliases:');
    for (const name of Object.keys(taskRegistry)) {
      console.log(`  - ${name}`);
    }
    process.exit(0);
  }

  let cfg;
  try {
    cfg = loadConfig(opts.config);
  } catch (configErr) {
    err(`Failed to load config file "${opts.config}": ${configErr.message}`);
    process.exit(1);
  }

  if (opts.world) {
    cfg.world = opts.world;
  }

  const recordOpt = opts.recordLog ?? opts.recordlog ?? cfg.recordLog;
  if (recordOpt) {
    const logPath = startPacketLog(recordOpt === true ? undefined : recordOpt);
    log(`[RECORD] Recording all HTTP & WebSocket exchanges (redacted) to ${chalk.cyan(logPath)}`);
  }

  // Validate requested task names before logging in
  let plannedTasks;
  try {
    plannedTasks = resolveWorldTasks(opts.task, cfg.tasks);
  } catch (taskErr) {
    err(taskErr.message);
    await closePacketLog();
    process.exit(1);
  }

  const { game, jar, targetWorlds, region, browserProfile } = await initSession(cfg);

  for (let wIdx = 0; wIdx < targetWorlds.length; wIdx++) {
    const worldId = targetWorlds[wIdx];

    if (wIdx > 0) {
      await sleepBetween(2000, 4000);
      await joinWorld({ worldId, jar, region, browserProfile });
    }

    log(
      `[RUNNER] Running ${chalk.yellow(plannedTasks.length)} task(s) on world ${chalk.cyan(worldId)} ` +
      `(${wIdx + 1}/${targetWorlds.length})`
    );

    const sch = createScheduler(cfg.rateLimit);

    for (const { name, fn } of plannedTasks) {
      sch.add(async () => {
        if (name !== 'startup') {
          log(`[TASK] Starting ${chalk.cyan(name)}…`);
        }
        await fn({ cfg, client: game, jar });
        if (name === 'startup' && plannedTasks.length > 1) {
          // Match FoE-Tool's 8-18s post-startup delay before automation tasks begin
          const postLoadDelay = 8_000 + Math.random() * 10_000;
          log(`[RUNNER] Game ready – starting automation in ${(postLoadDelay / 1000) | 0}s`);
          await sleepBetween(postLoadDelay, postLoadDelay + 250);
        }
      });
    }

    await sch.onIdle();
  }

  log('✅ All tasks finished');
  closeActiveSocket();
  await closePacketLog();
  process.exit(0);
})().catch(async fatal => {
  err('[FATAL]', fatal);
  closeActiveSocket();
  await closePacketLog();
  process.exit(1);
});
