import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import {
  awardTrainingDrops,
  grantRequestedTrialItems,
} from '../src/lib/server/enhancement-items.mjs';
import { enhancementInventory } from '../src/lib/enhancement-items.mjs';

const make = (level = 10) => {
  const actor = {
    id: 'owner',
    status: 'active',
    role: 'operator',
    points: { current: 100000, total: 100000 },
    rpsHand: { level, version: 0 },
  };
  return { actor, db: { users: [actor], ownerSetup: { ownerId: actor.id } } };
};
{
  const { actor, db } = make();
  assert.equal(grantRequestedTrialItems(db), true);
  assert.deepEqual(enhancementInventory(actor), { protect: 3, boost5: 3, boost10: 3 });
  assert.equal(grantRequestedTrialItems(db), false);
  const before = { counts: [0, 0, 0, 0, 0, 0, 0] };
  const totals = { protect: 0, boost5: 0, boost10: 0 };
  for (let ticket = 0; ticket < 10000; ticket++) {
    const run = { id: 'chance-' + ticket, counts: [1, 1, 1, 1, 1, 0, 0] };
    awardTrainingDrops(db, actor, before, run, (limit) => (limit === 10000 ? ticket : 0));
    if (run.itemDrops.length) totals[run.itemDrops[0].item]++;
  }
  assert.equal(totals.boost10, 100, 'Exactly 1% of eligible kills drop items');
  const split = { protect: 0, boost5: 0, boost10: 0 };
  for (let ticket = 0; ticket < 100; ticket++) {
    const run = { id: 'split-' + ticket, counts: [0, 0, 0, 0, 1, 1, 1] };
    awardTrainingDrops(db, actor, before, run, (limit) => (limit === 10000 ? 0 : ticket));
    for (const drop of run.itemDrops) split[drop.item]++;
    const snapshot = enhancementInventory(actor);
    awardTrainingDrops(db, actor, before, run, () => 0);
    assert.deepEqual(enhancementInventory(actor), snapshot, 'Retry never grants a kill twice');
  }
  assert.deepEqual(split, { protect: 135, boost5: 135, boost10: 30 });
  const ordinary = { id: 'ordinary', counts: [50, 50, 50, 50, 0, 0, 0] };
  awardTrainingDrops(db, actor, before, ordinary, () => {
    throw Error('Ordinary enemies must not roll');
  });
}
const directory = await fs.mkdtemp(path.resolve('work/items-test-'));
try {
  const outfile = path.join(directory, 'domain.cjs');
  await build({
    entryPoints: ['src/lib/server/rps-enhancement.js'],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    plugins: [
      {
        name: 'auth',
        setup(builder) {
          builder.onResolve({ filter: /\/auth$/ }, () => ({ path: 'auth', namespace: 'stub' }));
          builder.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents:
              'export function fail(status,message){throw Object.assign(new Error(message),{status});}',
          }));
        },
      },
    ],
  });
  const { handleRpsEnhancement: handle } = createRequire(import.meta.url)(outfile);
  const use = (
    fixture,
    item,
    ticket = 99,
    input = { requestId: randomUUID(), expectedVersion: 0 },
  ) =>
    handle(fixture.db, fixture.actor, 'POST', { ...input, item }, undefined, {
      now: 5000,
      randomInt: () => ticket,
    });
  for (const [item, ticket, level, used] of [
    ['protect', 99, 10, true],
    ['protect', 0, 11, false],
    ['boost5', 61, 11, true],
    ['boost10', 69, 11, true],
  ]) {
    const fixture = make();
    grantRequestedTrialItems(fixture.db);
    const input = { requestId: randomUUID(), expectedVersion: 0 };
    const result = use(fixture, item, ticket, input);
    assert.equal(result.hand.level, level);
    assert.equal(result.inventory[item], used ? 2 : 3);
    assert.equal(result.result.itemConsumed, used);
    const snapshot = enhancementInventory(fixture.actor);
    use(fixture, item, 0, input);
    assert.deepEqual(enhancementInventory(fixture.actor), snapshot);
    assert.equal(grantRequestedTrialItems(fixture.db), false, 'Used trial items are not refilled');
  }
  const fixture = make();
  const wallet = fixture.actor.points.current;
  assert.throws(() => use(fixture, 'boost10'), { status: 400 });
  assert.equal(fixture.actor.points.current, wallet);
  assert.throws(() => use(fixture, 'forged'), { status: 400 });
  const capped = make(0);
  grantRequestedTrialItems(capped.db);
  assert.throws(() => use(capped, 'protect'), { status: 400 });
  assert.equal(use(capped, 'boost10', 99).result.successPercent, 100);
  const persisted = JSON.parse(JSON.stringify(fixture.db));
  assert.equal(persisted.users[0].points.current, wallet);
  console.log(
    'PASS eligible-only 1% drops, 45/45/10 distribution, owner-only one-time grants, persisted inventory, protection, boosts, cap, atomic rejection and replay-safe consumption',
  );
} finally {
  await fs.rm(directory, { recursive: true, force: true });
}
