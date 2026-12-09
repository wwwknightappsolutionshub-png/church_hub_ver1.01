import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ChurchChopPoolService } from './church-chop-pool.service';

/** CHOP pool pending digest — daily ~07:00 church local time, check every 15m. */
@Injectable()
export class ChurchChopPoolDigestScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChurchChopPoolDigestScheduler.name);
  private timer?: NodeJS.Timeout;
  constructor(private readonly pool: ChurchChopPoolService) {}

  onModuleInit() {
    if (process.env.CHOP_POOL_DIGEST_ENABLED === 'false') {
      this.logger.warn('CHOP pool digest scheduler disabled');
      return;
    }
    this.timer = setInterval(() => {
      void this.tick().catch((err) =>
        this.logger.warn(`CHOP pool digest tick failed: ${err instanceof Error ? err.message : err}`),
      );
    }, 15 * 60 * 1000);
    void this.tick();
    this.logger.log('CHOP pool digest scheduler started (daily 07:00 church local, every 15m check)');
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    const result = await this.pool.runDueDigests();
    if (result.sent > 0) {
      this.logger.log(`CHOP pool digests sent for ${result.sent} churches`);
    }
  }
}