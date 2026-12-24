Foe-headless — Headless Node.js version of FoE-Tool (ForgeHX 1.350+)

Overview:
- Authenticates via `src/session.js`, seeds mandatory portal/metrics cookies, joins one or multiple game worlds (`world`, `worlds`, or `all`), and automatically extracts the gateway `h` hash, signature salt, and `Client-Identification` metadata from the live `ForgeHX-*.js` client bundle (including Haxe 5 / OpenFL 7 bundles).
- Executes `startup` followed by the FoE-Tool task pipeline in a serialized FIFO packet queue with Box–Muller log-normal (`sleepHuman`) pacing and vanilla auto-chained packet sequences.

Usage:
  node bin/foe-tool.js -c config.yml
  node bin/foe-tool.js -c config.yml -t investMaxROI
  node bin/foe-tool.js -c config.yml -t collectProductionAll,collectPolivate,guildExpedition -w all
  node bin/foe-tool.js -c config.yml -t startup --record-log
  node bin/foe-tool.js -c config.yml -t collectPolivate,visitTavern --record-log logs/capture.jsonl
  node bin/foe-tool.js --list-tasks

Default pipeline (matching FoE-Tool `main.js`):
  1. startup
  2. collectProductionAll
  3. questMainLoop
  4. playPopGame
  5. collectPolivate (alias: polivate)
  6. collectTavern (alias: collectOwnTavern)
  7. visitTavern (alias: tavernCollection)
  8. collectCastle (alias: collectCastleSystem)
  9. collectIncident (alias: collectIncidents)

Additional tasks available via `-t <name>` or `tasks:` in `config.yml`:
  - investMaxROI (3-phase Arc-adjusted sniper/lock optimizer with vanilla GB open/contribute chains)
  - investFP (3-phase target Great Building investor)
  - guildExpedition (difficulties 1–4, trial selection, wave 1 & 2 auto-battles, medal attempt shop)
  - manageFriends (alias: manageActiveFriends)
  - manageInvitations (alias: manageFriendsInvitations)
  - upgradeToR (Tower of Relics blueprint unlock via GreatBuildingsService)
  - collectProduction (alias: collectProductions — per-building pickup)
  - changeWorld (in-session WorldService world switch + startup)