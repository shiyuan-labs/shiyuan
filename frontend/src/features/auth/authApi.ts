import { http } from '../../shared/api/http';
import type { UserSession } from './authStore';


export type CaptchaChallenge = {
  challengeId: string;
  mode: 'slider' | 'image';
  background?: string | null;
  piece?: string | null;
  image?: string | null;
  width: number;
  height: number;
  pieceSize: number;
  pieceY: number;
  expiresInSeconds: number;
  enabled?: boolean;
};

export async function requestCaptcha(scope: string, account: string): Promise<CaptchaChallenge> {
  const { data } = await http.post<CaptchaChallenge>('/auth/captcha', { scope, account });
  return data;
}

export type LoginUserInput = {
  account: string;
  password: string;
  secondaryCode?: string;
  captchaChallengeId?: string;
  captchaAnswer?: string;
};

export type RegisterUserInput = {
  name: string;
  account: string;
  password: string;
  verificationCode: string;
  acceptedTerms: boolean;
  captchaChallengeId?: string;
  captchaAnswer?: string;
};

export type VerificationCodeResponse = {
  sent: boolean;
  expiresInSeconds: number;
  cooldownSeconds: number;
  devCode?: string | null;
};

export type VerificationPurpose = 'register' | 'reset';

export type ResetPasswordInput = {
  account: string;
  verificationCode: string;
  newPassword: string;
};

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
};

export type DeactivateAccountInput = {
  password: string;
  confirm: boolean;
};

export async function requestVerificationCode(
  account: string,
  purpose: VerificationPurpose = 'register',
): Promise<VerificationCodeResponse> {
  const { data } = await http.post<VerificationCodeResponse>('/auth/verification-code', {
    email: account,
    purpose,
  });
  return data;
}

export async function requestPasswordResetCode(account: string): Promise<VerificationCodeResponse> {
  return requestVerificationCode(account, 'reset');
}

export async function resetPassword(input: ResetPasswordInput): Promise<{ message: string }> {
  const { data } = await http.post<{ message: string }>('/auth/password-reset/confirm', {
    email: input.account,
    verificationCode: input.verificationCode,
    newPassword: input.newPassword,
  });
  return data;
}

export async function changePassword(input: ChangePasswordInput): Promise<{ message: string }> {
  const { data } = await http.post<{ message: string }>('/account/change-password', {
    currentPassword: input.currentPassword,
    newPassword: input.newPassword,
  });
  return data;
}

export async function deactivateAccount(input: DeactivateAccountInput): Promise<{ message: string }> {
  const { data } = await http.post<{ message: string }>('/account/deactivate', {
    password: input.password,
    confirm: input.confirm,
  });
  return data;
}

export async function loginUser(input: LoginUserInput): Promise<UserSession> {
  const { data } = await http.post<UserSession>('/auth/login', {
    email: input.account,
    password: input.password,
    ...(input.secondaryCode ? { secondaryCode: input.secondaryCode } : {}),
    ...(input.captchaChallengeId && input.captchaAnswer
      ? { captchaChallengeId: input.captchaChallengeId, captchaAnswer: input.captchaAnswer }
      : {}),
  });
  return data;
}

export async function requestAdminLoginCode(email: string): Promise<VerificationCodeResponse> {
  const { data } = await http.post<VerificationCodeResponse>('/auth/admin-verification-code', { email });
  return data;
}

export async function requestLoginCode(email: string): Promise<VerificationCodeResponse> {
  const { data } = await http.post<VerificationCodeResponse>('/auth/login-verification-code', { email });
  return data;
}

export async function loginWithCode(input: {
  account: string;
  verificationCode: string;
  captchaChallengeId?: string;
  captchaAnswer?: string;
}): Promise<UserSession> {
  const { data } = await http.post<UserSession>('/auth/login-with-code', {
    email: input.account,
    verificationCode: input.verificationCode,
    ...(input.captchaChallengeId && input.captchaAnswer
      ? { captchaChallengeId: input.captchaChallengeId, captchaAnswer: input.captchaAnswer }
      : {}),
  });
  return data;
}

export async function registerUser(input: RegisterUserInput): Promise<UserSession> {
  const { data } = await http.post<UserSession>('/auth/register', {
    name: input.name,
    email: input.account,
    password: input.password,
    verificationCode: input.verificationCode,
    acceptedTerms: input.acceptedTerms,
    ...(input.captchaChallengeId && input.captchaAnswer
      ? { captchaChallengeId: input.captchaChallengeId, captchaAnswer: input.captchaAnswer }
      : {}),
  });
  return data;
}
