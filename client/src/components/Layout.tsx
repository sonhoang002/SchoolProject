import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { initials } from '../format';
import { Icon, type IconName } from './Icon';

function Link({ to, icon, label, end }: { to: string; icon: IconName; label: string; end?: boolean }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
      <Icon name={icon} />
      {label}
    </NavLink>
  );
}

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#111" />
      <path d="M8 9.5c3-1.2 5.6-1 8 .8v13.2c-2.4-1.8-5-2-8-.8zM24 9.5c-3-1.2-5.6-1-8 .8v13.2c2.4-1.8 5-2 8-.8z" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const navRef = useRef<HTMLDivElement>(null);
  const [moreRight, setMoreRight] = useState(false);
  // Fade the row's right edge only while links remain past it, so the active pill is never washed out.
  useEffect(() => {
    const el = navRef.current;
    if (!el) return;
    const update = () => setMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    update();
    void document.fonts.ready.then(update); // link widths change once Inter loads
    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [user]);
  // On narrow screens the nav is one sideways-scrolling row: keep the current page in view.
  useEffect(() => {
    const reveal = () => navRef.current?.querySelector('.nav-link.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    reveal();
    void document.fonts.ready.then(reveal); // again after Inter loads and the links widen
  }, [pathname, user]);
  if (!user) return null;
  const staff = user.role === 'librarian';

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <BrandMark />
          <div>
            <div className="brand-name">Campus Library</div>
            <div className="brand-sub">{staff ? 'Staff console' : 'Patron portal'}</div>
          </div>
        </div>
        <div className={`nav ${moreRight ? 'more' : ''}`} ref={navRef}>
          {staff ? (
            <>
              <div className="nav-label">Overview</div>
              <Link to="/" icon="dashboard" label="Dashboard" end />
              <Link to="/catalog" icon="book" label="Catalog" />
              <div className="nav-label">Circulation</div>
              <Link to="/desk" icon="barcode" label="Service desk" />
              <Link to="/loans" icon="loans" label="Loans" />
              <Link to="/fines" icon="money" label="Fines & payments" />
              <div className="nav-label">People & records</div>
              <Link to="/patrons" icon="users" label="Patrons" />
              <Link to="/audit" icon="shield" label="Audit trail" />
            </>
          ) : (
            <>
              <div className="nav-label">My library</div>
              <Link to="/" icon="account" label="My account" end />
              <Link to="/catalog" icon="book" label="Search catalog" />
            </>
          )}
        </div>
        <div className="sidebar-foot">
          <div className="row">
            <div className="avatar" style={{ width: 32, height: 32, fontSize: 12 }}>
              {initials(user.name)}
            </div>
            <div className="who-block">
              <div className="who">{user.name}</div>
              <div className="who-role">
                {staff ? (user.isAdmin ? 'Administrator' : 'Librarian') : `Card ${user.card}`}
              </div>
            </div>
          </div>
          <button
            className="link-btn"
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
          >
            Sign out
          </button>
        </div>
      </nav>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
