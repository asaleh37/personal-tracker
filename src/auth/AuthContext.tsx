import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { googleLogout, useGoogleLogin } from '@react-oauth/google';
import { setUnauthorizedHandler } from './sessionEvents';

const STORAGE_KEY = 'finance-session';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const EXPIRED_MESSAGE = 'Your Google session has expired. Please sign in again to continue.';

interface Session {
  accessToken: string;
  expiresAt: number;
}

interface AuthValue {
  token: string | null;
  notice: string | null;
  signIn: () => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function readStoredSession(): Session | null {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}

function readSession(): Session | null {
  const s = readStoredSession();
  return s && s.expiresAt > Date.now() ? s : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(readSession);
  // A stored session that has already expired means the user was signed in before and must sign in again.
  const [notice, setNotice] = useState<string | null>(() =>
    readStoredSession() && !readSession() ? EXPIRED_MESSAGE : null,
  );

  const expire = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY);
    setSession(null);
    setNotice(EXPIRED_MESSAGE);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(expire);
    return () => setUnauthorizedHandler(null);
  }, [expire]);

  useEffect(() => {
    if (!session) return;
    // Log out before the token lapses so requests never fail mid-use.
    const id = setTimeout(expire, Math.max(session.expiresAt - Date.now(), 0));
    return () => clearTimeout(id);
  }, [session, expire]);

  const signIn = useGoogleLogin({
    scope: SCOPE,
    // Empty prompt lets Google skip the consent screen when access was already granted,
    // and still shows it when the Sheets permission has not been accepted yet.
    prompt: '',
    onSuccess: (res) => {
      // Refresh a minute early so requests never go out with an expired token.
      const next: Session = {
        accessToken: res.access_token,
        expiresAt: Date.now() + (res.expires_in - 60) * 1000,
      };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setNotice(null);
      setSession(next);
    },
    onError: (err) => console.error('Google sign-in failed', err),
  });

  const signOut = () => {
    googleLogout();
    sessionStorage.removeItem(STORAGE_KEY);
    setNotice(null);
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ token: session?.accessToken ?? null, notice, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
