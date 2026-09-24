import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
process.env.PLAYWRIGHT_BROWSERS_PATH = join(root, '.cache', 'playwright');
// A desktop installation is independent of the host's server enrollment.
for (const key of ['NODE_UPDATES_DIR', 'UPDATE_PUBLIC_KEY_FILE', 'HERMES_MCP_TOKEN_FILE'])
  delete process.env[key];
const { startDesktop } = await import('../server/desktop.mjs');
let app;
try {
  const config = JSON.parse(
    await new Promise((done, reject) => {
      let input = '';
      process.stdin.setEncoding('utf8');
      const receive = (chunk) => {
        input += chunk;
        if (input.length > 8192) {
          reject(Error('Invalid desktop configuration.'));
          process.stdin.off('data', receive);
        } else if (input.includes('\n')) {
          process.stdin.off('data', receive);
          done(input.slice(0, input.indexOf('\n')));
        }
      };
      process.stdin.on('data', receive);
      process.stdin.once('error', reject);
    }),
  );
  app = await startDesktop(config);
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await app.close();
    process.exit(0);
  };
  process.stdin.on('data', () => void stop());
  process.stdin.on('end', () => void stop());
  if (process.stdin.readableEnded) {
    await stop();
  }
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
  // Private readiness pipe to the launcher; sign-in happens on the central platform.
  process.stdout.write(JSON.stringify({ event: 'ready', url: app.activationUrl }) + '\n');
} catch (e) {
  process.stderr.write(e.message + '\n');
  await app?.close();
  process.exitCode = 1;
  process.stdin.destroy();
}
