import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ArenaMedalScheduler, MEDAL_CHECK_INTERVAL_MS } from './arena-medal-scheduler.service.js';
import { ArenaContestsService } from './arena-contests.service.js';

describe('ArenaMedalScheduler', () => {
  let contests: { finalizeDueContests: ReturnType<typeof vi.fn> };
  let scheduler: ArenaMedalScheduler;

  beforeEach(() => {
    vi.useFakeTimers();
    contests = { finalizeDueContests: vi.fn().mockResolvedValue(undefined) };
    scheduler = new ArenaMedalScheduler(contests as unknown as ArenaContestsService);
  });

  afterEach(() => {
    scheduler.onModuleDestroy();
    vi.useRealTimers();
  });

  it('awards due medals at start-up and then on every interval', async () => {
    scheduler.onApplicationBootstrap();
    expect(contests.finalizeDueContests).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(MEDAL_CHECK_INTERVAL_MS);
    expect(contests.finalizeDueContests).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(MEDAL_CHECK_INTERVAL_MS * 2);
    expect(contests.finalizeDueContests).toHaveBeenCalledTimes(4);
  });

  it('does not start a check while the previous one is still running', async () => {
    let finish!: () => void;
    contests.finalizeDueContests.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));

    const first = scheduler.awardDueMedals();
    await scheduler.awardDueMedals();
    expect(contests.finalizeDueContests).toHaveBeenCalledTimes(1);

    finish();
    await first;
    await scheduler.awardDueMedals();
    expect(contests.finalizeDueContests).toHaveBeenCalledTimes(2);
  });

  it('keeps running after a failed check', async () => {
    contests.finalizeDueContests.mockRejectedValueOnce(new Error('database down'));
    await expect(scheduler.awardDueMedals()).resolves.toBeUndefined();
    await scheduler.awardDueMedals();
    expect(contests.finalizeDueContests).toHaveBeenCalledTimes(2);
  });

  it('stops checking when the module shuts down', async () => {
    scheduler.onApplicationBootstrap();
    scheduler.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(MEDAL_CHECK_INTERVAL_MS * 3);
    expect(contests.finalizeDueContests).toHaveBeenCalledTimes(1);
  });
});
