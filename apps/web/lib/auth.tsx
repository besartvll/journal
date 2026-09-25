"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiJson, API_BASE_URL } from "./api-client";

export type SessionUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  active: boolean;
  emailVerified: boolean;
  roles: Array<{
    key: string;
    name: string;
    active: boolean;
    primary: boolean;
    journalId: string | null;
  }>;
  primaryRoleKey: string | null;
  activeRoleKey: string | null;
  activeJournalId?: string | null;
  lastActiveJournalId?: string | null;
  journals?: Array<{
    id: string;
    name: string;
    shortName: string;
  }>;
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

export type RegistrationResponse = {
  ok: boolean;
  email: string;
  verificationRequired: boolean;
};
type AuthContextValue = {
  user: SessionUser | null;
  accessToken: string | null;
  activeRole: string | null;
  loading: boolean;
  error: string | null;
  hasPermission: (permission: string | readonly string[]) => boolean;
  login: (input: {
    email: string;
    password: string;
    rememberMe?: boolean;
  }) => Promise<AuthResponse>;
  register: (input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    institution?: string;
    country?: string;
    acceptTerms: boolean;
    acceptPrivacy: boolean;
  }) => Promise<RegistrationResponse>;
  logout: () => Promise<void>;
  setActiveWorkspace: (
    journalId: string | null,
    roleKey: string,
  ) => Promise<SessionUser>;
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const apiBase = API_BASE_URL;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const activeRole = user?.activeRoleKey ?? null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const accessTokenRef = useRef<string | null>(null);
  const sessionGeneration = useRef(0);
  const refreshInFlight = useRef<Promise<AuthResponse | null> | null>(null);

  const establishSession = useCallback((session: AuthResponse) => {
    sessionGeneration.current += 1;
    accessTokenRef.current = session.accessToken;
    setAccessToken(session.accessToken);
    setUser(session.user);
    setError(null);
    return session;
  }, []);

  const clearSession = useCallback(() => {
    sessionGeneration.current += 1;
    accessTokenRef.current = null;
    setUser(null);
    setAccessToken(null);
  }, []);

  const refreshSession = useCallback(() => {
    if (refreshInFlight.current) return refreshInFlight.current;
    const generation = sessionGeneration.current;
    const request = apiJson<AuthResponse>("/auth/refresh", {
      method: "POST",
      body: "{}",
    })
      .then((session) => {
        if (generation !== sessionGeneration.current) return null;
        return establishSession(session);
      })
      .catch(() => {
        if (generation === sessionGeneration.current) clearSession();
        return null;
      })
      .finally(() => {
        if (refreshInFlight.current === request) {
          refreshInFlight.current = null;
        }
      });
    refreshInFlight.current = request;
    return request;
  }, [clearSession, establishSession]);

  useEffect(() => {
    let cancelled = false;
    refreshSession().finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [refreshSession]);

  const login = useCallback(
    async (input: {
      email: string;
      password: string;
      rememberMe?: boolean;
    }) => {
      const session = await apiJson<AuthResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify(input),
      });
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
      acceptTerms: boolean;
      acceptPrivacy: boolean;
    }) => {
      return apiJson<RegistrationResponse>("/auth/register", {
        method: "POST",
        body: JSON.stringify(input),
      });
    },
    [],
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
    clearSession();
  }, [accessToken, clearSession]);

  const authFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const send = (token: string | null) =>
        fetch(`${apiBase}${path}`, {
          ...init,
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...init.headers,
          },
        });
      const currentToken = accessTokenRef.current;
      let response = await send(currentToken);
      if (response.status === 401) {
        const refreshed = await refreshSession();
        if (refreshed) response = await send(refreshed.accessToken);
        if (response.status === 401) clearSession();
      } else if (response.status === 403 && currentToken) {
        const current = await fetch(`${apiBase}/auth/me`, {
          credentials: "include",
          headers: { Authorization: `Bearer ${currentToken}` },
        }).catch(() => null);
        if (current?.ok) {
          const nextUser = (await current.json()) as SessionUser;
          setUser(nextUser);
        } else if (current?.status === 401) {
          clearSession();
        }
      }
      return response;
    },
    [clearSession, refreshSession],
  );

  const hasPermission = useCallback(
    (permission: string | readonly string[]) => {
      if (!user) return false;
      const required = Array.isArray(permission) ? permission : [permission];
      return required.some((entry) => user.permissions.includes(entry));
    },
    [user],
  );

  const setActiveWorkspace = useCallback(
    async (journalId: string | null, roleKey: string) => {
      if (
        !user?.roles.some(
          (role) =>
            role.active &&
            role.key === roleKey &&
            (role.journalId === journalId ||
              (role.key === "REGISTERED_USER" &&
                role.journalId === null)),
        )
      ) {
        throw new Error("Workspace role is not assigned");
      }

      const response = await fetch(`${apiBase}/auth/workspace`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ journalId, roleKey }),
      });

      if (!response.ok) throw new Error(await response.text());

      const nextUser = (await response.json()) as SessionUser;
      setUser(nextUser);
      return nextUser;
    },
    [accessToken, user],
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
      setActiveWorkspace,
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
      setActiveWorkspace,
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

  useEffect(() => {
    if (!auth.loading && denied) {
      const debug = new URLSearchParams({
        required: typeof required === "string" ? required : required?.join(",") ?? "",
        role: auth.user?.activeRoleKey ?? "",
        permissions: auth.user?.permissions.join(",") ?? "",
      });
      router.replace(`/access-denied?${debug.toString()}`);
    }
  }, [auth.loading, auth.user, denied, required, router]);

  return { ...auth, denied };
}
