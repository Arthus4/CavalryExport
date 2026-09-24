import { requestJSON } from './network.mjs';
import { HttpError, text, object } from './http.mjs';
export const providers = [
  {
    id: 'hetzner',
    name: 'Hetzner Cloud',
    auth: 'project-token',
    create: true,
    docs: 'https://docs.hetzner.cloud/reference/cloud',
  },
  {
    id: 'digitalocean',
    name: 'DigitalOcean',
    auth: 'oauth-or-scoped-token',
    create: false,
    docs: 'https://docs.digitalocean.com/reference/api/oauth/',
  },
  {
    id: 'ovhcloud',
    name: 'OVHcloud',
    auth: 'provider-specific-delegation',
    create: false,
    docs: 'https://api.ovh.com/',
  },
  {
    id: 'linux',
    name: 'Own Linux server',
    auth: 'local-install',
    create: false,
  },
  { id: 'docker', name: 'Manual Docker', auth: 'local-install', create: false },
];
export function hetzner(fetchJSON = requestJSON) {
  const origin = 'https://api.hetzner.cloud';
  const call = (token, path, method = 'GET', value) => {
    if (!/^[a-zA-Z0-9_-]{20,200}$/.test(token)) throw new HttpError(400, 'Invalid cloud token.');
    return fetchJSON(origin + '/v1' + path, {
      allowedOrigin: origin,
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      ...(value ? { data: JSON.stringify(value) } : {}),
    });
  };
  return {
    async catalog(token) {
      const [types, locations] = await Promise.all([
        call(token, '/server_types'),
        call(token, '/locations'),
      ]);
      return {
        types: types.server_types
          .filter((t) => t.architecture === 'x86' && !t.deprecated)
          .map((t) => ({
            name: t.name,
            description: t.description,
            memory: t.memory,
            prices: t.prices,
          })),
        locations: locations.locations.map((l) => ({
          name: l.name,
          description: l.description,
        })),
      };
    },
    async create(token, input, userData) {
      object(input, ['name', 'serverType', 'location', 'sshKeyIds', 'acceptProviderBilling']);
      if (input.acceptProviderBilling !== true)
        throw new HttpError(400, 'Confirm direct provider billing.');
      for (const key of ['name', 'serverType', 'location'])
        if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(text(input[key], 63)))
          throw new HttpError(400, 'Invalid server configuration.');
      if (
        !Array.isArray(input.sshKeyIds) ||
        !input.sshKeyIds.length ||
        input.sshKeyIds.some((k) => !Number.isSafeInteger(k) || k <= 0)
      )
        throw new HttpError(400, 'Provide your own SSH key IDs.');
      const result = await call(token, '/servers', 'POST', {
        name: input.name,
        server_type: input.serverType,
        location: input.location,
        image: 'ubuntu-24.04',
        ssh_keys: input.sshKeyIds,
        user_data: userData,
        start_after_create: true,
        labels: { 'managed-by': 'cavalry-byoc' },
      });
      return {
        providerId: String(result.server.id),
        ipv4: result.server.public_net?.ipv4?.ip ?? null,
      };
    },
  };
}
