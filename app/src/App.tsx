import { useEffect, useState, type ReactNode } from 'react';
import FerroCalc from './pages/FerroCalc';
import ScrapPage from './pages/ScrapPage';
import FerroPage from './pages/FerroPage';
import RecoveryPage from './pages/RecoveryPage';
import { currentUser, setCurrentUser } from './db/repo';
import { Modal } from './components/ui';

type PageId = 'heat' | 'scrap' | 'ferro' | 'recovery' | 'journal';

const ICON: Record<PageId, ReactNode> = {
  heat: <svg viewBox="0 0 24 24"><path d="M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-3-1-5 1-8.5z" /></svg>,
  scrap: <svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4-9 4-9-4zm0 5l9 4 9-4M3 17l9 4 9-4" /></svg>,
  ferro: <svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3" /></svg>,
  recovery: <svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  journal: <svg viewBox="0 0 24 24"><path d="M6 3h11a2 2 0 0 1 2 2v16l-4-2-4 2-4-2-3 2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6" /></svg>,
};

const PAGES: { id: PageId; title: string; short: string }[] = [
  { id: 'heat', title: 'Расчёт ферросплавов', short: 'Плавка' },
  { id: 'scrap', title: 'Скрап', short: 'Скрап' },
  { id: 'ferro', title: 'Ферросплавы', short: 'Ферро' },
  { id: 'recovery', title: 'Усвоение', short: 'Усвоение' },
  { id: 'journal', title: 'Журнал плавок', short: 'Журнал' },
];

const fromHash = (): PageId => {
  const h = location.hash.slice(1) as PageId;
  return PAGES.some((p) => p.id === h) ? h : 'heat';
};

export default function App() {
  const [page, setPage] = useState<PageId>(fromHash);
  const [user, setUser] = useState(currentUser());
  const [askUser, setAskUser] = useState(!currentUser());
  const [nick, setNick] = useState(user);
  useEffect(() => {
    const h = () => setPage(fromHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const go = (id: PageId) => {
    location.hash = id;
    setPage(id);
  };
  const cur = PAGES.find((p) => p.id === page)!;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">SO</span>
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
          <a href="../index.html">Старая версия</a>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <h1>{cur.title}</h1>
          <button className="user-btn" onClick={() => setAskUser(true)} title="Пользователь">
            <span className="avatar">{(user || '?').slice(0, 1).toUpperCase()}</span>
            <span className="user-name">{user || 'Войти'}</span>
          </button>
        </header>
        <div className="content">
          {page === 'heat' && <FerroCalc />}
          {page === 'scrap' && <ScrapPage />}
          {page === 'ferro' && <FerroPage />}
          {page === 'recovery' && <RecoveryPage />}
          {page === 'journal' && (
            <div className="empty">
              <p>Журнал плавок появится на следующем этапе: паспорт плавки, завалка из таблицы скрапа, полупродукт, ферросплавы, ковшевая проба и итоги с угаром.</p>
            </div>
          )}
        </div>
      </main>

      <nav className="bottom-nav">
        {PAGES.map((p) => (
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
