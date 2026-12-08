import { authClient, clearAuthTokenCache } from "@/lib/auth";
import { clearClientCaches } from "@/lib/queryCache";

export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
  emailVerified?: boolean;
}

export interface AuthSession {
  id?: string;
  token?: string;
  userId?: string;
  expiresAt?: string | Date;
}

export interface AuthState {
  user: AuthUser | null;
  session: AuthSession | null;
  loading: boolean;
}

class AuthService {
  private static instance: AuthService;
  private listeners = new Set<(state: AuthState) => void>();
  private inFlightRefresh: Promise<AuthState> | null = null;
  private currentState: AuthState = {
    user: null,
    session: null,
    loading: true,
  };

  private constructor() {
    this.refreshSession();
  }

  static getInstance(): AuthService {
    if (!AuthService.instance) {
      AuthService.instance = new AuthService();
    }
    return AuthService.instance;
  }

  getSnapshot(): AuthState {
    return this.currentState;
  }

  subscribe(listener: (state: AuthState) => void): () => void {
    this.listeners.add(listener);
    listener(this.currentState);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(next: AuthState) {
    const prev = this.currentState;
    if (
      prev.loading === next.loading &&
      (prev.user?.id ?? null) === (next.user?.id ?? null) &&
      (prev.user?.name ?? null) === (next.user?.name ?? null) &&
      (prev.session?.token ?? null) === (next.session?.token ?? null)
    ) {
      return;
    }
    this.currentState = next;
    this.listeners.forEach((fn) => fn(next));
  }

  async refreshSession(): Promise<AuthState> {
    if (this.inFlightRefresh) {
      return this.inFlightRefresh;
    }

    this.inFlightRefresh = (async () => {
      try {
        const res = (await authClient.getSession({ query: {} })) as any;
        const user = res?.data?.user ?? null;
        const session = res?.data?.session ?? null;
        const state: AuthState = { user, session, loading: false };
        this.notify(state);
        return this.currentState;
      } catch {
        const state: AuthState = { user: null, session: null, loading: false };
        this.notify(state);
        return this.currentState;
      } finally {
        this.inFlightRefresh = null;
      }
    })();

    return this.inFlightRefresh;
  }

  async getSession(): Promise<AuthSession | null> {
    const state = await this.refreshSession();
    return state.session;
  }

  async getCurrentUser(): Promise<AuthUser | null> {
    const state = await this.refreshSession();
    return state.user;
  }

  async signIn(
    email: string,
    password: string
  ): Promise<{ user: AuthUser | null; error: Error | null }> {
    try {
      const res = (await authClient.signIn.email({
        email,
        password,
      })) as any;

      if (res?.error) {
        return {
          user: null,
          error: new Error(res.error.message || "Invalid email or password"),
        };
      }

      const state = await this.refreshSession();
      // Ensure the Bearer JWT cache is (re)fetched for this new session
      clearAuthTokenCache();
      return { user: state.user ?? res?.data?.user ?? null, error: null };
    } catch (err) {
      return {
        user: null,
        error: err instanceof Error ? err : new Error("Sign in failed"),
      };
    }
  }

  async signUp(
    email: string,
    password: string,
    displayName?: string
  ): Promise<{ user: AuthUser | null; error: Error | null }> {
    try {
      const fallbackName = displayName?.trim() || email.split("@")[0] || "Learner";
      const res = (await authClient.signUp.email({
        email,
        password,
        name: fallbackName,
      })) as any;

      if (res?.error) {
        return {
          user: null,
          error: new Error(res.error.message || "Could not create account"),
        };
      }

      const state = await this.refreshSession();
      // Ensure the Bearer JWT cache is (re)fetched for this new session
      clearAuthTokenCache();
      return { user: state.user ?? res?.data?.user ?? null, error: null };
    } catch (err) {
      return {
        user: null,
        error: err instanceof Error ? err : new Error("Sign up failed"),
      };
    }
  }

  async signInWithGoogle(): Promise<{ error: Error | null }> {
    try {
      const callbackURL = `${window.location.origin}/auth/callback`;
      const res = (await authClient.signIn.social({
        provider: "google",
        callbackURL,
      })) as any;

      if (res?.error) {
        return {
          error: new Error(res.error.message || "Google sign-in failed"),
        };
      }
      return { error: null };
    } catch (err) {
      return {
        error: err instanceof Error ? err : new Error("Google sign-in failed"),
      };
    }
  }

  async signOut(): Promise<{ error: Error | null }> {
    try {
      await authClient.signOut({});
      clearAuthTokenCache();
      clearClientCaches();
      this.notify({ user: null, session: null, loading: false });
      return { error: null };
    } catch (err) {
      return {
        error: err instanceof Error ? err : new Error("Sign out failed"),
      };
    }
  }
}

export const authService = AuthService.getInstance();
