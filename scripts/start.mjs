try {
  process.loadEnvFile();
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const mode = process.env.CAVALRY_MODE || 'cloud';
if (!['standalone', 'node', 'cloud', 'control-plane'].includes(mode))
  throw Error('Invalid CAVALRY_MODE.');
const server =
  mode === 'control-plane'
    ? await (await import('../server/byoc/control-plane.mjs')).createControlPlane()
    : await (await import('../server/index.mjs')).createApp({ mode });
server.listen(Number(process.env.API_PORT || 3001), process.env.HOST || '127.0.0.1', () =>
  console.log('Cavalry ' + mode + ' listening.'),
);
