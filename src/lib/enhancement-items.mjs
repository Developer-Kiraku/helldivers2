export const enhancementItems = [
  {
    id: 'protect',
    name: '강화 실패 방지권',
    description: '실패해도 강화 단계 유지 · 실패 시에만 1개 소모',
    bonus: 0,
  },
  {
    id: 'boost5',
    name: '강화 성공 +5%p권',
    description: '이번 강화 성공률 +5%p · 시도 시 1개 소모',
    bonus: 5,
  },
  {
    id: 'boost10',
    name: '강화 성공 +10%p권',
    description: '이번 강화 성공률 +10%p · 시도 시 1개 소모',
    bonus: 10,
  },
];
export const enhancementInventory = (user) =>
  Object.fromEntries(
    enhancementItems.map((item) => [
      item.id,
      Math.max(0, Number.isSafeInteger(user.rpsItems?.[item.id]) ? user.rpsItems[item.id] : 0),
    ]),
  );
