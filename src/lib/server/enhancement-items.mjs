import { randomInt } from 'node:crypto';
import { enhancementInventory, enhancementItems } from '../enhancement-items.mjs';

export function changeEnhancementItem(db, user, item, amount, source, now = Date.now()) {
  db.enhancementItemLedger ||= [];
  if (db.enhancementItemLedger.some((row) => row.id === source)) return false;
  if (!enhancementItems.some((row) => row.id === item)) throw Error('Unknown enhancement item');
  const inventory = enhancementInventory(user);
  if (inventory[item] + amount < 0) throw Error('Insufficient enhancement items');
  user.rpsItems = { ...inventory, [item]: inventory[item] + amount };
  db.enhancementItemLedger.push({ id: source, userId: user.id, item, amount, createdAt: now });
  return true;
}
export function grantRequestedTrialItems(db, now = Date.now()) {
  const grantId = '2026-12-03-training-items-test';
  if (db.requestedEnhancementTrial?.id === grantId) return false;
  const owner = db.users.find(
    (user) => user.id === db.ownerSetup?.ownerId && user.status === 'active' && !user.isTestPlayer,
  );
  if (!owner) return false;
  for (const item of enhancementItems)
    changeEnhancementItem(
      db,
      owner,
      item.id,
      3,
      `requested-trial:2026-12-03:${owner.id}:${item.id}`,
      now,
    );
  db.requestedEnhancementTrial = { id: grantId, userId: owner.id, createdAt: now };
  return true;
}
export function awardTrainingDrops(db, actor, before, run, roll = randomInt) {
  run.itemDrops ||= [];
  for (const kind of [4, 5, 6]) {
    for (let kill = (before.counts[kind] || 0) + 1; kill <= run.counts[kind]; kill++) {
      if (roll(10000) >= 100) continue;
      const ticket = roll(100);
      const item = ticket < 10 ? 'boost10' : ticket < 55 ? 'protect' : 'boost5';
      const id = `training-drop:${run.id}:${kind}:${kill}`;
      if (changeEnhancementItem(db, actor, item, 1, id)) run.itemDrops.push({ id, item, kind });
    }
  }
}
