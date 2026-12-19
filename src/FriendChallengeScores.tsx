export function FriendScoreCompare({ ownScore, friendScore, ownSolved, friendSolved, ownName, friendName }: { ownScore: number; friendScore: number; ownSolved: number; friendSolved: number; ownName: string; friendName: string }) {
  return <div className="friend-score-versus" aria-live="polite">
    <div><span>{ownName}</span><strong>{ownScore}</strong><small>{ownSolved} solved</small></div>
    <span className="friend-versus">VS</span>
    <div><span>{friendName}</span><strong>{friendScore}</strong><small>{friendSolved} solved</small></div>
    <p>{ownScore === friendScore ? 'It’s a tie!' : ownScore > friendScore ? `${ownName} wins!` : `${friendName} wins!`}</p>
  </div>;
}
