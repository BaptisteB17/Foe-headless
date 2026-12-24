// src/tasks/changeWorld.js
import chalk                      from 'chalk';
import { state }                  from '../stateStore.js';
import { payloadBuilder }         from '../packetHandler.js';
import { sendPacket }             from '../transport/sendPacket.js';
import { connectWorldFromLoginUrl } from '../session.js';
import { sleepBetween }           from '../utils/sleep.js';
import { log, warn, err }         from '../logger.js';
import startup                    from './startup.js';

/**
 * Task: switch to the next active world on the player's account (or a specific `nextWorld`),
 * follow the `WorldService.switchWorld` login URL in headless mode, reset world runtime state,
 * and execute `startup` on the newly connected world.
 */
export async function changeWorld({ cfg, client, jar, nextWorld = null } = {}) {
  await sleepBetween(2000, 3000);

  let targetWorld = nextWorld;
  if (!targetWorld) {
    const activeWorlds = Object.keys(state.player.worlds || {});
    const currentIdx   = activeWorlds.indexOf(state.currentWorld);
    if (currentIdx >= 0 && currentIdx + 1 < activeWorlds.length) {
      targetWorld = activeWorlds[currentIdx + 1];
    } else {
      const m = /^([a-z]+)(\d+)$/i.exec(state.currentWorld || '');
      if (!m) {
        err('[ChangeWorld] Invalid currentWorld:', state.currentWorld);
        return null;
      }
      const prefix = m[1];
      const num    = parseInt(m[2], 10) + 1;
      if (num > 21) {
        log('[ChangeWorld] Reached the last server. Stopping rotation.');
        return null;
      }
      targetWorld = `${prefix}${num}`;
    }
  }

  const overviewWorldPayload = payloadBuilder.generatePayload('WorldService', 'getWorlds');
  await sendPacket({ client, jar }, overviewWorldPayload);
  await sleepBetween(2000, 3000);

  log(`[ChangeWorld] Switching to server: ${chalk.yellow(targetWorld)}`);
  state.switchWorldUrl = null;
  const switchWorldsPayload = payloadBuilder.generatePayload('WorldService', 'switchWorld');
  switchWorldsPayload[0].requestData.push(targetWorld);
  await sendPacket({ client, jar }, switchWorldsPayload);

  if (!state.switchWorldUrl) {
    warn(`[ChangeWorld] No redirect URL returned by switchWorld for "${targetWorld}"`);
    return null;
  }

  const connectedWorld = await connectWorldFromLoginUrl({
    loginUrl       : state.switchWorldUrl,
    expectedWorldId: targetWorld,
    jar
  });

  log(`[ChangeWorld] Connected to ${chalk.yellow(connectedWorld)} – running startup sequence…`);
  await startup({ cfg, client, jar });
  return connectedWorld;
}

export default changeWorld;
