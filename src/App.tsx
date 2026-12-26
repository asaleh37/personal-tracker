import { NavLink, Route, Routes } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from './auth/AuthContext';
import { useTheme } from './theme/ThemeContext';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import TransactionsPage from './pages/TransactionsPage';
import AccountsPage from './pages/AccountsPage';
import CategoriesPage from './pages/CategoriesPage';
import RecurringPage from './pages/RecurringPage';
import PendingRecurringPage from './pages/PendingRecurringPage';
import TodosPage from './pages/TodosPage';
import RatesPage from './pages/RatesPage';
import GoldPricesPage from './pages/GoldPricesPage';
import GoldHoldingsPage from './pages/GoldHoldingsPage';
import FamilyMembersPage from './pages/FamilyMembersPage';
import DataPage from './pages/DataPage';
import SettingsPage from './pages/SettingsPage';
import { useActiveMonth } from './month/ActiveMonthContext';

export default function App() {
  const { token, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const { month, setMonth, error: monthError } = useActiveMonth();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  if (!token) return <LoginPage />;

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="app">
      <header className="topbar">
        <button
          className="ghost menu-button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={menuOpen}
        >
          ☰
        </button>
        <NavLink to="/" className="brand" aria-label="Dashboard">
          <img src={`${import.meta.env.BASE_URL}${theme === 'dark' ? 'dark_logo.png' : 'light_logo.png'}`} alt="Personal Tracker logo" />
        </NavLink>
        <div className="topbar-actions">
          <label className="active-month" title="New transactions are logged under this month">
            <span className="active-month-label">Active month</span>
            <input type="month" aria-label="Active month" value={month} onChange={(e) => setMonth(e.target.value)} />
          </label>
          <button className="ghost" onClick={signOut}>Sign out</button>
        </div>
      </header>
      {menuOpen && <div className="drawer-backdrop" onClick={closeMenu} />}
      <nav className={`drawer${menuOpen ? ' open' : ''}`} aria-label="Main navigation" aria-hidden={!menuOpen}>
        <NavLink to="/" end onClick={closeMenu}>Dashboard</NavLink>
        <NavLink to="/transactions" onClick={closeMenu}>Transactions</NavLink>
        <NavLink to="/accounts" onClick={closeMenu}>Accounts</NavLink>
        <NavLink to="/categories" onClick={closeMenu}>Categories</NavLink>
        <NavLink to="/recurring" onClick={closeMenu}>Recurring</NavLink>
        <NavLink to="/recurring-pending" onClick={closeMenu}>Pending payments</NavLink>
        <NavLink to="/rates" onClick={closeMenu}>Rates</NavLink>
        <NavLink to="/todos" onClick={closeMenu}>To-do</NavLink>
        <NavLink to="/gold-prices" onClick={closeMenu}>Gold prices</NavLink>
        <NavLink to="/gold-holdings" onClick={closeMenu}>Gold holdings</NavLink>
        <NavLink to="/family" onClick={closeMenu}>Family</NavLink>
        <NavLink to="/data" onClick={closeMenu}>Import / Export</NavLink>
        <NavLink to="/settings" onClick={closeMenu}>Settings</NavLink>
        <button className="ghost drawer-theme" onClick={toggle} aria-label="Toggle theme">
          {theme === 'dark' ? 'Light' : 'Dark'} mode
        </button>
      </nav>
      {monthError && <p className="error" style={{ margin: '0.5rem 1rem' }}>Active month: {monthError}</p>}
      <main>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/accounts" element={<AccountsPage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/recurring" element={<RecurringPage />} />
          <Route path="/recurring-pending" element={<PendingRecurringPage />} />
          <Route path="/rates" element={<RatesPage />} />
          <Route path="/todos" element={<TodosPage />} />
          <Route path="/gold-prices" element={<GoldPricesPage />} />
          <Route path="/gold-holdings" element={<GoldHoldingsPage />} />
          <Route path="/family" element={<FamilyMembersPage />} />
          <Route path="/data" element={<DataPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}
