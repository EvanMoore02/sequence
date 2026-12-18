import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import type { Puzzle, VisualTile } from './types';
import SequenceDisplay, { TileImage } from './SequenceDisplay';
import { readSettings } from './engine/settings';
import './WhyThisWorks.css';

type TermTrace = { width: number; height: number; path: string; x: number; y: number };

type PatternInfo = { type: string; step?: number; factor?: number; offset?: number; oddStep?: number; evenStep?: number; byPosition?: boolean; factorA?: number; factorB?: number; offsetA?: number; offsetB?: number; growth?: number; firstDifference?: number; exponent?: number; modulus?: number; firstStep?: number; secondStep?: number; sides?: number; start?: number };

export default function WhyThisWorks({ puzzle }: { puzzle: Puzzle }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const termsRef = useRef<HTMLDivElement>(null);
  const [termTrace, setTermTrace] = useState<TermTrace | null>(null);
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
  const traceTerms = !equations && !puzzle.visualPattern && !puzzle.shapePattern;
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

  useEffect(() => {
    const container = termsRef.current;
    if (!container || !traceTerms || step >= terms.length - 1) {
      setTermTrace(null);
      return;
    }
    const updateTrace = () => {
      const nodes = container.querySelectorAll<HTMLElement>(':scope > span');
      const from = nodes[step]?.getBoundingClientRect();
      const to = nodes[step + 1]?.getBoundingClientRect();
      const bounds = container.getBoundingClientRect();
      if (!from || !to || !bounds.width || !bounds.height) {
        setTermTrace(null);
        return;
      }
      const x = (to.left + to.width / 2) - bounds.left;
      const y = to.top - bounds.top;
      const startX = (from.left + from.width / 2) - bounds.left;
      const startY = from.top - bounds.top;
      const lift = Math.min(startY, y) - 12;
      setTermTrace({
        width: bounds.width,
        height: bounds.height,
        path: 'M ' + startX + ' ' + startY + ' Q ' + ((startX + x) / 2) + ' ' + lift + ' ' + x + ' ' + y,
        x,
        y,
      });
    };
    updateTrace();
    window.addEventListener('resize', updateTrace);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateTrace);
    observer?.observe(container);
    return () => {
      window.removeEventListener('resize', updateTrace);
      observer?.disconnect();
    };
  }, [puzzle.id, step, terms.length, traceTerms]);

  return <section className={'why-works ' + (playing ? 'is-playing' : 'is-paused')} aria-label="Why this works">
    <div className="why-works-heading"><b>See the pattern in action</b><span>{playing ? 'Playing · step ' + (step + 1) + ' of ' + stageCount : 'Paused · step ' + (step + 1) + ' of ' + stageCount}</span></div>
    <>
      {equations ? <div className="why-works-recurrence" aria-label="Worked pattern examples">
        {equations.map((equation, index) => <div className={'why-works-equation' + (step === index ? ' active' : '')} key={index}>{equation}</div>)}
      </div> : puzzle.visualPattern ? <>
        <SequenceDisplay puzzle={puzzle} revealed solved walkthroughStep={step} />
        <VisualAction puzzle={puzzle} rowIndex={step} />
      </> : puzzle.shapePattern ? <SequenceDisplay puzzle={puzzle} revealed solved walkthroughStep={step} /> : <div className="why-works-math" aria-live="polite">
        <div className="why-works-terms" ref={termsRef}>{terms.map((term, index) => <span className={step === index || step === index - 1 ? 'active' : ''} key={index}>{term}</span>)}{termTrace && <svg className="why-works-trace" aria-hidden="true" viewBox={'0 0 ' + termTrace.width + ' ' + termTrace.height} preserveAspectRatio="none"><path key={step} className="why-works-trace-path" d={termTrace.path} pathLength="1"/><circle className="why-works-trace-end" cx={termTrace.x} cy={termTrace.y} r="3"/></svg>}</div>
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
  const family = puzzle.visualPattern?.family;
  const rule = family === 'shape-xor' ? 'Shared shapes cancel; keep the others.'
    : family === 'shape-union' ? 'Combine the first two tiles and keep each shape once.'
    : family === 'shape-overlap' ? 'Keep only shapes shared by the first two tiles.'
    : family === 'count-progression' ? 'The count rises by one, then wraps back to one.'
    : family === 'orbit-movement' ? 'The same shape moves one corner clockwise each step.'
    : family === 'row-distribution' ? 'Each row and column uses each shape once.'
    : family === 'nested-shapes' ? 'The outer and inner shapes each follow a cycle.'
    : family === 'reflection' ? 'The outside shapes mirror; the center follows the cycle.'
    : family === 'diagonal-symmetry' ? 'Tiles mirror across the main diagonal.'
    : family === 'odd-tile-out' ? 'Eight tiles share a rule; one breaks it.'
    : family === 'analogy-transform' ? 'Apply the top-row change to the bottom row.'
    : 'Follow the repeating shape, fill, and rotation pattern.';
  return family === 'odd-tile-out' ? rule : 'Row ' + (rowIndex + 1) + ': ' + rule;
}
