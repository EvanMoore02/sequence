import { useEffect, useState } from 'react';
import { BarChart3, HelpCircle, Menu, Settings2, UserRound } from 'lucide-react';
import type { User } from 'firebase/auth';

type Screen = 'home' | 'game' | 'results' | 'practice' | 'endless' | 'friendLobby' | 'statistics' | 'settings' | 'account' | 'dailyPreview' | 'sample';

type Props = {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  onAccount: (mode: 'signup' | 'signin') => void;
  onHelp: () => void;
};

export default function TopbarNavigation({ screen, onNavigate, onAccount, onHelp }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [username, setUsername] = useState('');
  const googleConnected = Boolean(authUser && !authUser.isAnonymous);
  const greetingName = username || authUser?.displayName?.trim() || authUser?.email?.split('@')[0] || 'there';

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    let stopProfile: (() => void) | undefined;
    import('./firebaseClient').then(({ watchAuthentication, watchPlayerProfile }) => {
      if (!active) return;
      unsubscribe = watchAuthentication((user) => {
        setAuthUser(user);
        stopProfile?.();
        if (!user || user.isAnonymous) { setUsername(''); return; }
        stopProfile = watchPlayerProfile(user.uid, profile => setUsername(profile?.username ?? ''));
      });
    }).catch(() => {});
    return () => {
      active = false;
      unsubscribe?.();
      stopProfile?.();
    };
  }, []);

  function navigate(destination: Screen) {
    onNavigate(destination);
    setMenuOpen(false);
  }

  function showHelp() {
    onHelp();
    setMenuOpen(false);
  }

  return <nav className="app-nav">
    {screen === 'home' && (googleConnected
      ? <button className="auth-greeting" title={greetingName} onClick={() => onAccount('signup')}>Hi, {greetingName}<small>Account</small></button>
      : <div className="auth-topbar-actions">
        <button className="signin-topbar" onClick={() => onAccount('signin')}>Sign in</button>
        <button className="signup-topbar" onClick={() => onAccount('signup')}>Sign up</button>
      </div>)}
    <div className="desktop-nav-actions">
      <button aria-label="Statistics" onClick={() => navigate('statistics')}><BarChart3 /></button>
      <button aria-label="Settings" onClick={() => navigate('settings')}><Settings2 /></button>
      <button aria-label="How to play" onClick={showHelp}><HelpCircle /></button>
    </div>
    <button
      type="button"
      className="mobile-menu-toggle"
      aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
      aria-expanded={menuOpen}
      aria-controls="mobile-nav-menu"
      onClick={() => setMenuOpen((open) => !open)}
    >
      <Menu size={19} />
    </button>
    {menuOpen && <div className="mobile-nav-menu" id="mobile-nav-menu" aria-label="More options">
      <button onClick={() => navigate('statistics')}><BarChart3 size={17} />Statistics</button>
      <button onClick={() => { onAccount('signup'); setMenuOpen(false); }}><UserRound size={17}/>Account</button>
      <button onClick={() => navigate('settings')}><Settings2 size={17} />Settings</button>
      <button onClick={showHelp}><HelpCircle size={17} />How to play</button>
    </div>}
  </nav>;
}
