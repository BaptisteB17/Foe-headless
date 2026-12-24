// src/scheduler.js
import PQueue from 'p-queue';

export function createScheduler({ minDelayMs = 400, maxDelayMs = 1100 } = {}) {
  const q = new PQueue({ concurrency: 1 });
  const rand = () =>
    Math.floor(Math.random() * (maxDelayMs - minDelayMs + 1)) + minDelayMs;

  return {
    // enqueue job + post-job random delay
    add: fn =>
      q.add(async () => {
        await fn();
        await new Promise(r => setTimeout(r, rand()));
      }),
    // expose the queue’s onIdle so caller can await completion
    onIdle: () => q.onIdle()
  };
}
