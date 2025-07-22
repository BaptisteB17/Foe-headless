// src/tasks/manageFriends.js
import chalk                    from 'chalk';
import { payloadBuilder }       from '../packetHandler.js';
import { sendPacket }           from '../transport/sendPacket.js';
import { state }                from '../stateStore.js';
import { sleep, randomBetween } from '../utils/sleep.js';
import { log }                  from '../logger.js';
import { ProgressBar }          from '../utils/progressBar.js';

/**
 * Task: clean up inactive friends, accept incoming requests, withdraw pending requests,
 * rendering status messages and an in-place progress bar for each subtask.
 */
export default async function manageFriends({ cfg, client, jar }) {
    // Arrays for each action
    const toDelete = [...state.inactivePlayersList];
    const toAccept = [...state.incomingFriendsRequestsList];
    const toWithdraw = [...state.pendingFriendsRequestsList];

    const totalActions = toDelete.length + toAccept.length + toWithdraw.length;
    if (totalActions === 0) {
        log('[Friends] No friend actions to perform');
        return;
    }

    log(`[Friends] Processing ${chalk.yellow(totalActions)} total friend actions…`);
    const bar = new ProgressBar('>', { color: 'green', width: 60 });
    bar.start(totalActions);

  // 1. Delete inactive friends
    while (toDelete.length) {
        const userId  = toDelete.shift();
        const payload = payloadBuilder.generatePayload('FriendService', 'deleteFriend');
        payload[0].requestData.push(userId);

        await sendPacket({ client, jar }, payload);
        state.inactivePlayersList.shift();
        bar.tick();
        await sleep(randomBetween(0.3, 0.7));
    }

    // 2. Accept incoming requests ----------------------------------------------
    while (toAccept.length) {
        const reqId  = toAccept.shift();
        const payload = payloadBuilder.generatePayload('FriendService', 'acceptInvitation');
        payload[0].requestData.push(reqId);

        await sendPacket({ client, jar }, payload);
        state.incomingFriendsRequestsList.shift();
        bar.tick();
        await sleep(randomBetween(0.3, 0.7));
    }

    // 3. Withdraw pending requests ---------------------------------------------
    while (toWithdraw.length) {
        const reqId  = toWithdraw.shift();
        const payload = payloadBuilder.generatePayload('FriendService', 'withdrawInvitation');
        payload[0].requestData.push(reqId);

        await sendPacket({ client, jar }, payload);
        state.pendingFriendsRequestsList.shift();
        bar.tick();
        await sleep(randomBetween(0.3, 0.7));
    }

    // Finish up -----------------------------------------------------------------
    bar.stop();
    log('[Friends] All friend management actions completed');
    process.stdout.write('\n');
}
