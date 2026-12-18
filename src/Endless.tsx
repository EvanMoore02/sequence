import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, Heart, Timer, Trophy, X as CloseIcon } from 'lucide-react';
import { generatePuzzle, type GeneratedPuzzle } from './engine/generator';
import SequenceDisplay from './SequenceDisplay';
import { missingTerms, parseMissingAnswers } from './engine/missingTerms';
import { difficultyForPuzzleCount, rememberEndlessPuzzle } from './engine/endlessRules';
import { playerDifficultyForRating } from './engine/difficulty';
import WhyThisWorks from './WhyThisWorks';
import './Endless.css';
import { seededPuzzleRandom, type TimedFriendChallenge } from './engine/friendChallenge';

type Mode = 'classic' | 'timed';
type Outcome = 'solved' | 'missed' | 'over' | null;
type EndReason = 'lives' | 'time' | null;
type Run = {
  runId: string;
  puzzle: GeneratedPuzzle;
  mode: Mode;
  deadline: number | null;
  remainingMs: number | null;
  endReason: EndReason;
  lives: number;
  solved: number;
  score: number;
  attempts: number;
  input: string;
  recent: string[];
  outcome: Outcome;
  friendChallenge?: TimedFriendChallenge;
  friendPuzzleIndex?: number;
};
type AnswerAttempt = { runId: string; puzzle: GeneratedPuzzle; submitted: string; answer: string; correct: boolean };
type Save = { best: number; timedBest: number; run: Run | null; history: AnswerAttempt[]; recentPuzzleIds: string[]; day: string };
type AnswerFeedback = 'correct' | 'wrong';

function localDayKey(): string {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

function FeedbackMark({ kind, inline = false }: { kind: AnswerFeedback; inline?: boolean }) {
  const Icon = kind === 'correct' ? Check : CloseIcon;
  return <div className={'endless-answer-mark ' + kind + (inline ? ' inline' : '')} role="status" aria-label={kind === 'correct' ? 'Correct answer' : 'Incorrect answer'}><Icon size={inline ? 32 : 26} strokeWidth={3} aria-hidden="true" /></div>;
}

const KEY = 'sequence.endless.v2';
const LEGACY_KEY = 'sequence.endless.v1';
const TIMED_RUN_SECONDS = 180;

function read(): Save {
  try {
    const currentValue = localStorage.getItem(KEY);
    const value = JSON.parse(currentValue || localStorage.getItem(LEGACY_KEY) || 'null') as Partial<Save> | null;
    const isLegacyScore = !currentValue;
    const day = localDayKey();
    if (!value) return { best: 0, timedBest: 0, run: null, history: [], recentPuzzleIds: [], day };
    const hasRecentPuzzleIds = Array.isArray(value.recentPuzzleIds);
    const best = isLegacyScore ? 0 : value.best ?? 0;
    const timedBest = isLegacyScore ? 0 : value.timedBest ?? 0;
    const loadedHistory = Array.isArray(value.history) ? value.history.map((entry) => ({
      ...entry,
      runId: typeof entry.runId === 'string' ? entry.runId : '',
      submitted: entry.submitted ?? entry.answer ?? '',
      correct: typeof entry.correct === 'boolean' ? entry.correct : true,
    })) : [];
    const activeRunId = value.run ? value.run.runId ?? 'legacy-run' : '';
    const history = activeRunId ? loadedHistory.filter((entry) => entry.runId === activeRunId) : loadedHistory;
    const savedRecent = Array.isArray(value.recentPuzzleIds) ? value.recentPuzzleIds : [];
    const historyRecent = loadedHistory.slice().reverse().map((entry) => entry.puzzle?.id).filter((id): id is string => Boolean(id));
    const runRecent = value.run?.recent ?? [];
    const recentPuzzleIds = [...new Set([...historyRecent, ...savedRecent, ...runRecent])].slice(-30);
    if (value.day && value.day !== day) return { best, timedBest, run: null, history: [], recentPuzzleIds, day };
    if (!hasRecentPuzzleIds) return { best, timedBest, run: null, history, recentPuzzleIds, day };
    if (!value.run) return { best, timedBest, run: null, history, recentPuzzleIds, day };
    const oldRun = value.run as Run & { mode?: Mode; deadline?: number | null; remainingMs?: number | null; endReason?: EndReason };
    return {
      best,
      timedBest,
      history,
      recentPuzzleIds,
      day,
      run: {
        ...oldRun,
        runId: oldRun.runId ?? 'legacy-run',
        score: isLegacyScore ? oldRun.solved : oldRun.score,
        mode: oldRun.mode === 'timed' ? 'timed' : 'classic',
        deadline: oldRun.deadline ?? null,
        remainingMs: oldRun.remainingMs ?? null,
        endReason: oldRun.endReason ?? (oldRun.outcome === 'over' ? 'lives' : null),
      },
    };
  } catch {
    return { best: 0, timedBest: 0, run: null, history: [], recentPuzzleIds: [], day: localDayKey() };
  }
}

function newRun(mode: Mode, recent: string[] = [], friendChallenge?: TimedFriendChallenge): Run {
  const puzzle = generatePuzzle('Easy', recent, friendChallenge ? seededPuzzleRandom(friendChallenge.seed, 0) : Math.random);
  const remainingMs = mode === 'timed' ? (friendChallenge?.minutes ?? TIMED_RUN_SECONDS / 60) * 60 * 1000 : null;
  return {
    runId: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
    puzzle,
    mode,
    deadline: remainingMs === null ? null : (friendChallenge?.startAt ?? Date.now()) + remainingMs,
    remainingMs,
    endReason: null,
    lives: 3,
    solved: 0,
    score: 0,
    attempts: 0,
    input: '',
    recent: [...recent, puzzle.id].slice(-30),
    outcome: null,
    ...(friendChallenge ? { friendChallenge, friendPuzzleIndex: 0 } : {}),
  };
}

function saveRun(save: Save, run: Run): Save {
  if (run.friendChallenge) return { ...save, run };
  return run.mode === 'timed'
    ? { ...save, timedBest: Math.max(save.timedBest, run.solved), recentPuzzleIds: run.recent, run }
    : { ...save, best: Math.max(save.best, run.solved), recentPuzzleIds: run.recent, run };
}

function formatTime(seconds: number): string {
  const safeSeconds = Math.max(0, seconds);
  return Math.floor(safeSeconds / 60) + ':' + String(safeSeconds % 60).padStart(2, '0');
}

export default function Endless({ onExit, friendChallenge, onFriendFinished }: { onExit: () => void; friendChallenge?: TimedFriendChallenge; onFriendFinished?: (score: number, solved: number) => void }) {
  const [save, setSave] = useState(() => {
    if (!friendChallenge) return read();
    return { best: 0, timedBest: 0, run: newRun('timed', [], friendChallenge), history: [], recentPuzzleIds: [], day: localDayKey() } as Save;
  });
  const [note, setNote] = useState('');
  const [timeLeft, setTimeLeft] = useState((friendChallenge?.minutes ?? TIMED_RUN_SECONDS / 60) * 60);
  const [answerFeedback, setAnswerFeedback] = useState<AnswerFeedback | null>(null);
  const [reviewPuzzle, setReviewPuzzle] = useState<AnswerAttempt | null>(null);
  const answerFeedbackAt = useRef(0);
  const submittedFriendResult = useRef('');
  const run = save.run;

  useEffect(() => {
    if (friendChallenge) return;
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* Storage may be unavailable. */ }
  }, [save, friendChallenge]);

  useEffect(() => {
    if (friendChallenge) return;
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    const rolloverIfNeeded = () => {
      const day = localDayKey();
      setSave(current => current.day === day ? current : { ...current, day, run: null, history: [] });
    };
    const timer = window.setTimeout(rolloverIfNeeded, Math.max(1, nextMidnight - Date.now() + 50));
    window.addEventListener('focus', rolloverIfNeeded);
    document.addEventListener('visibilitychange', rolloverIfNeeded);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', rolloverIfNeeded);
      document.removeEventListener('visibilitychange', rolloverIfNeeded);
    };
  }, [friendChallenge, save.day]);

  useEffect(() => {
    if (!run?.friendChallenge || run.outcome !== 'over' || !onFriendFinished) return;
    const key = run.friendChallenge.lobbyId + ':' + run.friendChallenge.role;
    if (submittedFriendResult.current === key) return;
    submittedFriendResult.current = key;
    onFriendFinished(run.score, run.solved);
  }, [run?.outcome, run?.score, run?.solved, run?.friendChallenge?.lobbyId, run?.friendChallenge?.role, onFriendFinished]);

  function expireTimedRun(deadline: number) {
    setSave((current) => {
      const active = current.run;
      if (!active || active.mode !== 'timed' || active.deadline !== deadline || active.outcome) return current;
      return saveRun(current, {
        ...active,
        deadline: null,
        remainingMs: 0,
        input: '',
        outcome: 'over',
        endReason: 'time',
      });
    });
    setNote('');
  }

  useEffect(() => {
    if (!run || run.mode !== 'timed') return;
    if (run.outcome === 'over') {
      setTimeLeft(run.endReason === 'time' ? 0 : Math.ceil((run.remainingMs ?? 0) / 1000));
      return;
    }
    if (run.outcome === 'solved' || run.deadline === null) {
      setTimeLeft(Math.ceil((run.remainingMs ?? 0) / 1000));
      return;
    }

    const deadline = run.deadline;
    const update = () => {
      const remaining = Math.max(0, deadline - Date.now());
      setTimeLeft(Math.ceil(remaining / 1000));
      if (remaining === 0) expireTimedRun(deadline);
    };
    update();
    const interval = window.setInterval(update, 200);
    return () => window.clearInterval(interval);
  }, [run?.mode, run?.outcome, run?.deadline, run?.remainingMs]);

  function begin(mode: Mode, recent = save.recentPuzzleIds, challenge = friendChallenge) {
    const nextRun = newRun(mode, recent, challenge);
    answerFeedbackAt.current = 0;
    setAnswerFeedback(null);
    setSave((current) => saveRun({ ...current, history: [] }, nextRun));
    setTimeLeft(mode === 'timed' ? (challenge?.minutes ?? TIMED_RUN_SECONDS / 60) * 60 : 0);
    setNote('');
  }

  function openReview(entry: AnswerAttempt) {
    if (run?.mode === 'timed' && !run.outcome && run.deadline !== null) {
      const remainingMs = Math.max(0, run.deadline - Date.now());
      setSave((current) => {
        const active = current.run;
        if (!active || active.mode !== 'timed' || active.outcome || active.deadline !== run.deadline) return current;
        return saveRun(current, {
          ...active,
          deadline: null,
          remainingMs,
          ...(remainingMs === 0 ? { outcome: 'over' as const, endReason: 'time' as const } : {}),
        });
      });
    }
    setReviewPuzzle(entry);
  }

  function closeReview() {
    setReviewPuzzle(null);
    setSave((current) => {
      const active = current.run;
      if (!active || active.mode !== 'timed' || active.outcome || active.deadline !== null || active.remainingMs === null) return current;
      if (active.remainingMs <= 0) return saveRun(current, { ...active, remainingMs: 0, outcome: 'over', endReason: 'time' });
      return saveRun(current, { ...active, deadline: Date.now() + active.remainingMs });
    });
  }

  function advance() {
    if (!run || (run.outcome !== 'solved' && run.outcome !== 'missed')) return;
    const feedbackDelay = answerFeedbackAt.current ? Date.now() - answerFeedbackAt.current : 0;
    const remainingMs = run.mode === 'timed' ? Math.max(0, (run.remainingMs ?? 0) - feedbackDelay) : null;
    if (run.mode === 'timed' && (remainingMs ?? 0) <= 0) {
      setSave((current) => current.run ? saveRun(current, {
        ...current.run,
        deadline: null,
        remainingMs: 0,
        outcome: 'over',
        endReason: 'time',
      }) : current);
      answerFeedbackAt.current = 0;
      setAnswerFeedback(null);
      return;
    }

    const friendPuzzleIndex = (run.friendPuzzleIndex ?? 0) + 1;
    const puzzlesCompleted = run.solved + (3 - run.lives);
    const puzzle = generatePuzzle(run.friendChallenge ? difficultyForPuzzleCount(friendPuzzleIndex) : difficultyForPuzzleCount(puzzlesCompleted), run.recent, run.friendChallenge ? seededPuzzleRandom(run.friendChallenge.seed, friendPuzzleIndex) : Math.random);
    setSave((current) => current.run ? saveRun(current, {
      ...current.run,
      puzzle,
      deadline: remainingMs === null ? null : Date.now() + remainingMs,
      remainingMs,
      endReason: null,
      attempts: 0,
      input: '',
      recent: rememberEndlessPuzzle(current.run.recent, puzzle.id),
      outcome: null,
      ...(current.run.friendChallenge ? { friendPuzzleIndex } : {}),
    }) : current);
    answerFeedbackAt.current = 0;
    setAnswerFeedback(null);
    setNote('');
  }

  const advanceRef = useRef(advance);
  advanceRef.current = advance;
  useEffect(() => {
    if (run?.outcome !== 'solved' && run?.outcome !== 'missed') return;
    const timeout = window.setTimeout(() => advanceRef.current(), 1000);
    return () => window.clearTimeout(timeout);
  }, [run?.mode, run?.outcome, run?.puzzle.id]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!run || run.outcome) return;
    if (run.mode === 'timed' && run.deadline !== null && Date.now() >= run.deadline) {
      expireTimedRun(run.deadline);
      return;
    }

    const expected = missingTerms(run.puzzle);
    const answers = run.puzzle.shapePattern ? [] : parseMissingAnswers(run.input.trim(), expected.length);
    if (!run.puzzle.shapePattern && !answers) {
      setNote(expected.length === 1 ? 'Enter a whole number to submit.' : 'Enter all ' + expected.length + ' missing numbers in order, separated by commas.');
      return;
    }

    const attempts = run.attempts + 1;
    const isCorrect = run.puzzle.shapePattern
      ? run.input.trim() === run.puzzle.shapePattern.answer
      : expected.every((answer, index) => answer === answers?.[index]);
    const submitted = run.puzzle.visualPattern ? 'Option ' + String.fromCharCode(65 + Number(run.input)) : run.puzzle.shapePattern ? run.input.trim() : (answers ?? []).join(', ');
    const answer = run.puzzle.visualPattern ? 'Option ' + String.fromCharCode(65 + run.puzzle.visualPattern.answerIndex) : run.puzzle.shapePattern?.answer ?? expected.join(', ');
    if (!isCorrect) {
      answerFeedbackAt.current = Date.now();
      setAnswerFeedback('wrong');
      const lives = run.lives - 1;
      const over = lives === 0;
      setSave((current) => {
        if (!current.run) return current;
        return saveRun({
          ...current,
          history: [{ runId: current.run.runId, puzzle: current.run.puzzle, submitted, answer, correct: false }, ...current.history].slice(0, 100),
        }, {
          ...current.run,
          lives,
          attempts,
          input: '',
          outcome: over ? 'over' : 'missed',
          endReason: over ? 'lives' : null,
          deadline: null,
          remainingMs: current.run.mode === 'timed' && current.run.deadline !== null
            ? Math.max(0, current.run.deadline - Date.now())
            : current.run.remainingMs,
        });
      });
      const answerText = run.puzzle.visualPattern ? 'the missing figure shown in the matrix' : run.puzzle.shapePattern?.answer ?? expected.join(', ');
      setNote(over ? 'Out of lives. The answer was ' + answerText + '.' : 'Not quite. The answer was ' + answerText + '.');
      return;
    }

    answerFeedbackAt.current = Date.now();
    setAnswerFeedback('correct');
    const remainingMs = run.mode === 'timed' && run.deadline !== null
      ? Math.max(0, run.deadline - Date.now())
      : run.remainingMs;
    setSave((current) => current.run ? saveRun({
      ...current,
      history: [{ runId: current.run.runId, puzzle: current.run.puzzle, submitted, answer, correct: true }, ...current.history].slice(0, 100),
    }, {
      ...current.run,
      solved: current.run.solved + 1,
      score: current.run.solved + 1,
      attempts,
      input: '',
      outcome: 'solved',
      deadline: null,
      remainingMs,
    }) : current);
    setNote(run.puzzle.visualPattern ? 'Correct! You found the missing figure.' : 'Correct! The answer is ' + (run.puzzle.shapePattern?.answer ?? run.puzzle.answer) + '.');
  }

  const puzzle = run?.puzzle;
  const puzzlesCompleted = run ? run.solved + (3 - run.lives) : 0;
  const currentDifficulty = difficultyForPuzzleCount(puzzlesCompleted);
  const tierProgress = currentDifficulty === 'Hard' ? 3 : puzzlesCompleted % 3;
  const displayedPuzzleNumber = run?.endReason === 'lives' ? puzzlesCompleted : puzzlesCompleted + 1;
  const best = run?.mode === 'timed' ? save.timedBest : save.best;

  return (
    <section className="endless fade">
      <button className="back" onClick={onExit}><ArrowLeft size={16} /> Home</button>
      {!run ? (
        <>
          <div className="practicehero"><Trophy /><label>ENDLESS MODE</label><h1>Endless mode</h1><p>One try per puzzle. Solve as many as you can before three misses.</p></div>
          <article className="endless-start">
            <div><label>PERSONAL BESTS</label><strong>{save.best} survival · {save.timedBest} timed</strong></div>
            <div className="endless-mode-options">
              <button className="endless-mode-card" onClick={() => begin('classic')}>
                <span><b>Survival</b><small>No timer. Solve as many puzzles as you can before three misses.</small></span>
                <span className="endless-mode-cta">Start survival <ArrowRight size={15} /></span>
              </button>
              <button className="endless-mode-card timed" onClick={() => begin('timed')}>
                <span><b><Timer size={16} /> 3-minute run</b><small>Solve as many puzzles as you can before time runs out or you miss three.</small></span>
                <span className="endless-mode-cta">Start timed <ArrowRight size={15} /></span>
              </button>
            </div>
          </article>
        </>
      ) : (
        <>
          <div className="endless-head">
            <div><label>{run.friendChallenge ? 'FRIEND CHALLENGE · ' + run.friendChallenge.minutes + '-MINUTE' : run.mode === 'timed' ? 'TIMED ENDLESS' : 'SURVIVAL'} · {playerDifficultyForRating(puzzle!.difficulty).toUpperCase()}</label><h1>Puzzle {displayedPuzzleNumber}</h1></div>
            {!run.friendChallenge && <span className="best"><Trophy size={14} />{best} best</span>}
          </div>
          <div className="endless-meta">
            <div className="lives" aria-label={run.lives + ' lives remaining'}>{[0, 1, 2].map((index) => <Heart key={index} size={17} className={index < run.lives ? 'life' : 'lost-life'} fill={index < run.lives ? 'currentColor' : 'none'} />)}</div>
            <span>{run.solved} solved</span>
            {run.mode === 'timed' && <span className={'endless-clock' + (timeLeft <= 10 ? ' urgent' : '')} role="timer" aria-label={formatTime(timeLeft)}><Timer size={15} />{formatTime(timeLeft)}</span>}
          </div>
          <div className="level-progress"><span>Difficulty progression</span><div>{[0, 1, 2].map((index) => <i key={index} className={tierProgress > index ? 'filled' : ''} />)}</div><b>{currentDifficulty === 'Hard' ? 'MAX' : tierProgress + '/3'}</b></div>
          <div className="endless-play-layout"><div className="endless-puzzle-column"><div className="practice-prompt"><span>{puzzle!.category} · {playerDifficultyForRating(puzzle!.difficulty)}</span>{puzzle!.taskFormat==='missing-middle'&&<p>Complete the sequence.</p>}{puzzle!.taskFormat==='find-odd-term'&&<p>Find the term that breaks the pattern.</p>}{puzzle!.shapePattern ? <div className="shape-sequence" aria-label="Shape pattern">{[...puzzle!.shapePattern.sequence, ...(run.outcome ? [puzzle!.shapePattern.answer] : ['?'])].map((shape, index) => <b key={index} className={shape === '?' ? 'unknown' : ''}>{shape}</b>)}</div> : <SequenceDisplay puzzle={puzzle!} revealed={Boolean(run.outcome)} solved={run.outcome === 'solved'} />}{answerFeedback && (run.outcome === 'solved' || run.outcome === 'missed' || run.outcome === 'over') && <FeedbackMark key={puzzle!.id + ':' + run.outcome + ':' + run.attempts} kind={answerFeedback} />}</div>
          {!run.outcome && <>
            <div className="attempts"><span>ONE TRY PER PUZZLE</span><div><i className={run.attempts ? 'spent' : ''} /></div></div>
            {puzzle!.visualPattern ? <form onSubmit={submit}><label className="answer-label">Choose a figure above, then submit.</label><div className="inputrow"><input className="visually-hidden" id="endless-answer" type="text" tabIndex={-1} aria-hidden="true" value={run.input} onChange={(event) => setSave((current) => current.run ? { ...current, run: { ...current.run, input: event.target.value } } : current)} /><button className="submit" disabled={!run.input.trim()}>Submit selected figure <ArrowRight size={16} /></button></div></form> : puzzle!.shapePattern ? <div className="shape-choices" role="group" aria-label="Choose the next shape">{puzzle!.shapePattern.choices.map((shape) => <button type="button" key={shape} aria-pressed={run.input === shape} onClick={() => setSave((current) => current.run ? { ...current, run: { ...current.run, input: shape } } : current)}>{shape}</button>)}<button className="submit" disabled={!run.input} onClick={() => submit({ preventDefault() {} } as FormEvent)}>Submit answer <ArrowRight size={16} /></button></div> : <form onSubmit={submit}><label className="answer-label" htmlFor="endless-answer">Your answer</label><div className="inputrow"><input id="endless-answer" type="text" inputMode="text" enterKeyHint="done" autoCapitalize="off" autoCorrect="off" autoComplete="off" placeholder={missingTerms(puzzle!).length > 1 ? 'Separate answers with commas' : 'Type a number'} value={run.input} onChange={(event) => { setSave((current) => current.run ? { ...current, run: { ...current.run, input: event.target.value } } : current); setNote(''); }} /><button className="submit" disabled={!run.input.trim()}>Submit answer <ArrowRight size={16} /></button></div></form>}
          </>}
          {note && <p role="status" className="notice">{note}</p>}
          </div><section className="endless-history" aria-label="Current run puzzle history"><div className="endless-history-head"><strong>This run</strong><span>{save.history.filter((item) => item.correct).length} solved · {save.history.filter((item) => !item.correct).length} misses</span></div>{save.history.length ? <div className="endless-history-list">{save.history.map((entry, index) => <button type="button" key={entry.puzzle.id + ':' + index} className={entry.correct ? 'right-answer' : 'wrong-answer'} onClick={() => openReview(entry)}><span className="answer-result-mark" aria-hidden="true">{entry.correct ? <Check size={15}/> : <CloseIcon size={15}/>}</span><span><b>{entry.puzzle.category}</b><small>{entry.correct ? entry.answer : 'Your answer: ' + (entry.submitted || 'No answer saved')}</small></span><ArrowRight size={14} aria-hidden="true" /></button>)}</div> : <p>Completed puzzles will appear here. Start a new run to clear this list.</p>}</section></div>
          {run.outcome === 'over' && <div className="puzzle-dialog-backdrop"><article className="practice-answer puzzle-dialog endless-game-over" role="dialog" aria-modal="true" aria-labelledby="endless-game-over-title"><Trophy className="game-over-trophy" size={30}/><label>RUN OVER · {run.endReason === 'time' ? 'TIME IS UP' : 'OUT OF LIVES'}</label><h2 id="endless-game-over-title">Nice run!</h2><p>{puzzle!.explanation}</p><p className="earned">Final score: {run.score} puzzles solved · {3 - run.lives} misses</p>{run.friendChallenge && <p className="earned">Saving your score to the friend room…</p>}{!run.friendChallenge && <button className="primary" onClick={() => begin(run.mode, run.recent)}>Play again <ArrowRight size={16} /></button>}{run.friendChallenge ? <button className="endless-change-mode" onClick={onExit}>Back home</button> : <button className="endless-change-mode" onClick={() => { setSave((current) => ({ ...current, run: null })); setNote(''); }}>Choose another mode</button>}</article></div>}
          {reviewPuzzle && <div className="puzzle-dialog-backdrop" onClick={closeReview}><article className={'practice-answer puzzle-dialog endless-review-dialog'+(reviewPuzzle.puzzle.shapePattern||reviewPuzzle.puzzle.visualPattern?' compact-shape-answer':'')} role="dialog" aria-modal="true" aria-labelledby="endless-review-title" onClick={(event) => event.stopPropagation()}><button className="endless-review-close" onClick={closeReview} aria-label="Close puzzle review"><CloseIcon size={18}/></button><FeedbackMark kind={reviewPuzzle.correct ? 'correct' : 'wrong'} inline/><h2 id="endless-review-title">{reviewPuzzle.correct ? 'Correct answer' : 'Incorrect answer'}</h2><p className="endless-review-category">{reviewPuzzle.puzzle.category} · {playerDifficultyForRating(reviewPuzzle.puzzle.difficulty)}</p>{!(reviewPuzzle.puzzle.shapePattern||reviewPuzzle.puzzle.visualPattern)&&<SequenceDisplay puzzle={reviewPuzzle.puzzle} revealed solved={reviewPuzzle.correct}/>}<WhyThisWorks puzzle={reviewPuzzle.puzzle} /><strong className="dialog-answer">Your answer: {reviewPuzzle.submitted || 'No answer saved'} · Correct answer: {reviewPuzzle.answer}</strong></article></div>}
          <p className="practice-note">Select a puzzle from this run to review its pattern. History clears when you start another run.</p>
          
        </>
      )}
    </section>
  );
}
