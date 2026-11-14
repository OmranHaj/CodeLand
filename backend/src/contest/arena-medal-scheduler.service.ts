import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ArenaContestsService } from './arena-contests.service.js';

/** How often the server looks for contests that ended (or were archived) without medals. */
export const MEDAL_CHECK_INTERVAL_MS = 30_000;

/**
 * Awards a contest's medals right after it ends, instead of waiting for the first page visit
 * after 20:00. Also runs once at start-up, so a contest that ended while the server was off is
 * finalized as soon as it is back. finalizeContest runs at most once per contest, so this is safe
 * alongside the page visits that still finalize too.
 */
@Injectable()
export class ArenaMedalScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ArenaMedalScheduler.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(private readonly contests: ArenaContestsService) {}

  onApplicationBootstrap() {
    this.timer = setInterval(() => void this.awardDueMedals(), MEDAL_CHECK_INTERVAL_MS);
    // The check must not keep the process alive on shutdown.
    this.timer.unref?.();
    void this.awardDueMedals();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One check; skipped while the previous one is still running. */
  async awardDueMedals() {
    if (this.running) return;
    this.running = true;
    try {
      await this.contests.finalizeDueContests();
    } catch (err: any) {
      this.logger.warn(`Awarding contest medals failed: ${err?.message || err}`);
    } finally {
      this.running = false;
    }
  }
}
