import { createContext, useContext, useState, type ReactNode } from 'react';
import { googleLogout, useGoogleLogin } from '@react-oauth/google';

const STORAGE_KEY = 'finance-session';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

interface Session {
  accessToken: string;
  expiresAt: number;
}

interface AuthValue {
  token: string | null;
  signIn: () => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function readSession(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
    return s && s.expiresAt > Date.now() ? s : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(readSession);

  const signIn = useGoogleLogin({
    scope: SCOPE,
    // Always show the consent screen so the Sheets permission is requested, not reused silently.
    prompt: 'consent',
    onSuccess: (res) => {
      // Refresh a minute early so requests never go out with an expired token.
      const next: Session = {
        accessToken: res.access_token,
        expiresAt: Date.now() + (res.expires_in - 60) * 1000,
      };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setSession(next);
    },
    onError: (err) => console.error('Google sign-in failed', err),
  });

  const signOut = () => {
    googleLogout();
    sessionStorage.removeItem(STORAGE_KEY);
    setSession(null);
  };

  return (
    <AuthContext.Provider value={{ token: session?.accessToken ?? null, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
