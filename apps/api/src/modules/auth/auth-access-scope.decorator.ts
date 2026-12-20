import { SetMetadata } from '@nestjs/common';

export const AUTH_ACCESS_SCOPE_KEY = 'authAccessScope';

export type AuthAccessScope =
  | 'login'
  | 'login-2fa'
  | 'register-start'
  | 'register-verify'
  | 'forgot-password'
  | 'reset-password'
  | 'reset-validate'
  | 'reset-resend'
  | 'magic-link'
  | 'platform-magic-link'
  | 'magic-consume'
  | 'refresh'
  | 'logout'
  | 'change-password'
  | 'trial-redeem'
  | 'help-request'
  | 'welcome-back-probe';

export const AuthAccessScope = (scope: AuthAccessScope) =>
  SetMetadata(AUTH_ACCESS_SCOPE_KEY, scope);