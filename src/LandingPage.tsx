import Brand from './Brand';
import I from './editor/Icons';
import './landing.css';

export default function LandingPage() {
  return (
    <main className="landing">
      <header className="landing-header">
        <a href="/" aria-label="Cavalry home">
          <Brand />
        </a>
        <nav aria-label="Main navigation">
          <a href="#workflow">Product</a>
          <a href="#pricing">Pricing</a>
          <a href="/?account=1">My account</a>
        </nav>
        <a className="ui-button primary landing-launch" href="/?app=1">
          LAUNCH APP <I.ExternalLink />
        </a>
      </header>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-art landing-art-type" aria-hidden="true">
          <span>MAKE</span>
          <span>IT</span>
          <span>MOVE.</span>
        </div>
        <div className="landing-hero-copy">
          <p className="landing-eyebrow">Cavalry Export</p>
          <h1 id="landing-title">
            Create once.
            <br />
            <em>Make it move.</em>
          </h1>
          <p className="landing-description">
            Your motion templates. Every variation.
            <br />
            Edit, assemble and export in one workspace.
          </p>
          <div className="landing-actions">
            <a className="ui-button primary" href="/?app=1">
              Start creating <I.ExternalLink />
            </a>
            <a className="ui-button secondary" href="#workflow">
              Explore the workflow
            </a>
          </div>
        </div>
        <div className="landing-art landing-art-format" aria-hidden="true">
          <span>ONE IDEA.</span>
          <div>
            <i />
            <i />
            <i />
          </div>
          <strong>
            EVERY
            <br />
            FORMAT.
          </strong>
          <small>16:9 / 9:16 / 1:1</small>
        </div>
      </section>
      <div className="landing-strip" aria-label="Workflow">
        <span>Motion templates</span>
        <span>Timeline editing</span>
        <span>Batch variations</span>
        <span>Cloud rendering</span>
      </div>
      <section className="landing-workflow" id="workflow" aria-labelledby="workflow-title">
        <div>
          <p className="landing-eyebrow">From template to delivery</p>
          <h2 id="workflow-title">
            Less repetition.
            <br />
            More creation.
          </h2>
        </div>
        <div className="landing-workflow-details">
          <article>
            <h3>Bring your motion</h3>
            <p>Import your Cavalry templates and work with their exposed text fields.</p>
          </article>
          <article>
            <h3>Make every variation</h3>
            <p>
              Assemble your projects in Studio, or use Batch to turn one template into multiple
              videos.
            </p>
          </article>
          <article>
            <h3>Render and deliver</h3>
            <p>Choose your formats, follow your renders and download the finished files.</p>
          </article>
        </div>
      </section>
      <section className="landing-pricing" id="pricing" aria-labelledby="pricing-title">
        <header>
          <p className="landing-eyebrow">Choose your workspace</p>
          <h2 id="pricing-title">Your tools. Your choice.</h2>
          <p>Self-host for free, or let us take care of the cloud.</p>
        </header>
        <div className="landing-plans">
          <article>
            <h3>Self-hosted</h3>
            <p className="landing-price">
              €0 <small>always free</small>
            </p>
            <p>Run your workspace on your own infrastructure.</p>
            <ul>
              <li>Studio and Batch editing</li>
              <li>Your files, your infrastructure</li>
              <li>Community updates</li>
            </ul>
            <span className="landing-plan-note">GitHub repository coming soon</span>
          </article>
          <article>
            <h3>Cloud</h3>
            <p className="landing-price">
              €10 <small>/ month</small>
            </p>
            <p>Start creating without managing a server.</p>
            <ul>
              <li>Studio and Batch editing</li>
              <li>Hosted workspace and cloud rendering</li>
              <li>Managed updates</li>
            </ul>
            <a className="ui-button secondary" href="/?app=1">
              Explore Cloud <I.ExternalLink />
            </a>
          </article>
          <article>
            <h3>Cloud + Hermes</h3>
            <p className="landing-price">
              €20 <small>/ month</small>
            </p>
            <p>Your cloud workspace with an editing assistant.</p>
            <ul>
              <li>Everything in Cloud</li>
              <li>Hermes assistant integration</li>
              <li>Assisted editing workflows</li>
            </ul>
            <a className="ui-button primary" href="/?app=1">
              Explore Hermes <I.ExternalLink />
            </a>
          </article>
        </div>
        <p className="landing-plan-note">
          Proposed monthly plans. Storage, rendering and assistant allowances will be detailed
          before subscriptions open.
        </p>
      </section>
      <footer className="landing-footer">
        <Brand />
        <a href="/?app=1">
          Open your workspace <I.ExternalLink />
        </a>
      </footer>
    </main>
  );
}
