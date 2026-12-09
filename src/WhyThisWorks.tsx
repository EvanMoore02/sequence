import { Fragment, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import type { Puzzle, VisualTile } from './types';
import SequenceDisplay, { TileImage } from './SequenceDisplay';
import { readSettings } from './engine/settings';
import './WhyThisWorks.css';

type PatternInfo = { type: string; step?: number; factor?: number; offset?: number; oddStep?: number; evenStep?: number; byPosition?: boolean; factorA?: number; factorB?: number; offsetA?: number; offsetB?: number; growth?: number; firstDifference?: number; exponent?: number; modulus?: number; firstStep?: number; secondStep?: number; sides?: number; start?: number };

export default function WhyThisWorks({ puzzle }: { puzzle: Puzzle }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const terms = useMemo((): string[] => {
    if (puzzle.letterPattern) return [...puzzle.letterPattern.sequence, puzzle.letterPattern.answer];
    if (puzzle.shapePattern) return [...puzzle.shapePattern.sequence, puzzle.shapePattern.answer];
    if (puzzle.visualPattern) return [];
    if (puzzle.taskFormat === 'find-odd-term') return (puzzle.displaySequence ?? puzzle.sequence).map(String);
    return [...puzzle.sequence.slice(0, puzzle.answerIndex ?? puzzle.sequence.length), ...(puzzle.answerIndex === undefined ? [] : [puzzle.answer]), ...puzzle.sequence.slice(puzzle.answerIndex ?? puzzle.sequence.length), ...(puzzle.answerIndex === undefined ? [puzzle.answer] : [])].map(String);
  }, [puzzle]);
  const differences = useMemo(() => terms.slice(1).map((term, index) => {
    const before = puzzle.letterPattern ? puzzle.letterPattern.sequence[index].charCodeAt(0) - 65 : Number(terms[index]);
    const after = puzzle.letterPattern ? term.charCodeAt(0) - 65 : Number(term);
    if (!Number.isFinite(before) || !Number.isFinite(after)) return '';
    let delta = after - before;
    if (puzzle.letterPattern) {
      if (delta > 13) delta -= 26;
      if (delta < -13) delta += 26;
    }
    return (delta > 0 ? '+' : '') + delta;
  }), [puzzle, terms]);
  const operations = useMemo(() => differences.map((difference, index) => operationLabel(puzzle, terms, index, difference)), [puzzle, terms, differences]);
  const pattern = (puzzle as Puzzle & { pattern?: PatternInfo }).pattern;
  const ruleText = `${puzzle.rule} ${puzzle.explanation}`.toLowerCase();
  const addsPreviousPair = /(?:add|sum).{0,35}(?:previous|prior|preceding) (?:two|2)|(?:previous|prior|preceding) (?:two|2).{0,35}(?:add|sum)/.test(ruleText);
  const equations = makeEquationSteps(puzzle, terms, pattern, addsPreviousPair);
  const stageCount = puzzle.visualPattern ? (puzzle.visualPattern.rows ?? 3) : equations?.length ?? Math.max(1, differences.length);
  const visualCaption = puzzle.visualPattern ? visualRowCaption(puzzle, step) : null;
  const stepDelay = puzzle.visualPattern ? 2400 : equations?.some((equation) => equation.length > 36) ? 2200 : 1700;
  const stepAnnouncement = equations?.[step] ?? visualCaption ?? (puzzle.shapePattern
    ? `Shape ${terms[step]} changes to ${terms[step + 1] ?? terms[step]}. ${puzzle.rule}`
    : puzzle.letterPattern
      ? `${terms[step]} to ${terms[step + 1] ?? terms[step]}: ${operations[step] ?? puzzle.rule}`
      : `From ${terms[step]} to ${terms[step + 1] ?? terms[step]}: ${operations[step] ?? puzzle.rule}`);

  useEffect(() => {
    const preference = readSettings().motion;
    const reducedMotion = preference === 'reduce' || (preference === 'system' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setStep(reducedMotion ? stageCount - 1 : 0);
    setPlaying(!reducedMotion);
  }, [puzzle.id, stageCount]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setStep((current) => (current + 1) % stageCount), stepDelay);
    return () => window.clearTimeout(timer);
  }, [playing, step, stageCount, stepDelay]);

  return <section className={'why-works ' + (playing ? 'is-playing' : 'is-paused')} aria-label="Why this works">
    <div className="why-works-heading"><b>See the pattern in action</b><span>{playing ? 'Playing · step ' + (step + 1) + ' of ' + stageCount : 'Paused · step ' + (step + 1) + ' of ' + stageCount}</span></div>
    <>
      {equations ? <div className="why-works-recurrence" aria-label="Worked pattern examples">
        {equations.map((equation, index) => <div className={'why-works-equation' + (step === index ? ' active' : '')} key={index}>{equation}</div>)}
      </div> : puzzle.visualPattern ? <>
        <SequenceDisplay puzzle={puzzle} revealed solved walkthroughStep={step} />
        <VisualAction puzzle={puzzle} rowIndex={step} />
      </> : puzzle.shapePattern ? <SequenceDisplay puzzle={puzzle} revealed solved walkthroughStep={step} /> : <div className="why-works-math" aria-live="polite">
        <div className="why-works-terms">{terms.map((term, index) => <span className={step === index || step === index - 1 ? 'active' : ''} key={index}>{term}</span>)}</div>
        {operations.some(Boolean) && <div className="why-works-deltas">{operations.map((operation, index) => operation ? <span className={step === index ? 'active' : ''} key={index}>{operation}</span> : null)}</div>}
      </div>}
      <p className="why-works-rule">{visualCaption ?? puzzle.rule}</p>
      <p className="visually-hidden" aria-live="polite" aria-atomic="true">{stepAnnouncement}</p>
      <button type="button" className="why-works-toggle" aria-label={playing ? 'Pause walkthrough' : 'Play walkthrough'} aria-pressed={!playing} onClick={() => setPlaying((current) => !current)}>{playing ? <><Pause size={14} /> Pause</> : <><Play size={14} fill="currentColor" /> Play</>}</button>
    </>
  </section>;
}

function makeEquationSteps(puzzle: Puzzle, terms: string[], pattern: PatternInfo | undefined, addsPreviousPair: boolean): string[] | null {
  if (!pattern && addsPreviousPair) return terms.slice(2).map((result, index) => `${result} = ${terms[index]} + ${terms[index + 1]}`);
  if (!pattern || puzzle.letterPattern || puzzle.shapePattern || puzzle.visualPattern) return null;
  const numericTerms = terms.map(Number);
  const equation = (index: number, expression: string) => `${terms[index]} = ${expression}`;
  switch (pattern.type) {
    case 'fibonacci':
    case 'lucas': return terms.slice(2).map((_, offset) => { const i = offset + 2; return equation(i, `${terms[i - 2]} + ${terms[i - 1]}`); });
    case 'tribonacci': return terms.slice(3).map((_, offset) => { const i = offset + 3; return equation(i, `${terms[i - 3]} + ${terms[i - 2]} + ${terms[i - 1]}`); });
    case 'look-and-say': return terms.slice(1).map((_, offset) => { const i = offset + 1; return `${terms[i - 1]} → ${sayDigits(terms[i - 1])} → ${terms[i]}`; });
    case 'digit-product': return terms.slice(1).map((_, offset) => { const i = offset + 1, digits = String(Math.abs(numericTerms[i - 1])).split('').join(' × '); return equation(i, `${terms[i - 1]} + (${digits})`); });
    case 'digit-sum': return terms.slice(1).map((_, offset) => { const i = offset + 1, digits = String(Math.abs(numericTerms[i - 1])).split('').join(' + '); return equation(i, `${terms[i - 1]} + (${digits})`); });
    case 'arithmetic': return terms.slice(1).map((_, offset) => equation(offset + 1, `${terms[offset]} ${pattern.step! >= 0 ? '+' : '−'} ${Math.abs(pattern.step!)}`));
    case 'geometric': return terms.slice(1).map((_, offset) => equation(offset + 1, `${terms[offset]} × ${pattern.factor}`));
    case 'multiply-adjust': return terms.slice(1).map((_, offset) => equation(offset + 1, `${terms[offset]} × ${pattern.factor} ${pattern.offset! >= 0 ? '+' : '−'} ${Math.abs(pattern.offset!)}`));
    case 'alternating-operation': return terms.slice(1).map((_, offset) => {
      const factor = offset % 2 === 0 ? pattern.factorA : pattern.factorB;
      const adjustment = offset % 2 === 0 ? pattern.offsetA : pattern.offsetB;
      const sign = (adjustment ?? 0) >= 0 ? '+' : '−';
      return equation(offset + 1, `${terms[offset]} × ${factor} ${sign} ${Math.abs(adjustment ?? 0)}`);
    });
    case 'alternating': {
      if (pattern.byPosition) {
        const odd = terms.map((_, i) => i).filter((i) => i % 2 === 0);
        const even = terms.map((_, i) => i).filter((i) => i % 2 === 1);
        return [
          ...odd.slice(1).map((i) => `${terms[i]} = ${terms[i - 2]} + ${pattern.oddStep} (odd positions)`),
          ...even.slice(1).map((i) => `${terms[i]} = ${terms[i - 2]} + ${pattern.evenStep} (even positions)`),
        ];
      }
      return terms.slice(1).map((_, offset) => { const step = offset % 2 === 0 ? pattern.oddStep : pattern.evenStep; return equation(offset + 1, `${terms[offset]} + ${step}`); });
    }
    case 'interleaved': {
      const odd = terms.map((_, i) => i).filter((i) => i % 2 === 0);
      const even = terms.map((_, i) => i).filter((i) => i % 2 === 1);
      return [
        ...odd.slice(1).map((i) => `${terms[i]} = ${terms[i - 2]} + ${pattern.firstStep} (odd positions)`),
        ...even.slice(1).map((i) => `${terms[i]} = ${terms[i - 2]} + ${pattern.secondStep} (even positions)`),
      ];
    }
    case 'increasing-difference':
    case 'decreasing-difference':
    case 'prime-gaps': return terms.slice(1).map((_, offset) => {
      const i = offset + 1, gap = numericTerms[i] - numericTerms[i - 1];
      if (i < 2) return equation(i, `${terms[i - 1]} + ${gap}`);
      const priorGap = numericTerms[i - 1] - numericTerms[i - 2];
      const sign = pattern.type === 'decreasing-difference' ? '−' : '+';
      return equation(i, `${terms[i - 1]} + (${priorGap} ${sign} ${pattern.growth})`);
    });
    case 'doubling-difference': return terms.slice(1).map((_, offset) => {
      const i = offset + 1, gap = numericTerms[i] - numericTerms[i - 1];
      return equation(i, i < 2 ? `${terms[i - 1]} + ${gap}` : `${terms[i - 1]} + (${numericTerms[i - 1] - numericTerms[i - 2]} × 2)`);
    });
    case 'triangular': return terms.slice(1).map((_, offset) => { const i = offset + 1; return equation(i, `${terms[i - 1]} + ${numericTerms[i] - numericTerms[i - 1]} (next counting number)`); });
    case 'weighted-recurrence': return terms.slice(2).map((_, offset) => { const i = offset + 2; return equation(i, `${terms[i - 1]} × ${pattern.factor} + ${terms[i - 2]} ${pattern.offset ? (pattern.offset > 0 ? '+ ' : '− ') + Math.abs(pattern.offset) : ''}`); });
    case 'pell': return terms.slice(2).map((_, offset) => { const i = offset + 2; return equation(i, `2 × ${terms[i - 1]} + ${terms[i - 2]}`); });
    case 'reverse-add': return terms.slice(1).map((_, offset) => { const i = offset + 1, reversed = String(Math.abs(numericTerms[i - 1])).split('').reverse().join(''); return equation(i, `${terms[i - 1]} + ${reversed}`); });
    case 'reverse-digits': return terms.slice(1).map((_, offset) => { const i = offset + 1; return equation(i, `reverse(${terms[i - 1]})`); });
    case 'collatz': return terms.slice(1).map((_, offset) => { const i = offset + 1, before = numericTerms[i - 1]; return equation(i, before % 2 === 0 ? `${terms[i - 1]} ÷ 2` : `3 × ${terms[i - 1]} + 1`); });
    case 'modular-cycle': return terms.slice(1).map((_, offset) => equation(offset + 1, `(${terms[offset]} + ${pattern.step}) mod ${pattern.modulus}`));
    case 'prime': return terms.slice(1).map((_, offset) => equation(offset + 1, `next prime after ${terms[offset]}`));
    case 'factorial': return terms.slice(1).map((_, offset) => { const i = offset + 1, multiplier = numericTerms[i] / numericTerms[i - 1]; return equation(i, `${terms[i - 1]} × ${multiplier}`); });
    case 'power': return terms.slice(1).map((_, offset) => { const i = offset + 1, base = Math.round(Math.pow(numericTerms[i], 1 / (pattern.exponent ?? 2))); return equation(i, `${base}^${pattern.exponent}`); });
    case 'polygonal': return terms.slice(1).map((_, offset) => { const i = offset + 1, n = (pattern.start ?? 1) + i; return equation(i, `((${pattern.sides}−2)×${n}²−(${pattern.sides}−4)×${n})÷2`); });
    case 'shape-cycle': return terms.slice(1).map((_, offset) => equation(offset + 1, `${terms[offset]} + ${pattern.step} place(s) in the repeating cycle`));
    default: return null;
  }
}

function sayDigits(value: string): string {
  const runs: string[] = [];
  for (let index = 0; index < value.length;) {
    let end = index + 1;
    while (end < value.length && value[end] === value[index]) end += 1;
    const count = end - index;
    const countName = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][count] ?? String(count);
    runs.push(`${countName} ${value[index]}${count === 1 ? '' : 's'}`);
    index = end;
  }
  return runs.join(', ');
}

function operationLabel(puzzle: Puzzle, terms: string[], index: number, difference: string): string {
  if (puzzle.letterPattern) return difference + ' letters';
  const pattern = (puzzle as Puzzle & { pattern?: PatternInfo }).pattern;
  const numericDifference = Number(difference);
  const signedDifference = `${numericDifference > 0 ? '+' : ''}${numericDifference}`;
  switch (pattern?.type) {
    case 'arithmetic': return `${pattern.step! >= 0 ? '+' : '−'}${Math.abs(pattern.step!)}`;
    case 'geometric': return `×${pattern.factor}`;
    case 'multiply-adjust': return `×${pattern.factor} ${pattern.offset! >= 0 ? '+' : '−'} ${Math.abs(pattern.offset!)}`;
    case 'alternating': return pattern.byPosition ? 'switch track' : `+${index % 2 === 0 ? pattern.oddStep : pattern.evenStep}`;
    case 'interleaved': return 'switch track';
    case 'fibonacci':
    case 'lucas': return index > 0 ? `+${terms[index - 1]}` : 'repeat start';
    case 'tribonacci': return index > 1 ? `+${terms[index - 1]} + ${terms[index - 2]}` : `+${terms[index - 1]}`;
    case 'increasing-difference':
    case 'decreasing-difference':
    case 'doubling-difference':
    case 'triangular': return signedDifference;
    case 'factorial': {
      const before = Number(terms[index]), after = Number(terms[index + 1]);
      return before && after % before === 0 ? `×${after / before}` : 'multiply up';
    }
    case 'power': return `${Math.sqrt(Number(terms[index]))}² → ${Math.sqrt(Number(terms[index + 1]))}²`;
    case 'weighted-recurrence': return `×${pattern.factor}, then add earlier term`;
    case 'alternating-operation': {
      const factor = index % 2 === 0 ? pattern.factorA : pattern.factorB;
      const offset = index % 2 === 0 ? pattern.offsetA : pattern.offsetB;
      return `×${factor} ${(offset ?? 0) >= 0 ? '+' : '−'} ${Math.abs(offset ?? 0)}`;
    }
    default: return '';
  }
}

const kindName: Record<string, string> = { triangle: 'triangle', pentagon: 'pentagon', arrow: 'arrow', 'l-block': 'L-shape' };
const cornerName = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];

function visualRowTiles(puzzle: Puzzle, rowIndex: number): VisualTile[] {
  const visual = puzzle.visualPattern!;
  const columns = visual.columns ?? 3;
  return Array.from({ length: columns }, (_, column) => {
    const index = rowIndex * columns + column;
    return visual.cells[index] ?? (index === visual.missingIndex ? visual.choices[visual.answerIndex] : []) ?? [];
  });
}

function VisualAction({ puzzle, rowIndex }: { puzzle: Puzzle; rowIndex: number }) {
  const family = puzzle.visualPattern?.family;
  const operation = family === 'shape-xor' ? 'Shared shapes cancel' : family === 'shape-union' ? 'Combine, keep each once' : family === 'shape-overlap' ? 'Keep shared shapes' : family === 'orbit-movement' ? 'Move clockwise' : family === 'reflection' || family === 'diagonal-symmetry' ? 'Mirror the pattern' : family === 'count-progression' ? 'Add one shape' : family === 'nested-shapes' ? 'Advance both layers' : family === 'row-distribution' ? 'Use each shape once' : 'Apply the same change';
  const tiles = visualRowTiles(puzzle, rowIndex);
  return <div className="why-works-visual-demo" key={rowIndex} aria-label={'Animated pattern example, row ' + (rowIndex + 1)}>
    <div className="why-works-visual-flow">
      {tiles.map((tile, index) => <Fragment key={index}>
        <div className="why-works-visual-step" style={{ animationDelay: `${index * 180}ms` }}>
          <div className="why-works-visual-tile"><TileImage tile={tile} /></div>
          <small>{index < 2 && (family === 'shape-xor' || family === 'shape-union' || family === 'shape-overlap') ? `Input ${index + 1}` : index === tiles.length - 1 ? 'Result' : `Step ${index + 1}`}</small>
        </div>
        {index < tiles.length - 1 && <ArrowRight className="why-works-flow-arrow" size={16} aria-hidden="true" />}
      </Fragment>)}
    </div>
    <span className="why-works-operation">{operation}</span>
  </div>;
}

function visualRowCaption(puzzle: Puzzle, rowIndex: number): string {
  const visual = puzzle.visualPattern!;
  const row = visualRowTiles(puzzle, rowIndex);
  const label = (tile: NonNullable<typeof row[number]>) => tile.length ? tile.map((shape) => {
    const count = shape.count ?? 1;
    const name = kindName[shape.kind] ?? shape.kind;
    const position = shape.slot === undefined ? '' : ' at ' + cornerName[shape.slot];
    const turn = shape.rotation ? ', turned ' + shape.rotation + '°' : '';
    const fill = shape.fill === 'outline' ? 'outline ' : '';
    return `${count > 1 ? count + ' ' : ''}${fill}${name}${shape.inside ? ' with ' + kindName[shape.inside] + ' inside' : ''}${position}${turn}`;
  }).join(' + ') : 'empty';
  const items = row.map(label);
  const family = visual.family;
  if (family === 'count-progression') return `Across row ${rowIndex + 1}, the ${row[0]?.[0] ? kindName[row[0][0].kind] : 'shape'} stays the same while the count goes ${row.map((tile) => tile[0]?.count ?? 0).join(' → ')}.`;
  if (family === 'orbit-movement') return `Across row ${rowIndex + 1}, the same shape moves ${row.map((tile) => tile[0]?.slot === undefined ? 'through the corners' : cornerName[tile[0].slot]).join(' → ')}.`;
  if (family === 'shape-xor' || family === 'shape-union' || family === 'shape-overlap') {
    const operation = family === 'shape-xor' ? 'Shared shapes cancel; the rest remain.' : family === 'shape-overlap' ? 'Only the shared shapes remain.' : 'Combine the shapes, keeping each only once.';
    return `Row ${rowIndex + 1}: ${items[0]} and ${items[1]} → ${items[2]}. ${operation}`;
  }
  if (family === 'row-distribution') return `Across row ${rowIndex + 1}: ${items.join(' → ')}. Each shape appears once in the row.`;
  if (family === 'nested-shapes') return `Across row ${rowIndex + 1}, compare the outer shape and the shape inside: ${items.join(' → ')}.`;
  if (family === 'reflection') return `Row ${rowIndex + 1}: the outside shapes mirror around the center tile. The center continues the shape cycle: ${items.join(' → ')}.`;
  if (family === 'diagonal-symmetry') return `Row ${rowIndex + 1}: compare each tile with its partner across the top-left to bottom-right diagonal.`;
  if (family === 'odd-tile-out') return `Row ${rowIndex + 1} contains ${items.join(', ')}. Look for the one tile whose shape differs from the others.`;
  const changes = row.slice(1).map((tile, index) => {
    const before = row[index]?.[0], after = tile?.[0];
    if (!before || !after) return '';
    const features: string[] = [];
    if (before.kind !== after.kind) features.push(`${kindName[before.kind]} → ${kindName[after.kind]}`);
    if (before.fill !== after.fill) features.push(`${before.fill} → ${after.fill} fill`);
    if (before.rotation !== after.rotation) features.push(`${before.rotation}° → ${after.rotation}° turn`);
    if ((before.count ?? 1) !== (after.count ?? 1)) features.push(`${before.count ?? 1} → ${after.count ?? 1} shapes`);
    if (before.slot !== after.slot && before.slot !== undefined && after.slot !== undefined) features.push(`${cornerName[before.slot]} → ${cornerName[after.slot]}`);
    return features.length ? features.join(', ') : 'same features';
  });
  return `Row ${rowIndex + 1}: ${changes.join('; then ')}.`;
}
