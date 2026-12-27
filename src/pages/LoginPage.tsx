import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { config } from '../config';

export default function LoginPage() {
  const { signIn, notice } = useAuth();
  const { theme } = useTheme();
  const configured = Boolean(config.googleClientId && config.spreadsheetId);

  return (
    <div className="login">
      <div className="card">
          <img src={`${import.meta.env.BASE_URL}${theme === 'dark' ? 'dark_logo.png' : 'light_logo.png'}`} alt="Personal Tracker logo" />
        <h1>Personal Tracker</h1>
        <p className="muted">Your data stays in your own Google Sheet.</p>
        {notice && <p className="error" role="alert">{notice}</p>}
        {configured ? (
          <button onClick={() => signIn()}>Sign in with Google</button>
        ) : (
          <p className="error">
            Missing VITE_GOOGLE_CLIENT_ID or VITE_SPREADSHEET_ID. Copy .env.example to .env.local.
          </p>
        )}
      </div>
    </div>
  );
}
