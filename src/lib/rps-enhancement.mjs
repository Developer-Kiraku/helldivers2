export const rpsMaxHandLevel = 30;
export function rpsEnhancementTiming(targetLevel) {
  const durationMs =
    targetLevel <= 5 ? 500 : targetLevel <= 10 ? 750 : targetLevel <= 15 ? 1000 : 1250;
  return { durationMs, retryMs: durationMs / 2 };
}
const names = [
  '여행자의 손',
  '불씨의 손',
  '서리의 손',
  '바람의 손',
  '대지의 손',
  '룬 수호자의 손',
  '황혼 기사의 손',
  '은빛 파수꾼의 손',
  '폭풍술사의 손',
  '여명의 성기사의 손',
  '용혈 군주의 손',
  '별빛 현자의 손',
  '심연 파수자의 손',
  '불사조의 손',
  '천공 지배자의 손',
  '운명의 직조자의 손',
  '태고의 용왕의 손',
  '차원 파괴자의 손',
  '영원의 군주의 손',
  '신성의 창조자의 손',
  '창세신의 손',
  '성운 개척자의 손',
  '별무리 수호자의 손',
  '초신성 군주의 손',
  '은하 지배자의 손',
  '우주 조율자의 손',
  '시공 초월자의 손',
  '무한 관측자의 손',
  '영겁의 설계자의 손',
  '만상의 창조자의 손',
  '절대자의 손',
];
const chances = [
  100, 95, 90, 85, 80, 76, 72, 69, 66, 63, 60, 56, 52, 48, 44, 40, 36, 32, 28, 24, 22, 20, 18, 16,
  15, 14, 13, 12, 11, 10,
];
const costs = Array.from({ length: rpsMaxHandLevel }, (_, index) => 50 + index * 25);
export const rpsHandStages = names.map((name, level) => ({
  level,
  name,
  cost: level ? costs[level - 1] : 0,
  successPercent: level ? chances[level - 1] : 0,
  failureDrop: level <= 5 ? 0 : level <= 10 ? 1 : 2,
}));
export function rpsHandLevel(level) {
  return Number.isInteger(level) ? Math.min(rpsMaxHandLevel, Math.max(0, level)) : 0;
}
export function rpsHandState(user) {
  return { level: rpsHandLevel(user.rpsHand?.level), version: user.rpsHand?.version || 0 };
}
