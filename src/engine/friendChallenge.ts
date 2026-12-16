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

