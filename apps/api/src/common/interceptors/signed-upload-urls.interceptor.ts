import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { UploadUrlSigningService } from '../../modules/uploads/upload-url-signing.service';

@Injectable()
export class SignedUploadUrlsInterceptor implements NestInterceptor {
  constructor(private readonly signing: UploadUrlSigningService) {}

  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map((data) => this.walk(data)));
  }

  private walk(value: unknown): unknown {
    if (value == null) return value;
    if (typeof value === 'string') {
      return this.signing.signPublicUrlIfUpload(value) ?? value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.walk(item));
    }
    if (value instanceof Date) return value;
    if (typeof value === 'bigint') return value;
    if (typeof value === 'object') {
      const record = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(record)) {
        out[key] = this.walk(child);
      }
      return out;
    }
    return value;
  }
}