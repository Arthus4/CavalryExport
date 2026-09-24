import Toast from './Toast';
import { AppHeader } from './UI';
import Brand from './Brand';
import { useContext, useEffect, useState } from 'react';
import { AccountContext } from './AccountContext';
import { api } from './templates/Catalog';
import DesktopSessions from './DesktopSessions';
import LocalCompanion from './LocalWorkspacePanel';
import './self-hosted.css';
// Server hosting is retained for a later release, but is not offered to clients.
const offerServerHosting = false;
type NodeInfo = {
  id: string;
  name: string;
  provider: string;
  status: string;
  origin?: string;
  version?: string;
  lastSeen?: number;
  revoked?: boolean;
};
type Release = {
  version: string;
  sequence: number;
  components: { node: { image: string } };
  templates: { id: string; version: string }[];
};
type Enrollment = {
  nodeId: string;
  token: string;
  controlPlane: string;
  publicKey: string;
};
export default function SelfHosted({
  onClose,
  embedded = false,
}: {
  onClose?: () => void;
  embedded?: boolean;
}) {
  const Container = embedded ? 'div' : 'main';
  const account = useContext(AccountContext);
  const [packages, setPackages] = useState<
      {
        platform: string;
        url: string;
        version: string;
        sha256: string;
        signed: boolean;
      }[]
    >([]),
    [packageError, setPackageError] = useState(false);
  const [desktop, setDesktop] = useState(false),
    [companion, setCompanion] = useState(false);
  useEffect(() => {
    void api<{ packages: typeof packages }>('/api/distributions')
      .then((d) => setPackages(d.packages))
      .catch(() => setPackageError(true));
  }, []);
  const [showSetup, setShowSetup] = useState(false),
    [loading, setLoading] = useState(true),
    [loadFailed, setLoadFailed] = useState(false);
  const [envelope, setEnvelope] = useState<unknown>(null);
  const [nodes, setNodes] = useState<NodeInfo[]>([]),
    [release, setRelease] = useState<Release | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [enabled, setEnabled] = useState(false);
  const [name, setName] = useState('My Cavalry Node'),
    [provider, setProvider] = useState('linux'),
    [origin, setOrigin] = useState(''),
    [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [cloudToken, setCloudToken] = useState(''),
    [serverType, setServerType] = useState(''),
    [location, setLocation] = useState(''),
    [sshKeys, setSSHKeys] = useState(''),
    [billing, setBilling] = useState(false);
  const [catalog, setCatalog] = useState<{
    types: {
      name: string;
      description: string;
      prices: {
        location: string;
        price_monthly: { gross: string };
        price_hourly: { gross: string };
      }[];
    }[];
    locations: { name: string; description: string }[];
  } | null>(null);
  const [accounts, setAccounts] = useState<{ email: string; status: string }[]>([]),
    [inviteEmail, setInviteEmail] = useState(''),
    [invite, setInvite] = useState(''),
    [audience, setAudience] = useState('');
  const [projects, setProjects] = useState<
      {
        id: string;
        nodeId: string;
        name: string;
      }[]
    >([]),
    [projectName, setProjectName] = useState(''),
    [projectNode, setProjectNode] = useState('');
  async function refresh() {
    setLoading(true);
    setLoadFailed(false);
    setRelease(null);
    setEnvelope(null);
    try {
      const d = await api<{
        mode: string;
        desktop?: boolean;
        selfHosted?: boolean;
        companion?: boolean;
        browserCompanion?: boolean;
        remoteCompanion?: boolean;
      }>('/api/deployment');
      setDesktop(d.desktop === true && !d.browserCompanion && !d.remoteCompanion);
      setCompanion(d.companion === true);
      const ready = offerServerHosting && (d.mode === 'control-plane' || d.selfHosted === true);
      setEnabled(ready);
      if (!ready) {
        setEnrollment(null);
        return;
      }
      const [n, r, p] = await Promise.all([
        api<{ nodes: NodeInfo[] }>('/api/control/nodes'),
        api<{ release: Release | null; envelope: unknown }>('/api/control/releases'),
        api<{ projects: { id: string; nodeId: string; name: string }[] }>('/api/control/projects'),
      ]);
      setNodes(n.nodes);
      setRelease(r.release);
      setEnvelope(r.envelope);
      setProjects(p.projects);
      if (account.owner) {
        const a = await api<{ accounts: { email: string; status: string }[] }>(
          '/api/auth/accounts',
        );
        setAccounts(a.accounts);
      }
    } catch (e) {
      setLoadFailed(true);
      throw e;
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh().catch((e) => setError(e.message));
  }, []);
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  }
  async function add() {
    if (!enabled || !release || loading || loadFailed) return;
    const result = await api<{ enrollment: Enrollment }>('/api/control/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, provider }),
    });
    setEnrollment(result.enrollment);
    await refresh();
  }
  function download() {
    if (!enrollment || !release) return;
    const config = {
      ...enrollment,
      origin,
      owner: account.email,
      manifest: release,
      envelope,
    };
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(config, null, 2)], {
          type: 'application/json',
        }),
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = 'cavalry-enrollment.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <Container className={'self-hosted-page' + (embedded ? ' self-hosted-embedded' : ' ui-page')}>
      {!embedded && (
        <AppHeader>
          <Brand />
          {onClose ? (
            <button onClick={onClose}>Back to Studio</button>
          ) : (
            <button onClick={account.logout}>Sign out</button>
          )}
        </AppHeader>
      )}
      {!embedded && <h1>Self-hosted</h1>}
      <p className="self-hosted-intro">
        {companion
          ? 'You are using your hosted Cavalry platform. Montages are saved to your account; media and renders stay on your computer.'
          : desktop
            ? 'Your Studio is running on this computer. Projects, media and renders stay in your local workspace.'
            : 'Keep using the hosted Studio, or use Cavalry Export to keep working files and rendering on your computer. Montages are saved to your account; media and renders stay on your computer.'}
      </p>
      {!loading && !desktop && <LocalCompanion />}
      {!loading && (!desktop || companion) && <DesktopSessions />}

      <div className="self-hosted-grid" aria-label="Download Cavalry Export">
        {[
          {
            id: 'windows-app',
            title: 'Cavalry Export · Windows',
            description:
              'Sign in through your browser and choose your working folder. Use the hosted Studio with media and rendering on your computer. Montages are saved to your account.',
            label: 'Download Windows installer',
          },
        ].map((method) => {
          const item = packages.find((p) => p.platform === method.id);
          return (
            <article key={method.id}>
              <h3>{method.title}</h3>
              <p>{method.description}</p>
              {item ? (
                <>
                  <a className="self-hosted-download" href={item.url} download>
                    {method.label}
                  </a>
                  <small>
                    Version {item.version}
                    {!item.signed ? ' · Development build, not digitally signed' : ''}
                  </small>
                  <details>
                    <summary>Verify download</summary>
                    <code className="self-hosted-secret">SHA-256: {item.sha256}</code>
                  </details>
                </>
              ) : (
                <p role="status">
                  {packageError
                    ? 'Downloads could not be loaded. Reload this page to retry.'
                    : 'The platform owner has not published this download yet.'}
                </p>
              )}
            </article>
          );
        })}
      </div>
      <p>
        Install Cavalry, then sign in with your central account. Configure Nous, your model and
        messaging from My Account → Assistants. Uninstalling through Windows removes Cavalry and its
        managed local files.
      </p>
      {offerServerHosting && (
        <details className="self-hosted-advanced">
          <summary>Advanced · Cloud servers and managed updates</summary>
          {error && <Toast message={error} />}
          <div className="self-hosted-section-heading">
            <h2>Your servers</h2>
            <button
              className="primary"
              aria-expanded={showSetup}
              aria-controls="server-setup"
              disabled={loading}
              onClick={() => setShowSetup((v) => !v)}
            >
              {showSetup ? 'Close setup' : 'Add a server'}
            </button>
          </div>
          {loading ? (
            <p role="status">Checking server availability…</p>
          ) : loadFailed ? (
            <p role="status">
              Server availability could not be checked. Try again before continuing.
            </p>
          ) : !enabled ? (
            <div className="self-hosted-availability" role="status">
              <strong>Server creation is not activated yet</strong>
              <p>
                {account.owner
                  ? 'Activate server registration on this platform, then publish an installation version for your clients.'
                  : 'The studio owner needs to activate server creation on this platform. You can choose your installation method below, but installation is not available yet.'}
              </p>
              {account.owner && (
                <details>
                  <summary>Platform setup</summary>
                  <p>
                    Configure <code>SELF_HOSTED_ENABLED=true</code>, a public HTTPS{' '}
                    <code>CONTROL_PLANE_URL</code> and <code>UPDATE_PUBLIC_KEY_FILE</code>, then
                    restart the service. Publish a signed release for each client who needs an
                    installation.
                  </p>
                </details>
              )}
            </div>
          ) : !release ? (
            <div className="self-hosted-availability" role="status">
              <strong>Waiting for an installation version</strong>
              <p>
                {account.owner
                  ? 'Publish a signed release for this account in Clients & releases below.'
                  : 'Server registration is enabled. Ask the studio owner to make an installation version available for your account.'}
              </p>
            </div>
          ) : null}
          <button disabled={loading || busy} onClick={() => void action(refresh)}>
            Check availability
          </button>
          {enabled && !loading && !loadFailed && (
            <>
              <section aria-label="Registered servers">
                <div className="self-hosted-grid">
                  {nodes
                    .filter((n) => !n.revoked)
                    .map((n) => (
                      <article key={n.id}>
                        <h3>{n.name}</h3>
                        <p>
                          {n.provider} · {n.status}
                        </p>
                        {n.version && <small>Version {n.version}</small>}
                        {n.origin && (
                          <a href={n.origin} target="_blank" rel="noreferrer">
                            Open this Node
                          </a>
                        )}
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                'Disconnect this Node from updates? Its VPS and data will remain on your server.',
                              )
                            )
                              void action(async () => {
                                await api('/api/control/nodes/' + n.id + '/revoke', {
                                  method: 'POST',
                                });
                                await refresh();
                              });
                          }}
                        >
                          Disconnect
                        </button>
                      </article>
                    ))}
                </div>
                {!nodes.length && <p>No server connected yet.</p>}
              </section>
            </>
          )}
          {showSetup && (
            <section id="server-setup" aria-label="Server setup">
              <h2>Set up your server</h2>
              <p>Choose where to install Cavalry. Your provider bills you directly.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void action(add);
                }}
              >
                <fieldset className="self-hosted-methods" disabled={busy}>
                  <legend>Installation method</legend>
                  {[
                    {
                      id: 'hetzner',
                      title: 'Create a VPS',
                      description: 'Create a server in your own Hetzner Cloud account.',
                    },
                    {
                      id: 'linux',
                      title: 'Use my Linux server',
                      description: 'Connect an existing server from any hosting provider.',
                    },
                    {
                      id: 'docker',
                      title: 'Install with Docker',
                      description: 'Install the stack yourself on your own Linux machine.',
                    },
                  ].map((method) => (
                    <label key={method.id} data-selected={provider === method.id}>
                      <input
                        type="radio"
                        name="installation-method"
                        value={method.id}
                        checked={provider === method.id}
                        onChange={() => {
                          setProvider(method.id);
                          setEnrollment(null);
                          setCloudToken('');
                          setCatalog(null);
                          setServerType('');
                          setLocation('');
                          setBilling(false);
                        }}
                      />
                      <span>
                        <strong>{method.title}</strong>
                        <small>{method.description}</small>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <div className="self-hosted-fields">
                  <label>
                    Server name
                    <input
                      required
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    Node URL
                    <input
                      required
                      type="url"
                      placeholder="https://studio.your-domain.com"
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                    />
                  </label>
                </div>
                <p>
                  For an existing OVHcloud, DigitalOcean or other VPS, choose “My Linux server”.
                  Automatic provisioning currently supports Hetzner. Your provider bills you
                  directly.
                </p>
                <button
                  className="primary"
                  disabled={busy || loading || loadFailed || !enabled || !release}
                  aria-describedby="server-installation-status"
                >
                  Prepare installation
                </button>
                <p id="server-installation-status">
                  {loading
                    ? 'Checking availability…'
                    : loadFailed
                      ? 'Check availability again before continuing.'
                      : !enabled
                        ? 'Installation will become available when the studio owner activates server creation.'
                        : !release
                          ? 'An installation version must be made available for your account first.'
                          : 'Next: ' +
                            (provider === 'hetzner'
                              ? 'connect your Hetzner account and choose your VPS.'
                              : 'download your private installation file and follow the server instructions.')}
                </p>
              </form>
              {enrollment && release && (
                <div className="self-hosted-install">
                  {provider !== 'hetzner' && (
                    <>
                      <h3>Install on your server</h3>
                      <p>
                        Point your Node domain to the server. Download the enrollment file and keep
                        it private; it expires after one hour.
                      </p>
                      <button onClick={download}>Download private enrollment file</button>
                      <pre>
                        {'mkdir -p cavalry-node\ndocker run --rm --user 0:0 \\\n  -v "$PWD/cavalry-node:/install" \\\n  -v "$PWD/cavalry-enrollment.json:/config.json:ro" \\\n  ' +
                          release.components.node.image +
                          ' \\\n  node scripts/install-node.mjs /config.json\ncd cavalry-node\nsh start-node.sh'}
                      </pre>
                      <p>
                        Open the private link in <code>owner-activation.txt</code> on your server.
                        No SSH access is granted to Cavalry.
                      </p>
                    </>
                  )}
                  {provider === 'hetzner' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void action(async () => {
                          try {
                            await api('/api/control/nodes/' + enrollment.nodeId + '/provision', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                token: cloudToken,
                                enrollmentToken: enrollment.token,
                                nodeOrigin: origin,
                                config: {
                                  name: name.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                                  serverType,
                                  location,
                                  sshKeyIds: sshKeys.split(',').map(Number),
                                  acceptProviderBilling: billing,
                                },
                              }),
                            });
                          } finally {
                            setCloudToken('');
                          }
                          await refresh();
                        });
                      }}
                    >
                      <h3>Create in your Hetzner account</h3>
                      <p>
                        Use a temporary read/write token from a dedicated Hetzner project. It is
                        used for this request and is not stored. Revoke it afterwards.
                      </p>
                      <label>
                        Project API token
                        <input
                          type="password"
                          autoComplete="off"
                          required
                          value={cloudToken}
                          onChange={(e) => setCloudToken(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busy || !cloudToken}
                        onClick={() =>
                          void action(async () =>
                            setCatalog(
                              await api('/api/control/hetzner/catalog', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ token: cloudToken }),
                              }),
                            ),
                          )
                        }
                      >
                        Load server options
                      </button>
                      {catalog && (
                        <>
                          <label>
                            Server type
                            <select
                              required
                              value={serverType}
                              onChange={(e) => setServerType(e.target.value)}
                            >
                              <option value="">Choose a type</option>
                              {catalog.types.map((t) => (
                                <option key={t.name} value={t.name}>
                                  {t.name} · {t.description}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Location
                            <select
                              required
                              value={location}
                              onChange={(e) => setLocation(e.target.value)}
                            >
                              <option value="">Choose a location</option>
                              {catalog.locations.map((l) => (
                                <option key={l.name} value={l.name}>
                                  {l.description}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}
                      {catalog?.types
                        .find((t) => t.name === serverType)
                        ?.prices.filter((p) => p.location === location)
                        .map((p) => (
                          <p key={p.location}>
                            Provider quote: €{p.price_hourly.gross}/hour, capped at €
                            {p.price_monthly.gross}/month for this server type. Additional services
                            and IPs may be billed separately.
                          </p>
                        ))}
                      <label>
                        Your Hetzner SSH key IDs
                        <input
                          required
                          placeholder="12345,67890"
                          value={sshKeys}
                          onChange={(e) => setSSHKeys(e.target.value)}
                        />
                      </label>
                      <label className="self-hosted-check">
                        <input
                          type="checkbox"
                          required
                          checked={billing}
                          onChange={(e) => setBilling(e.target.checked)}
                        />
                        I confirm creation of a paid VPS in my own account, billed directly by
                        Hetzner at its current rates.
                      </label>
                      <button
                        className="primary"
                        disabled={busy || !billing || !serverType || !location}
                      >
                        Create my VPS and install Node
                      </button>
                    </form>
                  )}
                </div>
              )}
            </section>
          )}
          {enabled && !loading && !loadFailed && (
            <>
              <section>
                <h2>Project directory</h2>
                <p>
                  Optional project names and server assignments only. Media and montage contents
                  stay on the Node.
                </p>
                {projects.map((p) => (
                  <p key={p.id}>
                    {p.name} · {nodes.find((n) => n.id === p.nodeId)?.name ?? 'Disconnected Node'}
                  </p>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action(async () => {
                      await api('/api/control/projects', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          nodeId: projectNode,
                          name: projectName,
                        }),
                      });
                      setProjectName('');
                      await refresh();
                    });
                  }}
                >
                  <label>
                    Project name
                    <input
                      required
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                    />
                  </label>
                  <label>
                    Server
                    <select
                      required
                      value={projectNode}
                      onChange={(e) => setProjectNode(e.target.value)}
                    >
                      <option value="">Choose a server</option>
                      {nodes
                        .filter((n) => !n.revoked)
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button disabled={busy}>Add to directory</button>
                </form>
              </section>
              {account.owner && (
                <section>
                  <h2>Clients & releases</h2>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void action(async () => {
                        const r = await api<{
                          token?: string;
                          url?: string;
                          activationUrl?: string;
                        }>('/api/auth/invite', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ email: inviteEmail }),
                        });
                        setInvite(
                          r.url ??
                            r.activationUrl ??
                            (r.token
                              ? window.location.origin + '/#activate=' + r.token
                              : 'Invitation created'),
                        );
                        await refresh();
                      });
                    }}
                  >
                    <label>
                      Client email
                      <input
                        required
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                      />
                    </label>
                    <button disabled={busy}>Create client invitation</button>
                  </form>
                  {invite && <p className="self-hosted-secret">{invite}</p>}
                  <label>
                    Publish for client
                    <select value={audience} onChange={(e) => setAudience(e.target.value)}>
                      <option value="">Select an active client</option>
                      {accounts
                        .filter((a) => a.status === 'active')
                        .map((a) => (
                          <option key={a.email}>{a.email}</option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Signed publication JSON
                    <input
                      type="file"
                      accept=".json"
                      disabled={busy || !audience}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file)
                          void action(async () => {
                            if (file.size > 95_000_000)
                              throw Error('Publication exceeds the size limit.');
                            const bundle = JSON.parse(await file.text());
                            await api('/api/control/releases', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ ...bundle, audience }),
                            });
                            await refresh();
                          });
                      }}
                    />
                  </label>
                  <p>
                    The signing private key stays offline. Nodes verify signatures and checksums
                    before accepting a version.
                  </p>
                </section>
              )}
            </>
          )}
        </details>
      )}
    </Container>
  );
}
