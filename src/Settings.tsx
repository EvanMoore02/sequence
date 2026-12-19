import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, Contrast, Monitor, Moon, Sun, Type, UserRound } from 'lucide-react';
import type { User } from 'firebase/auth';
import { DEFAULT_SETTINGS, type AppSettings, type ContrastPreference, type MotionPreference, type TextSize, type Theme } from './engine/settings';
import './GoogleAuth.css';

function Choice<T extends string>({ label, value, selected, onSelect, icon }: { label: string; value: T; selected: T; onSelect: (value: T) => void; icon?: ReactNode }) {
  return <button type="button" className={'setting-choice ' + (selected === value ? 'selected' : '')} aria-pressed={selected === value} onClick={() => onSelect(value)}>{icon}<span>{label}</span>{selected === value && <Check size={15} />}</button>;
}

function accountErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  if (code === 'auth/credential-already-in-use') return 'That Google account already has a SEQUENCE account. Sign in with it below.';
  if (code === 'auth/popup-closed-by-user') return 'Google sign-in was closed before it finished.';
  if (code === 'auth/popup-blocked') return 'Allow pop-ups for this site, then try again.';
  if (code === 'auth/unauthorized-domain') return 'This site is not authorized for Google sign-in in Firebase yet.';
  return error instanceof Error ? error.message : 'Could not connect your Google account. Please try again.';
}

export default function SettingsPage({ settings, onChange, onBack }: { settings: AppSettings; onChange: (settings: AppSettings) => void; onBack: () => void }) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [accountMessage, setAccountMessage] = useState('');
  const googleConnected = Boolean(authUser?.providerData.some((provider) => provider.providerId === 'google.com'));

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    import('./firebaseClient').then(({ watchAuthentication }) => {
      if (!active) return;
      unsubscribe = watchAuthentication((user) => {
        setAuthUser(user);
        setAuthReady(true);
      });
    }).catch(() => {
      if (active) setAuthReady(true);
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  function update<Key extends keyof AppSettings>(key: Key, value: AppSettings[Key]) { onChange({ ...settings, [key]: value }); }
  function setTheme(theme: Theme) { update('theme', theme); }
  function setMotion(motion: MotionPreference) { update('motion', motion); }
  function setTextSize(textSize: TextSize) { update('textSize', textSize); }
  function setContrast(contrast: ContrastPreference) { update('contrast', contrast); }

  async function connectGoogle() {
    setConnecting(true);
    setAccountMessage('');
    try {
      const { connectGoogleAccount } = await import('./firebaseClient');
      await connectGoogleAccount();
      setAccountMessage('Google account connected. Your progress is still saved on this device only.');
    } catch (error) {
      setAccountMessage(accountErrorMessage(error));
    } finally {
      setConnecting(false);
    }
  }

  async function signInToExistingGoogleAccount() {
    setConnecting(true);
    setAccountMessage('');
    try {
      const { signInToGoogleAccount } = await import('./firebaseClient');
      await signInToGoogleAccount();
      setAccountMessage('Signed in with Google. Progress stays on this device, and guest friend rooms stay with the guest profile.');
    } catch (error) {
      setAccountMessage(accountErrorMessage(error));
    } finally {
      setConnecting(false);
    }
  }

  return <section className="settings-page fade">
    <button className="back" onClick={onBack}><ArrowLeft size={16} /> Home</button>
    <div className="settings-hero"><span className="eyebrow">MAKE IT YOURS</span><h1>Settings</h1><p>Your preferences are saved on this device.</p></div>
    <article className="account-card">
      <div className="account-card-heading">
        <span className="account-avatar"><UserRound size={19} /></span>
        <div>
          <span className="account-eyebrow">YOUR ACCOUNT</span>
          <h2>{googleConnected ? 'You’re signed in' : authUser?.isAnonymous ? 'Playing as a guest' : 'Create your account'}</h2>
          <p>{googleConnected ? authUser?.email ?? 'Google account connected' : authUser?.isAnonymous ? 'Link Google to keep this identity for friend challenges.' : 'Use Google for a consistent identity in friend challenges.'}</p>
        </div>
        {googleConnected && <span className="account-status"><Check size={13} /> Connected</span>}
      </div>
      {!googleConnected && <>
        <div className="account-divider"><span>Continue with Google</span></div>
        <div className="google-auth-actions">
          <button className="google-account-button primary-auth-action" type="button" onClick={connectGoogle} disabled={!authReady || connecting}>
            <span className="google-mark" aria-hidden="true">G</span>{connecting ? 'Connecting…' : 'Sign up'}
          </button>
          <button className="google-account-button" type="button" onClick={signInToExistingGoogleAccount} disabled={!authReady || connecting}>
            <span className="google-mark" aria-hidden="true">G</span>{connecting ? 'Connecting…' : 'Sign in'}
          </button>
        </div>
      </>}
      {accountMessage && <p className="account-message" role="status">{accountMessage}</p>}
      {authUser?.isAnonymous && !googleConnected && <p className="account-data-note">Sign in to an existing account switches this browser to that account. Your guest friend rooms stay with your guest profile.</p>}
    </article>
    <article className="settings-card">
      <div className="setting-row"><div><h2>Theme</h2><p>Choose how SEQUENCE looks.</p></div><div className="setting-options" role="group" aria-label="Theme"><Choice label="Light" value="light" selected={settings.theme} onSelect={setTheme} icon={<Sun size={15} />} /><Choice label="Dark" value="dark" selected={settings.theme} onSelect={setTheme} icon={<Moon size={15} />} /></div></div>
      <div className="setting-row"><div><h2>Text size</h2><p>Make labels and puzzle text easier to read.</p></div><div className="setting-options" role="group" aria-label="Text size"><Choice label="Standard" value="standard" selected={settings.textSize} onSelect={setTextSize} icon={<Type size={15} />} /><Choice label="Large" value="large" selected={settings.textSize} onSelect={setTextSize} /></div></div>
      <div className="setting-row"><div><h2>Contrast</h2><p>Strengthen text, borders, and focus outlines.</p></div><div className="setting-options" role="group" aria-label="Contrast"><Choice label="Standard" value="standard" selected={settings.contrast} onSelect={setContrast} /><Choice label="High" value="high" selected={settings.contrast} onSelect={setContrast} icon={<Contrast size={15} />} /></div></div>
      <div className="setting-row"><div><h2>Motion</h2><p>System follows your device's accessibility setting.</p></div><div className="motion-options" role="group" aria-label="Motion preference"><Choice label="System" value="system" selected={settings.motion} onSelect={setMotion} icon={<Monitor size={15} />} /><Choice label="Reduce" value="reduce" selected={settings.motion} onSelect={setMotion} /><Choice label="Standard" value="full" selected={settings.motion} onSelect={setMotion} /></div></div>
      <button className="reset-settings" onClick={() => onChange(DEFAULT_SETTINGS)}>Reset to defaults</button>
    </article>
    <p className="settings-note">Progress and settings are stored only in this browser on this device. Clearing browser data may erase them; they do not sync across devices.</p>
  </section>;
}
