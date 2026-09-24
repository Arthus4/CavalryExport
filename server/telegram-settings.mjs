import { object, text, HttpError } from './byoc/http.mjs';
export function telegramSettings(value) {
  if (value === null) return null;
  object(value, ['allowedUsers', 'token']);
  if (typeof value.allowedUsers !== 'string' || value.allowedUsers.length > 1000)
    throw new HttpError(400, 'Invalid Telegram user IDs.');
  const users = [
    ...new Set(
      value.allowedUsers
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ];
  if (!users.length || users.some((id) => !/^\d{1,20}$/.test(id)))
    throw new HttpError(400, 'Enter explicit Telegram user IDs.');
  return { allowedUsers: users.join(','), token: text(value.token, 4096) };
}
