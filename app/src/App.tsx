import { useEffect, useState, type ReactNode } from 'react';
import FerroCalc from './pages/FerroCalc';
import ScrapPage from './pages/ScrapPage';
import FerroPage from './pages/FerroPage';
import RecoveryPage from './pages/RecoveryPage';
import HeatsPage from './pages/HeatsPage';
import HeatPage from './pages/HeatPage';
import AboutPage from './pages/AboutPage';
import WarehousePage from './pages/WarehousePage';
import { APP_VERSION, START_YEAR } from './data/versions';
import { currentUser, setCurrentUser } from './db/repo';
import { Modal } from './components/ui';
import { UpdateBanner } from './components/UpdateBanner';
import { UpdateCheck } from './components/UpdateCheck';

type PageId = 'heats' | 'calc' | 'scrap' | 'ferro' | 'recovery' | 'stock' | 'about';

const ICON: Record<PageId, ReactNode> = {
  heats: <svg viewBox="0 0 24 24"><path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z" /></svg>,
  calc: <svg viewBox="0 0 24 24"><path d="M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM8 6h8M8 11h2M14 11h2M8 15h2M14 15h2M8 19h2M14 19h2" /></svg>,
  scrap: <svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4-9 4-9-4zm0 5l9 4 9-4M3 17l9 4 9-4" /></svg>,
  ferro: <svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" /></svg>,
  about: <svg viewBox="0 0 24 24"><path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01" /></svg>,
  stock: <svg viewBox="0 0 24 24"><path d="M3 9l9-6 9 6v12H3V9zM7 21v-7h10v7M7 17h10" /></svg>,
  recovery: <svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
};

const PAGES: { id: PageId; title: string; short: string }[] = [
  { id: 'heats', title: 'Плавки', short: 'Плавки' },
  { id: 'calc', title: 'Калькулятор ферросплавов', short: 'Расчёт' },
  { id: 'scrap', title: 'Скрап', short: 'Скрап' },
  { id: 'ferro', title: 'Ферросплавы', short: 'Ферро' },
  { id: 'recovery', title: 'Усвоение', short: 'Усвоение' },
  { id: 'stock', title: 'Склад', short: 'Склад' },
  { id: 'about', title: 'О программе', short: 'Инфо' },
];

const fromHash = (): { page: PageId; heat?: string } => {
  const [h, id] = location.hash.slice(1).split('/');
  if (h === 'heat' && id) return { page: 'heats', heat: id };
  return { page: PAGES.some((p) => p.id === h) ? (h as PageId) : 'heats' };
};

export default function App() {
  const [route, setRoute] = useState(fromHash);
  const page = route.page;
  const [user, setUser] = useState(currentUser());
  const [askUser, setAskUser] = useState(!currentUser());
  const [nick, setNick] = useState(user);
  useEffect(() => {
    const h = () => setRoute(fromHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const go = (id: PageId) => {
    location.hash = id;
    setRoute({ page: id });
  };
  const openHeat = (id: string) => {
    location.hash = `heat/${id}`;
    setRoute({ page: 'heats', heat: id });
  };
  const cur = PAGES.find((p) => p.id === page)!;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-logo" src="logo.png" alt="" width="36" height="36" />
          <span>ScrapOperator</span>
        </div>
        <nav>
          {PAGES.map((p) => (
            <button key={p.id} className={`nav-item ${p.id === page ? 'active' : ''}`} onClick={() => go(p.id)}>
              {ICON[p.id]}
              <span>{p.title}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button className="version-tag" onClick={() => go('about')} title="История версий">v{APP_VERSION}</button>
          <UpdateCheck compact />
          <a href="../index.html">Старая версия</a>
          <span className="copyright">© {START_YEAR} meweryk</span>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <h1>{cur.title}</h1>
          <button className="info-btn" onClick={() => go('about')} aria-label="О программе">{ICON.about}<small>v{APP_VERSION}</small></button>
          <button className="user-btn" onClick={() => setAskUser(true)} title="Пользователь">
            <span className="avatar">{(user || '?').slice(0, 1).toUpperCase()}</span>
            <span className="user-name">{user || 'Войти'}</span>
          </button>
        </header>
        <UpdateBanner />
        <div className="content">
          {page === 'heats' && !route.heat && <HeatsPage open={openHeat} />}
          {page === 'heats' && route.heat && <HeatPage key={route.heat} id={route.heat} onBack={() => go('heats')} />}
          {page === 'calc' && <FerroCalc />}
          {page === 'about' && <AboutPage />}
          {page === 'scrap' && <ScrapPage />}
          {page === 'ferro' && <FerroPage />}
          {page === 'recovery' && <RecoveryPage />}
          {page === 'stock' && <WarehousePage />}
        </div>
      </main>

      <nav className="bottom-nav">
        {PAGES.filter((p) => p.id !== 'about').map((p) => (
          <button key={p.id} className={p.id === page ? 'active' : ''} onClick={() => go(p.id)}>
            {ICON[p.id]}
            <span>{p.short}</span>
          </button>
        ))}
      </nav>

      <Modal open={askUser} onClose={() => user && setAskUser(false)} title="Кто работает?">
        <div className="form">
          <p className="hint">Ник сохраняется на этом устройстве и записывается автором каждого изменения.</p>
          <label className="field"><span className="field-label">Ник или ФИО</span>
            <span className="field-box"><input autoFocus value={nick} onChange={(e) => setNick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && nick.trim() && (setCurrentUser(nick), setUser(nick.trim()), setAskUser(false))} /></span></label>
          <div className="modal-actions">
            <button className="btn" disabled={!nick.trim()} onClick={() => { setCurrentUser(nick); setUser(nick.trim()); setAskUser(false); }}>Продолжить</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
