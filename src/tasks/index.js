// src/tasks/index.js
import startup  from './startup.js';
import polivate from './polivate.js';
import tavernCollection from './tavernCollection.js';
import manageInvitations from './manageInvitations.js';
import manageFriends from './manageFriends.js';
import investFP from './investFP.js';
import upgradeToR from './upgradeToR.js';
import collectOwnTavern from './collectOwnTavern.js';
import collectCastleSystem from './collectCastleSystem.js';
import collectIncidents from './collectIncidents.js';
import collectProductions from './collectProductions.js';


export default [
    { name: 'startup',  fn: startup  },
    { name: 'polivate', fn: polivate },
    { name: 'tavernCollection', fn: tavernCollection },
    { name: 'manageFriendsInvitations', fn: manageInvitations },
    { name: 'manageActiveFriends', fn: manageFriends },
    { name: 'investFP', fn: investFP },
    { name: 'upgradeToR', fn: upgradeToR },
    { name: 'collectOwnTavern', fn: collectOwnTavern },
    { name: 'collectCastleSystem', fn: collectCastleSystem },
    { name: 'collectIncidents', fn: collectIncidents },
    { name: 'collectProductions', fn: collectProductions },
];