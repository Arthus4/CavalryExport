import { readFileSync } from 'node:fs';

const design = readFileSync(new URL('../src/design-system.css', import.meta.url), 'utf8').replace(
  /@theme\s*\{/,
  ':root {',
);
const notifications = readFileSync(new URL('../src/notifications.css', import.meta.url), 'utf8');
const mark = readFileSync(new URL('../src/brand-mark.svg', import.meta.url), 'utf8');
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export function loginPage(platform, { code = '', error = '', loading = false } = {}) {
  const title = loading
    ? 'Starting CavalryExport Desktop'
    : code
      ? 'Check your browser'
      : 'Sign in';
  const description = loading
    ? 'Connecting to your platform…'
    : code
      ? 'Sign in on the website, then confirm that this code matches.'
      : 'Continue in your browser to connect this computer.';
  const action = loading
    ? '<p role="status">Checking your account and preparing CavalryExport Desktop.</p>'
    : `<a class="action" href="cavalry://login/${code ? 'cancel' : 'start'}">${code ? 'Cancel sign-in' : 'Sign in'}</a>`;
  return (
    'data:text/html;charset=utf-8,' +
    encodeURIComponent(`<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>CavalryExport Desktop</title><style>
${design}
${notifications}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--color-background);color:var(--color-text);font:14px var(--font-sans);padding:calc(var(--page-padding) + var(--control-compact) + var(--space-6)) var(--page-padding) var(--space-6)}main{width:100%;min-width:0;max-width:var(--form-content-width);padding:0}h1{font-size:var(--text-title);line-height:1.25;font-weight:600;margin:0 0 var(--space-4)}p{line-height:1.6;color:var(--color-text-dim);overflow-wrap:anywhere}.action{display:flex;min-height:44px;align-items:center;justify-content:center;background:var(--color-accent);color:var(--color-on-accent);text-decoration:none;border-radius:var(--radius-control);margin-top:var(--space-6)}a:focus-visible{outline:2px solid var(--color-focus);outline-offset:3px}.action:hover{background:var(--color-accent-hover)}main>strong{display:block;font-size:18px;letter-spacing:2px;margin:var(--space-6) 0}.close{position:fixed;top:var(--header-padding);right:var(--header-padding);display:grid;place-items:center;width:var(--header-control);height:var(--header-control);color:var(--color-text-dim);text-decoration:none;font-size:24px;border-radius:var(--radius-control)}.close:hover{background:var(--color-surface)}.spinner{display:block;width:32px;height:32px;border:2px solid var(--color-border);border-top-color:var(--color-accent);border-radius:50%;animation:spin 1s linear infinite;margin:0 0 var(--space-6)}@keyframes spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.spinner{animation:none}}
</style><a class="close" href="cavalry://panel/hide" aria-label="Hide panel">×</a><main><div class="cavalry-brand companion-brand" role="img" aria-label="CavalryExport Desktop"><span class="cavalry-brand-mark" aria-hidden="true">${mark}</span></div>${loading ? '<span class="spinner" aria-hidden="true"></span>' : ''}<h1>${title}</h1><p>${description}</p>${code ? '<p>' + escape(platform) + '</p><strong>' + escape(code) + '</strong>' : ''}${error ? '<div class="ui-notifications"><p class="ui-toast" role="alert">' + escape(error) + '</p></div>' : ''}${action}</main></html>`)
  );
}
