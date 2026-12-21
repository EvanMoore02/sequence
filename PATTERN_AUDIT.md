# Pattern system audit

## Scope reviewed

Reviewed the generated template registry in `src/engine/generator.ts`, the shared difficulty estimator in `src/engine/difficulty.ts`, the pattern metadata union, and the Daily pool/lineup selection in `src/engine/dailyGenerator.ts`.

## Highest priority findings

1. **Difficulty is not a consistent 1–10 rating.** `difficultyScore` is an internal additive score that can exceed 10, and the score increases for large numbers and negative values. The tier mapping then compresses it into four labels. This makes number size affect difficulty independently of reasoning.
2. **Generated content has uneven proof strength.** Several templates show only four terms, and some familiar-rule templates (factorial, polygonal, powers) rely on recognition without consistently showing intermediate differences or enough context to make the intended family clear.
3. **Template repetition is deliberate in random play.** `randomPlayTemplates` doubles every template except alternating operations, creating a weighted pool that favors most structures without a stated curation rationale.
4. **The visual library is concentrated in one matrix template.** It contains multiple families, but its rating uses family constants and does not measure the actual number of simultaneous changing attributes or evidence present in a generated item.
5. **Validation coverage is split.** Visual generation performs runtime structural checks, while numeric templates have no common generation-time invariant check. Tests exist, but this task's repository instruction prohibits running tests when adding features.

## Template inventory

Numeric and sequence templates: arithmetic, missing-middle, odd-term, geometric, powers, Fibonacci, growing differences, doubling gaps, multiply-adjust, factorial, primes, triangular, look-and-say, weighted recurrence, reverse-add, Collatz, prime gaps, modular cycle, digit sum, digit product, Tribonacci, Lucas, Pell, polygonal, alternating steps, alternating operations, interleaved, and decreasing differences.

Visual template: visual-matrix, which generates multiple families including odd-tile-out, row distribution, count progression, movement, attribute cycles, reflection, analogy, diagonal symmetry, nesting, overlap, XOR, and union.

## Implemented fixes

- Removed number magnitude and negative sign as independent difficulty penalties.
- Increased the Daily exact-puzzle cooldown from 15 to 30 days and sized candidate pools to cover each difficulty slot across that window.
- Bounded the diverse lineup backtracking search to 800 nodes per day. Its fallback keeps five distinct families when available, relaxing category uniqueness and previous-day rule avoidance before the final playable fallback.
- Removed duplicate random-play template entries. Practice and Endless choose a family first, select a template within that family, and avoid families seen in the previous eight puzzles when alternatives exist.
- Renamed the digit-sum rule and made its explanation show every displayed transition. Fixed weighted-recurrence wording and omitted zero adjustments from multiply-adjust descriptions. Multiply-adjust generation now rejects fixed-point starts that create a constant sequence.

## Variety sample review

- A seeded 100-puzzle random-play sample used 25 families and had no family repeat within the previous eight puzzles.
- A 250-day Daily sample had no exact puzzle repeats inside the 30-day cooldown. It still had 643 repeat occurrences across 1,250 slots after that window, so long-range exact repetition remains a limitation.
- These are one-sample checks, not a comprehensive distribution certification.

## Limitations

This remains a code-level audit, not an exhaustive generated-sample certification. The app build and seeded runtime generation checks passed. Automated tests were not run due the repository instruction against running tests when adding features. The full 10/10 target is not yet met: comprehensive explanation and visual-option audits, validation coverage, and a full test run remain.
