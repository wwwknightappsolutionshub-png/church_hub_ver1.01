import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { BackupJobStatus, BackupScope, BackupTrigger } from '@prisma/client';
import { BackupsService } from './backups.service';

describe('BackupsService tenant download IDOR', () => {
  const prisma = {
    backupArtifact: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    backupRequest: {
      findUnique: jest.fn(),
    },
  };
  const storage = {
    fileExists: jest.fn().mockResolvedValue(true),
    issueDownloadToken: jest.fn().mockReturnValue('token'),
    hashToken: jest.fn().mockReturnValue('hash'),
  };

  const service = new BackupsService(
    prisma as never,
    storage as never,
    {} as never,
    {} as never,
    {} as never,
    undefined,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('prepareDownload blocks tenant artifact from another church', async () => {
    prisma.backupArtifact.findUnique.mockResolvedValue({
      id: 'art-1',
      expiresAt: null,
      storageKey: 'k',
      fileName: 'export.zip',
      mimeType: 'application/zip',
      byteSize: BigInt(10),
      job: {
        scope: BackupScope.TENANT,
        churchId: 'church-b',
        trigger: BackupTrigger.TENANT_REQUEST,
        requestId: 'req-1',
        status: BackupJobStatus.SUCCESS,
      },
    });

    await expect(
      service.prepareDownload({
        artifactId: 'art-1',
        actor: { userId: 'u1', isPlatform: false, churchId: 'church-a' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assertTenantArtifactAccess returns not found for foreign artifact', async () => {
    prisma.backupArtifact.findUnique.mockResolvedValue(null);
    await expect(
      service.assertTenantArtifactAccess({ artifactId: 'missing', churchId: 'church-a' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('assertTenantArtifactAccess blocks another church tenant job', async () => {
    prisma.backupArtifact.findUnique.mockResolvedValue({
      id: 'art-2',
      fileName: 'export.zip',
      mimeType: 'application/zip',
      storageKey: 'k2',
      job: {
        scope: BackupScope.TENANT,
        churchId: 'church-b',
        trigger: BackupTrigger.TENANT_REQUEST,
        requestId: 'req-2',
        status: BackupJobStatus.SUCCESS,
      },
    });
    prisma.backupRequest.findUnique.mockResolvedValue({ status: 'APPROVED' });

    await expect(
      service.assertTenantArtifactAccess({ artifactId: 'art-2', churchId: 'church-a' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});