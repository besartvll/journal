"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";

export type SessionUser = {
  id: string;
  email: string;
  fullName: string;
  active: boolean;
  emailVerified: boolean;
  roles: string[];
  primaryRole: string | null;
  journalIds: string[];
  permissions: string[];
  redirectTo: string;
};

type AuthResponse = {
  accessToken: string;
  expiresIn: string;
  redirectTo: string;
  user: SessionUser;
};

type AuthContextValue = {
  user: SessionUser | null;
  accessToken: string | null;
  activeRole: string | null;
  loading: boolean;
  error: string | null;
  hasPermission: (permission: string | readonly string[]) => boolean;
  login: (input: { email: string; password: string }) => Promise<AuthResponse>;
  register: (input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    institution?: string;
    country?: string;
  }) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  setActiveRole: (role: string) => void;
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const apiBase =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ??
  "http://localhost:4000/api";

async function parseJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof payload === "object" && payload && "message" in payload
        ? String(payload.message)
        : "Request failed";
    throw new Error(message);
  }
  return payload as T;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [activeRole, setActiveRoleState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const establishSession = useCallback((session: AuthResponse) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
    setActiveRoleState(
      session.user.primaryRole ?? session.user.roles[0] ?? null,
    );
    setError(null);
    return session;
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${apiBase}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    })
      .then((response) => parseJson<AuthResponse>(response))
      .then((session) => {
        if (!cancelled) establishSession(session);
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
          setAccessToken(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [establishSession]);

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      const session = await fetch(`${apiBase}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }).then((response) => parseJson<AuthResponse>(response));
      return establishSession(session);
    },
    [establishSession],
  );

  const register = useCallback(
    async (input: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      institution?: string;
      country?: string;
    }) => {
      const session = await fetch(`${apiBase}/auth/register`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }).then((response) => parseJson<AuthResponse>(response));
      return establishSession(session);
    },
    [establishSession],
  );

  const logout = useCallback(async () => {
    await fetch(`${apiBase}/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: "{}",
    }).catch(() => undefined);
    setUser(null);
    setAccessToken(null);
    setActiveRoleState(null);
  }, [accessToken]);

  const authFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      return fetch(`${apiBase}${path}`, {
        ...init,
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          ...init.headers,
        },
      });
    },
    [accessToken],
  );

  const hasPermission = useCallback(
    (permission: string | readonly string[]) => {
      if (!user) return false;
      const required = Array.isArray(permission) ? permission : [permission];
      return required.some((entry) => user.permissions.includes(entry));
    },
    [user],
  );

  const setActiveRole = useCallback(
    (role: string) => {
      if (user?.roles.includes(role)) setActiveRoleState(role);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      activeRole,
      loading,
      error,
      hasPermission,
      login,
      register,
      logout,
      setActiveRole,
      authFetch,
    }),
    [
      user,
      accessToken,
      activeRole,
      loading,
      error,
      hasPermission,
      login,
      register,
      logout,
      setActiveRole,
      authFetch,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

export function useProtectedRoute(required?: string | readonly string[]) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const denied = Boolean(
    auth.user && required && !auth.hasPermission(required),
  );

  useEffect(() => {
    if (!auth.loading && !auth.user) {
      router.replace(`/login?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [auth.loading, auth.user, pathname, router]);

  return { ...auth, denied };
}
