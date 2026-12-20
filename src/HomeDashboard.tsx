import { ArrowRight, CalendarDays, Check, Flame, Lightbulb } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import type { Run, Stats } from './types';
import DailyUnavailable from './DailyUnavailable';
import { FriendInvite } from './FriendChallenge';
import './HomeOnboarding.css';

import './HomeDashboard.css';

const samplePatterns = [
  { terms: ['2', '4', '8', '16'], answer: '32', rule: 'Double each number.' },
  { terms: ['5', '10', '15', '20'], answer: '25', rule: 'Add 5 each time.' },
  { terms: ['1', '4', '9', '16'], answer: '25', rule: 'These are square numbers.' },
  { terms: ['3', '6', '11', '18'], answer: '27', rule: 'The gaps grow by 2 each time.' },
];

type Props = {
  challengeNumber: number;
  onFriendRoomCreated: (lobbyId: string) => void;
  displayDate: string;
  run: Run;
  stats: Stats;
  available: boolean;
  showPreview: boolean;
  onStart: () => void;
  onResults: () => void;
  onPractice: () => void;
  onEndless: () => void;
  onPreview: () => void;
};

export default function HomeDashboard({
  challengeNumber,
  onFriendRoomCreated,
  displayDate,
  run,
  stats,
  available,
  showPreview,
  onStart,
  onResults,
  onPractice,
  onEndless,
  onPreview,
}: Props) {
  const complete = Boolean(run.completedAt);
  const progress = Math.min(run.results.length, 5);
  const sample = samplePatterns[(challengeNumber - 1) % samplePatterns.length];
  const [sampleRevealed, setSampleRevealed] = useState(false);
  const progressLabel = complete ? 'Daily challenge complete' : progress === 0 ? 'No puzzles completed yet' : progress + ' of 5 puzzles completed';

  return (
    <section className="home-screen fade">
      <div className="home-date"><CalendarDays size={15} />{displayDate}</div>
      <div className="home-hero">
        <label>DAILY REASONING PUZZLE</label>
        <h1>Find the pattern.<br /><i>Find what comes next.</i></h1>
        <p>Five new pattern puzzles every day. Find the rule, solve the sequence, and see how far you can go.</p>
        <div className="home-sample" aria-label="Daily sample pattern">
          <div className="home-sample-heading"><span>A PATTERN TO TRY</span><span>Sample · no score</span></div>
          <div className="home-sample-sequence" role="list" aria-label={'Sample sequence: ' + sample.terms.join(', ') + ', what comes next?'}>
            {sample.terms.map((term, index) => <b key={term + index} className="home-sample-tile" role="listitem" style={{ '--tile-order': index } as CSSProperties & { '--tile-order': number }}>{term}</b>)}
            <b className={'home-sample-tile home-sample-unknown' + (sampleRevealed ? ' revealed' : '')} role="listitem" aria-label={sampleRevealed ? 'Answer ' + sample.answer : 'Next number missing'}>{sampleRevealed ? sample.answer : '?'}</b>
          </div>
          <div className="home-sample-foot">
            <span className="home-sample-answer" aria-live="polite">{sampleRevealed ? sample.rule : 'Can you spot what comes next?'}</span>
            <button type="button" className="home-sample-reveal" onClick={() => setSampleRevealed(value => !value)} aria-label={sampleRevealed ? 'Hide sample answer' : 'Reveal sample answer'}>
              {sampleRevealed ? 'Hide' : 'Reveal'} <Lightbulb size={13} />
            </button>
          </div>
        </div>
      </div>



      {available ? (
        <article className="home-daily-card">
          <div className="home-daily-heading">
            <div><label>TODAY’S PUZZLES</label><h2>Daily Challenge <span>#{String(challengeNumber).padStart(3, '0')}</span></h2></div>
            <span className={'home-status' + (complete ? ' complete' : run.startedAt ? ' in-progress' : '')}>{complete ? <><Check size={13} /> Complete</> : run.startedAt ? 'In progress' : 'Ready to play'}</span>
          </div>
          <div className="home-progress-copy"><span>Your progress</span><b>{progress}<small> / 5</small></b></div>
          <div className={'home-progress-track' + (complete ? ' complete' : '')} role="progressbar" aria-label="Daily Challenge progress" aria-valuemin={0} aria-valuemax={5} aria-valuenow={progress} aria-valuetext={progressLabel}>
            {Array.from({ length: 5 }, (_, index) => <i key={index} className={index < progress ? 'filled' : ''} />)}
          </div>
          {complete && <p className="home-complete-note" role="status"><Check size={14} /> Today’s five patterns, complete.</p>}
          <p className="home-rules-note">Hints reduce your starting score. Extra attempts cost 10 points, and skipped puzzles earn 0 points.</p>
          <button className="primary" onClick={onStart}>{complete ? 'View results' : run.startedAt ? 'Continue challenge' : 'Play today’s challenge'}<ArrowRight size={17} /></button>
          <small className="home-save-note">No time limit. Your progress saves automatically.</small>
          <FriendInvite onCreated={onFriendRoomCreated} />
        </article>
      ) : <DailyUnavailable onResults={complete ? onResults : undefined} />}

      <section className="home-modes" aria-label="More ways to play">
        <div className="home-modes-heading"><label>MORE WAYS TO PLAY</label><span>Choose your pace</span></div>
        <div className="home-mode-grid">
          <button className="home-mode-card" onClick={onPractice}>
            <span><b>Practice</b><small>Learn new patterns and sharpen your skills at your own pace.</small></span><ArrowRight size={17} />
          </button>
          <button className="home-mode-card" onClick={onEndless}>
            <span><b>Endless</b><small>How long can you last? Keep solving puzzles and beat your personal best.</small></span><ArrowRight size={17} />
          </button>
        </div>
      </section>

      {showPreview && <button className="home-preview-link" onClick={onPreview}>Preview upcoming challenges <ArrowRight size={14} /></button>}
      <div className={'home-streak-card' + (stats.currentStreak ? ' active' : '')}>
        <span className="home-streak-icon"><Flame size={18} /></span>
        <span><b>{stats.currentStreak ? stats.currentStreak + '-day streak' : 'Start a new streak'}</b><small>{stats.currentStreak ? 'One day down. Keep the streak going!' : 'One puzzle a day is all it takes.'}</small></span>
      </div>
    </section>
  );
}
