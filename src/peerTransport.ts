// Authenticated WebRTC data channels; media never passes through signaling.
export const localDataRoute = (path: string) =>
  path === '/api/deployment' ||
  /^\/api\/(projects|exports|sequences)(\/|$)/.test(path) ||
  ['/api/montage-exports', '/api/account/bots', '/api/hermes/studio', '/api/hermes/mcp'].includes(
    path,
  );
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function gather(pc: RTCPeerConnection) {
  const until = Date.now() + 8000;
  while (pc.iceGatheringState !== 'complete' && Date.now() < until) await delay(50);
  return pc.localDescription!.toJSON();
}
async function sendBytes(channel: RTCDataChannel, data: Uint8Array) {
  for (let offset = 0; offset < data.length; offset += 16384) {
    const until = Date.now() + 30000;
    while (channel.bufferedAmount > 262144) {
      if (channel.readyState !== 'open' || Date.now() > until)
        throw Error('Direct connection stalled.');
      await delay(10);
    }
    if (channel.readyState !== 'open') throw Error('Desktop disconnected.');
    channel.send(data.slice(offset, offset + 16384));
  }
}
export function serveChannel(
  channel: RTCDataChannel,
  {
    origin = location.origin,
    requestFetch = fetch,
  }: {
    origin?: string;
    requestFetch?: typeof fetch;
  } = {},
) {
  channel.binaryType = 'arraybuffer';
  let request: {
      path: string;
      method: string;
      headers: Record<string, string>;
    } | null = null,
    ended = false,
    size = 0;
  const chunks: ArrayBuffer[] = [];
  const abort = new AbortController();
  const timeout = setTimeout(() => channel.close(), 120000);
  channel.onclose = () => {
    clearTimeout(timeout);
    abort.abort();
  };
  const fail = () => {
    if (channel.readyState === 'open')
      channel.send(JSON.stringify({ error: 'Local request rejected.' }));
    channel.close();
  };
  channel.onmessage = (event) => {
    if (ended) return;
    if (event.data instanceof ArrayBuffer) {
      size += event.data.byteLength;
      if (!request || size > 250000000) {
        fail();
        return;
      }
      chunks.push(event.data);
      return;
    }
    try {
      const message = JSON.parse(event.data);
      if (!request) {
        const url = new URL(message.path, origin);
        if (
          url.origin !== origin ||
          url.hash ||
          !localDataRoute(url.pathname) ||
          !['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(message.method)
        )
          throw Error();
        const headers: Record<string, string> = {};
        for (const key of ['content-type', 'range', 'if-range', 'x-file-name', 'x-media-type'])
          if (typeof message.headers?.[key] === 'string') headers[key] = message.headers[key];
        request = {
          path: url.pathname + url.search,
          method: message.method,
          headers,
        };
        return;
      }
      if (message.end !== true) throw Error();
      ended = true;
      void (async () => {
        const response = await requestFetch(request!.path, {
          method: request!.method,
          headers: request!.headers,
          body: ['GET', 'HEAD'].includes(request!.method) ? undefined : new Blob(chunks),
          redirect: 'error',
          signal: abort.signal,
        });
        chunks.length = 0;
        const headers: Record<string, string> = {};
        for (const key of [
          'content-type',
          'content-length',
          'content-range',
          'accept-ranges',
          'content-disposition',
        ]) {
          const value = response.headers.get(key);
          if (value) headers[key] = value;
        }
        channel.send(JSON.stringify({ status: response.status, headers }));
        const reader = response.body?.getReader();
        if (reader)
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              await sendBytes(channel, value);
            }
          } finally {
            await reader.cancel().catch(() => {});
          }
        channel.send(JSON.stringify({ end: true }));
        clearTimeout(timeout);
      })().catch(fail);
    } catch {
      fail();
    }
  };
}
export function peerFetch(
  pc: RTCPeerConnection,
  path: string,
  method: string,
  headers: Record<string, string>,
  body?: ArrayBuffer,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    if (pc.connectionState !== 'connected') {
      reject(Error('Desktop is disconnected.'));
      return;
    }
    const channel = pc.createDataChannel('request:' + crypto.randomUUID());
    channel.binaryType = 'arraybuffer';
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined,
      done = false,
      received = false;
    const timeout = setTimeout(() => fail(Error('Desktop did not respond.')), 120000);
    const fail = (error: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      controller?.error(error);
      reject(error);
      channel.close();
    };
    channel.onopen = () =>
      void (async () => {
        channel.send(JSON.stringify({ path, method, headers }));
        if (body) await sendBytes(channel, new Uint8Array(body));
        channel.send(JSON.stringify({ end: true }));
      })().catch(fail);
    channel.onerror = () => fail(Error('Direct connection failed.'));
    channel.onclose = () => {
      if (!done) fail(Error('Desktop disconnected.'));
    };
    channel.onmessage = (event) => {
      try {
        if (event.data instanceof ArrayBuffer) {
          if (!received) throw Error('Invalid response.');
          controller?.enqueue(new Uint8Array(event.data));
          return;
        }
        const data = JSON.parse(event.data);
        if (data.error) throw Error(data.error);
        if (data.end) {
          done = true;
          clearTimeout(timeout);
          controller?.close();
          channel.close();
          return;
        }
        if (received || !Number.isInteger(data.status) || data.status < 200 || data.status > 599)
          throw Error('Invalid response.');
        received = true;
        const stream = new ReadableStream<Uint8Array>({
          start(c) {
            controller = c;
          },
          cancel() {
            done = true;
            clearTimeout(timeout);
            channel.close();
          },
        });
        resolve(
          new Response(method === 'HEAD' || [204, 205, 304].includes(data.status) ? null : stream, {
            status: data.status,
            headers: data.headers,
          }),
        );
      } catch (e) {
        fail(e instanceof Error ? e : Error('Invalid response.'));
      }
    };
  });
}
