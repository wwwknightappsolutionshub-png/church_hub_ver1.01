import {
  appendSignedUploadQuery,
  buildSignedUploadQuery,
  isProtectedUploadRelativePath,
  signUploadRelativePath,
  verifyUploadQuerySignature,
} from './upload-url-signing.util';

describe('upload URL signing', () => {
  const secret = 'test-upload-signing-secret-32chars!!';
  const rel = 'sermons/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/audio/file.mp3';

  it('marks sermon and profile trees as protected', () => {
    expect(isProtectedUploadRelativePath(rel)).toBe(true);
    expect(
      isProtectedUploadRelativePath(
        'churches/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/landing/hero.png',
      ),
    ).toBe(false);
  });

  it('verifies a valid signature and rejects tampering', () => {
    const q = buildSignedUploadQuery(rel, secret, 3600);
    const params = Object.fromEntries(new URLSearchParams(q));
    expect(verifyUploadQuerySignature(rel, params, secret)).toBe(true);
    expect(
      verifyUploadQuerySignature(
        'sermons/other-church/audio/file.mp3',
        params,
        secret,
      ),
    ).toBe(false);
  });

  it('appends query params to public URLs for protected paths', () => {
    const base = `http://localhost:4000/api/v1/uploads/${rel}`;
    const signed = appendSignedUploadQuery(base, secret);
    expect(signed).toContain('e=');
    expect(signed).toContain('s=');
    const { exp } = signUploadRelativePath(rel, secret, 60);
    expect(exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  it('does not sign auth fields (email, UUID challengeId)', () => {
    const email = 'kuti0985@gmail.com';
    const challengeId = 'a1b2c3d4-e5f6-4789-a012-3456789abcde';
    expect(appendSignedUploadQuery(email, secret)).toBe(email);
    expect(appendSignedUploadQuery(challengeId, secret)).toBe(challengeId);
  });
});