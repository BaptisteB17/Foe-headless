// src/tasks/manageInvitations.js
import chalk                        from 'chalk';
import { payloadBuilder }           from '../packetHandler.js';
import { sendPacket }               from '../transport/sendPacket.js';
import { state }                    from '../stateStore.js';
import { sleepBetween, sleepHuman } from '../utils/sleep.js';
import { log, warn }                from '../logger.js';
import { ProgressBar }              from '../utils/progressBar.js';

/**
 * Task: send friend invitations to members of a randomly chosen top-50 clan.
 */
export async function manageInvitations({ client, jar } = {}) {
  // 1. Fetch clan rankings
  const rankPayload = payloadBuilder.generatePayload('RankingService', 'searchRanking');
  await sendPacket({ client, jar }, rankPayload);
  await sleepBetween(2000, 3500);

  if (state.randomClanId == null) {
    log('[Invitations] No candidate clan found in rankings');
    return;
  }

  // 2. Fetch clan members
  const clanPayload = payloadBuilder.generatePayload('ClanService', 'getClanData');
  clanPayload[0].requestData.push(state.randomClanId);
  await sendPacket({ client, jar }, clanPayload);
  await sleepBetween(1500, 2500);

  // 3. Invite players
  const toInvite = [...state.playersToInvite];
  const total    = toInvite.length;

  if (total === 0) {
    log('[Invitations] No players to invite');
    return;
  }

  log(`[Invitations] Sending up to ${chalk.yellow(total)} friend requests…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  for (const playerId of toInvite) {
    if (state.totalFriendsCount >= 140 || state.invitedPlayersCount >= 80) {
      break;
    }

    const invitePayload = payloadBuilder.generatePayload('FriendService', 'invitePlayerById');
    invitePayload[0].requestData.push(playerId);

    const respBatch  = await sendPacket({ client, jar }, invitePayload);
    const inviteResp = Array.isArray(respBatch)
      ? respBatch.find(r => r?.requestClass === 'FriendService' && r?.requestMethod === 'invitePlayerById')
      : null;

    if (inviteResp?.responseData?.__class__ === 'Error') {
      warn(`[Invitations] Skipped invite for ${playerId}: ${inviteResp.responseData.message || 'Error'}`);
    } else {
      state.invitedPlayersCount++;
      state.totalFriendsCount++;
    }

    bar.tick();
    await sleepHuman(1400, 0.4);
  }

  bar.stop();
  log('[Invitations] Friend invitation pass completed');
  process.stdout.write('\n');
}

export default manageInvitations;