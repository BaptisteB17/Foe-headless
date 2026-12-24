// src/tasks/manageFriends.js
import chalk              from 'chalk';
import { payloadBuilder } from '../packetHandler.js';
import { sendPacket }     from '../transport/sendPacket.js';
import { state }          from '../stateStore.js';
import { sleepHuman }     from '../utils/sleep.js';
import { log }            from '../logger.js';
import { ProgressBar }    from '../utils/progressBar.js';

/**
 * Task: delete inactive friends, accept incoming requests, withdraw pending ones.
 */
export async function manageFriends({ client, jar } = {}) {
  const total =
    state.inactivePlayersList.length +
    state.incomingFriendsRequestsList.length +
    state.pendingFriendsRequestsList.length;

  if (total === 0) {
    log('[Friends] No inactive friends or friend requests to process');
    return;
  }

  log(`[Friends] Starting ${chalk.yellow(total)} actions…`);

  const bar = new ProgressBar('>', { color: 'green', width: 60 });
  bar.start(total);

  // 1. Remove inactive friends
  while (state.inactivePlayersList.length > 0) {
    const id      = state.inactivePlayersList.shift();
    const payload = payloadBuilder.generatePayload('FriendService', 'deleteFriend');
    payload[0].requestData.push(id);
    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleepHuman(700, 0.4, 2123);
  }

  // 2. Accept incoming requests
  while (state.incomingFriendsRequestsList.length > 0) {
    const id      = state.incomingFriendsRequestsList.shift();
    const payload = payloadBuilder.generatePayload('FriendService', 'acceptInvitation');
    payload[0].requestData.push(id);
    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleepHuman(400, 0.4, 3231);
  }

  // 3. Withdraw pending outgoing invitations
  while (state.pendingFriendsRequestsList.length > 0) {
    const id      = state.pendingFriendsRequestsList.shift();
    const payload = payloadBuilder.generatePayload('FriendService', 'withdrawInvitation');
    payload[0].requestData.push(id);
    await sendPacket({ client, jar }, payload);
    bar.tick();
    await sleepHuman(500, 0.4, 4325);
  }

  bar.stop();
  log('[Friends] All actions completed');
  process.stdout.write('\n');
}

export default manageFriends;
