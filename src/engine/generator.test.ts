import { describe, expect, it } from 'vitest';
import { generatePracticePuzzle, templates } from './generator';
import { rateDifficulty, rateVisualDifficulty } from './difficulty';

function rngFrom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function isPrime(value: number) {
  if (value < 2) return false;
  for (let divisor = 2; divisor * divisor <= value; divisor += 1) {
    if (value % divisor === 0) return false;
  }
  return true;
}

function factorial(value: number) {
  let result = 1;
  for (let factor = 2; factor <= value; factor += 1) result *= factor;
  return result;
}

function describeDigits(value: number) {
  const digits = String(value);
  let description = '';
  for (let index = 0; index < digits.length;) {
    let end = index + 1;
    while (end < digits.length && digits[end] === digits[index]) end += 1;
    description += String(end - index) + digits[index];
    index = end;
  }
  return Number(description);
}

function expectArithmeticRule(terms: number[]) {
  const step = terms[1] - terms[0];
  expect(terms.slice(2).every((term, index) => term === terms[index + 1] + step)).toBe(true);
}

function expectPrimeSequence(terms: number[]) {
  expect(terms.every(isPrime)).toBe(true);
  expect(terms.slice(1).every((term, index) => {
    for (let candidate = terms[index] + 1; candidate < term; candidate += 1) {
      if (isPrime(candidate)) return false;
    }
    return true;
  })).toBe(true);
}

function validatePuzzle(puzzle: ReturnType<typeof generatePracticePuzzle>) {
  expect(puzzle.sequence.length).toBeGreaterThanOrEqual(4);
  expect(puzzle.sequence.length).toBeLessThanOrEqual(6);
  expect([...puzzle.sequence, puzzle.answer].every(Number.isSafeInteger)).toBe(true);
  expect(Math.max(...puzzle.sequence.map(Math.abs), Math.abs(puzzle.answer))).toBeLessThanOrEqual(1_000_000);
  expect(puzzle.hints).toHaveLength(3);
  expect(puzzle.explanation.length).toBeGreaterThan(0);

  const expectedRating = puzzle.visualPattern
    ? rateVisualDifficulty(puzzle.visualPattern.family!)
    : rateDifficulty(puzzle.sequence, puzzle.answer, puzzle.pattern);
  expect(expectedRating).toEqual({ score: puzzle.difficultyScore, difficulty: puzzle.difficulty });

  const terms = [...puzzle.sequence, puzzle.answer];
  const idParts = puzzle.id.split(':');

  switch (puzzle.templateId) {
    case 'arithmetic':
      expectArithmeticRule(terms);
      break;
    case 'geometric': {
      const factor = Number(idParts[2]);
      expect(terms.slice(1).every((term, index) => term === terms[index] * factor)).toBe(true);
      break;
    }
    case 'powers': {
      const exponent = Number(idParts[1]);
      const start = Number(idParts[2]);
      expect(terms.every((term, index) => term === (start + index) ** exponent)).toBe(true);
      break;
    }
    case 'fibonacci':
      expect(terms.slice(2).every((term, index) => term === terms[index] + terms[index + 1])).toBe(true);
      break;
    case 'differences': {
      const gaps = terms.slice(1).map((term, index) => term - terms[index]);
      const gapStep = gaps[1] - gaps[0];
      expect(gaps.slice(2).every((gap, index) => gap - gaps[index + 1] === gapStep)).toBe(true);
      break;
    }
    case 'doubling-gaps': {
      const gaps = terms.slice(1).map((term, index) => term - terms[index]);
      expect(gaps.slice(1).every((gap, index) => gap === gaps[index] * 2)).toBe(true);
      break;
    }
    case 'interleaved': {
      const firstStep = Number(idParts[3]);
      const secondStep = Number(idParts[4]);
      const evenTerms = terms.filter((_, index) => index % 2 === 0);
      const oddTerms = terms.filter((_, index) => index % 2 === 1);
      expect(evenTerms.slice(1).every((term, index) => term - evenTerms[index] === firstStep)).toBe(true);
      expect(oddTerms.slice(1).every((term, index) => term - oddTerms[index] === secondStep)).toBe(true);
      break;
    }
    case 'decreasing-differences': {
      const firstGap = Number(idParts[2]);
      const gapGrowth = Number(idParts[3]);
      const gaps = terms.slice(1).map((term, index) => terms[index] - term);
      expect(gaps.every((gap, index) => gap === firstGap - index * gapGrowth)).toBe(true);
      expect(terms.every((term) => term >= 0)).toBe(true);
      break;
    }
    case 'multiply-adjust': {
      const factor = Number(idParts[2]);
      const offset = Number(idParts[3]);
      expect(terms.slice(1).every((term, index) => term === terms[index] * factor + offset)).toBe(true);
      break;
    }
    case 'factorial': {
      const start = Number(idParts[1]);
      expect(terms.every((term, index) => term === factorial(start + index))).toBe(true);
      break;
    }
    case 'primes':
      expectPrimeSequence(terms);
      break;
    case 'triangular': {
      const start = Number(idParts[1]);
      expect(terms.every((term, index) => term === (start + index) * (start + index + 1) / 2)).toBe(true);
      break;
    }
    case 'look-and-say':
      expect(terms[0]).toBe(Number(idParts[1]));
      expect(terms.slice(1).every((term, index) => term === describeDigits(terms[index]))).toBe(true);
      break;
    case 'weighted-recurrence': {
      const factor = Number(idParts[3]);
      const offset = Number(idParts[4]);
      expect(terms.slice(2).every((term, index) => term === terms[index + 1] * factor + terms[index] + offset)).toBe(true);
      break;
    }
    case 'reverse-add':
      expect(terms.slice(1).every((term, index) => term === terms[index] + Number(String(terms[index]).split('').reverse().join('')))).toBe(true);
      break;
    case 'collatz':
      expect(terms.slice(1).every((term, index) => term === (terms[index] % 2 === 0 ? terms[index] / 2 : terms[index] * 3 + 1))).toBe(true);
      expect(terms.slice(0, -2).some((term) => term % 2 === 0)).toBe(true);
      expect(terms.slice(0, -2).some((term) => term % 2 !== 0)).toBe(true);
      break;
    case 'prime-gaps': {
      const firstGap = Number(idParts[2]);
      const gapGrowth = 2;
      expect(terms.every(isPrime)).toBe(true);
      expect(terms.slice(1).every((term, index) => term === terms[index] + firstGap + index * gapGrowth)).toBe(true);
      break;
    }
  }
}

function getTemplate(id: string) {
  const template = templates.find((item) => item.id === id);
  if (!template) throw new Error(`Missing puzzle template: ${id}`);
  return template;
}

describe('practice puzzle generator', () => {
  it('generates internally consistent puzzles across seeds for every template', () => {
    for (const template of templates) {
      for (let seed = 1; seed <= 32; seed += 1) {
        const puzzle = template.generate(rngFrom(seed * 104729));
        expect(puzzle.templateId, `${template.id} at seed ${seed}`).toBe(template.id);
        validatePuzzle(puzzle);
      }
    }
  });

  it('avoids digit-product sequences that stall when a term contains zero', () => {
    const template = getTemplate('digit-product');
    for (let seed = 1; seed <= 200; seed += 1) {
      const puzzle = template.generate(rngFrom(seed));
      const terms = [...puzzle.sequence, puzzle.answer];
      expect(terms.slice(1).every((term, index) => term > terms[index])).toBe(true);
      expect(terms.slice(0, -1).every((term) => !String(term).includes('0'))).toBe(true);
    }
  });

  it('keeps alternating-operation puzzles genuinely alternating', () => {
    const puzzle = getTemplate('alternating-operations').generate(() => 0.25);
    expect(puzzle.pattern.type).toBe('alternating-operation');
    if (puzzle.pattern.type !== 'alternating-operation') throw new Error('Expected alternating operations.');

    const pattern = puzzle.pattern;
    expect([pattern.factorA, pattern.offsetA]).not.toEqual([pattern.factorB, pattern.offsetB]);
    expect(puzzle.explanation).toContain('Apply these in turn to each term:');

    const terms = [...puzzle.sequence, puzzle.answer];
    const offsets = terms.slice(1).map((term, index) =>
      term - terms[index] * (index % 2 === 0 ? pattern.factorA : pattern.factorB),
    );
    const expectedOffsets = terms.slice(1).map((_, index) => index % 2 === 0 ? pattern.offsetA : pattern.offsetB);
    expect(offsets).toEqual(expectedOffsets);
  });

  it('uses distinct visual reasoning families with eight validated options', () => {
    const visualTemplate = getTemplate('visual-matrix');
    const families = new Set<string>();
    const spokenShapes: Record<string, string> = {
      triangle: 'triangle',
      pentagon: 'pentagon',
      arrow: 'arrow',
      'l-block': 'l-shaped block',
    };
    const familyTerms: Record<string, string> = {
      'attribute-cycle': 'shape advances',
      'row-distribution': 'row 3 and column',
      reflection: 'mirror',
      'count-progression': 'count rises by one',
      'shape-xor': 'remove it and keep the other shapes',
      'shape-union': 'keep it once',
      'orbit-movement': 'one corner clockwise',
      'analogy-transform': 'bottom row',
      'nested-shapes': 'larger outer shape',
      'shape-overlap': 'shared by the first two tiles',
      'diagonal-symmetry': 'mirrors across',
      'odd-tile-out': 'follow the same rule',
    };

    for (let seed = 1; seed <= 512; seed += 1) {
      const puzzle = visualTemplate.generate(rngFrom(seed * 104729));
      const matrix = puzzle.visualPattern!;
      families.add(matrix.family!);

      expect(matrix.cells).toHaveLength((matrix.rows ?? 3) * (matrix.columns ?? 3));
      if (matrix.taskFormat === 'find-odd-tile') {
        expect(matrix.cells.every((cell) => cell !== null)).toBe(true);
      } else {
        expect(matrix.cells.filter((cell) => cell === null)).toHaveLength(1);
        expect(matrix.cells[matrix.missingIndex ?? 8]).toBeNull();
      }

      expect(matrix.choices).toHaveLength(8);
      expect(new Set(matrix.choices.map((choice) => JSON.stringify(choice))).size).toBe(8);
      expect(matrix.choices[matrix.answerIndex]).toBeDefined();

      const explanation = puzzle.explanation.toLowerCase();
      const answerLetter = String.fromCharCode(65 + matrix.answerIndex).toLowerCase();
      expect(explanation).toContain('option ' + answerLetter);
      const wordCount = puzzle.explanation.trim().split(/\s+/).length;
      expect(wordCount, puzzle.id + ': explanation should be readable text').toBeGreaterThanOrEqual(40);
      expect(wordCount, puzzle.id + ': ' + puzzle.explanation).toBeLessThanOrEqual(100);

      for (const shape of matrix.choices[matrix.answerIndex]) {
        expect(explanation).toContain(spokenShapes[shape.kind]);
        expect(explanation).toContain(shape.fill);
        if (shape.count === 2) expect(explanation).toContain('two ');
        if (shape.count === 3) expect(explanation).toContain('three ');
        if (shape.rotation) expect(explanation).toContain(shape.rotation + ' degrees clockwise');
        if (shape.slot !== undefined) {
          expect(explanation).toContain(['top-left', 'top-right', 'bottom-left', 'bottom-right'][shape.slot]);
        }
      }

      expect(explanation).toContain(familyTerms[matrix.family!]);
    }

    expect(families.size).toBe(12);
  });

  it('returns puzzles at the selected difficulty and bounded values', () => {
    const cases = [['Easy', 'Medium'], ['Medium', 'Hard'], ['Hard', 'Expert']] as const;
    for (const [level, rating] of cases) {
      for (let seed = 1; seed <= 100; seed += 1) {
        const puzzle = generatePracticePuzzle(level, [], rngFrom(seed));
        expect(puzzle.difficulty).toBe(rating);
        validatePuzzle(puzzle);
      }
    }
  });

  it('supports all player levels without Easy-rated puzzles and avoids recent IDs', () => {
    const rng = rngFrom(991);
    let recent: string[] = [];
    for (let index = 0; index < 30; index += 1) {
      const puzzle = generatePracticePuzzle('All', recent, rng);
      expect(puzzle.difficulty).not.toBe('Easy');
      expect(recent).not.toContain(puzzle.id);
      recent = [...recent, puzzle.id];
    }
  });

  it('produces stable IDs and puzzle content for the same parameters', () => {
    for (const template of templates) {
      expect(template.generate(rngFrom(77))).toEqual(template.generate(rngFrom(77)));
    }
  });
});
