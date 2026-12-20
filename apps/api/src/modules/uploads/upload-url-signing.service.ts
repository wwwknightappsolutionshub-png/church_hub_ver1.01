import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  appendSignedUploadQuery,
  isProtectedUploadRelativePath,
  isPublicUploadRelativePath,
  parseUploadRelativePath,
  uploadSigningSecretFromEnv,
} from '../../common/security/upload-url-signing.util';

@Injectable()
export class UploadUrlSigningService implements OnModuleInit {
  private readonly logger = new Logger(UploadUrlSigningService.name);
  private secret: string | null = null;
  private publicBase = '';

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const env = process.env;
    this.secret = uploadSigningSecretFromEnv(env);
    const apiPublic =
      this.config.get<string>('API_PUBLIC_URL') ??
      this.config.get<string>('API_URL') ??
      'http://localhost:4000';
    this.publicBase = `${apiPublic.replace(/\/$/, '')}/api/v1/uploads`;

    const isProd = (env.NODE_ENV ?? '').toLowerCase() === 'production';
    if (isProd && !env.UPLOAD_URL_SIGNING_SECRET?.trim()) {
      throw new Error(
        'UPLOAD_URL_SIGNING_SECRET must be set to a strong value (≥32 chars) in production',
      );
    }
    if (!isProd && !env.UPLOAD_URL_SIGNING_SECRET?.trim()) {
      this.logger.warn(
        'UPLOAD_URL_SIGNING_SECRET missing — using dev-only upload signing fallback',
      );
    }
  }

  getPublicBase() {
    return this.publicBase;
  }

  signPublicUrlIfUpload(value: string | null | undefined): string | null | undefined {
    if (value == null || typeof value !== 'string') return value;
    if (!this.secret) return value;
    const rel = parseUploadRelativePath(value, this.publicBase);
    if (!rel || isPublicUploadRelativePath(rel) || !isProtectedUploadRelativePath(rel)) {
      return value;
    }
    return appendSignedUploadQuery(value, this.secret);
  }
}