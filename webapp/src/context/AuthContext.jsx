import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  
  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!active) return;
      receivedAuthEvent = true;
      setSession(newSession);
    });

    supabase.auth.getSession().then(({ data }) => {
      if (active && !receivedAuthEvent) setSession(data.session ?? null);
    }, () => {
      if (active && !receivedAuthEvent) setSession(null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session === undefined) return;
    if (!session?.user) {
      setProfile(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => {
        if (cancelled) return;
        setProfile(data);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [session]);



  const signInWithGoogle = () =>
    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/conta`,
      },
    });

  const signInWithEmailOtp = (email) =>
    supabase.auth.signInWithOtp({ email });

  const verifyEmailOtp = (email, token) =>
    supabase.auth.verifyOtp({ email, token, type: 'email' });

  const signOut = () => supabase.auth.signOut();

  return (
    <AuthContext.Provider
      value={{ session: session ?? null, profile, loading: session === undefined || loading,
        signInWithGoogle, signInWithEmailOtp, verifyEmailOtp, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de AuthProvider');
  return ctx;
}
