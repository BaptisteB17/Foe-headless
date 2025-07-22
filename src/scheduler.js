// src/scheduler.js
import PQueue from 'p-queue';

export function createScheduler({ minDelayMs, maxDelayMs }) {
  const q = new PQueue({ concurrency: 1 });
  const rand = () =>
    Math.floor(Math.random() * (maxDelayMs - minDelayMs + 1)) + minDelayMs;

  return {
    // enqueue your job + post-job random delay
    add: fn =>
      q.add(async () => {
        await fn();
        await new Promise(r => setTimeout(r, rand()));
      }),
    // expose the queue’s onIdle so you can await completion
    onIdle: () => q.onIdle(),
  };
}
