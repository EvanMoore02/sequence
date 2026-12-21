import "./DailyMotion.css";
import useEnterToAdvance from "./useEnterToAdvance";
import WhyThisWorks from "./WhyThisWorks";
import SamplePuzzle from "./SamplePuzzle";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Lightbulb,
  Sparkles,
} from "lucide-react";
import Practice from "./Practice";
import DailyPreview from "./DailyPreview";
import HomeDashboard from "./HomeDashboard";
import TopbarNavigation from "./TopbarNavigation";
import SequenceDisplay from "./SequenceDisplay";
import { missingTerms, parseMissingAnswers } from "./engine/missingTerms";
import Endless from "./Endless";
import StatisticsPage from "./Statistics";
import TutorialDialog from "./TutorialDialog";
import { DailyShareCard } from "./DailyShareCard";
import FriendChallengeSession from "./FriendChallenge";
import { appendDailyScore } from "./engine/statistics";
import { dailyPuzzlePoints } from "./engine/dailyScoring";
import SettingsPage from "./Settings";
import AccountPage from "./AccountPage";
import FeedbackPage from "./FeedbackPage";
import { applySettings, readSettings, saveSettings } from "./engine/settings";
import { byId } from "./data/puzzles";
import { dailyPuzzles } from "./engine/dailyGenerator";
import type { Result, Run, Stats } from "./types";
import {
  mergeStats,
  STORAGE_KEY as KEY,
  challengeNumber,
  formatChallengeDate as label,
  formatDuration,
  initialAppData,
  scoreDailyRun as score,
  todayDate as today,
} from "./appState";
import { usePlayerStatsSync } from "./usePlayerStatsSync";
type Screen =
  | "home"
  | "game"
  | "results"
  | "practice"
  | "endless"
  | "friendLobby"
  | "statistics"
  | "settings"
  | "account"
  | "feedback"
  | "dailyPreview"
  | "sample";

function AnimatedScore({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduceMotion) {
      setShown(value);
      return;
    }
    let frame = 0;
    const started = performance.now();
    const animate = (now: number) => {
      const progress = Math.min(1, (now - started) / 900);
      const eased = 1 - Math.pow(1 - progress, 3);
      setShown(Math.round(value * eased));
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <div className="score" aria-label={"Your score: " + value + " out of 500"}>
      {shown} / 500
    </div>
  );
}

export default function App() {
  const [accountMode, setAccountMode] = useState<"signup" | "signin">("signup");
  const [reviewIndex, setReviewIndex] = useState<number | null>(null),
    [skipConfirmOpen, setSkipConfirmOpen] = useState(false);
  const date = today();
  const incomingLobbyId =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("lobby");
  const todayPuzzles = dailyPuzzles(date);
  const [appSettings, setAppSettings] = useState(readSettings);
  useEffect(() => {
    applySettings(appSettings);
    saveSettings(appSettings);
  }, [appSettings]);
  const [screen, S] = useState<Screen>(
      incomingLobbyId ? "friendLobby" : "home",
    ),
    [lobbyId, setLobbyId] = useState(incomingLobbyId ?? ""),
    [data, D] = useState(() => initialAppData(date, Boolean(todayPuzzles))),
    [note, N] = useState(""),
    [tutorialOpen, T] = useState(false),
    [clockNow, setClockNow] = useState(Date.now()),
    [timerPaused, setTimerPaused] = useState(false);
  const run = data.run as Run,
    stats = data.stats as Stats,
    p = useMemo(
      () => dailyPuzzles(run.date)?.[run.index] ?? byId.get(run.ids[run.index]),
      [run.date, run.index, run.ids],
    ),
    res = run.results[run.index],
    done = Boolean(run.completedAt);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {}
  }, [data]);
  const statsSyncStatus = usePlayerStatsSync(stats, (remoteStats) =>
    D((current) => ({
      ...current,
      stats: mergeStats(current.stats, remoteStats),
    })),
  );
  useEffect(() => {
    if (!run.startedAt || run.completedAt || timerPaused) return;
    let accumulated = run.elapsedMs ?? Math.max(0, Date.now() - run.startedAt),
      activeSince = document.visibilityState === "hidden" ? null : Date.now();
    setClockNow(accumulated);
    const update = () => {
      if (activeSince !== null)
        setClockNow(accumulated + Date.now() - activeSince);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (activeSince !== null) {
          accumulated += Date.now() - activeSince;
          activeSince = null;
          setClockNow(accumulated);
          change((r) => ({ ...r, elapsedMs: accumulated }));
        }
      } else if (activeSince === null) {
        activeSince = Date.now();
        setClockNow(accumulated);
      }
    };
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [run.startedAt, run.completedAt, timerPaused]);
  const elapsed = run.startedAt
    ? run.elapsedMs !== undefined &&
      (run.completedAt || run.results.length >= 5)
      ? run.elapsedMs
      : clockNow
    : 0;
  useEffect(() => {
    if (reviewIndex === null) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setReviewIndex(null);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [reviewIndex]);
  useEffect(() => {
    if (!skipConfirmOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setSkipConfirmOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [skipConfirmOpen]);
  function change(fn: (r: Run) => Run) {
    D((x: { run: Run; stats: Stats }) => ({ ...x, run: fn(x.run) }));
  }
  function closeTutorial() {
    T(false);
    try {
      localStorage.setItem("sequence.tutorial.seen", "1");
    } catch {}
  }
  useEffect(() => {
    try {
      if (!incomingLobbyId && !localStorage.getItem("sequence.tutorial.seen"))
        T(true);
    } catch {}
  }, []);
  function start() {
    if (!todayPuzzles) return;
    setTimerPaused(false);
    if (!run.startedAt) change((r) => ({ ...r, startedAt: Date.now() }));
    S(done ? "results" : "game");
    N("");
  }
  function completeDaily(results: Result[]) {
    const prev = stats.lastPlayedDate,
      delta = prev
        ? Math.round(
            (Date.parse(run.date + "T12:00:00") -
              Date.parse(prev + "T12:00:00")) /
              86400000,
          )
        : 99,
      streak =
        delta === 1
          ? stats.currentStreak + 1
          : delta === 0
            ? stats.currentStreak
            : 1;
    const durationMs = run.startedAt === null ? null : elapsed;
    const next: Stats = {
      ...stats,
      currentStreak: streak,
      longestStreak: Math.max(streak, stats.longestStreak),
      totalGames: stats.totalGames + 1,
      totalChallenges: stats.totalChallenges + 1,
      totalPuzzlesSolved:
        stats.totalPuzzlesSolved + results.filter((x) => x.solved).length,
      totalAttempts:
        stats.totalAttempts + results.reduce((n, x) => n + x.attempts, 0),
      totalHintsUsed:
        stats.totalHintsUsed + results.reduce((n, x) => n + x.hints, 0),
      bestDailyScore: Math.max(stats.bestDailyScore, score(results)),
      totalDailyScore: stats.totalDailyScore + score(results),
      scoredChallenges: stats.scoredChallenges + 1,
      totalFirstAttemptSolves:
        stats.totalFirstAttemptSolves +
        results.filter((x) => x.solved && x.attempts === 1).length,
      firstAttemptSamples: stats.firstAttemptSamples + results.length,
      dailyTimeTotalMs: stats.dailyTimeTotalMs + (durationMs ?? 0),
      dailyTimeSamples: stats.dailyTimeSamples + (durationMs === null ? 0 : 1),
      fastestDailyTimeMs:
        durationMs === null
          ? stats.fastestDailyTimeMs
          : stats.fastestDailyTimeMs === null
            ? durationMs
            : Math.min(stats.fastestDailyTimeMs, durationMs),
      dailyHistory: appendDailyScore(stats.dailyHistory, {
        date: run.date,
        score: score(results),
      }),
      lastPlayedDate: run.date,
    };
    D((x: { run: Run; stats: Stats }) => ({
      ...x,
      run: {
        ...x.run,
        completedAt: Date.now(),
        elapsedMs: durationMs ?? x.run.elapsedMs,
      },
      stats: next,
    }));
    S("results");
    N("");
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!p || res || done) return;
    const raw = run.input.trim();
    let actualAnswers: number[] | string[],
      expectedAnswers: number[] | string[];
    if (p.letterPattern) {
      if (!/^[a-z]$/i.test(raw)) {
        N("Enter one letter from A to Z.");
        return;
      }
      actualAnswers = [raw.toUpperCase()];
      expectedAnswers = [p.letterPattern.answer];
    } else {
      const numbers = parseMissingAnswers(raw, missingTerms(p).length);
      if (!numbers) {
        N(
          missingTerms(p).length === 1
            ? "Enter a whole number to submit."
            : "Enter all " +
                missingTerms(p).length +
                " missing numbers in order, separated by commas.",
        );
        return;
      }
      actualAnswers = numbers;
      expectedAnswers = missingTerms(p);
    }
    const tries = run.attempts + 1,
      correct = expectedAnswers.every(
        (answer, index) => answer === actualAnswers[index],
      );
    if (!correct && tries < 3) {
      change((r) => ({ ...r, attempts: tries, input: "" }));
      N("Not quite. " + (3 - tries) + " attempts left.");
      return;
    }
    const item: Result = {
        puzzleId: p.id,
        attempts: tries,
        hints: run.hints,
        solved: correct,
        points: correct ? dailyPuzzlePoints(tries, run.hints) : 0,
      },
      results = [...run.results, item],
      last = run.index === 4;
    if (last) setTimerPaused(true);
    change((r) => ({
      ...r,
      attempts: tries,
      input: "",
      results,
      ...(last ? { elapsedMs: elapsed } : {}),
    }));
    if (!last)
      N(
        correct
          ? "Correct!"
          : "Out of attempts. The answer was " + expectedAnswers[0] + ".",
      );
  }
  function skipPuzzle() {
    if (!p || res || done) return;
    const results = [
        ...run.results,
        {
          puzzleId: p.id,
          attempts: run.attempts,
          hints: run.hints,
          solved: false,
          points: 0,
        },
      ],
      last = run.index === 4;
    if (last) setTimerPaused(true);
    change((r) => ({
      ...r,
      input: "",
      results,
      ...(last ? { elapsedMs: elapsed } : {}),
    }));
    if (!last) N("Skipped. This puzzle is worth 0 points.");
  }
  function next() {
    change((r) => ({
      ...r,
      index: r.index + 1,
      attempts: 0,
      hints: 0,
      hintLevel: 0,
      input: "",
    }));
    N("");
  }
  useEnterToAdvance(screen === "game" && Boolean(res), () => {
    if (run.index < 4) next();
    else completeDaily(run.results);
  });
  function hint() {
    if (p && !res && run.hintLevel < 2) {
      change((r) => ({ ...r, hintLevel: r.hintLevel + 1, hints: r.hints + 1 }));
      N("");
    }
  }
  return (
    <div className="shell">
      <header>
        <button className="brand" onClick={() => S("home")}>
          <i>S</i>
          <span>
            SEQUENCE<small>THE DAILY PATTERN PUZZLE</small>
          </span>
        </button>
        <TopbarNavigation
          screen={screen}
          onNavigate={S}
          onAccount={(mode) => {
            setAccountMode(mode);
            S("account");
          }}
          onHelp={() => T(true)}
        />
      </header>
      <main>
        {screen === "home" && (
          <HomeDashboard
            challengeNumber={challengeNumber(date)}
            onFriendRoomCreated={(id) => {
              setLobbyId(id);
              S("friendLobby");
            }}
            displayDate={label(date)}
            run={run}
            stats={stats}
            available={Boolean(todayPuzzles)}
            showPreview={import.meta.env.DEV}
            onStart={start}
            onResults={() => S("results")}
            onPractice={() => S("practice")}
            onEndless={() => S("endless")}
            onPreview={() => S("dailyPreview")}
          />
        )}
        {screen === "sample" && (
          <SamplePuzzle
            dailyAvailable={Boolean(todayPuzzles)}
            onExit={() => S("home")}
            onStartDaily={start}
          />
        )}
        {import.meta.env.DEV && screen === "dailyPreview" && (
          <DailyPreview onBack={() => S("home")} />
        )}
        {screen === "account" && (
          <AccountPage initialMode={accountMode} onBack={() => S("home")} />
        )}
        {screen === "feedback" && <FeedbackPage onBack={() => S("home")} />}
        {screen === "settings" && (
          <SettingsPage
            settings={appSettings}
            onChange={setAppSettings}
            onBack={() => S("home")}
          />
        )}
        {screen === "statistics" && (
          <StatisticsPage
            stats={stats}
            onBack={() => S("home")}
            syncStatus={statsSyncStatus}
          />
        )}
        {screen === "endless" && <Endless onExit={() => S("home")} />}
        {screen === "friendLobby" && lobbyId && (
          <FriendChallengeSession
            lobbyId={lobbyId}
            onExit={() => {
              setLobbyId("");
              S("home");
            }}
          />
        )}
        {screen === "practice" && <Practice onExit={() => S("home")} />}
        {screen === "game" && p && !done && (
          <section className="game fade">
            <button className="back" onClick={() => S("home")}>
              <ArrowLeft size={16} /> Home
            </button>
            <div className="between gamehead">
              <div>
                <label>
                  <strong>Daily Challenge</strong> #
                  {String(challengeNumber(run.date)).padStart(3, "0")} ·{" "}
                  {label(run.date)}
                </label>
                <h1>
                  Puzzle {run.index + 1}
                  <small> of 5</small>
                </h1>
              </div>
            </div>
            <span
              className="daily-clock"
              role="timer"
              aria-label={"Challenge time " + formatDuration(elapsed)}
            >
              {formatDuration(elapsed)}
            </span>
            <div
              className="steps"
              role="progressbar"
              aria-label="Daily Challenge progress"
              aria-valuemin={0}
              aria-valuemax={5}
              aria-valuenow={run.results.length}
              aria-valuetext={run.results.length + " of 5 puzzles completed"}
            >
              {run.ids.map((_, i) => (
                <i
                  key={i}
                  className={
                    i < run.results.length
                      ? "done"
                      : i === run.index
                        ? "current"
                        : ""
                  }
                />
              ))}
            </div>
            <div className="question">
              <label>
                {p.visualPattern
                  ? "VISUAL REASONING"
                  : p.letterPattern
                    ? "CONTINUE THE LETTER PATTERN"
                    : p.taskFormat === "missing-middle"
                      ? "COMPLETE THE SEQUENCE"
                      : p.taskFormat === "find-odd-term"
                        ? "FIND THE TERM THAT BREAKS THE PATTERN"
                        : "WHAT COMES NEXT?"}
              </label>
              <SequenceDisplay
                puzzle={p}
                revealed={Boolean(res)}
                solved={Boolean(res?.solved)}
              />
            </div>
            <div className="attempts">
              <span>ATTEMPTS REMAINING</span>
              <div>
                {[0, 1, 2].map((i) => (
                  <i className={i < 3 - run.attempts ? "" : "spent"} key={i} />
                ))}
              </div>
            </div>
            <p className="daily-scoring-note">
              If solved now:{" "}
              {Math.max(
                10,
                [100, 70, 40][Math.min(2, run.hints)] - run.attempts * 10,
              )}{" "}
              pts · starts at 100/70/40 by hints · each extra try costs 10 pts
              (minimum 10)
            </p>
            <form onSubmit={submit}>
              {p?.visualPattern ? (
                <>
                  <label className="answer-label">
                    Choose a figure above, then submit.
                  </label>
                  <div className="inputrow">
                    <input
                      className="visually-hidden"
                      id="answer"
                      type="text"
                      tabIndex={-1}
                      aria-hidden="true"
                      value={run.input}
                      disabled={Boolean(res)}
                      onChange={(e) => {
                        change((r) => ({ ...r, input: e.target.value }));
                        N("");
                      }}
                    />
                    <button
                      className="submit"
                      disabled={!run.input.trim() || Boolean(res)}
                    >
                      Submit selected figure <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              ) : (
                <>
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
                      placeholder={
                        p?.letterPattern
                          ? "Type one letter"
                          : p && missingTerms(p).length > 1
                            ? "Separate answers with commas"
                            : "Type a number"
                      }
                      value={run.input}
                      disabled={Boolean(res)}
                      onChange={(e) => {
                        change((r) => ({ ...r, input: e.target.value }));
                        N("");
                      }}
                    />
                    <button
                      className="submit"
                      disabled={!run.input.trim() || Boolean(res)}
                    >
                      Submit answer <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              )}
            </form>
            <div>
              <button
                className="skip-puzzle"
                disabled={Boolean(res)}
                onClick={() => setSkipConfirmOpen(true)}
              >
                Skip puzzle · 0 points
              </button>
              <button
                className="hintbutton"
                disabled={run.hintLevel >= 2 || Boolean(res)}
                onClick={hint}
              >
                <Lightbulb size={17} />
                {run.hintLevel ? "Reveal next hint" : "Get a hint"}{" "}
                {run.hintLevel}/2
              </button>
              {run.hintLevel > 0 && (
                <aside>
                  HINT {run.hintLevel}
                  <p>{p.hints[run.hintLevel]}</p>
                </aside>
              )}
            </div>
            {note && (
              <p
                role="status"
                className={
                  "notice" +
                  (note.startsWith("Not quite.") ||
                  note.startsWith("Out of attempts.")
                    ? " incorrect"
                    : "")
                }
              >
                {note}
              </p>
            )}
            {skipConfirmOpen && (
              <div
                className="puzzle-dialog-backdrop"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget)
                    setSkipConfirmOpen(false);
                }}
              >
                <article
                  className="skip-confirm-dialog puzzle-dialog"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="skip-confirm-title"
                >
                  <h2 id="skip-confirm-title">Skip this puzzle?</h2>
                  <p>
                    Skipping gives this puzzle 0 points, and you won’t be able
                    to return to it.
                  </p>
                  <div className="skip-confirm-actions">
                    <button
                      type="button"
                      className="skip-confirm-cancel"
                      autoFocus
                      onClick={() => setSkipConfirmOpen(false)}
                    >
                      Keep solving
                    </button>
                    <button
                      type="button"
                      className="skip-confirm-accept"
                      onClick={() => {
                        setSkipConfirmOpen(false);
                        skipPuzzle();
                      }}
                    >
                      Skip puzzle
                    </button>
                  </div>
                </article>
              </div>
            )}
            {res && (
              <div className="puzzle-dialog-backdrop">
                <article
                  className={
                    "explain puzzle-dialog" +
                    (res.solved ? "" : " incorrect-answer") +
                    (p.shapePattern || p.visualPattern
                      ? " compact-shape-answer"
                      : "")
                  }
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="daily-pattern-title"
                >
                  <h2 id="daily-pattern-title">
                    {res.solved ? "Nice job!" : "Not quite"}
                  </h2>
                  <div
                    className={
                      "answer-feedback " +
                      (res.solved ? "correct" : "incorrect")
                    }
                    role="status"
                  >
                    <strong>
                      {res.solved ? "Correct!" : "Your answer was incorrect"}
                    </strong>
                    {!res.solved && (
                      <span>
                        The correct answer is{" "}
                        {p.visualPattern
                          ? "Option " +
                            String.fromCharCode(
                              65 + p.visualPattern.answerIndex,
                            )
                          : (p.shapePattern?.answer ??
                            p.letterPattern?.answer ??
                            missingTerms(p).join(", "))}
                        .
                      </span>
                    )}
                  </div>
                  <p className="dialog-result-note">
                    {p.shapePattern || p.visualPattern
                      ? res.points + " pts"
                      : p.rule + " · " + res.points + " pts"}
                  </p>
                  {!(p.shapePattern || p.visualPattern) && (
                    <SequenceDisplay puzzle={p} revealed solved />
                  )}
                  <WhyThisWorks puzzle={p} />
                  <button
                    className="primary"
                    onClick={
                      run.index < 4 ? next : () => completeDaily(run.results)
                    }
                  >
                    {run.index < 4 ? "Next puzzle" : "View results"}{" "}
                    <ArrowRight size={16} />
                  </button>
                </article>
              </div>
            )}
            <p className="gentle">
              Progress saves automatically · Take your time
            </p>
          </section>
        )}
        {screen === "results" && (
          <section
            className={
              "results challenge-complete fade" +
              (run.results.length === 5 &&
              run.results.every((result) => result.solved)
                ? " perfect-results"
                : "")
            }
          >
            <button className="back" onClick={() => S("home")}>
              <ArrowLeft size={16} /> Home
            </button>
            <div className="resulthero">
              <Sparkles />
              <label>DAILY CHALLENGE COMPLETE</label>
              <h1>Nicely done.</h1>
              <p>
                <strong>Daily Challenge</strong> #
                {String(challengeNumber(run.date)).padStart(3, "0")} ·{" "}
                {label(run.date)}
              </p>
              <AnimatedScore value={score(run.results)} /> <b>YOUR SCORE</b>
            </div>
            <div className="summary">
              {[
                [
                  "Correct answers",
                  run.results.filter((r) => r.solved).length + "/5",
                ],
                [
                  "First try",
                  run.results.filter((r) => r.solved && r.attempts === 1)
                    .length,
                ],
                ["Hints used", run.results.reduce((n, r) => n + r.hints, 0)],
                ["Day streak", stats.currentStreak],
                ["Time", formatDuration(elapsed)],
              ].map(([a, b]) => (
                <div key={a}>
                  <strong>{b}</strong>
                  <span>{a}</span>
                </div>
              ))}
            </div>
            <h2>
              Puzzle performance <small>{score(run.results)} pts</small>
            </h2>
            <p className="results-review-hint">
              Select a puzzle to review its sequence and pattern.
            </p>
            {run.results.map((r, i) => (
              <button
                type="button"
                className="resultrow"
                key={r.puzzleId}
                aria-expanded={reviewIndex === i}
                onClick={() => setReviewIndex(reviewIndex === i ? null : i)}
              >
                <span>{r.solved ? <Check size={15} /> : "×"}</span>
                <div>
                  <b>Puzzle {i + 1}</b>
                  <small>
                    {r.solved
                      ? r.attempts === 1
                        ? "First try"
                        : "Solved in " + r.attempts + " tries"
                      : "Answer revealed"}
                    {r.hints ? " · " + r.hints + " hints" : ""}
                  </small>
                </div>
                <strong>{r.points} pts</strong>
              </button>
            ))}
            {reviewIndex !== null &&
              (() => {
                const reviewed =
                  dailyPuzzles(run.date)?.[reviewIndex] ??
                  byId.get(run.results[reviewIndex]?.puzzleId);
                return reviewed ? (
                  <div
                    className="puzzle-dialog-backdrop review-backdrop"
                    onMouseDown={(event) => {
                      if (event.target === event.currentTarget)
                        setReviewIndex(null);
                    }}
                  >
                    <article
                      id="reviewed-puzzle"
                      className={
                        "review-puzzle puzzle-dialog" +
                        (reviewed.shapePattern || reviewed.visualPattern
                          ? " compact-shape-answer"
                          : "")
                      }
                      role="dialog"
                      aria-modal="true"
                      aria-labelledby="reviewed-puzzle-title"
                    >
                      <div className="review-puzzle-head">
                        <h2 id="reviewed-puzzle-title">
                          Puzzle {reviewIndex + 1}
                        </h2>
                        <button
                          type="button"
                          onClick={() => setReviewIndex(null)}
                        >
                          Close
                        </button>
                      </div>
                      {!(reviewed.shapePattern || reviewed.visualPattern) && (
                        <>
                          <SequenceDisplay puzzle={reviewed} revealed solved />
                          <label>THE PATTERN · {reviewed.rule}</label>
                        </>
                      )}
                      <WhyThisWorks puzzle={reviewed} />
                      <strong>
                        Answer:{" "}
                        {reviewed.visualPattern
                          ? "Option " +
                            String.fromCharCode(
                              65 + reviewed.visualPattern.answerIndex,
                            )
                          : (reviewed.shapePattern?.answer ??
                            reviewed.letterPattern?.answer ??
                            missingTerms(reviewed).join(", "))}
                      </strong>
                    </article>
                  </div>
                ) : null;
              })()}
            <DailyShareCard
              data={{
                challenge: String(challengeNumber(run.date)).padStart(3, "0"),
                date: label(run.date),
                points: score(run.results),
                solved: run.results.filter((r) => r.solved).length,
                streak: stats.currentStreak,
                time: formatDuration(elapsed),
                results: run.results.map((r) => r.solved),
              }}
            />
          </section>
        )}
      </main>
      <footer>
        <b>SEQUENCE</b>
        <span>One good question at a time.</span>
        <button
          className="feedback-link"
          type="button"
          onClick={() => S("feedback")}
        >
          Send feedback
        </button>
      </footer>
      {tutorialOpen && (
        <TutorialDialog
          onClose={closeTutorial}
          onTrySample={() => {
            closeTutorial();
            S("sample");
          }}
        />
      )}
    </div>
  );
}
