// src/tasks/index.js
import startup              from './startup.js';
import collectProductionAll from './collectProductionAll.js';
import collectProductions   from './collectProductions.js';
import questMainLoop        from './quests.js';
import playPopGame          from './playPopGame.js';
import polivate             from './polivate.js';
import collectOwnTavern     from './collectOwnTavern.js';
import tavernCollection     from './tavernCollection.js';
import collectCastleSystem  from './collectCastleSystem.js';
import collectIncidents     from './collectIncidents.js';
import manageFriends        from './manageFriends.js';
import manageInvitations    from './manageInvitations.js';
import investMaxROI         from './investMaxROI.js';
import investFP             from './investFP.js';
import upgradeToR           from './upgradeToR.js';
import guildExpedition      from './guildExpedition.js';
import changeWorld          from './changeWorld.js';

/**
 * Full registry of all tasks, supporting both FoE-Tool task names
 * and legacy Foe-headless task aliases.
 */
export const taskRegistry = {
  // Core startup
  startup,

  // FoE-Tool canonical task names
  collectProductionAll,
  collectProduction        : collectProductions,
  questMainLoop,
  playPopGame,
  collectPolivate          : polivate,
  collectTavern            : collectOwnTavern,
  visitTavern              : tavernCollection,
  collectCastle            : collectCastleSystem,
  collectIncident          : collectIncidents,
  manageFriends,
  manageInvitations,
  investMaxROI,
  investFP,
  upgradeToR,
  guildExpedition,
  changeWorld,

  // Legacy Foe-headless task aliases
  polivate,
  tavernCollection,
  manageFriendsInvitations : manageInvitations,
  manageActiveFriends      : manageFriends,
  collectOwnTavern,
  collectCastleSystem,
  collectIncidents,
  collectProductions,
  quests                   : questMainLoop
};

/**
 * Default pipeline matching FoE-Tool's `main.js` active `automationAPI` sequence
 * (preceded by `startup`, which loads game state in headless mode).
 */
export const defaultTaskList = [
  { name: 'startup',              fn: startup },
  { name: 'collectProductionAll', fn: collectProductionAll },
  { name: 'questMainLoop',        fn: questMainLoop },
  { name: 'playPopGame',          fn: playPopGame },
  { name: 'collectPolivate',      fn: polivate },
  { name: 'collectTavern',        fn: collectOwnTavern },
  { name: 'visitTavern',          fn: tavernCollection },
  { name: 'collectCastle',        fn: collectCastleSystem },
  { name: 'collectIncident',      fn: collectIncidents }
];

/**
 * Resolve an ordered list of `{ name, fn }` task entries for a single world run.
 * Automatically prepends `startup` if not already included so game state is loaded.
 */
export function resolveWorldTasks(taskOpt = 'all', cfgTasks = null) {
  let names;

  if (taskOpt && taskOpt !== 'all') {
    names = String(taskOpt)
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  } else if (Array.isArray(cfgTasks) && cfgTasks.length > 0) {
    names = cfgTasks.map(s => String(s).trim()).filter(Boolean);
  } else {
    return [...defaultTaskList];
  }

  for (const name of names) {
    if (!taskRegistry[name]) {
      const available = Object.keys(taskRegistry).join(', ');
      throw new Error(`Unknown task "${name}". Available tasks: ${available}`);
    }
  }

  // Ensure startup runs first unless the caller explicitly included startup
  if (!names.includes('startup')) {
    names = ['startup', ...names];
  }

  return names.map(name => ({ name, fn: taskRegistry[name] }));
}

export default defaultTaskList;