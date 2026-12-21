import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  HelpCircle,
  Lightbulb,
  Settings2,
  Share2,
  Sparkles,
} from 'lucide-react';
import DailyPreview from './DailyPreview';
import Endless from './Endless';
import HomeDashboard from './HomeDashboard';
import Practice from './Practice';
import SequenceDisplay from './SequenceDisplay';
import SettingsPage from './Settings';
import StatisticsPage from './Statistics';
import TutorialDialog from './TutorialDialog';
import { byId } from './data/puzzles';
import {
  dailyIds,
  dailyPuzzles,
  isCurrentDailyIds,
} from './engine/dailyGenerator';
import {
  dailyPuzzlePoints,
  dailyScore,
  repriceDailyResults,
} from './engine/dailyScoring';
import { missingTerms, parseMissingAnswers } from './engine/missingTerms';
import { appendDailyScore } from './engine/statistics';
import { applySettings, readSettings, saveSettings } from './engine/settings';
import useEnterToAdvance from './useEnterToAdvance';
import type { Result, Run, Stats } from './types';

const STORAGE_KEY = 'sequence.prototype.v1';

const blankStats: Stats = {
  currentStreak: 0,
  longestStreak: 0,
  totalGames: 0,
  totalChallenges: 0,
  totalPuzzlesSolved: 0,
  totalAttempts: 0,
  totalHintsUsed: 0,
  bestDailyScore: 0,
  totalDailyScore: 0,
  scoredChallenges: 0,
  totalFirstAttemptSolves: 0,
  firstAttemptSamples: 0,
  dailyHistory: [],
  lastPlayedDate: null,
};

type SavedData = { run: Run; stats: Stats };
type Screen =
  | 'home'
  | 'game'
  | 'results'
  | 'practice'
  | 'endless'
  | 'statistics'
  | 'settings'
  | 'dailyPreview';

const today = () => {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
};

function createRun(date: string, ids = dailyIds(date) ?? []): Run {
  return {
    date,
    ids,
    index: 0,
    attempts: 0,
    hints: 0,
    hintLevel: 0,
    input: '',
    results: [],
    startedAt: null,
    completedAt: null,
  };
}

function readSavedData(): SavedData | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as SavedData | null;
    if (!saved?.run) return saved;

    return {
      ...saved,
      run: {
        ...saved.run,
        results: repriceDailyResults(saved.run.results),
      },
    };
  } catch {
    return null;
  }
}

function normalizeStats(stats?: Partial<Stats>): Stats {
  return {
    ...blankStats,
    ...stats,
    dailyHistory: Array.isArray(stats?.dailyHistory) ? stats.dailyHistory : [],
  };
}

function challengeNumber(date: string): number {
  const anchor = Date.parse('2026-11-02T12:00:00');
  const current = Date.parse(date + 'T12:00:00');
  return Math.floor((current - anchor) / 86_400_000) + 1;
}

function displayDate(date: string): string {
  return new Date(date + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function App() {
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  const date = today();
  const todayPuzzles = dailyPuzzles(date);
  const [settings, setSettings] = useState(readSettings);
  const [screen, setScreen] = useState<Screen>('home');
  const [data, setData] = useState(() => {
    const saved = readSavedData();
    const keepRun =
      saved?.run.date === date &&
      (isCurrentDailyIds(date, saved.run.ids) || Boolean(saved.run.completedAt));

    if (keepRun && saved) {
      return { ...saved, stats: normalizeStats(saved.stats) };
    }

    return {
      run: todayPuzzles ? createRun(date) : createRun(date, []),
      stats: normalizeStats(saved?.stats),
    };
  });
  const [note, setNote] = useState('');
  const [tutorialOpen, setTutorialOpen] = useState(false);

  const { run, stats } = data;
  const puzzle = useMemo(
    () => dailyPuzzles(run.date)?.[run.index] ?? byId.get(run.ids[run.index]),
    [run.date, run.index, run.ids],
  );
  const result = run.results[run.index];
  const isComplete = Boolean(run.completedAt);

  useEffect(() => {
    applySettings(settings);
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Storage may be unavailable.
    }
  }, [data]);

  function updateRun(update: (currentRun: Run) => Run) {
    setData((current) => ({ ...current, run: update(current.run) }));
  }

  function startDailyChallenge() {
    if (!todayPuzzles) return;
    if (!run.startedAt) updateRun((current) => ({ ...current, startedAt: Date.now() }));
    setScreen(isComplete ? 'results' : 'game');
    setNote('');
  }

  function submitAnswer(event: FormEvent) {
    event.preventDefault();
    if (!puzzle || result || isComplete) return;

    const expected = missingTerms(puzzle);
    const answers = parseMissingAnswers(run.input.trim(), expected.length);
    if (!answers) {
      setNote(
        expected.length === 1
          ? 'Enter a whole number to submit.'
          : 'Enter all ' + expected.length + ' missing numbers in order, separated by commas.',
      );
      return;
    }

    const attempts = run.attempts + 1;
    const correct = expected.every((answer, index) => answer === answers[index]);
    if (!correct && attempts < 3) {
      updateRun((current) => ({ ...current, attempts, input: '' }));
      setNote('Not quite. ' + (3 - attempts) + ' attempts left.');
      return;
    }

    const nextResult: Result = {
      puzzleId: puzzle.id,
      attempts,
      hints: run.hints,
      solved: correct,
      points: correct ? dailyPuzzlePoints(attempts, run.hints) : 0,
    };
    const results = [...run.results, nextResult];
    const isLastPuzzle = run.index === 4;

    updateRun((current) => ({
      ...current,
      attempts,
      input: '',
      results,
      ...(isLastPuzzle ? { completedAt: Date.now() } : {}),
    }));

    if (isLastPuzzle) {
      const previousDate = stats.lastPlayedDate;
      const dayDelta = previousDate
        ? Math.round(
            (Date.parse(run.date + 'T12:00:00') - Date.parse(previousDate + 'T12:00:00')) /
              86_400_000,
          )
        : 99;
      const streak =
        dayDelta === 1
          ? stats.currentStreak + 1
          : dayDelta === 0
            ? stats.currentStreak
            : 1;
      const completedScore = dailyScore(results);
      const nextStats: Stats = {
        ...stats,
        currentStreak: streak,
        longestStreak: Math.max(streak, stats.longestStreak),
        totalGames: stats.totalGames + 1,
        totalChallenges: stats.totalChallenges + 1,
        totalPuzzlesSolved: stats.totalPuzzlesSolved + results.filter((item) => item.solved).length,
        totalAttempts: stats.totalAttempts + results.reduce((total, item) => total + item.attempts, 0),
        totalHintsUsed: stats.totalHintsUsed + results.reduce((total, item) => total + item.hints, 0),
        bestDailyScore: Math.max(stats.bestDailyScore, completedScore),
        totalDailyScore: stats.totalDailyScore + completedScore,
        scoredChallenges: stats.scoredChallenges + 1,
        totalFirstAttemptSolves:
          stats.totalFirstAttemptSolves +
          results.filter((item) => item.solved && item.attempts === 1).length,
        firstAttemptSamples: stats.firstAttemptSamples + results.length,
        dailyHistory: appendDailyScore(stats.dailyHistory, {
          date: run.date,
          score: completedScore,
        }),
        lastPlayedDate: run.date,
      };

      setData((current) => ({ ...current, stats: nextStats }));
      setScreen('results');
      setNote('');
      return;
    }

    setNote(correct ? 'Correct!' : 'Out of attempts. The answer was ' + expected[0] + '.');
  }

  function nextPuzzle() {
    updateRun((current) => ({
      ...current,
      index: current.index + 1,
      attempts: 0,
      hints: 0,
      hintLevel: 0,
      input: '',
    }));
    setNote('');
  }

  useEnterToAdvance(screen === 'game' && Boolean(result), () => {
    if (run.index < 4) nextPuzzle();
    else setScreen('results');
  });

  function revealHint() {
    if (!puzzle || result || run.hintLevel >= 3) return;
    updateRun((current) => ({
      ...current,
      hintLevel: current.hintLevel + 1,
      hints: current.hints + 1,
    }));
    setNote('');
  }

  async function shareResults() {
    const text =
      'SEQUENCE Â· Daily Challenge #' +
      String(challengeNumber(run.date)).padStart(3, '0') +
      ' Â· ' +
      run.results.filter((item) => item.solved).length +
      '/5 solved Â· ' +
      dailyScore(run.results) +
      ' points';

    try {
      if (navigator.share) {
        await navigator.share({ title: 'My SEQUENCE results', text });
      } else {
        await navigator.clipboard.writeText(text);
        setNote('Results copied to clipboard.');
      }
    } catch {
      // Sharing can be dismissed or unavailable.
    }
  }

  function closeTutorial() {
    setTutorialOpen(false);
  }

  return (
    <div className="shell">
      <header>
        <button className="brand" onClick={() => setScreen('home')}>
          <i>S</i>
          <span>
            SEQUENCE
            <small>THE DAILY NUMBER PUZZLE</small>
          </span>
        </button>
        <nav>
          <button aria-label="Statistics" onClick={() => setScreen('statistics')}>
            <BarChart3 />
          </button>
          <button aria-label="Settings" onClick={() => setScreen('settings')}>
            <Settings2 />
          </button>
          <button aria-label="How to play" onClick={() => setTutorialOpen(true)}>
            <HelpCircle />
          </button>
        </nav>
      </header>

      <main>
        {screen === 'home' && (
          <HomeDashboard
            challengeNumber={challengeNumber(date)}
            displayDate={displayDate(date)}
            run={run}
            stats={stats}
            available={Boolean(todayPuzzles)}
            showPreview={import.meta.env.DEV}
            onStart={startDailyChallenge}
            onResults={() => setScreen('results')}
            onPractice={() => setScreen('practice')}
            onEndless={() => setScreen('endless')}
            onPreview={() => setScreen('dailyPreview')}
          />
        )}
        {import.meta.env.DEV && screen === 'dailyPreview' && (
          <DailyPreview onBack={() => setScreen('home')} />
        )}
        {screen === 'settings' && (
          <SettingsPage settings={settings} onChange={setSettings} onBack={() => setScreen('home')} />
        )}
        {screen === 'statistics' && <StatisticsPage stats={stats} onBack={() => setScreen('home')} />}
        {screen === 'endless' && <Endless onExit={() => setScreen('home')} />}
        {screen === 'practice' && <Practice onExit={() => setScreen('home')} />}

        {screen === 'game' && puzzle && !isComplete && (
          <section className="game fade">
            <button className="back" onClick={() => setScreen('home')}>
              <ArrowLeft size={16} /> Home
            </button>
            <div className="between gamehead">
              <div>
                <label>
                  <strong>Daily Challenge</strong> #{String(challengeNumber(run.date)).padStart(3, '0')} Â·{' '}
                  {displayDate(run.date)}
                </label>
                <h1>
                  Puzzle {run.index + 1}<small> of 5</small>
                </h1>
              </div>
            </div>
            <div
              className="steps"
              role="progressbar"
              aria-label="Daily Challenge progress"
              aria-valuemin={0}
              aria-valuemax={5}
              aria-valuenow={run.results.length}
              aria-valuetext={run.results.length + ' of 5 puzzles completed'}
            >
              {run.ids.map((_, index) => (
                <i
                  key={index}
                  className={
                    index < run.results.length ? 'done' : index === run.index ? 'current' : ''
                  }
                />
              ))}
            </div>
            <div className="question">
              <label>WHAT COMES NEXT?</label>
              <SequenceDisplay puzzle={puzzle} revealed={Boolean(result)} solved={Boolean(result?.solved)} />
            </div>
            <div className="attempts">
              <span>ATTEMPTS REMAINING</span>
              <div>
                {[0, 1, 2].map((index) => (
                  <i className={index < 3 - run.attempts ? '' : 'spent'} key={index} />
                ))}
              </div>
            </div>
            <form onSubmit={submitAnswer}>
              <label className="answer-label" htmlFor="answer">
                Your answer
              </label>
              <div className="inputrow">
                <input
                  id="answer"
                  type="text"
                  inputMode="text"
                  enterKeyHint="done"
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  placeholder={missingTerms(puzzle).length > 1 ? 'Separate answers with commas' : 'Type a number'}
                  value={run.input}
                  disabled={Boolean(result)}
                  onChange={(event) => {
                    updateRun((current) => ({ ...current, input: event.target.value }));
                    setNote('');
                  }}
                />
                <button className="submit" disabled={!run.input.trim() || Boolean(result)}>
                  Submit answer <ArrowRight size={16} />
                </button>
              </div>
            </form>
            <div>
              <button className="hintbutton" disabled={run.hintLevel >= 3 || Boolean(result)} onClick={revealHint}>
                <Lightbulb size={17} />
                {run.hintLevel ? 'Reveal next hint' : 'Get a hint'} {run.hintLevel}/3
              </button>
              {run.hintLevel > 0 && (
                <aside>
                  HINT {run.hintLevel}
                  <p>{puzzle.hints[run.hintLevel - 1]}</p>
                </aside>
              )}
            </div>
            {note && <p role="status" className="notice">{note}</p>}
            {result && (
              <article className="explain">
                <label>THE PATTERN</label>
                <b>{puzzle.rule} Â· {result.points} pts</b>
                <p>{puzzle.explanation}</p>
                <button className="primary" onClick={run.index < 4 ? nextPuzzle : () => setScreen('results')}>
                  {run.index < 4 ? 'Next puzzle' : 'See results'} <ArrowRight size={16} />
                </button>
              </article>
            )}
            <p className="gentle">Progress saves automatically Â· Take your time</p>
          </section>
        )}

        {screen === 'results' && (
          <section className="results fade">
            <button className="back" onClick={() => setScreen('home')}>
              <ArrowLeft size={16} /> Home
            </button>
            <div className="resulthero">
              <Sparkles />
              <label>DAILY CHALLENGE COMPLETE</label>
              <h1>Nicely done.</h1>
              <p>
                <strong>Daily Challenge</strong> #{String(challengeNumber(run.date)).padStart(3, '0')} Â·{' '}
                {displayDate(run.date)}
              </p>
              <div className="score">{dailyScore(run.results)} / 500</div>
              <b>YOUR SCORE</b>
            </div>
            <div className="summary">
              {[
                ['Correct answers', run.results.filter((item) => item.solved).length + '/5'],
                ['First try', run.results.filter((item) => item.solved && item.attempts === 1).length],
                ['Hints used', run.results.reduce((total, item) => total + item.hints, 0)],
                ['Day streak', stats.currentStreak],
              ].map(([title, value]) => (
                <div key={title}>
                  <strong>{value}</strong>
                  <span>{title}</span>
                </div>
              ))}
            </div>
            <h2>
              Puzzle performance <small>{dailyScore(run.results)} pts</small>
            </h2>
            <p className="results-review-hint">Select a puzzle to review its sequence and pattern.</p>
            {run.results.map((item, index) => (
              <button
                type="button"
                className="resultrow"
                key={item.puzzleId}
                aria-expanded={reviewIndex === index}
                onClick={() => setReviewIndex(reviewIndex === index ? null : index)}
              >
                <span>{item.solved ? <Check size={15} /> : 'Ã—'}</span>
                <div>
                  <b>Puzzle {index + 1}</b>
                  <small>
                    {item.solved
                      ? item.attempts === 1
                        ? 'First try'
                        : 'Solved in ' + item.attempts + ' tries'
                      : 'Answer revealed'}
                    {item.hints ? ' Â· ' + item.hints + ' hints' : ''}
                  </small>
                </div>
                <strong>{item.points} pts</strong>
              </button>
            ))}
            {reviewIndex !== null && (() => {
              const reviewedPuzzle =
                dailyPuzzles(run.date)?.[reviewIndex] ??
                byId.get(run.results[reviewIndex]?.puzzleId);
              if (!reviewedPuzzle) return null;

              return (
                <article id="reviewed-puzzle" className="review-puzzle">
                  <div className="review-puzzle-head">
                    <b>Puzzle {reviewIndex + 1}</b>
                    <button type="button" onClick={() => setReviewIndex(null)}>Close</button>
                  </div>
                  <SequenceDisplay puzzle={reviewedPuzzle} revealed solved />
                  <label>THE PATTERN Â· {reviewedPuzzle.rule}</label>
                  <p>{reviewedPuzzle.explanation}</p>
                  <strong>Answer: {missingTerms(reviewedPuzzle).join(', ')}</strong>
                </article>
              );
            })()}
            <button className="primary share" onClick={shareResults}>
              <Share2 size={17} />Share results
            </button>
          </section>
        )}
      </main>

      <footer>
        <b>SEQUENCE</b>
        <span>One good question at a time.</span>
        <a
          className="feedback-link"
          href="mailto:eqmoore1@gmail.com?subject=SEQUENCE%20feedback&body=Hi%2C%20I%20have%20some%20feedback%20about%20SEQUENCE%3A%0A%0A"
        >
          Send feedback
        </a>
      </footer>
      {tutorialOpen && <TutorialDialog onClose={closeTutorial} />}
    </div>
  );
}

export default App;
