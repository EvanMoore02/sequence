export type TimedFriendChallenge = { seed: number; minutes: 1 | 3; lobbyId: string; role: 'host' | 'guest'; startAt: number };

export function seededPuzzleRandom(seed: number, puzzleIndex: number): () => number {
  let state = (seed ^ Math.imul(puzzleIndex + 1, 0x9e3779b9)) >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function createChallengeSeed(): number {
  const values = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(values);
  else values[0] = Math.floor(Math.random() * 0x100000000);
  return values[0];
}

export function makeScoreCode(date: string, points: number): string {
  return 'SEQ-' + date.replaceAll('-', '') + '-' + Math.max(0, Math.min(500, Math.round(points)));
}

export function readScoreCode(value: string, expectedDate: string): number | null {
  const match = /^SEQ-(\d{8})-(\d{1,3})$/i.exec(value.trim());
  if (!match || match[1] !== expectedDate.replaceAll('-', '')) return null;
  const points = Number(match[2]);
  return points <= 500 ? points : null;
}
