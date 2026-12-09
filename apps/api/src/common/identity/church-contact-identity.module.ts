import { Global, Module } from '@nestjs/common';
import { ChurchContactIdentityService } from './church-contact-identity.service';
import { ContactIdentityProbeService } from './contact-identity-probe.service';

@Global()
@Module({
  providers: [ChurchContactIdentityService, ContactIdentityProbeService],
  exports: [ChurchContactIdentityService, ContactIdentityProbeService],
})
export class ChurchContactIdentityModule {}