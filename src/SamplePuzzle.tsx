import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Lightbulb, Sparkles } from 'lucide-react';
import './Onboarding.css';

type Props = { dailyAvailable: boolean; onExit: () => void; onStartDaily: () => void };

export default function SamplePuzzle({ dailyAvailable, onExit, onStartDaily }: Props) {
  const [answer, setAnswer] = useState('');
  const [hintLevel, setHintLevel] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [note, setNote] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (answer.trim() === '12') {
      setRevealed(true);
      setNote('That’s it! The sequence adds 3 each time.');
    } else {
      setNote('Not quite. Check how much each number increases.');
    }
  }

  return <section className="sample-screen fade">
    <button className="back" onClick={onExit}><ArrowLeft size={16} /> Home</button>
    <div className="sample-card">
      <div className="sample-mark"><Sparkles size={19} /></div>
      <label className="sample-eyebrow">QUICK PRACTICE · NO SCORE</label>
      <h1>Try a sample puzzle</h1>
      <p className="sample-intro">Try the same answer, hint, and skip controls you’ll use in the Daily Challenge.</p>
      <div className="sample-sequence" aria-label="3, 6, 9, what comes next?">
        {[3, 6, 9, revealed ? 12 : '?'].map((term, index) => <span key={index} className={index === 3 ? 'sample-tile sample-unknown' : 'sample-tile'}>{term}</span>)}
      </div>
      {!revealed ? <>
        <form className="sample-form" onSubmit={submit}>
          <label htmlFor="sample-answer">Your answer</label>
          <div className="inputrow"><input id="sample-answer" inputMode="numeric" autoComplete="off" value={answer} onChange={event => { setAnswer(event.target.value); setNote(''); }} placeholder="Type a number"/><button className="submit" disabled={!answer.trim()}>Check answer <ArrowRight size={15}/></button></div>
        </form>
        <div className="sample-actions">
          <button className="hintbutton" disabled={hintLevel >= 2} onClick={() => { setHintLevel(level => level + 1); setNote(''); }}><Lightbulb size={16}/>{hintLevel ? 'Show another hint' : 'Get a hint'} · {hintLevel}/2</button>
          <button className="sample-skip" onClick={() => { setRevealed(true); setNote('The answer is 12. The sequence adds 3 each time.'); }}>Skip and reveal answer</button>
        </div>
        {hintLevel > 0 && <aside className="sample-hint">HINT {hintLevel}<p>{hintLevel === 1 ? 'Compare the gaps between neighboring numbers.' : 'The gap is 3 each time. Add 3 to 9.'}</p></aside>}
        {note && <p className="sample-note" role="status">{note}</p>}
      </> : <div className="sample-complete" role="status">
        <p>{note || 'The sequence adds 3 each time: 3, 6, 9, 12.'}</p>
        {dailyAvailable ? <button className="primary" onClick={onStartDaily}>Start today’s Daily Challenge <ArrowRight size={16}/></button> : <button className="primary" onClick={onExit}>Back home <ArrowRight size={16}/></button>}
      </div>}
      <p className="sample-foot">This sample doesn’t change your Daily score, streak, or statistics.</p>
    </div>
  </section>;
}
