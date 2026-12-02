const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

module.exports = async function ({ guest, member, file }) {
  await guest.call('/api/rankings/points', 'GET', undefined, 401);
  await guest.call('/api/rankings/puzzle', 'GET', undefined, 401);
  await guest.call('/api/rankings/hand', 'GET', undefined, 401);
  await guest.call('/api/rankings/stratagem', 'GET', undefined, 401);
  await guest.call('/api/rankings/extermination', 'GET', undefined, 401);
  for (const page of ['0', '-1', '1.5', 'no', 'Infinity'])
    await member.call('/api/rankings/points?page=' + page, 'GET', undefined, 400);
  await member.call('/api/rankings/unknown', 'GET', undefined, 404);
  const original = await fs.readFile(file, 'utf8');
  const db = JSON.parse(original);
  const { puzzleMonth } = await import('../src/lib/sliding-puzzle.mjs');
  const month = puzzleMonth();
  const users = Array.from({ length: 12 }, (_, i) => ({
    id: `ranking-fixture-${i}`,
    nickname: `랭킹 대원 ${i}`,
    role: 'member',
    status: 'active',
    photo: '',
    createdAt: '2026-01-01T00:00:00Z',
    points: { current: 1000000 - i * 100, total: 100 + i },
    passwordHash: 'must-not-leak',
    kakao: { id: 'private' },
    rpsHand: { level: 20 - Math.floor(i / 2), version: 100 + i },
  }));
  db.users.push(
    ...users,
    {
      ...users[0],
      id: 'ranking-withdrawn',
      status: 'withdrawn',
      points: { current: 9999999, total: 9999999 },
    },
    {
      ...users[0],
      id: 'ranking-test',
      isTestPlayer: true,
      points: { current: 9999999, total: 9999999 },
    },
  );
  db.puzzleRecords = users.map((user, i) => ({
    id: `ranking-record-${i}`,
    userId: user.id,
    month,
    elapsedMs: 20000 + Math.floor(i / 2) * 1000,
    moves: 50 + i,
    finishedAt: new Date().toISOString(),
  }));
  db.puzzleRecords.push({
    ...db.puzzleRecords[0],
    id: 'other-month',
    month: '2020-01',
    elapsedMs: 1,
  });
  db.trainingRecords = users.map((user, i) => ({
    id: `training-rank-${i}`,
    userId: user.id,
    month,
    points: 10000 - i * 100,
    stage: 20 - i,
    accuracy: 90,
    elapsedMs: 100000 + i,
    finishedAt: new Date().toISOString(),
  }));
  db.trainingRecords.push({ ...db.trainingRecords[0], id: 'training-duplicate', points: 1 });
  db.trainingRecords.push({
    ...db.trainingRecords[0],
    id: 'training-old-month',
    month: '2020-01',
    points: 999999,
  });
  db.stratagemRecords = [
    ...users,
    ...db.users.filter((u) => ['ranking-withdrawn', 'ranking-test'].includes(u.id)),
  ].map((user, i) => ({
    id: user.id,
    userId: user.id,
    stage: 15 - Math.floor(i / 2),
    elapsedMs: 20000 + i * 1000,
    finishedAt: Date.now(),
  }));
  const owner = db.users.find((u) => u.id === (db.ownerSetup?.ownerId || 'u-admin'));
  db.ownerSetup = { ...db.ownerSetup, ownerId: owner.id };
  owner.rpsHand = { level: 20, version: 10 };
  db.trainingRecords.push({
    ...db.trainingRecords[0],
    id: 'training-owner',
    userId: owner.id,
    points: 999999,
  });
  db.trainingRecords.push({
    ...db.trainingRecords[0],
    id: 'training-withdrawn',
    userId: 'ranking-withdrawn',
    points: 999999,
  });
  db.trainingRecords.push({
    ...db.trainingRecords[0],
    id: 'training-test',
    userId: 'ranking-test',
    points: 999999,
  });
  db.stratagemRecords.push({
    id: owner.id,
    userId: owner.id,
    stage: 15,
    elapsedMs: 1,
    finishedAt: Date.now(),
  });
  try {
    await fs.writeFile(file, JSON.stringify(db));
    const points = (await member.call('/api/rankings/points')).data;
    const training = (await member.call('/api/rankings/extermination')).data;
    assert.equal(training.total, 12);
    assert.equal(training.month, month);
    assert.equal(training.rankings.length, 5);
    assert.equal(training.rankings[0].points, 10000);
    assert.equal(training.unranked[0].nickname, owner.nickname);
    assert.equal(training.unranked[0].rank, null);
    assert.equal(
      (await member.call('/api/rankings/extermination?page=2')).data.rankings.length,
      10,
    );
    assert.equal((await member.call('/api/rankings/extermination?page=3')).data.hasMore, false);
    const trainingGame = (await member.call('/api/games/extermination')).data;
    assert.deepEqual(
      training.rankings.map((row) => row.id),
      trainingGame.rankings.slice(0, 5).map((row) => row.id),
    );
    assert.ok(!/passwordHash|kakao|version|must-not-leak/.test(JSON.stringify(training)));
    assert.equal(points.rankings.length, 5);
    assert.equal(
      points.rankings[0].id,
      users[0].id,
      'Current balance, not total, determines ranking',
    );
    assert.equal(points.rankings[0].points, 1000000);
    assert.equal(points.hasMore, true);
    assert.ok(
      points.rankings.every(
        (row) => !('passwordHash' in row) && !('kakao' in row) && !('total' in row),
      ),
    );
    const ten = (await member.call('/api/rankings/points?page=2')).data;
    assert.equal(ten.rankings.length, 10);
    assert.deepEqual(ten.rankings.slice(0, 5), points.rankings);
    const all = (await member.call('/api/rankings/points?page=100')).data;
    assert.equal(all.hasMore, false);
    assert.ok(!all.rankings.some((row) => ['ranking-withdrawn', 'ranking-test'].includes(row.id)));
    assert.equal(all.rankings.filter((row) => row.own).length, 1);
    const puzzle = (await member.call('/api/rankings/puzzle')).data;
    assert.equal(puzzle.month, month);
    assert.equal(puzzle.total, 12);
    assert.equal(puzzle.rankings.length, 5);
    assert.equal(puzzle.rankings[0].moves, 50);
    assert.equal(puzzle.rankings[1].moves, 51, 'Equal times use fewer moves first');
    const game = (await member.call('/api/games/sliding-puzzle')).data;
    assert.deepEqual(
      puzzle.rankings,
      game.rankings.slice(0, 5),
      'Dashboard and game share ranking rules',
    );
    assert.equal((await member.call('/api/rankings/puzzle?page=2')).data.rankings.length, 10);
    const twelve = (await member.call('/api/rankings/puzzle?page=3')).data;
    assert.equal(twelve.rankings.length, 12);
    assert.equal(twelve.hasMore, false);
    for (const kind of ['hand', 'stratagem']) {
      const first = (await member.call(`/api/rankings/${kind}`)).data;
      assert.equal(first.rankings.length, 5);
      assert.equal(first.rankings[0].id, users[0].id);
      assert.equal(first.rankings[1].id, users[1].id);
      assert.equal(first.unranked[0].nickname, owner.nickname);
      assert.equal(first.unranked[0].rank, null);
      assert.equal((await member.call(`/api/rankings/${kind}?page=2`)).data.rankings.length, 10);
      const full = (await member.call(`/api/rankings/${kind}?page=100`)).data;
      assert.equal(full.hasMore, false);
      assert.ok(
        !full.rankings.some((r) => ['ranking-withdrawn', 'ranking-test', owner.id].includes(r.id)),
      );
      assert.ok(!/passwordHash|kakao|version|must-not-leak/.test(JSON.stringify(full)));
    }
    assert.equal((await member.call('/api/rankings/hand')).data.rankings[0].level, 20);
    const hero = (await member.call('/api/rankings/stratagem')).data;
    assert.equal(hero.total, 12);
    const heroGame = (await member.call('/api/games/stratagem/rankings')).data;
    assert.deepEqual(hero.rankings, heroGame.rankings.slice(0, 5));
    users[0].rpsHand.level = 1;
    // The persisted user object supplies the current hand level after a failed enhancement.
    db.users.find((u) => u.id === users[0].id).rpsHand.level = 1;
    db.users.find((u) => u.id === users[0].id).points.current = 0;
    db.puzzleRecords = [];
    db.stratagemRecords = [];
    await fs.writeFile(file, JSON.stringify(db));
    assert.equal((await member.call('/api/rankings/points')).data.rankings[0].id, users[1].id);
    assert.deepEqual((await member.call('/api/rankings/puzzle')).data.rankings, []);
    assert.equal((await member.call('/api/rankings/hand')).data.rankings[0].id, users[1].id);
    assert.deepEqual((await member.call('/api/rankings/stratagem')).data.rankings, []);
    console.log(
      'PASS: dashboard rankings auth, current balances, safe member fields, test/withdrawn exclusion, five-at-a-time results, shared monthly puzzle tie-breaking and live updates',
    );
  } finally {
    await fs.writeFile(file, original);
  }
};
