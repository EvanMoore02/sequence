import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, UserRound } from 'lucide-react';
import type { User } from 'firebase/auth';
import './GoogleAuth.css';

type Mode = 'signup' | 'signin';

function accountErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  if (code === 'auth/credential-already-in-use') return 'That Google account already has a SEQUENCE profile. Choose Sign in to use it.';
  if (code === 'auth/popup-closed-by-user') return 'Google sign-in was closed before it finished.';
  if (code === 'auth/popup-blocked') return 'Allow pop-ups for this site, then try again.';
  if (code === 'auth/unauthorized-domain') return 'This site is not authorized for Google sign-in in Firebase yet.';
  return error instanceof Error ? error.message : 'Could not connect your Google account. Please try again.';
}

function suggestedUsername(user: User): string {
  return (user.displayName?.trim() || user.email?.split('@')[0] || 'Player').slice(0, 20);
}

export default function AccountPage({ onBack, initialMode = 'signup' }: { onBack: () => void; initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    let stopAuth: (() => void) | undefined;
    let stopProfile: (() => void) | undefined;
    import('./firebaseClient').then(({ watchAuthentication, watchPlayerProfile }) => {
      if (!active) return;
      stopAuth = watchAuthentication(user => {
        setAuthUser(user);
        stopProfile?.();
        if (!user || user.isAnonymous) {
          setUsername('');
          return;
        }
        stopProfile = watchPlayerProfile(user.uid, profile => {
          if (!active) return;
          setUsername(profile?.username ?? suggestedUsername(user));
        });
      });
    }).catch(() => { if (active) setMessage('Could not load account services. Try refreshing this page.'); });
    return () => { active = false; stopAuth?.(); stopProfile?.(); };
  }, []);

  async function authenticate() {
    setBusy(true);
    setMessage('');
    try {
      const client = await import('./firebaseClient');
      if (mode === 'signup') await client.connectGoogleAccount();
      else await client.signInToGoogleAccount();
      setMessage('Google account connected. Choose a username to finish setting up your profile.');
    } catch (error) {
      setMessage(accountErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authUser || authUser.isAnonymous) return;
    const clean = username.trim().replace(/\s+/g, ' ');
    if (clean.length < 3 || clean.length > 20) {
      setMessage('Choose a username between 3 and 20 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const { savePlayerProfile } = await import('./firebaseClient');
      await savePlayerProfile(authUser.uid, clean);
      setUsername(clean);
      setMessage('Username saved. Your profile will appear in friend challenge results.');
    } catch (error) {
      setMessage(accountErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setMessage('');
    try {
      const { signOutOfAccount } = await import('./firebaseClient');
      await signOutOfAccount();
      setMessage('You are signed out. Sign in again whenever you want to sync your progress.');
    } catch (error) {
      setMessage(accountErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const signedIn = Boolean(authUser && !authUser.isAnonymous);

  return <section className="account-page settings-page fade">
    <button className="back" onClick={onBack}><ArrowLeft size={16}/> Home</button>
    <div className="settings-hero"><span className="eyebrow">YOUR SEQUENCE PROFILE</span><h1>{signedIn ? 'Your account' : 'Play your way.'}</h1><p>{signedIn ? 'Set the name your friends will see when you play.' : 'No account needed. Jump straight into the puzzles, or sign in to keep your progress wherever you play.'}</p></div>
    <article className="account-card">
      <div className="account-card-heading">
        <span className="account-avatar"><UserRound size={19}/></span>
        <div><span className="account-eyebrow">{signedIn ? 'GOOGLE ACCOUNT CONNECTED' : 'OPTIONAL ACCOUNT'}</span><h2>{signedIn ? 'Welcome to SEQUENCE' : mode === 'signup' ? 'Keep your progress.' : 'Welcome back.'}</h2><p>{signedIn ? authUser?.email : 'Connect with Google to sync your stats across devices and choose a name for playing with friends.'}</p></div>
        {signedIn && <span className="account-status"><Check size={13}/> Connected</span>}
      </div>
      {!signedIn ? <>
        <div className="account-tabs" role="tablist" aria-label="Account action">
          <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setMessage(''); }}>Sign up</button>
          <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); setMessage(''); }}>Sign in</button>
        </div>
        <button className="google-account-button primary-auth-action account-google-button" type="button" onClick={authenticate} disabled={busy}>
          <span className="google-mark" aria-hidden="true">G</span>{busy ? 'Connecting…' : mode === 'signup' ? 'Sign up with Google' : 'Sign in with Google'}
        </button>
        <p className="account-data-note">Rather play without an account? No problem. Your progress will stay on this device.</p>
      </> : <form className="username-form" onSubmit={saveUsername}>
        <label htmlFor="sequence-username">Username</label>
        <div className="username-input-row"><input id="sequence-username" name="username" autoComplete="nickname" maxLength={20} value={username} onChange={event => setUsername(event.target.value)} placeholder="Choose a username"/><button className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save username'}</button></div>
        <small>3–20 characters. This name appears in your friend challenge results.</small>
      </form>}
      {signedIn && <button className="account-signout" type="button" onClick={signOut} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</button>}
      {message && <p className="account-message" role="status">{message}</p>}
    </article>
    {!signedIn && <div className="account-guest"><strong>Just want to play?</strong><button type="button" onClick={onBack}>Continue as guest →</button></div>}
  </section>;
}
