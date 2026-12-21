import type { AuthoredPuzzle } from '../data/puzzleTypes';
import { puzzles as authoredPuzzles } from '../data/puzzles';
import type { Puzzle } from '../types';
import type { AnswerPattern } from '../data/puzzleTypes';
import { templates, type GeneratedPuzzle } from './generator';
import { rateDifficulty } from './difficulty';
import { makeDailyLetterPuzzles } from './letterPuzzles';

const levels: Puzzle['difficulty'][] = ['Easy', 'Medium', 'Hard', 'Expert'];
const dailyAnchor = Date.UTC(2026, 10, 2);
const millisecondsPerDay = 86_400_000;
const cooldownDays = 30;
const newSelectorStartDate = '2026-11-26';
// Keep startup bounded. The pool fill below tops up each difficulty tier to
// the cooldown requirement, so a large up-front sample per template is wasteful.
const samplesPerTemplate = 72;
const minimumCandidateCount: Partial<Record<Puzzle['difficulty'], number>> = { Medium: 30, Hard: 60, Expert: 60 };
const cache = new Map<string, DailyPuzzle[] | null>();
const lineupCache = new Map<number, DailyPuzzle[] | null>();
type DailyLetterPuzzle = Puzzle & { pattern: AnswerPattern; letterPattern: NonNullable<Puzzle['letterPattern']> };
type DailyPuzzle = AuthoredPuzzle | GeneratedPuzzle | DailyLetterPuzzle;
type Pools = Record<Puzzle['difficulty'], DailyPuzzle[]>;
let legacyPools: Pools | undefined;
let diversePools: Pools | undefined;
const groupedPoolCache = new WeakMap<DailyPuzzle[], Map<string, DailyPuzzle[]>>();
const groupedFamilyPoolCache = new WeakMap<DailyPuzzle[], Map<string, DailyPuzzle[]>>();

function groupedByRule(pool: DailyPuzzle[]): Map<string, DailyPuzzle[]> {
  const cached = groupedPoolCache.get(pool);
  if (cached) return cached;
  const groups = new Map<string, DailyPuzzle[]>();
  for (const puzzle of pool) {
    const key = dailyRuleKey(puzzle);
    const group = groups.get(key) ?? [];
    group.push(puzzle);
    groups.set(key, group);
  }
  groupedPoolCache.set(pool, groups);
  return groups;
}

export function isWithinDailyCooldown(firstDay: number, secondDay: number): boolean {
  return Math.abs(firstDay - secondDay) < cooldownDays;
}

function signature(puzzle: DailyPuzzle): string {
  const visual = puzzle.visualPattern;
  return JSON.stringify([
    visual?.cells ?? puzzle.shapePattern?.sequence ?? puzzle.letterPattern?.sequence ?? puzzle.sequence,
    puzzle.shapePattern?.choices ?? null,
    visual ? visual.choices[visual.answerIndex] : puzzle.shapePattern?.answer ?? puzzle.letterPattern?.answer ?? puzzle.answer,
  ]);
}

function isShapePuzzle(puzzle: DailyPuzzle): boolean {
  return !puzzle.letterPattern && Boolean(puzzle.visualPattern || puzzle.shapePattern || puzzle.pattern.type === 'shape-cycle' || puzzle.pattern.type === 'visual-matrix');
}

function varietyKey(puzzle: DailyPuzzle): string {
  if (puzzle.letterPattern) return 'letter:' + puzzle.letterPattern.family + ':' + puzzle.letterPattern.firstStep + ':' + (puzzle.letterPattern.secondStep ?? '');
  if (puzzle.visualPattern) return 'visual:' + (puzzle.visualPattern.family ?? 'matrix') + ':' + (puzzle.visualPattern.taskFormat ?? 'matrix') + ':' + (puzzle.visualPattern.rows ?? 3) + 'x' + (puzzle.visualPattern.columns ?? 3) + ':' + (puzzle.visualPattern.ruleTypes ?? []).join('+');
  return puzzle.pattern.type + ':' + (puzzle.taskFormat ?? 'next-term');
}

function dailyRuleKey(puzzle: DailyPuzzle): string {
  if (puzzle.letterPattern) return 'letter-sequence';
  return puzzle.visualPattern ? 'visual:' + (puzzle.visualPattern.family ?? 'matrix') : puzzle.pattern.type;
}

// Family keys ignore numeric parameters so 2-step and 3-step variants still
// count as the same underlying reasoning pattern.
function patternFamilyKey(puzzle: DailyPuzzle): string {
  if (puzzle.letterPattern) return 'letter:' + puzzle.letterPattern.family;
  if (puzzle.visualPattern) return 'visual:' + (puzzle.visualPattern.family ?? 'matrix') + ':' + (puzzle.visualPattern.taskFormat ?? 'complete-matrix');
  return 'number:' + puzzle.pattern.type;
}

function groupedByFamily(pool: DailyPuzzle[]): Map<string, DailyPuzzle[]> {
  const cached = groupedFamilyPoolCache.get(pool);
  if (cached) return cached;
  const groups = new Map<string, DailyPuzzle[]>();
  for (const puzzle of pool) {
    const key = patternFamilyKey(puzzle);
    const group = groups.get(key) ?? [];
    group.push(puzzle);
    groups.set(key, group);
  }
  groupedFamilyPoolCache.set(pool, groups);
  return groups;
}

function hash(value: string): number {
  let result = 2166136261;
  for (const character of value) result = Math.imul(result ^ character.charCodeAt(0), 16777619);
  return result >>> 0;
}

function randomFromSeed(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4_294_967_296;
  };
}

function asLegacyPuzzle(puzzle: DailyPuzzle): DailyPuzzle {
  if (puzzle.visualPattern) return { ...puzzle, difficulty: 'Expert', difficultyScore: rateDifficulty(puzzle.sequence, puzzle.answer, puzzle.pattern).score };
  if (puzzle.letterPattern) return { ...puzzle, difficulty: 'Medium' };
  return puzzle;
}

function makePools(legacy = false): Pools {
  const collected: Record<Puzzle['difficulty'], Map<string, DailyPuzzle>> = {
    Easy: new Map(), Medium: new Map(), Hard: new Map(), Expert: new Map(),
  };
  const signatures = new Set<string>();
  const add = (puzzle: DailyPuzzle) => {
    const puzzleSignature = signature(puzzle);
    if (signatures.has(puzzleSignature)) return;
    signatures.add(puzzleSignature);
    collected[puzzle.difficulty].set(puzzle.id, puzzle);
  };

  authoredPuzzles.forEach(add);
  for (const [index, puzzle] of makeDailyLetterPuzzles().entries()) {
    const candidate = { ...puzzle, sequence: [index], pattern: { type: 'visual-matrix', shapeStep: 1, fillByRow: false, rotationByColumn: false } } as DailyLetterPuzzle;
    add(legacy ? asLegacyPuzzle(candidate) : candidate);
  }
  for (const template of templates) {
    const sampleCount = template.id === 'alternating-operations' ? samplesPerTemplate / 4 : samplesPerTemplate;
    for (let attempt = 0; attempt < sampleCount; attempt += 1) {
      const candidate = template.generate(randomFromSeed(hash(template.id + ':' + attempt)));
      add(legacy ? asLegacyPuzzle(candidate) : candidate);
    }
  }

  // Each visual difficulty tier needs enough distinct puzzles to satisfy the
  // daily slot and exact-puzzle cooldown constraints after the cutover.
  const shapeTemplate = templates.find((template) => template.id === 'visual-matrix')!;
  if (!legacy) {
    for (const level of ['Medium', 'Hard', 'Expert'] as const) {
      const visualCount = () => [...collected[level].values()].filter(isShapePuzzle).length;
      for (let attempt = 0; visualCount() < 32 && attempt < 2048; attempt += 1) {
        add(shapeTemplate.generate(randomFromSeed(hash('shape-tier:' + level + ':' + attempt))));
      }
    }
  }

  // Keep enough distinct options to cover the 30-day cooldown even when a
  // template's initial deterministic samples happen to cluster in one level.
  for (const level of ['Medium', 'Hard', 'Expert'] as const) {
    const target = minimumCandidateCount[level]!;
    for (let attempt = 0; collected[level].size < target && attempt < 512; attempt += 1) {
      const template = templates[attempt % templates.length];
      const candidate = template.generate(randomFromSeed(hash('pool-fill:' + level + ':' + attempt + ':' + template.id)));
      add(legacy ? asLegacyPuzzle(candidate) : candidate);
    }
  }

  // The Expert slots need one non-shape option and one shape option every day.
  // Keep separate reserves so neither kind can consume the other's cooldown pool.
  const shapeCount = () => [...collected.Expert.values()].filter(isShapePuzzle).length;
  const expertNonShapeCount = () => [...collected.Expert.values()].filter((puzzle) => !isShapePuzzle(puzzle)).length;
  for (let attempt = 0; shapeCount() < 32 && attempt < 512; attempt += 1) {
    const candidate = shapeTemplate.generate(randomFromSeed(hash('shape-reserve:' + attempt)));
    add(legacy ? asLegacyPuzzle(candidate) : candidate);
  }
  const nonShapeTemplates = templates.filter((template) => template.id !== 'visual-matrix');
  for (let attempt = 0; expertNonShapeCount() < 32 && attempt < 1024; attempt += 1) {
    const template = nonShapeTemplates[attempt % nonShapeTemplates.length];
    const candidate = template.generate(randomFromSeed(hash('expert-reserve:' + attempt + ':' + template.id)));
    add(legacy ? asLegacyPuzzle(candidate) : candidate);
  }

  if (!legacy) {
    const expertRuleTypes = new Set(
      [...collected.Expert.values()]
        .filter((puzzle) => !isShapePuzzle(puzzle) && !puzzle.letterPattern)
        .map((puzzle) => puzzle.pattern.type),
    );
    for (const ruleType of expertRuleTypes) {
      const candidateCount = () => [...collected.Expert.values()].filter(
        (puzzle) => !isShapePuzzle(puzzle) && puzzle.pattern.type === ruleType,
      ).length;
      const matchingTemplates = templates.filter((template) => {
        const sample = template.generate(randomFromSeed(hash('rule-sample:' + template.id)));
        return sample.pattern.type === ruleType;
      });
      for (let attempt = 0; candidateCount() < cooldownDays + 1 && attempt < 4096; attempt += 1) {
        const template = matchingTemplates[attempt % matchingTemplates.length];
        const candidate = template.generate(
          randomFromSeed(hash('rule-reserve:' + ruleType + ':' + attempt + ':' + template.id)),
        );
        if (candidate.difficulty !== 'Expert' || candidate.pattern.type !== ruleType) continue;
        if (![...candidate.sequence, candidate.answer].every(Number.isSafeInteger)) continue;
        if (![...candidate.sequence, candidate.answer].every((value) => Math.abs(value) <= 1_000_000)) continue;
        add(candidate);
      }
    }
  }

  return Object.fromEntries(levels.map((level) => [
    level,
    [...collected[level].values()].sort((left, right) => left.id.localeCompare(right.id)),
  ])) as Pools;
}

function dayIndex(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Daily puzzle date must use YYYY-MM-DD format.');
  const timestamp = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error('Daily puzzle date is invalid: ' + date + '.');
  }
  return Math.round((timestamp - dailyAnchor) / millisecondsPerDay);
}

function positiveModulo(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

function shapeSlotForDay(dayOffset: number): number {
  // Rotate visual puzzles between the two Expert slots so they do not always
  // appear at the end of the challenge.
  return 3 + positiveModulo(dayOffset, 2);
}

const lineupOrder = ['Medium', 'Hard', 'Hard', 'Expert', 'Expert'] as const;

/**
 * Three deterministic passes keep the exact-puzzle cooldown hard while relaxing
 * day-to-day rule variety first, then within-lineup category and rule variety.
 */
function selectLineup(dayOffset: number, available: Pools, previous: DailyPuzzle[] = [], recent: DailyPuzzle[] = []): DailyPuzzle[] {
  const blockedSignatures = new Set(recent.map(signature));
  const previousIds = new Set(previous.map((puzzle) => puzzle.id));
  const previousPatterns = new Set(previous.map(dailyRuleKey));
  const shapeSlot = shapeSlotForDay(dayOffset);
  const recentRuleCounts = new Map<string, number>();
  for (const puzzle of recent) recentRuleCounts.set(dailyRuleKey(puzzle), (recentRuleCounts.get(dailyRuleKey(puzzle)) ?? 0) + 1);

  for (let pass = 0; pass < 3; pass += 1) {
    const selected: DailyPuzzle[] = [];
    const usedSignatures = new Set(blockedSignatures);
    const usedCategories = new Set<string>();
    const usedPatterns = new Set<string>();
    let failed = false;

    for (let slot = 0; slot < lineupOrder.length; slot += 1) {
      const pool = available[lineupOrder[slot]];
      if (pool.length === 0) throw new Error('No generated puzzles are available for ' + lineupOrder[slot] + ' difficulty.');
      const grouped = groupedByRule(pool);
      const wantsLetters = positiveModulo(dayOffset, 3) === 2;
      const types = [...grouped.keys()].filter((type) => (type === 'letter-sequence') === (wantsLetters && slot === 0)).sort((left, right) =>
        (recentRuleCounts.get(left) ?? 0) - (recentRuleCounts.get(right) ?? 0)
        || hash(dayOffset + ':' + slot + ':' + pass + ':' + left) - hash(dayOffset + ':' + slot + ':' + pass + ':' + right));
      let chosen: DailyPuzzle | undefined;
      for (const type of types) {
        const candidates = grouped.get(type)!;
        const variantStart = positiveModulo(hash(dayOffset + ':' + slot + ':' + pass + ':' + type), candidates.length);
        for (let step = 0; step < candidates.length; step += 1) {
          const candidate = candidates[(variantStart + step) % candidates.length];
          const wantsShape = slot === shapeSlot;
          if (wantsShape !== isShapePuzzle(candidate)) continue;
          if (usedSignatures.has(signature(candidate)) || previousIds.has(candidate.id)) continue;
          const variety = varietyKey(candidate);
          if (pass === 0 && previousPatterns.has(type)) continue;
          if (pass < 2 && (usedCategories.has(candidate.category) || usedPatterns.has(variety))) continue;
          chosen = candidate;
          break;
        }
        if (chosen) break;
      }

      if (!chosen) {
        failed = true;
        break;
      }
      selected.push(chosen);
      const chosenType = dailyRuleKey(chosen);
      recentRuleCounts.set(chosenType, (recentRuleCounts.get(chosenType) ?? 0) + 1);
      usedSignatures.add(signature(chosen));
      usedCategories.add(chosen.category);
      usedPatterns.add(varietyKey(chosen));
    }

    if (!failed) return selected;
  }

  // This should only be reachable if the candidate set is smaller than the
  // cooldown window. Keep the app playable while preserving exact uniqueness.
  const selected: DailyPuzzle[] = [];
  const blocked = new Set([...recent.map(signature), ...previous.map(signature)]);
  for (let slot = 0; slot < lineupOrder.length; slot += 1) {
    const pool = available[lineupOrder[slot]];
    const wantsShape = slot === shapeSlot;
    const wantsLetters = positiveModulo(dayOffset, 3) === 2;
    const candidate = pool.find((item) => isShapePuzzle(item) === wantsShape && Boolean(item.letterPattern) === (wantsLetters && slot === 0) && !blocked.has(signature(item)));
    if (!candidate) throw new Error('The Daily Challenge candidate pool is smaller than its 30-day repeat window.');
    selected.push(candidate);
    blocked.add(signature(candidate));
  }
  return selected;
}

function selectDiverseLineup(dayOffset: number, available: Pools, history: DailyPuzzle[], blockedSignatures: Set<string>, previous: DailyPuzzle[]): DailyPuzzle[] {
  const recentFamilyCounts = new Map<string, number>();
  for (const puzzle of history) {
    const family = patternFamilyKey(puzzle);
    recentFamilyCounts.set(family, (recentFamilyCounts.get(family) ?? 0) + 1);
  }
  const requireLetter = positiveModulo(dayOffset, 3) === 2;
  const daysSinceCutover = dayOffset - dayIndex(newSelectorStartDate);
  const targetVisualSlot = positiveModulo(daysSinceCutover, lineupOrder.length);
  // This cycle spreads letters across all five slots without colliding with
  // the visual slot on any every-third-day challenge.
  const letterSlotCycle = [0, 1, 4, 2, 3] as const;
  const targetLetterSlot = requireLetter
    ? letterSlotCycle[positiveModulo(Math.floor(daysSinceCutover / 3), letterSlotCycle.length)]
    : -1;
  const previousRuleTypes = new Set(previous.filter((puzzle) => !isShapePuzzle(puzzle) && !puzzle.letterPattern).map((puzzle) => puzzle.pattern.type));
  const selected: (DailyPuzzle | undefined)[] = Array(lineupOrder.length);
  const usedFamilies = new Set<string>();
  const usedCategories = new Set<string>();
  const usedVarieties = new Set<string>();
  const usedSignatures = new Set(blockedSignatures);
  const maxSearchNodes = 20_000;

  const passes = [
    { allowPreviousRuleRepeat: false, allowCategoryRepeat: false, allowVarietyRepeat: false },
    { allowPreviousRuleRepeat: false, allowCategoryRepeat: true, allowVarietyRepeat: false },
    { allowPreviousRuleRepeat: false, allowCategoryRepeat: true, allowVarietyRepeat: true },
    { allowPreviousRuleRepeat: true, allowCategoryRepeat: false, allowVarietyRepeat: false },
    { allowPreviousRuleRepeat: true, allowCategoryRepeat: true, allowVarietyRepeat: false },
    { allowPreviousRuleRepeat: true, allowCategoryRepeat: true, allowVarietyRepeat: true },
  ];

  for (const pass of passes) {
    let searchNodes = 0;

    function choicesForSlot(slot: number): Array<{ family: string; candidates: DailyPuzzle[] }> {
      const grouped = groupedByFamily(available[lineupOrder[slot]]);
      const choices: Array<{ family: string; candidates: DailyPuzzle[] }> = [];
      for (const [family, familyPuzzles] of grouped) {
        if (usedFamilies.has(family)) continue;
        const candidates = familyPuzzles.filter((candidate) => {
          const visual = isShapePuzzle(candidate);
          const letter = Boolean(candidate.letterPattern);
          return !usedSignatures.has(signature(candidate))
            && (visual === (slot === targetVisualSlot))
            && (letter === (slot === targetLetterSlot))
            && (pass.allowPreviousRuleRepeat || visual || letter || !previousRuleTypes.has(candidate.pattern.type))
            && (pass.allowCategoryRepeat || !usedCategories.has(candidate.category))
            && (pass.allowVarietyRepeat || !usedVarieties.has(varietyKey(candidate)));
        });
        if (candidates.length === 0) continue;
        const variantStart = positiveModulo(hash(dayOffset + ':' + slot + ':' + family), candidates.length);
        choices.push({
          family,
          candidates: [...candidates.slice(variantStart), ...candidates.slice(0, variantStart)],
        });
      }
      choices.sort((left, right) =>
        (recentFamilyCounts.get(left.family) ?? 0) - (recentFamilyCounts.get(right.family) ?? 0)
        || hash(dayOffset + ':' + slot + ':' + left.family) - hash(dayOffset + ':' + slot + ':' + right.family)
        || left.family.localeCompare(right.family));
      return choices;
    }

    function search(remainingSlots: number[]): boolean {
      searchNodes += 1;
      if (searchNodes > maxSearchNodes) return false;
      if (remainingSlots.length === 0) return true;

      let slot = remainingSlots[0];
      let slotChoices = choicesForSlot(slot);
      for (const candidateSlot of remainingSlots.slice(1)) {
        const candidateChoices = choicesForSlot(candidateSlot);
        if (candidateChoices.length < slotChoices.length) {
          slot = candidateSlot;
          slotChoices = candidateChoices;
        }
      }
      if (slotChoices.length === 0) return false;

      const nextSlots = remainingSlots.filter((candidateSlot) => candidateSlot !== slot);
      for (const { family, candidates } of slotChoices) {
        for (const candidate of candidates) {
          const puzzleSignature = signature(candidate);
          const variety = varietyKey(candidate);
          selected[slot] = candidate;
          usedFamilies.add(family);
          usedCategories.add(candidate.category);
          usedVarieties.add(variety);
          usedSignatures.add(puzzleSignature);
          if (search(nextSlots)) return true;
          selected[slot] = undefined;
          usedFamilies.delete(family);
          usedCategories.delete(candidate.category);
          usedVarieties.delete(variety);
          usedSignatures.delete(puzzleSignature);
        }
      }
      return false;
    }

    if (search(lineupOrder.map((_, slot) => slot))) return selected as DailyPuzzle[];
  }

  throw new Error('The Daily Challenge candidate pool cannot satisfy its rule variety and cooldown requirements on day ' + dayOffset + ' (previous: ' + [...previousRuleTypes].join(', ') + '; expert candidates: ' + [...groupedByRule(available.Expert)].map(([type, puzzles]) => type + '=' + puzzles.filter((puzzle) => !isShapePuzzle(puzzle) && !puzzle.letterPattern && !blockedSignatures.has(signature(puzzle)) && !previousRuleTypes.has(puzzle.pattern.type)).length).join(', ') + ').');
}

function selectDiverseWithHistory(day: number, available: Pools): DailyPuzzle[] {
  const recentHistory: DailyPuzzle[] = [];
  const blockedSignatures = new Set<string>();
  for (let priorDay = day - cooldownDays; priorDay < day; priorDay += 1) {
    const lineup = lineupCache.get(priorDay);
    if (!lineup) continue;
    recentHistory.push(...lineup);
    if (isWithinDailyCooldown(priorDay, day)) for (const puzzle of lineup) blockedSignatures.add(signature(puzzle));
  }
  return selectDiverseLineup(day, available, recentHistory, blockedSignatures, lineupCache.get(day - 1) ?? []);
}

function poolsForDay(day: number): Pools {
  if (day >= dayIndex(newSelectorStartDate)) return diversePools ?? (diversePools = makePools());
  return legacyPools ?? (legacyPools = makePools(true));
}

function selectWithHistory(day: number, adjacent: DailyPuzzle[] = []): DailyPuzzle[] {
  const available = poolsForDay(day);
  if (day >= dayIndex(newSelectorStartDate)) return selectDiverseWithHistory(day, available);
  const recent: DailyPuzzle[] = [];
  for (let cachedDay = day - cooldownDays + 1; cachedDay < day + cooldownDays; cachedDay += 1) {
    if (!isWithinDailyCooldown(cachedDay, day) || cachedDay === day) continue;
    const lineup = lineupCache.get(cachedDay);
    if (lineup) recent.push(...lineup);
  }
  return selectLineup(day, available, adjacent, recent);
}

function ensureAnchorHistory(): void {
  if (lineupCache.has(-1)) return;
  const available = poolsForDay(-1);
  lineupCache.set(-1, selectLineup(-1, available));
  for (let day = -2; day >= -(cooldownDays - 1); day -= 1) {
    lineupCache.set(day, selectWithHistory(day, lineupCache.get(day + 1) ?? []));
  }
}

function lineupForOffset(offset: number): DailyPuzzle[] {
  if (lineupCache.has(offset)) return lineupCache.get(offset)!;
  ensureAnchorHistory();
  if (offset >= 0) {
    for (let day = 0; day <= offset; day += 1) {
      if (!lineupCache.has(day)) lineupCache.set(day, selectWithHistory(day, lineupCache.get(day - 1) ?? []));
    }
  } else {
    for (let day = -cooldownDays; day >= offset; day -= 1) {
      if (!lineupCache.has(day)) lineupCache.set(day, selectWithHistory(day, lineupCache.get(day + 1) ?? []));
    }
  }
  return lineupCache.get(offset)!;
}

export function dailyPuzzles(date: string): DailyPuzzle[] | null {
  if (cache.has(date)) return cache.get(date) ?? null;
  const offset = dayIndex(date);
  const selected = lineupForOffset(offset);
  cache.set(date, selected);
  return selected;
}

export function dailyIds(date: string): string[] | null {
  return dailyPuzzles(date)?.map((puzzle) => puzzle.id) ?? null;
}

export function hasDailyComposition(ids: string[]): boolean {
  if (ids.length !== 5) return false;
  const legacy = legacyPools ?? (legacyPools = makePools(true));
  const diverse = diversePools ?? (diversePools = makePools());
  if (new Set(ids).size !== ids.length) return false;

  const pools = [...levels.flatMap((level) => legacy[level]), ...levels.flatMap((level) => diverse[level])];
  const candidatesById = ids.map((id) => pools.filter((puzzle) => puzzle.id === id));
  if (candidatesById.some((candidates) => candidates.length === 0)) return false;

  function findComposition(index: number, selected: DailyPuzzle[], shapeCount: number): boolean {
    if (shapeCount > 1) return false;
    if (index === ids.length) {
      return shapeCount === 1 && selected.every((puzzle, slot) => puzzle.difficulty === lineupOrder[slot]);
    }

    for (const candidate of candidatesById[index]) {
      if (candidate.difficulty !== lineupOrder[index]) continue;
      selected.push(candidate);
      if (findComposition(index + 1, selected, shapeCount + Number(isShapePuzzle(candidate)))) return true;
      selected.pop();
    }
    return false;
  }

  return findComposition(0, [], 0);
}

export function isCurrentDailyIds(date: string, ids: string[]): boolean {
  const expected = dailyIds(date);
  return expected !== null && ids.length === expected.length && ids.every((id, index) => id === expected[index]);
}
