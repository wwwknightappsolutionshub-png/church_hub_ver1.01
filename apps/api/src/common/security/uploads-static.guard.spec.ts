import type { Request, Response } from 'express';
import { uploadsStaticGuard } from './uploads-static.guard';

describe('uploadsStaticGuard', () => {
  function run(path: string) {
    const next = jest.fn();
    const end = jest.fn();
    const res = { status: jest.fn(() => ({ end })) } as unknown as Response;
    uploadsStaticGuard({ path, query: {} } as Request, res, next);
    return { next, res, end };
  }

  it('blocks path traversal segments', () => {
    const { next, res, end } = run('/sermons/../../../etc/passwd');
    expect(res.status).toHaveBeenCalledWith(400);
    expect(end).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('allows public church landing assets', () => {
    const churchId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const { next } = run(`/churches/${churchId}/landing/hero/photo.jpg`);
    expect(next).toHaveBeenCalled();
  });

  it('blocks protected uploads without a signature in production', () => {
    const prevNode = process.env.NODE_ENV;
    const prevSecret = process.env.UPLOAD_URL_SIGNING_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.UPLOAD_URL_SIGNING_SECRET = 'prod-upload-signing-secret-32c!!';
    try {
      const { next, res, end } = run(
        '/sermons/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/audio/track.mp3',
      );
      expect(res.status).toHaveBeenCalledWith(403);
      expect(end).toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = prevNode;
      process.env.UPLOAD_URL_SIGNING_SECRET = prevSecret;
    }
  });
});