import { httpsOrigin, id, text } from './http.mjs';
export function cloudInit(config) {
  if (!id(config.nodeId) || !/^[a-f0-9]{64}$/.test(config.token))
    throw Error('Invalid enrollment.');
  httpsOrigin(config.controlPlane);
  httpsOrigin(config.origin);
  text(config.owner, 254);
  const image = config.manifest.components.node.image;
  if (!/^[a-z0-9][a-z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(image)) throw Error('Digest required.');
  const payload = Buffer.from(JSON.stringify(config)).toString('base64');
  // No control-plane SSH key, no SSH credentials, no curl|sh or unverified archive.
  return (
    '#cloud-config\npackage_update: true\npackages:\n  - docker.io\n  - docker-compose-v2\nwrite_files:\n  - path: /root/cavalry-enrollment.json\n    permissions: "0600"\n    encoding: b64\n    content: ' +
    payload +
    '\nruncmd:\n  - [systemctl, enable, --now, docker]\n  - [mkdir, -p, /opt/cavalry-node]\n  - [docker, run, --rm, --user, "0:0", -v, "/opt/cavalry-node:/install", -v, "/root/cavalry-enrollment.json:/config.json:ro", ' +
    image +
    ', node, scripts/install-node.mjs, /config.json]\n  - [sh, -c, "cd /opt/cavalry-node && sh install-service.sh"]\n  - [rm, -f, /root/cavalry-enrollment.json]\n'
  );
}
