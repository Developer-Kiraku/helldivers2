import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' }),
  saved = new Map();
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'Node',
  'Event',
  'sessionStorage',
]) {
  saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url),
  React = require('react'),
  { createRoot } = require('react-dom/client');
const directory = await fs.mkdtemp(path.resolve('work/item-ui-'));
let root;
try {
  const outfile = path.join(directory, 'ui.cjs');
  await build({
    entryPoints: ['src/components/RpsHandEnhancement.jsx'],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
    alias: { '@': path.resolve('src') },
    plugins: [
      {
        name: 'ui',
        setup(builder) {
          builder.onResolve(
            { filter: /^(\.\/CommunityProvider|\.\/ui|\.\/GameResultShare|\.\/Modal)$/ },
            (args) => ({ path: args.path, namespace: 'stub' }),
          );
          builder.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
            resolveDir: process.cwd(),
            contents:
              args.path === './CommunityProvider'
                ? 'export const useCommunity=()=>window.context;'
                : args.path === './GameResultShare'
                  ? 'export default ()=>null;'
                  : args.path === './Modal'
                    ? 'import React from "react";export default ({title,children,footer,onClose})=>React.createElement("div",{role:"dialog"},React.createElement("h2",{},title),React.createElement("button",{onClick:onClose},"닫기"),children,footer);'
                    : 'import React from "react"; export const Button=props=>React.createElement("button",props);',
          }));
        },
      },
    ],
  });
  const Hand = require(outfile).default;
  let state = {
    hand: { level: 10, version: 0 },
    points: { current: 5000, total: 5000 },
    inventory: { protect: 3, boost5: 3, boost10: 3 },
    result: null,
  };
  let nextAt = 0;
  let responseAt = 0;
  const requests = [];
  window.context = {
    user: { id: 'tester' },
    role: 'member',
    actualRole: 'member',
    syncPoints: () => {},
    api: async (url, options) => {
      if (options?.method === 'POST') {
        assert.ok(Date.now() >= nextAt, 'A re-enabled button must respect the server cooldown');
        assert.equal(
          options.body.expectedVersion,
          state.hand.version,
          'Every click uses the latest confirmed version',
        );
        requests.push(options.body);
        await new Promise((resolve) => setTimeout(resolve, 400));
        nextAt = Date.now() + 375;
        state = {
          ...state,
          hand: { level: state.hand.level + 1, version: state.hand.version + 1 },
          inventory: { ...state.inventory },
          result: {
            requestId: options.body.requestId,
            from: state.hand.level,
            to: state.hand.level + 1,
            success: true,
            itemConsumed: Boolean(options.body.item),
          },
        };
        if (options.body.item) state.inventory[options.body.item]--;
        // The second response is delayed after the server has already committed.
        if (requests.length === 2) await new Promise((resolve) => setTimeout(resolve, 2100));
        responseAt = Date.now();
        options.onResponse?.({
          headers: new Headers({
            'X-Enhancement-Retry-After-Ms': String(Math.max(0, nextAt - Date.now())),
          }),
        });
      }
      return structuredClone(state);
    },
  };
  root = createRoot(document.getElementById('root'));
  await React.act(async () => root.render(React.createElement(Hand)));
  assert.equal(
    document.querySelector('.hand-item-options'),
    null,
    'Inventory stays compact until opened',
  );
  assert.match(document.querySelector('.hand-item-trigger').textContent, /총 9개/);
  await React.act(async () => document.querySelector('.hand-item-trigger').click());
  const option = [...document.querySelectorAll('.hand-item-options button')].find((button) =>
    button.textContent.includes('+5%p'),
  );
  await React.act(async () => option.click());
  assert.match(
    document.querySelector('.hand-forge-success').textContent,
    /60%/,
    'Draft selection waits for Apply',
  );
  await React.act(async () =>
    [...document.querySelectorAll('[role=dialog] button')]
      .find((button) => button.textContent === '취소')
      .click(),
  );
  assert.equal(document.querySelector('[role=dialog]'), null);
  assert.match(document.querySelector('.hand-item-applied').textContent, /미사용/);
  await React.act(async () => document.querySelector('.hand-item-trigger').click());
  await React.act(async () =>
    [...document.querySelectorAll('.hand-item-options button')]
      .find((button) => button.textContent.includes('+5%p'))
      .click(),
  );
  await React.act(async () =>
    [...document.querySelectorAll('[role=dialog] button')]
      .find((button) => button.textContent === '적용하기')
      .click(),
  );
  assert.equal(document.querySelector('[role=dialog]'), null);
  assert.match(document.querySelector('.hand-forge-success').textContent, /65%/);
  const click = () =>
    React.act(async () => {
      document.querySelector('.hand-forge-button').click();
      document.querySelector('.hand-forge-button').click();
    });
  const startedAt = Date.now();
  await click();
  for (let i = 0; i < 45 && document.querySelector('.hand-forge-button').disabled; i++)
    await React.act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
  assert.equal(requests.length, 1);
  assert.equal(state.inventory.boost5, 2);
  assert.match(document.querySelector('.hand-item-trigger').textContent, /총 8개/);
  assert.equal(document.querySelector('.hand-forge-button').disabled, false);
  assert.ok(
    Date.now() - startedAt < 1450,
    'Stage +11 uses its 0.75-second animation even with a slow response',
  );
  await click();
  await React.act(async () => new Promise((resolve) => setTimeout(resolve, 2100)));
  assert.match(document.querySelector('.hand-forge-result').textContent, /서버 응답을 기다리고/);
  assert.equal(document.querySelector('.enchanted-hand.is-forging'), null);
  for (let i = 0; i < 45 && document.querySelector('.hand-forge-button').disabled; i++)
    await React.act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
  assert.equal(requests.length, 2);
  assert.equal(document.querySelector('.hand-forge-button').disabled, false);
  assert.ok(Date.now() - responseAt < 250, 'A late response must not restart the retry cooldown');
  assert.match(document.querySelector('.hand-forge-result').textContent, /강화 성공/);
  assert.equal(
    requests[1].item,
    null,
    'Item selection is one-use, not automatic repeated consumption',
  );
  assert.ok(!document.querySelector('[role=alert]'));
  console.log(
    'PASS item selection and displayed boost, delayed-network rapid repeat clicks, latest version, cooldown, double-click deduplication and one-use selection',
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
