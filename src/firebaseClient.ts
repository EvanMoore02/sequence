import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  inMemoryPersistence,
  linkWithPopup,
  onAuthStateChanged,
  setPersistence,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { getDatabase, get, onValue, push, ref, runTransaction, set, serverTimestamp, type DataSnapshot, type Unsubscribe } from 'firebase/database';
import type { TimedFriendChallenge } from './engine/friendChallenge';
import { createChallengeSeed } from './engine/friendChallenge';
import type { Stats } from './types';
import { mergeStats } from './appState';

// Firebase's web config is public client configuration. Database access is controlled by database.rules.json.
const app = initializeApp({
  apiKey: 'AIzaSyC9mW9zXNyqMJKSpWzcbGgOkpVkHuFMOJc',
  authDomain: 'sequence-411ff.firebaseapp.com',
  databaseURL: 'https://sequence-411ff-default-rtdb.firebaseio.com',
  projectId: 'sequence-411ff',
  storageBucket: 'sequence-411ff.firebasestorage.app',
  messagingSenderId: '769783346929',
  appId: '1:769783346929:web:6296ced960fffbbdfcdb50',
});

const auth = getAuth(app);
// Require a fresh, user initiated Google sign-in each time the page is opened.
// Anonymous identities are also kept only for the current page session.
const authPersistenceReady = setPersistence(auth, inMemoryPersistence);
const db = getDatabase(app);
const ACTIVE_FRIEND_CHALLENGE_KEY = 'sequence.activeFriendChallenge';

function claimLocalFriendChallenge(lobbyId: string): boolean {
  try {
    const active = localStorage.getItem(ACTIVE_FRIEND_CHALLENGE_KEY);
    if (active && active !== lobbyId) return false;
    localStorage.setItem(ACTIVE_FRIEND_CHALLENGE_KEY, lobbyId);
    return true;
  } catch { return true; }
}

function releaseLocalFriendChallenge(lobbyId: string): void {
  try { if (localStorage.getItem(ACTIVE_FRIEND_CHALLENGE_KEY) === lobbyId) localStorage.removeItem(ACTIVE_FRIEND_CHALLENGE_KEY); } catch { /* Storage may be unavailable. */ }
}

export type LobbyRole = 'host' | 'guest';
export type PlayerProfile = { username: string };
export type LobbyResult = { uid: string; username: string; score: number; solved: number; finishedAt: number };
export type FriendRoom = {
  hostUid: string;
  guestUid: string;
  minutes: 1 | 3;
  seed: number;
  status: 'waiting' | 'starting';
  startedAt: number;
  createdAt: number;
  results?: { host?: LobbyResult; guest?: LobbyResult };
};

export async function currentPlayerId(): Promise<string> {
  await authPersistenceReady;
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser.uid;
  return (await signInAnonymously(auth)).user.uid;
}

export function watchAuthentication(onChange: (user: User | null) => void): () => void {
  let unsubscribe: (() => void) | undefined;
  let active = true;
  void authPersistenceReady.then(() => {
    if (active) unsubscribe = onAuthStateChanged(auth, onChange);
  }).catch(() => {});
  return () => { active = false; unsubscribe?.(); };
}

export async function readPlayerProfile(uid: string): Promise<PlayerProfile | null> {
  const snapshot = await get(ref(db, 'userProfiles/' + uid));
  return snapshot.exists() ? snapshot.val() as PlayerProfile : null;
}

export async function getPlayerUsername(uid: string): Promise<string> {
  const profile = await readPlayerProfile(uid);
  if (profile?.username) return profile.username;
  await auth.authStateReady();
  const user = auth.currentUser;
  if (user?.uid === uid) return user.displayName?.trim() || user.email?.split('@')[0] || `Guest ${uid.slice(-4)}`;
  return `Guest ${uid.slice(-4)}`;
}

export async function savePlayerProfile(uid: string, username: string): Promise<void> {
  await set(ref(db, 'userProfiles/' + uid), { username });
}

export async function submitFeedback(category: string, message: string, email: string): Promise<void> {
  await currentPlayerId();
  const feedbackRef = push(ref(db, 'feedback'));
  if (!feedbackRef.key) throw new Error('Could not submit feedback. Please try again.');
  await set(feedbackRef, {
    category,
    message: message.trim(),
    email: email.trim(),
    createdAt: serverTimestamp(),
  });
}

export function watchPlayerProfile(uid: string, onChange: (profile: PlayerProfile | null) => void): Unsubscribe {
  return onValue(ref(db, 'userProfiles/' + uid), snapshot => onChange(snapshot.exists() ? snapshot.val() as PlayerProfile : null));
}

export async function syncPlayerStats(uid: string, stats: Stats): Promise<Stats> {
  const result = await runTransaction(ref(db, 'userStats/' + uid), (current) => mergeStats(stats, current as Partial<Stats> | null), { applyLocally: false });
  return mergeStats(stats, result.snapshot.val() as Partial<Stats> | null);
}

export async function savePlayerStats(uid: string, stats: Stats): Promise<void> {
  await runTransaction(ref(db, 'userStats/' + uid), (current) => mergeStats(stats, current as Partial<Stats> | null), { applyLocally: false });
}

export function watchPlayerStats(uid: string, onChange: (stats: Stats) => void, onError: (error: Error) => void): Unsubscribe {
  return onValue(ref(db, 'userStats/' + uid), (snapshot) => {
    if (snapshot.exists()) onChange(snapshot.val() as Stats);
  }, onError);
}

export async function connectGoogleAccount(): Promise<void> {
  await authPersistenceReady;
  await auth.authStateReady();
  const user = auth.currentUser;
  const provider = new GoogleAuthProvider();
  if (!user) {
    await signInWithPopup(auth, provider);
    return;
  }
  if (!user.isAnonymous) return;

  await linkWithPopup(user, provider);
}

export async function signInToGoogleAccount(): Promise<void> {
  await authPersistenceReady;
  await auth.authStateReady();
  await signInWithPopup(auth, new GoogleAuthProvider());
}

export async function signOutOfAccount(): Promise<void> {
  await authPersistenceReady;
  await signOut(auth);
}

export async function createFriendRoom(minutes: 1 | 3): Promise<string> {
  const proposedRoomId = push(ref(db, 'friendRooms')).key;
  if (!proposedRoomId) throw new Error('Could not create a challenge room.');
  if (!claimLocalFriendChallenge(proposedRoomId)) throw new Error('Finish your current friend challenge before starting another.');
  let uid: string;
  try { uid = await currentPlayerId(); }
  catch (error) { releaseLocalFriendChallenge(proposedRoomId); throw error; }
  const lobbyRef = ref(db, 'friendRooms/' + proposedRoomId);
  let lock;
  try { lock = await runTransaction(ref(db, 'activeFriendChallenges/' + uid), current => current === null ? proposedRoomId : current, { applyLocally: false }); }
  catch (error) { releaseLocalFriendChallenge(proposedRoomId); throw error; }
  if (!lock.committed || lock.snapshot.val() !== proposedRoomId) {
    releaseLocalFriendChallenge(proposedRoomId);
    throw new Error('Finish your current friend challenge before starting another.');
  }
  const room: FriendRoom = {
    hostUid: uid,
    guestUid: '',
    minutes,
    seed: createChallengeSeed(),
    status: 'waiting',
    startedAt: 0,
    createdAt: Date.now(),
  };
  try { await set(lobbyRef, room); }
  catch (error) {
    await runTransaction(ref(db, 'activeFriendChallenges/' + uid), current => current === proposedRoomId ? null : current, { applyLocally: false });
    releaseLocalFriendChallenge(proposedRoomId);
    throw error;
  }
  return proposedRoomId;
}

export function watchFriendRoom(lobbyId: string, onRoom: (snapshot: DataSnapshot) => void, onError: (error: Error) => void): Unsubscribe {
  return onValue(ref(db, 'friendRooms/' + lobbyId), onRoom, error => onError(error));
}

export async function getServerOffset(): Promise<number> {
  return new Promise(resolve => {
    let unsubscribe: Unsubscribe | undefined;
    let settled = false;
    const finish = (offset: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      unsubscribe?.();
      resolve(offset);
    };
    const timeout = window.setTimeout(() => finish(0), 2000);
    unsubscribe = onValue(ref(db, '.info/serverTimeOffset'), snapshot => {
      finish(Number(snapshot.val()) || 0);
    }, () => finish(0));
    if (settled) unsubscribe();
  });
}

export async function claimFriendRoom(lobbyId: string, uid: string): Promise<boolean> {
  if (!claimLocalFriendChallenge(lobbyId)) throw new Error('Finish your current friend challenge before joining another.');
  const lock = await runTransaction(ref(db, 'activeFriendChallenges/' + uid), current => current === null || current === lobbyId ? lobbyId : current, { applyLocally: false });
  if (!lock.committed || lock.snapshot.val() !== lobbyId) {
    releaseLocalFriendChallenge(lobbyId);
    throw new Error('Finish your current friend challenge before joining another.');
  }
  const claim = await runTransaction(ref(db, 'friendRooms/' + lobbyId + '/guestUid'), current => {
    if (current === uid) return current;
    if (current === '') return uid;
    return;
  }, { applyLocally: false });
  const joined = claim.committed && claim.snapshot.val() === uid;
  if (!joined) await runTransaction(ref(db, 'activeFriendChallenges/' + uid), current => current === lobbyId ? null : current, { applyLocally: false });
  if (!joined) releaseLocalFriendChallenge(lobbyId);
  return joined;
}

export async function scheduleFriendRoomStart(lobbyId: string, offset: number): Promise<void> {
  const roomPath = 'friendRooms/' + lobbyId;
  const start = await runTransaction(ref(db, roomPath + '/startedAt'), current => {
    if (current === 0 || current === null) return Date.now() + offset + 4500;
    return current;
  }, { applyLocally: false });
  if (!start.committed) return;
  await runTransaction(ref(db, roomPath + '/status'), current => current === 'waiting' ? 'starting' : current, { applyLocally: false });
}

export async function submitFriendRoomResult(lobbyId: string, role: LobbyRole, uid: string, username: string, score: number, solved: number): Promise<void> {
  await set(ref(db, 'friendRooms/' + lobbyId + '/results/' + role), {
    uid,
    username,
    score: Math.max(0, Math.round(score)),
    solved: Math.max(0, Math.round(solved)),
    finishedAt: Date.now(),
  });
  await runTransaction(ref(db, 'activeFriendChallenges/' + uid), current => current === lobbyId ? null : current, { applyLocally: false });
  releaseLocalFriendChallenge(lobbyId);
}

export async function releaseFriendChallenge(lobbyId: string, uid: string): Promise<void> {
  await runTransaction(ref(db, 'activeFriendChallenges/' + uid), current => current === lobbyId ? null : current, { applyLocally: false });
  releaseLocalFriendChallenge(lobbyId);
}

export function roomChallenge(room: FriendRoom, lobbyId: string, role: LobbyRole, serverOffset: number): TimedFriendChallenge {
  return {
    seed: room.seed,
    minutes: room.minutes,
    lobbyId,
    role,
    startAt: room.startedAt - serverOffset,
  };
}
