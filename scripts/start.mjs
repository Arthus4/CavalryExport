try {
  process.loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const server = await (await import('../server/index.mjs')).createApp();
server.listen(Number(process.env.API_PORT || 3001), process.env.HOST || '127.0.0.1', () =>
  console.log('Cavalry cloud server listening.'),
);
