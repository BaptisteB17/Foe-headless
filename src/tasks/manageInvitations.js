// src/tasks/manageInvitations.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { ProgressBar }          from '../utils/progressBar.js';

/**
 * Task: search a random clan, fetch its members, and send friend invitations
 */

export default async function manageInvitations({ cfg, client, jar }) {
  // 1. fetch clan rankings
  const rankPayload = payloadBuilder.generatePayload(
    'RankingService',
    'searchRanking'
  );
  await sendPacket({ client, jar }, rankPayload);
  await sleep(randomBetween(0.3, 0.7));

  // 2. fetch clan members
  const clanPayload = payloadBuilder.generatePayload(
    'ClanService',
    'getClanData'
  );
  // append selected clan id
  clanPayload[0].requestData.push(state.randomClanId);
  await sendPacket({ client, jar }, clanPayload);
  await sleep(randomBetween(0.3, 0.7));

  // 3. invite players
  const toInvite = [...state.playersToInvite];
  const total = toInvite.length;

  if (total === 0) {
    log('[Invitations] No players to invite'); 
    return;
  }

  log(`[Invitations] Sending ${chalk.yellow(total)} friend requests…`);

  // ProgressBar handles line reservation & redraws internally
  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  for (const playerId of toInvite) {
    // Safety limits -----------------------------------------------------------
    if (state.totalFriendsCount >= 140 || state.invitedPlayersCount >= 80) {
      break;
    }

    // Build invite payload ----------------------------------------------------
    const invitePayload = payloadBuilder.generatePayload(
      'FriendService',
      'invitePlayerById'
    );
    invitePayload[0].requestData.push(playerId);

    await sendPacket({ client, jar }, invitePayload);

    // State bookkeeping -------------------------------------------------------
    state.invitedPlayersCount++;
    state.totalFriendsCount++;

    // Advance progress --------------------------------------------------------
    bar.tick();
    await sleep(randomBetween(0.3, 0.7));
  }

  // Finish --------------------------------------------------------------------
  bar.stop();
  log('[Invitations] All invites sent');
  process.stdout.write('\n');
}