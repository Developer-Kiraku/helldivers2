const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
module.exports = async ({ guest, admin, member, file }) => {
  const base = '/api/games/rps/enhance';
  await guest.call(base, 'GET', undefined, 401);
  const before = (await member.call(base)).data;
  const input = {
    requestId: randomUUID(),
    expectedVersion: before.hand.version,
    cost: 0,
    level: 20,
  };
  await member.call(base, 'POST', input, 403, { Origin: null });
  const replies = await Promise.all(
    Array.from({ length: 5 }, () => member.call(base, 'POST', input)),
  );
  for (const reply of replies) assert.deepEqual(reply.data, replies[0].data);
  for (const reply of replies) {
    const remaining = Number(reply.response.headers.get('X-Enhancement-Retry-After-Ms'));
    assert.ok(reply.response.headers.has('X-Enhancement-Retry-After-Ms'));
    assert.ok(remaining >= 0 && remaining <= 125);
  }
  const after = replies[0].data;
  assert.equal(after.hand.level, 1);
  assert.equal(after.points.current, before.points.current - 50);
  assert.equal(after.points.total, before.points.total);
  assert.deepEqual((await member.call(base + '?requestId=' + input.requestId)).data, after);
  assert.equal((await admin.call(base + '?requestId=' + input.requestId)).data.result, null);
  await member.call(base, 'POST', { ...input, requestId: randomUUID() }, 409);
  const saved = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(saved.rpsEnhancements.filter((row) => row.requestId === input.requestId).length, 1);
  assert.equal(
    saved.pointLedger.filter((row) => row.sourceKey === 'rps-enhance:u-user1:' + input.requestId)
      .length,
    1,
  );
  assert.equal((await member.call('/api/games/rps')).data.hand.level, 1);
  const original = await fs.readFile(file, 'utf8');
  try {
    const fixture = JSON.parse(original);
    const user = fixture.users.find((row) => row.id === 'u-user1');
    user.rpsHand = { level: 10, version: 100 };
    user.rpsItems = { protect: 3, boost5: 3, boost10: 3 };
    fixture.rpsEnhancements = fixture.rpsEnhancements.filter((row) => row.userId !== user.id);
    await fs.writeFile(file, JSON.stringify(fixture));
    const packet = { requestId: randomUUID(), expectedVersion: 100, item: 'boost10' };
    const results = await Promise.all(
      Array.from({ length: 5 }, () => member.call(base, 'POST', packet)),
    );
    for (const reply of results) assert.deepEqual(reply.data, results[0].data);
    assert.equal(results[0].data.result.successPercent, 88);
    assert.equal(results[0].data.inventory.boost10, 2);
    assert.equal(results[0].data.hand.version, 101);
    assert.equal(
      (await member.call(base, 'POST', { ...packet, item: 'boost5' })).data.inventory.boost5,
      3,
    );
    assert.equal((await member.call(base)).data.inventory.boost10, 2);
    const persisted = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(
      persisted.enhancementItemLedger.filter(
        (row) => row.id === `enhance-use:u-user1:${packet.requestId}`,
      ).length,
      1,
    );
  } finally {
    await fs.writeFile(file, original);
  }
  console.log(
    'PASS: enhancement HTTP auth/CSRF, concurrent retry, exact server charge, game sync, persistence and private receipts',
  );
};
