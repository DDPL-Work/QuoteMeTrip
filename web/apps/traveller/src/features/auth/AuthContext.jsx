// Authentication state for the app (Phase 3).
//
// Holds ONLY the in-memory session: `user` (+ the access token kept
// inside the shared api-client). Lifecycle:
//
//   mount -> refresh via HttpOnly cookie -> /me -> authenticated
//         -> failure -> unauthenticated (no redirect flicker: routes
//            wait for `isLoading` before deciding)
//
// Backend authorization remains mandatory — the role checks in the
// router are UX only.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient, authApi, setUnauthorizedListener } from '../../lib/api.js';
import { AuthContext } from './auth-context.js';

const AUTH_SYNC_KEY = 'qmt_traveller_auth_sync';
const FOCUS_REVALIDATE_THROTTLE_MS = 30 * 1000;

export function AuthProvider({ role, loginPath = '/login', children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const lastCheckRef = useRef(0);
  const navigate = useNavigate();

  const clearSession = useCallback(() => {
    apiClient.clearAccessToken();
    setUser(null);
  }, []);

  const broadcastAuthEvent = useCallback((type) => {
    try {
      window.localStorage.setItem(AUTH_SYNC_KEY, JSON.stringify({ type, ts: Date.now() }));
    } catch {
      // Ignore storage errors (private browsing, etc.)
    }
  }, []);

  // Initial session recovery: refresh -> me. No persisted tokens.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const refreshed = await authApi.refresh();
        apiClient.setAccessToken(refreshed.accessToken);
        const identity = await authApi.me();
        if (!cancelled) {
          setUser(identity.user);
          lastCheckRef.current = Date.now();
        }
      } catch {
        if (!cancelled) clearSession();
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  // Keep header/auth state in sync when session ends externally (timeout,
  // password reset in another tab, or logout in another tab).
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;

    const revalidate = async () => {
      const now = Date.now();
      if (now - lastCheckRef.current < FOCUS_REVALIDATE_THROTTLE_MS) return;
      lastCheckRef.current = now;
      try {
        const identity = await authApi.me();
        if (!cancelled && identity?.user) {
          setUser(identity.user);
        }
      } catch {
        if (!cancelled) clearSession();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        revalidate();
      }
    };

    window.addEventListener('focus', revalidate);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', revalidate);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [user, clearSession]);

  // Cross-tab logout sync via localStorage storage event.
  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key !== AUTH_SYNC_KEY || !event.newValue) return;
      try {
        const payload = JSON.parse(event.newValue);
        if (payload?.type === 'logout') {
          clearSession();
        }
      } catch {
        // Ignore malformed payloads
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [clearSession]);

  // Session lost mid-app (refresh failed elsewhere): clear session.
  // Redirect to login only if currently on a protected route.
  useEffect(() => {
    setUnauthorizedListener(() => {
      clearSession();
      const path = window.location.pathname;
      const isProtected =
        path.startsWith('/app') ||
        path.startsWith('/dashboard') ||
        path.startsWith('/plan-trip') ||
        path.startsWith('/profile') ||
        path.startsWith('/travel-requests') ||
        path.startsWith('/quotations') ||
        path.startsWith('/messages') ||
        path.startsWith('/jobs');

      if (isProtected) {
        navigate(loginPath, { replace: true });
      }
    });
    return () => setUnauthorizedListener(null);
  }, [clearSession, navigate, loginPath]);

  const login = useCallback(async (input) => {
    const result = await authApi.login(input);
    apiClient.setAccessToken(result.accessToken);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (registerCall) => {
    const result = await registerCall();
    apiClient.setAccessToken(result.accessToken);
    setUser(result.user);
    return result.user;
  }, []);

  const googleLogin = useCallback(async (idToken) => {
    const result = await authApi.googleLogin(idToken);
    apiClient.setAccessToken(result.accessToken);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearSession();
      broadcastAuthEvent('logout');
      navigate(loginPath, { replace: true });
    }
  }, [clearSession, broadcastAuthEvent, navigate, loginPath]);

  const logoutAll = useCallback(async () => {
    try {
      await authApi.logoutAll();
    } finally {
      clearSession();
      broadcastAuthEvent('logout');
      navigate(loginPath, { replace: true });
    }
  }, [clearSession, broadcastAuthEvent, navigate, loginPath]);

  const refreshSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const refreshed = await authApi.refresh();
      apiClient.setAccessToken(refreshed.accessToken);
      const identity = await authApi.me();
      setUser(identity.user);
      return identity.user;
    } catch (err) {
      clearSession();
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, [clearSession]);

  const loadCurrentUser = useCallback(async () => {
    try {
      const identity = await authApi.me();
      setUser(identity.user);
      return identity.user;
    } catch (err) {
      clearSession();
      throw err;
    }
  }, [clearSession]);

  const updateUser = useCallback((updatedUserData) => {
    setUser((prev) => (prev ? { ...prev, ...updatedUserData } : updatedUserData));
  }, []);

  const value = useMemo(
    () => ({
      user,
      // The required role for THIS app (traveller/agency/admin).
      // Guards compare user.role against it; the backend enforces it.
      role,
      isAuthenticated: user !== null,
      isLoading,
      accessToken: apiClient.getAccessToken(),
      login,
      register,
      googleLogin,
      refreshSession,
      logout,
      logoutAll,
      loadCurrentUser,
      updateUser,
    }),
    [
      user,
      role,
      isLoading,
      login,
      register,
      googleLogin,
      refreshSession,
      logout,
      logoutAll,
      loadCurrentUser,
      updateUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
