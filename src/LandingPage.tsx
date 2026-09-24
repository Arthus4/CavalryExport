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
      <footer className="landing-footer">
        <Brand />
        <a href="/?app=1">
          Open your workspace <I.ExternalLink />
        </a>
      </footer>
    </main>
  );
}
