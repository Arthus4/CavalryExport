import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

// Preserve the original workspace; other verified accounts get separate databases.
export async function workspaceForAccount(root, platform, email) {
  email = email.trim().toLowerCase();
  let saved;
  try {
    saved = JSON.parse(await readFile(join(root, 'desktop-owner'), 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (!saved || (saved.email === email && (!saved.platform || saved.platform === platform)))
    return root;
  return join(
    root,
    'accounts',
    createHash('sha256')
      .update(platform + '\0' + email)
      .digest('hex'),
  );
}
