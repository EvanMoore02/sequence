export function FriendScoreCompare({ ownScore, friendScore, ownSolved, friendSolved }: { ownScore: number; friendScore: number; ownSolved: number; friendSolved: number }) {
  return <div className="friend-score-versus" aria-live="polite">
    <div><span>You</span><strong>{ownScore}</strong><small>{ownSolved} solved</small></div>
    <span className="friend-versus">VS</span>
    <div><span>Your friend</span><strong>{friendScore}</strong><small>{friendSolved} solved</small></div>
    <p>{ownScore === friendScore ? 'It’s a tie!' : ownScore > friendScore ? 'You win!' : 'Your friend wins!'}</p>
  </div>;
}
