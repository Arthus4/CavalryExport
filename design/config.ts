// marver config - OPTIONAL. Delete this file and everything still works on defaults.
// Theme lives in design/theme.css (it imports your app's real stylesheet) - not here.
// Sharp edges (native Node TS import): erasable syntax only (no enums/namespaces),
// relative imports need extensions, tsconfig paths are ignored here.
export default {
  mode: 'studio',
  description:
    'Cavalry Export : Studio de montage web, stockage et rendu sur le serveur cloud, synchronisation via CavalryExport Desktop et assistant Hermes.',
  share: { name: 'Cavalry Export', branding: true },
  jam: false,
  // One sentence on what this product is and for whom. It lands in design/manifest.json
  // as the project's description - the first thing a new agent session reads.
  // description: "Analytics for indie SaaS - the founder's Monday-morning read",
  // Device widths for frames and the Devices view. Rename, retune, or uncomment tv.
  viewports: {
    mobile: { width: 390, height: 844 },
    tablet: { width: 768, height: 1024 },
    laptop: { width: 1280, height: 800 },
    monitor: { width: 1920, height: 1080 },
    // tv: { width: 3840, height: 2160 },
  },
  themes: ['light', 'dark'],
  port: 5199,
  // Canvas zoom feel: 1 = default, 1.2 = 20% faster, 0.8 = 20% slower.
  // zoomSpeed: 1,
  // Live Jam - tag @marver in a canvas comment and your coding agent picks the job up,
  // edits the real frame, and replies in the thread. No agent CLI was on PATH when init ran;
  // install an agent CLI (claude, codex, cursor, droid, opencode, grok, or pi) and it arms
  // itself, or name one here. `jam: false` turns it off.
  // jam: { agent: "claude", concurrency: 6 },
  // Publishing (`marver build` + `marver serve`): gate identity + branding footer.
  // name/logo default to the host package.json name and design/logo.svg (then public/).
  // branding is the small "Powered by Marver.design" line under the gate. Marver is
  // free, and that line is how it spreads - we'd love it if you leave it on, but it
  // is yours to remove, no strings: share: { branding: false }.
  // share: { name: "My App", logo: "design/logo.svg", branding: true },
};
