import { Module, forwardRef } from '@nestjs/common';
import { GeoModule } from '../geo/geo.module';
import { CacheModule } from '../../common/cache/cache.module';
import { AccessModule } from '../access/access.module';
import { MembershipModule } from '../membership/membership.module';
import { MinistryCellsAccessService } from './ministry-cells-access.service';
import { MinistryCellsSuggestService } from './ministry-cells-suggest.service';

/** Postcode / branch suggest only — avoids importing full MinistryCellsModule (Communications, etc.). */
@Module({
  imports: [
    GeoModule,
    CacheModule,
    AccessModule,
    forwardRef(() => MembershipModule),
  ],
  providers: [MinistryCellsAccessService, MinistryCellsSuggestService],
  exports: [MinistryCellsSuggestService, MinistryCellsAccessService],
})
export class MinistryCellsSuggestModule {}