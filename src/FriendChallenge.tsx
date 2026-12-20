import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, LoaderCircle, Users } from 'lucide-react';
import type { TimedFriendChallenge } from './engine/friendChallenge';
import Endless from './Endless';
import type { FriendRoom, LobbyRole } from './firebaseClient';
import { FriendScoreCompare } from './FriendChallengeScores';

export function FriendInvite({ onCreated }: { onCreated: (lobbyId: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  async function create(minutes: 1 | 3) {
    setBusy(true);
    setStatus('');
    try { const { createFriendRoom } = await import('./firebaseClient'); onCreated(await createFriendRoom(minutes)); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Could not create the room. Check Firebase setup and try again.'); }
    finally { setBusy(false); }
  }
  return <div className="friend-invite">
    <b>Challenge a friend</b><small>Test your pattern-solving skills against a friend. Choose a time limit and invite them to play.</small>
    <div className="friend-invite-options"><button type="button" disabled={busy} onClick={() => create(1)}><strong>{busy ? 'Creating…' : '1 Minute'}</strong><small>Quick challenge</small></button><button type="button" disabled={busy} onClick={() => create(3)}><strong>{busy ? 'Creating…' : '3 Minutes'}</strong><small>Extended challenge</small></button></div>
    {status && <span role="alert">{status}</span>}
  </div>;
}

function inviteUrl(lobbyId: string) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('lobby', lobbyId);
  return url.toString();
}

function WaitingRoom({ lobbyId, room, role, onBack }: { lobbyId: string; room: FriendRoom; role: LobbyRole; onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  async function share() {
    const url = inviteUrl(lobbyId);
    try {
      if (navigator.share) await navigator.share({ title: 'Join my SEQUENCE challenge', text: 'Join my ' + room.minutes + '-minute SEQUENCE challenge.', url });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); setCopied(true); }
      else { window.prompt('Copy the challenge link:', url); setCopied(true); }
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      try { await navigator.clipboard.writeText(url); setCopied(true); }
      catch { setError('Could not copy the link. You can copy it from the address bar: ' + url); }
    }
  }
  return <section className="friend-room fade">
    <button className="back" onClick={onBack}><ArrowLeft size={16}/> Home</button>
    <article className="friend-room-card">
      <div className="friend-room-icon"><Users size={22}/></div>
      <label>FRIEND CHALLENGE · {room.minutes} MINUTES</label>
      <h1>{role === 'host' ? 'Waiting for your friend' : 'You’re in the room'}</h1>
      <p>{role === 'host' ? 'Send this invite link. Your challenge starts as soon as your friend joins.' : 'You joined the challenge. The host is getting the shared start ready.'}</p>
      {role === 'host' && <button type="button" className="primary" onClick={share}>{copied ? <Check size={17}/> : <Copy size={17}/>} {copied ? 'Invite link copied' : 'Copy invite link'}</button>}
      <div className="friend-room-status"><span className={'friend-presence-dot' + (room.guestUid ? ' connected' : '')}/><span>{room.guestUid ? 'Friend connected · starting together…' : 'Waiting for your friend to join'}</span><LoaderCircle size={16}/></div>
      {error && <p role="alert" className="friend-room-error">{error}</p>}
      <small>Both of you will start the same puzzle sequence at the same time.</small>
    </article>
  </section>;
}

export default function FriendChallengeSession({ lobbyId, onExit }: { lobbyId: string; onExit: () => void }) {
  const [playerId, setPlayerId] = useState('');
  const [room, setRoom] = useState<FriendRoom | null>(null);
  const [role, setRole] = useState<LobbyRole | null>(null);
  const [challenge, setChallenge] = useState<TimedFriendChallenge | null>(null);
  const [phase, setPhase] = useState<'loading' | 'waiting' | 'playing' | 'finished' | 'complete' | 'error'>('loading');
  const [error, setError] = useState('');
  const joined = useRef(false);
  const startRequested = useRef(false);
  const runFinished = useRef(false);
  const gameStarted = useRef(false);

  useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    let startTimer = 0;
    async function connect() {
      try {
        const client = await import('./firebaseClient');
        const uid = await client.currentPlayerId();
        if (!alive) return;
        setPlayerId(uid);
        let serverOffset = 0;
        void client.getServerOffset().then(offset => { serverOffset = offset; });
        unsubscribe = client.watchFriendRoom(lobbyId, snapshot => {
          if (!snapshot.exists()) { setError('This challenge link is invalid or has expired.'); setPhase('error'); return; }
          const next = snapshot.val() as FriendRoom;
          setRoom(next);
          const currentRole: LobbyRole | null = next.hostUid === uid ? 'host' : next.guestUid === uid ? 'guest' : null;
          if (!currentRole && next.guestUid) { setError('This challenge already has two players.'); setPhase('error'); return; }
          if (currentRole) setRole(currentRole);
          if (!currentRole && !joined.current) {
            joined.current = true;
            void client.claimFriendRoom(lobbyId, uid).then(claimed => {
              if (!alive) return;
              if (!claimed) { setError('This challenge already has two players.'); setPhase('error'); }
            }).catch(reason => { if (alive) { setError(reason instanceof Error ? reason.message : 'Could not join this challenge.'); setPhase('error'); } });
          }
          if (currentRole === 'host' && next.guestUid && next.status === 'waiting' && !startRequested.current) {
            startRequested.current = true;
            void client.scheduleFriendRoomStart(lobbyId, serverOffset).catch(reason => {
              startRequested.current = false;
              if (alive) { setError(reason instanceof Error ? reason.message : 'Could not start the challenge.'); setPhase('error'); }
            });
          }
          const activeRole = currentRole ?? role;
          if (activeRole && next.status === 'starting' && next.startedAt && !gameStarted.current) {
            setPhase('waiting');
            window.clearTimeout(startTimer);
            const delay = Math.max(0, next.startedAt - (Date.now() + serverOffset));
            startTimer = window.setTimeout(() => {
              if (!alive || gameStarted.current) return;
              gameStarted.current = true;
              setChallenge(client.roomChallenge(next, lobbyId, activeRole, serverOffset));
              setPhase('playing');
            }, delay);
          }
          const resultCount = Number(Boolean(next.results?.host)) + Number(Boolean(next.results?.guest));
          if (resultCount === 2) setPhase('complete');
          else if (resultCount === 1 && runFinished.current) setPhase('finished');
          else if (!gameStarted.current && phase === 'loading') setPhase('waiting');
        }, reason => { if (alive) { setError(/permission_denied|permission denied/i.test(reason.message) ? 'This invite is unavailable to this player. The room may already have been claimed, this browser may be using a different anonymous sign-in, or the deployed Firebase rules may be out of date. Ask the host for a fresh link; if a new link also fails, deploy database.rules.json to Firebase.' : reason.message); setPhase('error'); } });
      } catch (reason) {
        if (!alive) return;
        setError(reason instanceof Error && reason.message.includes('operation-not-allowed')
          ? 'Anonymous sign-in is not enabled yet. Enable it under Firebase Authentication → Sign-in method.'
          : reason instanceof Error ? reason.message : 'Could not connect to the challenge service.');
        setPhase('error');
      }
    }
    void connect();
    return () => { alive = false; unsubscribe?.(); window.clearTimeout(startTimer); };
  }, [lobbyId]);

  const onFinished = async (score: number, solved: number) => {
    if (!role || !playerId || runFinished.current) return;
    runFinished.current = true;
    setPhase('finished');
    try { const { getPlayerUsername, submitFriendRoomResult } = await import('./firebaseClient'); const username = await getPlayerUsername(playerId); await submitFriendRoomResult(lobbyId, role, playerId, username, score, solved); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Your score could not be saved.'); }
  };

  async function exitSession() {
    if (playerId && phase !== 'finished' && phase !== 'complete') {
      try { const { releaseFriendChallenge } = await import('./firebaseClient'); await releaseFriendChallenge(lobbyId, playerId); } catch { /* The player can still leave if the service is unavailable. */ }
    }
    onExit();
  }

  if (phase === 'error') return <section className="friend-room fade"><button className="back" onClick={exitSession}><ArrowLeft size={16}/> Home</button><article className="friend-room-card"><label>FRIEND CHALLENGE</label><h1>Couldn’t open this room</h1><p role="alert" className="friend-room-error">{error}</p><button className="primary" onClick={exitSession}>Back home</button></article></section>;
  if (phase === 'playing' && challenge) return <Endless onExit={exitSession} friendChallenge={challenge} onFriendFinished={onFinished}/>;
  if (phase === 'finished' || phase === 'complete') {
    const own = role ? room?.results?.[role] : undefined;
    const opponent = role ? room?.results?.[role === 'host' ? 'guest' : 'host'] : undefined;
    return <section className="friend-room fade"><article className="friend-room-card friend-room-results"><div className="friend-room-icon"><Check size={22}/></div><label>CHALLENGE COMPLETE</label><h1>{phase === 'complete' ? 'Score showdown' : 'Run finished'}</h1><p>Your score is in. {opponent ? 'Your friend has finished too.' : 'We’ll show the result here as soon as your friend finishes.'}</p>{own && <div className="friend-result-score"><span>{own.username || 'You'}</span><strong>{own.score}</strong><small>{own.solved} solved</small></div>}{phase === 'complete' && own && opponent && <FriendScoreCompare ownScore={own.score} friendScore={opponent.score} ownSolved={own.solved} friendSolved={opponent.solved} ownName={own.username || 'You'} friendName={opponent.username || 'Your friend'}/>}<button className="endless-change-mode" onClick={onExit}>Back home</button></article></section>;
  }
  if (!room) return <section className="friend-room"><article className="friend-room-card"><LoaderCircle size={24}/><p>Connecting to your friend…</p></article></section>;
  return <WaitingRoom lobbyId={lobbyId} room={room} role={role ?? (room.hostUid === playerId ? 'host' : 'guest')} onBack={exitSession}/>;
}
