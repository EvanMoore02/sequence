import { useState } from 'react';
import { BarChart3, HelpCircle, Menu, Settings2 } from 'lucide-react';

type Screen = 'home' | 'game' | 'results' | 'practice' | 'endless' | 'friendLobby' | 'statistics' | 'settings' | 'dailyPreview' | 'sample';

type Props = {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  onHelp: () => void;
};

export default function TopbarNavigation({ screen, onNavigate, onHelp }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);

  function navigate(destination: Screen) {
    onNavigate(destination);
    setMenuOpen(false);
  }

  function showHelp() {
    onHelp();
    setMenuOpen(false);
  }

  return <nav className="app-nav">
    {screen === 'home' && <div className="auth-topbar-actions">
      <button className="signin-topbar" onClick={() => navigate('settings')}>Sign in</button>
      <button className="signup-topbar" onClick={() => navigate('settings')}>Sign up</button>
    </div>}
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
      <button onClick={() => navigate('settings')}><Settings2 size={17} />Settings</button>
      <button onClick={showHelp}><HelpCircle size={17} />How to play</button>
    </div>}
  </nav>;
}
