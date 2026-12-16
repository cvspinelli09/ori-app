
import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let authEventReceived = false;

    const { data: listener } =
      supabase.auth.onAuthStateChange((_event, newSession) => {
        if (cancelled) return;

        authEventReceived = true;

        if (!newSession?.user?.id) {
          setProfile(null);
          setSession(null);
          setLoading(false);
          return;
        }

        setLoading(true);
        setSession({ ...newSession });
      });

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (cancelled || authEventReceived) return;

        setSession(error ? null : data?.session ?? null);

        if (error || !data?.session) {
          setProfile(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (cancelled || authEventReceived) return;

        setSession(null);
        setProfile(null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (session === undefined) return;

    let cancelled = false;

    if (!session?.user?.id) {
      setProfile(null);
      setLoading(false);
      return;
    }

    const userId = session.user.id;

    setLoading(true);

    async function loadProfile() {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .single();

        if (cancelled) return;

        if (error || data?.id !== userId) {
          setProfile(null);
          return;
        }

        setProfile(data);
      } catch {
        if (!cancelled) {
          setProfile(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadProfile();

    return () => {
      cancelled = true;
    };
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

  const currentProfile =
    session?.user?.id && profile?.id === session.user.id
      ? profile
      : null;

  return (
    <AuthContext.Provider
      value={{
        session: session ?? null,
        profile: currentProfile,
        loading: session === undefined || loading,
        signInWithGoogle,
        signInWithEmailOtp,
        verifyEmailOtp,
        signOut,
      }}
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
