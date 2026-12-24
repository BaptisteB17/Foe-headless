// js/tasks/playPopGame.js
//
// Pop Game automation with forward-looking planning.
// - Uses Golden Ticket if available (5 min free entry), but limited to 12 free boards per Golden.
// - Falls back to regular tickets (fall_tickets) when free cap is reached or if no Golden is active/available.
// - Always prioritizes Golden Tickets: as soon as we hit the 12-board cap, we attempt to start another Golden.
// - Only pops groups of size >= 2 (rule enforced).
// - Two-stage planner: (1) targeted BFS to guarantee a coffee drop path; (2) heuristic beam search fallback.
// - Conservative simulation: unknown top spawns are treated as neutral (don’t form matches).

import { state }                    from '../stateStore.js';
import { payloadBuilder }           from '../packetHandler.js';
import { sendCustomRequest }        from '../transport/sendPacket.js';
import { sleepBetween, sleepHuman } from '../utils/sleep.js';

// --- Constants / Tunables ----------------------------------------------------

const TAG = '[PopGame]';

const GRID_W_FALLBACK = 11;
const GRID_H_FALLBACK = 8;

// Golden Ticket specifics
const GOLDEN_WINDOW_MS              = 5 * 60 * 1000; // 5 minutes
const GOLDEN_FREE_GAMES_PER_TICKET  = 12;

/** Search parameters */
const BFS_DEPTH_LIMIT         = 8;   // targeted coffee-path planner
const BFS_BEAM_WIDTH          = 10;  // keep best partial plans per depth
const BEAM_DEPTH_LIMIT        = 4;   // general heuristic search
const BEAM_BEAM_WIDTH         = 10;  // beam size for general search

/** Heuristic weights (tuned conservative; you can tweak) */
const W_COFFEE_DROPPED        = 10000;
const W_JAR_DROPPED           = 3000;
const W_COFFEE_PROGRESS       = 100;  // sum of Δy (downward) for all coffees
const W_JAR_PROGRESS          = 30;   // sum of Δy (downward) for jars
const W_JAR_CREATED_PER_LEVEL = 20;   // jar level weight on creation
const W_TILES_CLEARED         = 0.5;
const W_BLOCKERS_PENALTY      = 3;    // penalize # of blockers under coffees
const W_FRAGMENTATION         = 0.1;  // penalize many small color fragments

// --- Exported entry point ----------------------------------------------------

export async function playPopGame() {
  const haveEvent = await ensureEventContext();
  if (!haveEvent) return;

  // Local Golden Ticket session tracking
  let goldenExpiresAt  = 0; // epoch ms
  let freeBoardsLeft   = 0; // remaining free boards under the *current* Golden

  // Helper: see if a Golden is active in our local timer
  const goldenActive = () => Date.now() < goldenExpiresAt;

  // Helper: try to start Golden if possible (sets both timer and freeBoardsLeft)
  const ensureGoldenIfPossible = async () => {
    const goldenInv = Number(state.inventory?.fall_golden_tickets ?? 0);
    // Only try if we have a ticket AND (no golden window or we've exhausted its 12 free boards)
    if (goldenInv > 0 && (!goldenActive() || freeBoardsLeft <= 0)) {
      const ok = await tryUseGoldenTicket();
      if (ok) {
        goldenExpiresAt = Date.now() + GOLDEN_WINDOW_MS;
        freeBoardsLeft  = GOLDEN_FREE_GAMES_PER_TICKET;
        console.log(`${TAG} Golden Ticket started (or renewed): free boards=${freeBoardsLeft}, expires in 5m.`);
        return true;
      }
    }
    return false;
  };

  // Try to activate Golden immediately if we have one
  await ensureGoldenIfPossible();

  // Main loop: keep starting boards while we have either a free Golden board or regular tickets
  boardLoop:
  while (true) {
    // If we can, always (re)start a Golden when capped/exhausted
    if (freeBoardsLeft <= 0 || !goldenActive()) {
      await ensureGoldenIfPossible();
    }

    // Decide how we're going to pay for this board
    let startWithGolden = goldenActive() && freeBoardsLeft > 0;

    // If no free Golden board, fall back to regular tickets
    if (!startWithGolden) {
      const regularTickets = getRegularTicketsLeft();
      if (regularTickets <= 0) {
        console.log(`${TAG} No free Golden board and no regular tickets left. Stopping.`);
        break boardLoop;
      }
      console.log(`${TAG} Starting board with a regular ticket. Tickets left before start: ${regularTickets}`);
    } else {
      console.log(`${TAG} Starting board with Golden (free) – free boards left before start: ${freeBoardsLeft}`);
    }

    // Start the board (server decides the actual cost; we just send start)
    const started = await startBoard();
    if (!started) {
      console.log(`${TAG} Could not start a board (server refused). Stopping.`);
      break boardLoop;
    }

    // If we started on Golden, consume one free board from this Golden
    if (startWithGolden) {
      freeBoardsLeft = Math.max(0, freeBoardsLeft - 1);
    }

    // --- Play the board ------------------------------------------------------
    const t0 = Date.now();
    let { jars: jarsBefore, coffees: coffeeBefore } = countDropToBottom(state.popGame);
    let jarsCollected   = 0;
    let coffeeCollected = 0;

    while (getMovesLeft() > 0) {
      const model = boardFromState();
      if (!model) { console.warn(`${TAG} no board in state; breaking`); break; }

      const nextId = chooseNextPopTileId(model);
      if (nextId == null) {
        console.log(`${TAG} No legal pops (size>=2). Waiting briefly (shuffle?).`);
        await sleepBetween(300, 500);
        if (getMovesLeft() <= 0) break;
        const retryModel = boardFromState();
        const retry = chooseNextPopTileId(retryModel);
        if (retry == null) break;
      }

      const ok = await popTile(nextId ?? retry);
      if (!ok) {
        console.warn(`${TAG} popTile failed; stopping board`);
        break;
      }

      await sleepBetween(300, 500);

      const { jars, coffees } = countDropToBottom(state.popGame);
      if (coffees < coffeeBefore) coffeeCollected += (coffeeBefore - coffees);
      if (jars    < jarsBefore)   jarsCollected   += (jarsBefore   - jars);
      coffeeBefore = coffees;
      jarsBefore   = jars;
    }

    // Board end sequence
    await afterMovesGetContexts();
    await endBoard();

    const dt = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`${TAG} Board done in ${dt}s – coffees dropped: ${coffeeCollected}, jars dropped: ${jarsCollected}`);

    // Continue the loop:
    // - If Golden still active AND free boards remain, we’ll keep starting free boards.
    // - If free boards are exhausted but we own more Golden tickets, we’ll try to start a new Golden next iteration.
    // - Otherwise we’ll switch to regular tickets until they run out.
    // Loop exits naturally when neither free Golden nor regular tickets are available.
    await sleepBetween(300, 700);
  }

  console.log(`${TAG} Session complete.`);
}

// --- Event & Packet helpers --------------------------------------------------

async function ensureEventContext() {
  try {
    const a = payloadBuilder.generatePayload('SeasonalEventService', 'initMainComponentsData');
    a[0].requestData.push('fall_event');
    await sendCustomRequest(a);

    const b = payloadBuilder.generatePayload('EventModifierService', 'getOverview');
    b[0].requestData.push('fall_event', false);
    await sendCustomRequest(b);

    await sleepBetween(50, 100);
    return true;
  } catch (e) {
    console.warn(`${TAG} ensureEventContext failed`, e);
    return false;
  }
}

async function tryUseGoldenTicket() {
  try {
    const p = payloadBuilder.generatePayload('EventModifierService', 'useModifier');
    p[0].requestData.push('fall_event', 'golden_ticket');
    await sendCustomRequest(p);
    await sleepHuman(350, 0.25);
    return true;
  } catch (e) {
    // Server can refuse if a Golden is already active and cannot be renewed/stacked yet
    return false;
  }
}

async function startBoard() {
  try {
    const s = payloadBuilder.generatePayload('PopGameService', 'startGame');
    s[0].requestData.push('fall_event', 'all_one'); // multiplier option
    await sendCustomRequest(s);
    await sleepHuman(150, 0.25);
    if (!state.popGame?.tiles?.length && !state.popGame?.tilesById) {
      console.warn(`${TAG} startGame: no tiles present in state (yet)`);
    }
    return true;
  } catch (e) {
    console.warn(`${TAG} startBoard failed`, e);
    return false;
  }
}

async function popTile(tileId) {
  try {
    const p = payloadBuilder.generatePayload('PopGameService', 'popTile');
    p[0].requestData.push('fall_event', tileId);
    await sendCustomRequest(p);
    return true;
  } catch (e) {
    console.warn(`${TAG} popTile error`, e);
    return false;
  }
}

async function afterMovesGetContexts() {
  try {
    const p = payloadBuilder.generatePayload('ResourceShopService', 'getContexts');
    p[0].requestData.push(['fallMoves']);
    await sendCustomRequest(p);
  } catch {
    /* non-fatal */
  }
}

async function endBoard() {
  try {
    const e = payloadBuilder.generatePayload('PopGameService', 'endGame');
    e[0].requestData.push('fall_event');
    await sendCustomRequest(e);
    await sleepBetween(150, 200);
  } catch (e) {
    console.warn(`${TAG} endGame failed`, e);
  }
}

function getMovesLeft() {
  return Number(state.inventory?.fall_pop_moves ?? 0);
}

function getRegularTicketsLeft() {
  return Number(state.inventory?.fall_tickets ?? 0);
}

// --- Board model & search ----------------------------------------------------

function boardFromState() {
  const W = Number(state.popGame?.width  ?? state.popGame?.config?.width  ?? GRID_W_FALLBACK);
  const H = Number(state.popGame?.height ?? state.popGame?.config?.height ?? GRID_H_FALLBACK);

  const tiles = tilesFromState();
  if (!tiles.length) return null;

  const rewardLevels = Array.isArray(state.popGame?.config?.rewardLevels)
    ? state.popGame.config.rewardLevels
    : [
        { level: 1, requiredConnectedTiles: 5 },
        { level: 2, requiredConnectedTiles: 6 },
        { level: 3, requiredConnectedTiles: 8 },
        { level: 4, requiredConnectedTiles: 11 },
        { level: 5, requiredConnectedTiles: 15 },
        { level: 6, requiredConnectedTiles: 20 },
      ];

  const grid = Array.from({ length: W }, () => Array(H).fill(null));
  for (const t of tiles) {
    const x = Number(t?.position?.x ?? 0);
    const y = Number(t?.position?.y ?? 0);
    if (x >= 0 && x < W && y >= 0 && y < H) {
      grid[x][y] = {
        id: t.id,
        type: String(t.type),
        popType: String(t.popType || 'default'),
        x, y,
        components: Array.isArray(t.components) ? t.components : [],
      };
    }
  }

  return { W, H, rewardLevels, grid };
}

function countDropToBottom(popGameState) {
  const tiles = Array.isArray(popGameState?.tiles)
    ? popGameState.tiles
    : tilesFromState();

  let coffees = 0;
  let jars    = 0;
  for (const t of tiles) {
    if (t.popType !== 'dropToBottom') continue;
    if (t.type === 'grandPrize') coffees++;
    else jars++;
  }
  return { coffees, jars };
}

function tilesFromState() {
  if (Array.isArray(state.popGame?.tiles)) return state.popGame.tiles;
  const byId = state.popGame?.tilesById;
  if (byId && typeof byId === 'object') {
    return Object.values(byId).map(t => ({
      id: t.id,
      type: t.type,
      popType: t.popType,
      position: { x: t.x, y: t.y },
      components: Array.isArray(t.components) ? t.components : []
    }));
  }
  return [];
}

function cloneGridDeep(grid) {
  const W = grid.length;
  const H = grid[0].length;
  const out = Array.from({ length: W }, () => Array(H).fill(null));
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const c = grid[x][y];
      if (c) out[x][y] = { ...c }; // shallow clone tile
    }
  }
  return out;
}

/** 4-neighborhood */
function* neighbors4(x, y, W, H) {
  if (x > 0)     yield [x - 1, y];
  if (x < W - 1) yield [x + 1, y];
  if (y > 0)     yield [x, y - 1];
  if (y < H - 1) yield [x, y + 1];
}

/** Enumerate all poppable groups (size >= 2) on current grid */
function enumeratePoppableGroups(model) {
  const { W, H, grid } = model;
  const visited = Array.from({ length: W }, () => Array(H).fill(false));
  const groups = [];

  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      if (visited[x][y]) continue;
      const t = grid[x][y];
      if (!t || t.popType !== 'default') continue;

      const color = t.type;
      const stack = [[x, y]]; const comp = [];
      visited[x][y] = true;

      while (stack.length) {
        const [cx, cy] = stack.pop();
        const c = grid[cx][cy];
        if (!c || c.popType !== 'default' || c.type !== color) continue;
        comp.push([cx, cy]);

        for (const [nx, ny] of neighbors4(cx, cy, W, H)) {
          if (visited[nx][ny]) continue;
          const n = grid[nx][ny];
          if (n && n.popType === 'default' && n.type === color) {
            visited[nx][ny] = true;
            stack.push([nx, ny]);
          }
        }
      }

      if (comp.length >= 2) {
        let idClick = null;
        for (const [gx, gy] of comp) {
          idClick = idClick == null ? grid[gx][gy].id : Math.min(idClick, grid[gx][gy].id);
        }
        groups.push({ color, comp, idClick, size: comp.length });
      }
    }
  }
  return groups;
}

/** Apply one pop in simulation: remove component, possibly create a jar at "click" tile, apply gravity, collect bottom drop tiles. */
function simulatePopOnce(model, group) {
  const { W, H, rewardLevels } = model;
  let grid = cloneGridDeep(model.grid);

  // 1) Remove the popped tiles
  let tilesCleared = 0;
  for (const [x, y] of group.comp) {
    if (grid[x][y]) {
      grid[x][y] = null;
      tilesCleared++;
    }
  }

  // 2) Jar creation
  let jarCreatedLevel = 0;
  for (let i = rewardLevels.length - 1; i >= 0; i--) {
    if (group.size >= rewardLevels[i].requiredConnectedTiles) {
      jarCreatedLevel = rewardLevels[i].level;
      break;
    }
  }
  let cx, cy;
  for (const [x, y] of group.comp) {
    if (model.grid[x][y]?.id === group.idClick) { cx = x; cy = y; break; }
  }
  if (cx == null) [cx, cy] = group.comp[0];

  if (jarCreatedLevel > 0) {
    grid[cx][cy] = {
      id: -Math.floor(Math.random()*1e9),
      type: 'jar',
      popType: 'dropToBottom',
      x: cx, y: cy,
      jarLevel: jarCreatedLevel,
      components: [{ type: 'reward' }]
    };
  }

  const beforeDropTiles = listDropTiles(grid);

  // 3) Gravity + bottom collection
  grid = applyGravity(grid);
  const { grid: grid2, collectedCoffees, collectedJars } = collectDropTilesAtBottom(grid);
  grid = grid2;

  const afterDropTiles = listDropTiles(grid);
  const progress = computeDropProgress(beforeDropTiles, afterDropTiles);

  return {
    model: { ...model, grid },
    tilesCleared,
    jarCreatedLevel,
    collectedCoffees,
    collectedJars,
    coffeeProgress: progress.coffeeDelta,
    jarProgress: progress.jarDelta,
  };
}

function listDropTiles(grid) {
  const out = [];
  const W = grid.length, H = grid[0].length;
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const t = grid[x][y];
      if (!t) continue;
      if (t.popType === 'dropToBottom') {
        const kind = (t.type === 'grandPrize') ? 'coffee' : 'jar';
        out.push({ x, y, kind });
      }
    }
  }
  return out;
}

function applyGravity(grid) {
  const W = grid.length, H = grid[0].length;
  for (let x = 0; x < W; x++) {
    const col = [];
    for (let y = 0; y < H; y++) if (grid[x][y]) col.push(grid[x][y]);
    for (let y = 0; y < H; y++) grid[x][y] = null;
    for (let i = 0; i < col.length; i++) {
      const t = { ...col[i] };
      t.x = x; t.y = i;
      grid[x][i] = t;
    }
  }
  return grid;
}

function collectDropTilesAtBottom(grid) {
  const W = grid.length;
  let collectedCoffees = 0;
  let collectedJars    = 0;
  let changed = true;

  while (changed) {
    changed = false;
    for (let x = 0; x < W; x++) {
      const t = grid[x][0];
      if (t && t.popType === 'dropToBottom') {
        if (t.type === 'grandPrize') collectedCoffees++;
        else collectedJars++;
        grid[x][0] = null;
        changed = true;
      }
    }
    if (changed) grid = applyGravity(grid);
  }

  return { grid, collectedCoffees, collectedJars };
}

function computeDropProgress(before, after) {
  let coffeeDelta = 0;
  let jarDelta    = 0;

  const bestAfter = new Map();
  for (const a of after) {
    const key = `${a.kind}:${a.x}`;
    const prev = bestAfter.get(key);
    if (!prev || a.y < prev.y) bestAfter.set(key, a);
  }

  for (const b of before) {
    const key = `${b.kind}:${b.x}`;
    const a = bestAfter.get(key);
    if (a) {
      const dy = b.y - a.y; // positive if moved down
      if (b.kind === 'coffee') coffeeDelta += dy;
      else jarDelta += dy;
    }
  }
  return { coffeeDelta, jarDelta };
}

/** Count total blockers beneath each coffee */
function blockersUnderCoffees(model) {
  const { W, H, grid } = model;
  let blockers = 0;
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const t = grid[x][y];
      if (!t || !(t.popType === 'dropToBottom' && t.type === 'grandPrize')) continue;
      for (let yy = 0; yy < t.y; yy++) if (grid[x][yy]) blockers++;
    }
  }
  return blockers;
}

/** Fragmentation penalty (small isolated components among default tiles) */
function fragmentationScore(model) {
  const { W, H, grid } = model;
  const seen = Array.from({ length: W }, () => Array(H).fill(false));
  let singles = 0;

  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      if (seen[x][y]) continue;
      const t = grid[x][y];
      if (!t || t.popType !== 'default') { seen[x][y] = true; continue; }
      const color = t.type;
      let size = 0;
      const st = [[x, y]];
      seen[x][y] = true;

      while (st.length) {
        const [cx, cy] = st.pop();
        const c = grid[cx][cy];
        if (!c || c.popType !== 'default' || c.type !== color) continue;
        size++;
        for (const [nx, ny] of neighbors4(cx, cy, W, H)) {
          if (!seen[nx][ny]) {
            const n = grid[nx][ny];
            if (n && n.popType === 'default' && n.type === color) {
              seen[nx][ny] = true;
              st.push([nx, ny]);
            } else {
              seen[nx][ny] = true;
            }
          }
        }
      }
      if (size === 1) singles++;
    }
  }
  return singles;
}

// --- Planning ----------------------------------------------------------------

function chooseNextPopTileId(model) {
  // 1) Try targeted coffee-path planner first.
  const coffeeTargets = listCoffees(model);
  if (coffeeTargets.length) {
    let best = null;
    for (const coffee of coffeeTargets) {
      const plan = planToDropCoffee(model, coffee, BFS_DEPTH_LIMIT, BFS_BEAM_WIDTH);
      if (plan && plan.moves.length) {
        if (!best || plan.moves.length < best.moves.length) best = plan;
      }
    }
    if (best) return best.moves[0].idClick;
  }

  // 2) General beam search fallback
  const plan2 = generalBeamPlan(model, BEAM_DEPTH_LIMIT, BEAM_BEAM_WIDTH);
  if (plan2 && plan2.firstMove) return plan2.firstMove.idClick;

  // 3) Last resort: largest group (still ≥2)
  const groups = enumeratePoppableGroups(model).sort((a, b) => b.size - a.size);
  return groups[0]?.idClick ?? null;
}

function listCoffees(model) {
  const { W, H, grid } = model;
  const out = [];
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const t = grid[x][y];
      if (t && t.popType === 'dropToBottom' && t.type === 'grandPrize') out.push({ x, y });
    }
  }
  out.sort((a, b) => a.y - b.y); // lower is better
  return out;
}

/** Targeted BFS/Beam: attempt to find a short sequence that guarantees a coffee drop. */
function planToDropCoffee(rootModel, coffee, depthLimit, beamWidth) {
  const Node = (model, moves, scoreHint) => ({ model, moves, scoreHint });
  const start = Node(rootModel, [], 0);
  let frontier = [start];

  for (let depth = 0; depth < depthLimit; depth++) {
    const next = [];

    for (const node of frontier) {
      if (!existsCoffeeAtColumn(node.model, coffee.x)) {
        return { moves: node.moves };
      }

      const groups = enumeratePoppableGroups(node.model);
      const ranked = rankGroupsForCoffee(groups, coffee);

      for (const g of ranked) {
        const sim = simulatePopOnce(node.model, g);
        const newMoves = node.moves.length ? node.moves : [g];
        const newNode  = Node(sim.model, newMoves, coffeePathHeuristic(sim));
        next.push(newNode);
      }
    }

    if (!next.length) break;
    next.sort((a, b) => b.scoreHint - a.scoreHint);
    frontier = next.slice(0, beamWidth);
  }

  return null;
}

function existsCoffeeAtColumn(model, colX) {
  const { H, grid } = model;
  for (let y = 0; y < H; y++) {
    const t = grid[colX][y];
    if (t && t.popType === 'dropToBottom' && t.type === 'grandPrize') return true;
  }
  return false;
}

function rankGroupsForCoffee(groups, coffee) {
  return groups
    .map(g => {
      let hitsColumnBelow = 0;
      let closestDx       = Infinity;
      for (const [x, y] of g.comp) {
        if (x === coffee.x && y < coffee.y) hitsColumnBelow++;
        const dx = Math.abs(x - coffee.x);
        if (dx < closestDx) closestDx = dx;
      }
      const score = (hitsColumnBelow * 1000) - (closestDx * 10) + g.size;
      return { g, score };
    })
    .sort((a, b) => b.score - a.score)
    .map(r => r.g);
}

function coffeePathHeuristic(sim) {
  return (
    sim.collectedCoffees * (W_COFFEE_DROPPED * 10) +
    sim.coffeeProgress   * 20 +
    sim.tilesCleared     * 0.2
  );
}

/** General beam search when no guaranteed coffee plan was found. */
function generalBeamPlan(rootModel, depthLimit, beamWidth) {
  const Node = (model, firstMove, score) => ({ model, firstMove, score });
  const root = Node(rootModel, null, evaluateBoard(rootModel, null));

  let frontier = [root];

  for (let depth = 0; depth < depthLimit; depth++) {
    const next = [];

    for (const node of frontier) {
      const groups = enumeratePoppableGroups(node.model);
      if (!groups.length) continue;

      for (const g of groups) {
        const sim   = simulatePopOnce(node.model, g);
        const score = evaluateBoard(sim.model, sim);
        const first = node.firstMove ?? g;
        next.push(Node(sim.model, first, score));
      }
    }

    if (!next.length) break;
    next.sort((a, b) => b.score - a.score);
    frontier = next.slice(0, beamWidth);
  }

  frontier.sort((a, b) => b.score - a.score);
  return frontier[0] ?? null;
}

function evaluateBoard(model, lastSim) {
  let v = 0;
  if (lastSim) {
    v += lastSim.collectedCoffees * W_COFFEE_DROPPED;
    v += lastSim.collectedJars    * W_JAR_DROPPED;
    v += lastSim.coffeeProgress   * W_COFFEE_PROGRESS;
    v += lastSim.jarProgress      * W_JAR_PROGRESS;
    v += lastSim.tilesCleared     * W_TILES_CLEARED;
    v += lastSim.jarCreatedLevel  * W_JAR_CREATED_PER_LEVEL;
  }
  v -= blockersUnderCoffees(model) * W_BLOCKERS_PENALTY;
  v -= fragmentationScore(model)   * W_FRAGMENTATION;
  return v;
}

export default playPopGame;
