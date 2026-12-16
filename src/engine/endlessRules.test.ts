import { describe, expect, it } from 'vitest';
import { difficultyForPuzzleCount } from './endlessRules';

describe('Endless rules', () => {
  it('raises difficulty after each three completed puzzles and caps at Hard', () => {
    expect([0, 1, 2, 3, 5, 6, 8, 9, 50].map(difficultyForPuzzleCount)).toEqual([
      'Easy', 'Easy', 'Easy', 'Medium', 'Medium', 'Hard', 'Hard', 'Hard', 'Hard',
    ]);
  });

});
