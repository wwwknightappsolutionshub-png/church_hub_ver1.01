import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertChurchContactUnique,
  findChurchContactConflicts,
  type ChurchContactConflict,
} from './church-contact-identity.util';
import {
  clearMemberContactPhones,
  syncMemberContactPhonesFromDb,
  syncUserPhoneNormalized,
} from './church-contact-identity-sync.util';

@Injectable()
export class ChurchContactIdentityService {
  constructor(private readonly prisma: PrismaService) {}

  findConflicts(
    churchId: string,
    input: {
      emails?: Array<string | null | undefined>;
      phones?: Array<string | null | undefined>;
      excludeMemberId?: string;
      excludeUserId?: string;
    },
  ): Promise<ChurchContactConflict[]> {
    return findChurchContactConflicts(this.prisma, churchId, input);
  }

  assertUnique(
    churchId: string,
    input: {
      emails?: Array<string | null | undefined>;
      phones?: Array<string | null | undefined>;
      excludeMemberId?: string;
      excludeUserId?: string;
    },
  ): Promise<void> {
    return assertChurchContactUnique(this.prisma, churchId, input);
  }

  async syncMemberPhones(memberId: string): Promise<void> {
    await syncMemberContactPhonesFromDb(this.prisma, memberId);
  }

  async syncUserPhone(userId: string, rawPhone?: string | null): Promise<void> {
    await syncUserPhoneNormalized(this.prisma, userId, rawPhone);
  }

  async clearMemberPhones(memberId: string): Promise<void> {
    await clearMemberContactPhones(this.prisma, memberId);
  }
}