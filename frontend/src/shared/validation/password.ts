export const PASSWORD_HINT = '8–128 位，需包含英文字母、数字和常用标点符号';

const PUNCTUATION = '!@#$%^&*()-_=+[]{};:,.?/|~';

export function validatePassword(password: string): string | null {
  if (!password) return '密码不能为空';
  if (password.length < 8) return '密码至少 8 位';
  if (password.length > 128) return '密码不能超过 128 位';
  if (!/[A-Za-z]/.test(password)) return '密码必须包含英文字母';
  if (!/[0-9]/.test(password)) return '密码必须包含数字';
  if (![...password].some((character) => PUNCTUATION.includes(character))) return '密码必须包含常用标点符号';
  return null;
}
