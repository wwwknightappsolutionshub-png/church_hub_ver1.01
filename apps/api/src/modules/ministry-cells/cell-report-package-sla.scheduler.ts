import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CellReportPackageSlaService } from './cell-report-package-sla.service';

@Injectable()
export class CellReportPackageSlaScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CellReportPackageSlaScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly sla: CellReportPackageSlaService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.sla.runDueReminders().catch((err) =>
        this.logger.warn(`Report package SLA tick failed: ${err instanceof Error ? err.message : err}`),
      );
    }, 60 * 60 * 1000);
    void this.sla.runDueReminders();
    this.logger.log('Cell report package SLA scheduler started (hourly)');
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}