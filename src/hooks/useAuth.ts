import { useEffect, useState } from "react";
import { authService, type AuthState } from "@/services/authService";

export function useAuth() {
  const [authState, setAuthState] = useState<AuthState>({
    user: null,
    session: null,
    loading: true,
  });

  useEffect(() => {
    const unsubscribe = authService.subscribe(setAuthState);
    authService.refreshSession();
    return () => {
      unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    return authService.signIn(email, password);
  };

  const signUp = async (email: string, password: string, displayName?: string) => {
    return authService.signUp(email, password, displayName);
  };

  const signOut = async () => {
    return authService.signOut();
  };

  const signInWithGoogle = async () => {
    return authService.signInWithGoogle();
  };

  const refresh = async () => {
    return authService.refreshSession();
  };

  return {
    user: authState.user,
    session: authState.session,
    loading: authState.loading,
    isAuthenticated: !!authState.user,
    signIn,
    signUp,
    signOut,
    signInWithGoogle,
    refresh,
  };
}
