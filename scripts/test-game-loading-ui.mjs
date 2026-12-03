import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<div id="root"></div>', {
  url: 'http://localhost',
  pretendToBeVisual: true,
});
const saved = new Map();
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'Node',
  'sessionStorage',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]) {
  saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  const value = key.endsWith('AnimationFrame') ? dom.window[key].bind(dom.window) : dom.window[key];
  Object.defineProperty(globalThis, key, { configurable: true, value });
}
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const require = createRequire(import.meta.url),
  React = require('react'),
  { createRoot } = require('react-dom/client');
const directory = await fs.mkdtemp(path.resolve('work/game-loading-'));
let root;
try {
  const outfile = path.join(directory, 'games.cjs');
  const names = [
    'DiceGame',
    'RockPaperScissors',
    'SlidingPuzzle',
    'StratagemChallenge',
    'ExterminationTraining',
    'RpsHandEnhancement',
    'PageSkeleton',
  ];
  await build({
    stdin: {
      contents: names
        .map((name) => `export {default as ${name}} from './src/components/${name}.jsx';`)
        .join('\n'),
      resolveDir: process.cwd(),
    },
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    jsx: 'automatic',
    alias: { '@': path.resolve('src') },
    plugins: [
      {
        name: 'boundaries',
        setup(builder) {
          builder.onResolve(
            {
              filter:
                /^(next\/link|next\/navigation|\.\/CommunityProvider|\.\/DiceGameProvider|\.\/ui|\.\/Modal|\.\/GameResultShare|\.\/StratagemRanking|\.\/Dice3D|\.\/DiceSkinPicker|\.\/Avatar)$/,
            },
            (args) => ({ path: args.path, namespace: 'stub' }),
          );
          builder.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
            resolveDir: process.cwd(),
            contents:
              args.path === './CommunityProvider'
                ? 'export const useCommunity=()=>window.loadingContext;'
                : args.path === './DiceGameProvider'
                  ? 'export const useDiceGame=()=>window.diceContext;'
                  : args.path === 'next/navigation'
                    ? 'const params=new URLSearchParams(); const router={replace(){},push(){}}; export const usePathname=()=>window.route;export const useSearchParams=()=>params;export const useRouter=()=>router;'
                    : args.path === './ui'
                      ? 'import React from "react";export const Button=p=>React.createElement("button",p);export const Select=p=>React.createElement("select",p);export const ActionLink=p=>React.createElement("a",p);'
                      : args.path === 'next/link'
                        ? 'import React from "react";export default p=>React.createElement("a",p);'
                        : 'export default ()=>null;',
          }));
        },
      },
    ],
  });
  const games = require(outfile);
  const fixture = {
    points: { current: 1000, total: 1000 },
    hand: { level: 0, version: 0 },
    inventory: {},
    result: null,
    run: null,
    active: null,
    online: [],
    rankings: [],
    months: [],
    total: 0,
    month: '2026-12',
    history: [],
    attempts: { total: 5, daily: 5, bonus: 0 },
    serverTime: Date.now(),
    nextPlayableAt: 0,
  };
  for (const name of names.slice(0, -1)) {
    let resolve;
    const request = new Promise((done) => {
      resolve = done;
    });
    window.loadingContext = {
      user: { id: 'loading-test', points: fixture.points },
      role: 'member',
      actualRole: 'member',
      api: () => request,
      syncPoints() {},
      refresh() {},
    };
    window.diceContext = { data: null };
    root = createRoot(document.getElementById('root'));
    await React.act(async () => root.render(React.createElement(games[name])));
    assert.ok(
      document.querySelector('.game-loading[aria-busy=true]'),
      `${name} waits for its initial data`,
    );
    assert.equal(
      document.querySelectorAll('button').length,
      0,
      `${name} hides incomplete game controls`,
    );
    await React.act(async () => {
      window.diceContext = { data: fixture };
      resolve(structuredClone(fixture));
      root.render(React.createElement(games[name]));
    });
    assert.equal(
      document.querySelector('.game-loading'),
      null,
      `${name} displays as soon as data arrives`,
    );
    await React.act(async () => root.unmount());
    root = null;
  }
  root = createRoot(document.getElementById('root'));
  for (const route of [
    '/games/dice',
    '/games/rps',
    '/games/sliding-puzzle',
    '/games/stratagem',
    '/games/extermination',
    '/games/hand-enhancement',
  ]) {
    window.route = route;
    await React.act(async () => root.render(React.createElement(games.PageSkeleton)));
    assert.ok(document.querySelector('.game-loading'));
    assert.equal(document.querySelector('.skeleton-block'), null);
  }
  window.route = '/boards/talk';
  await React.act(async () => root.render(React.createElement(games.PageSkeleton)));
  assert.ok(document.querySelector('.skeleton-block'), 'Community pages keep their skeletons');
  console.log(
    'PASS six games: initial loading hides incomplete controls, data reveals game, all game routes replace skeletons while community skeletons remain',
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
