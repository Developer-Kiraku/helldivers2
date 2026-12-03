import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>');
const saved = new Map();
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Node']) {
  saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url);
const React = require('react');
const { createRoot } = require('react-dom/client');
const directory = await fs.mkdtemp(path.resolve('work/loot-toast-'));
let root;
try {
  const outfile = path.join(directory, 'toast.cjs');
  await build({
    entryPoints: ['src/components/TrainingItemToast.jsx'],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
  });
  const Toast = require(outfile).default;
  root = createRoot(document.getElementById('root'));
  async function render(drops, key = 'run-one') {
    await React.act(async () => {
      root.render(
        React.createElement(React.StrictMode, {}, React.createElement(Toast, { key, drops })),
      );
    });
  }
  const historical = [{ item: 'protect' }];
  await render(historical);
  assert.equal(
    document.querySelector('.training-item-toast'),
    null,
    'Do not replay saved loot on mount',
  );
  const drops = [...historical, { item: 'boost5' }, { item: 'boost5' }, { item: 'boost10' }];
  await render(drops);
  assert.match(
    document.querySelector('.training-item-toast').textContent,
    /성공 \+5%p권\+2획득/,
  );
  assert.ok(document.querySelector('.lucide-ticket-plus'), 'Use a ticket icon');
  await render(structuredClone(drops));
  await React.act(async () => new Promise((resolve) => setTimeout(resolve, 1850)));
  assert.match(document.querySelector('.training-item-toast').textContent, /성공 \+10%p권\+1획득/);
  await React.act(async () => new Promise((resolve) => setTimeout(resolve, 1850)));
  assert.equal(
    document.querySelector('.training-item-toast'),
    null,
    'Queue drains without duplicate sync alerts',
  );
  await render([...drops, { item: 'protect' }]);
  assert.match(document.querySelector('.training-item-toast').textContent, /실패 방지권/);
  await render([], 'run-two');
  assert.equal(
    document.querySelector('.training-item-toast'),
    null,
    'A new run clears old notices',
  );
  const styles = await fs.readFile('src/styles/pages/_extermination.scss', 'utf8');
  assert.match(styles, /\.training-item-notices\s*\{[^}]*pointer-events: none/s);
  assert.match(styles, /prefers-reduced-motion: reduce/);
  console.log(
    'PASS ticket loot alerts: saved loot suppression, grouped drops, sequential expiry, replay deduplication, new-run cleanup and input passthrough',
  );
} finally {
  if (root) await React.act(async () => root.unmount());
  dom.window.close();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
  await fs.rm(directory, { recursive: true, force: true });
}
