import type { PlayerDifficulty } from './difficulty';

export type EndlessDifficulty = PlayerDifficulty;
const levels: EndlessDifficulty[] = ['Easy', 'Medium', 'Hard'];

export function difficultyForPuzzleCount(puzzlesCompleted: number): EndlessDifficulty {
  return levels[Math.min(2, Math.floor(Math.max(0, puzzlesCompleted) / 3))];
}

export function rememberEndlessPuzzle(recentIds: string[], puzzleId: string): string[] {
  return [...recentIds, puzzleId].slice(-30);
}
