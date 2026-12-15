import { useState } from 'react';
import { makeScoreCode, readScoreCode } from './engine/friendChallenge';

export function DailyFriendScoreCompare({ date, points }: { date: string; points: number }) {
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const ownCode = makeScoreCode(date, points);
  async function copyCode() {
    try { await navigator.clipboard.writeText(ownCode); setStatus('Your score code is copied. Send it to your friend.'); }
    catch { window.prompt('Send this score code to your friend:', ownCode); }
  }
  function compare() {
    const friendPoints = readScoreCode(code, date);
    if (friendPoints === null) { setStatus('That code is invalid or from a different daily challenge.'); return; }
    if (friendPoints === points) setStatus('It’s a tie! You both scored ' + points + '/500.');
    else if (friendPoints > points) setStatus('Your friend wins, ' + friendPoints + ' to ' + points + '.');
    else setStatus('You win, ' + points + ' to ' + friendPoints + '!');
  }
  return <section className="friend-compare" aria-labelledby="friend-compare-title">
    <h3 id="friend-compare-title">Compare with a friend</h3>
    <p>Both finish first, then exchange score codes. The code contains scores only, never answers.</p>
    <button type="button" className="friend-code-copy" onClick={copyCode}>Copy your score code <code>{ownCode}</code></button>
    <label htmlFor="friend-score-code">Friend’s score code</label>
    <div className="friend-code-row"><input id="friend-score-code" value={code} onChange={event => { setCode(event.target.value); setStatus(''); }} placeholder="SEQ-YYYYMMDD-250" autoCapitalize="characters"/><button type="button" onClick={compare}>Compare</button></div>
    {status && <p role="status" className="friend-status">{status}</p>}
  </section>;
}
