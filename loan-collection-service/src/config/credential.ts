export function readCredential(value: string | undefined, plain: boolean) {
  if (!value) return value;
  if (plain) return value;
  try { return Buffer.from(value, 'base64').toString('utf8'); } catch { return value; }
}
