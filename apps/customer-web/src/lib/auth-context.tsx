'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  ApiError,
  AUTH_CHANGE_EVENT,
  apiFetch,
  clearSessionAuth,
  getSessionValue,
  getStoredSessionUser,
  setSessionAuth,
  setStoredSessionUser,
} from './api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  primaryRole: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    emailOtp: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = getSessionValue('ruchi_access_token');
    const refreshToken = getSessionValue('ruchi_refresh_token');
    const cachedUser = getStoredSessionUser<AuthUser>();

    if (cachedUser) {
      setUser(cachedUser);
    }

    if (!token && !refreshToken) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const me = await apiFetch<AuthUser>('/auth/me');
      setStoredSessionUser(me);
      setUser(me);
    } catch (err) {
      // Only clear stored session when authorization itself is rejected/revoked;
      // keep session intact on transient network or backend restarts.
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearSessionAuth();
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();

    const syncFromStorage = () => {
      const storedUser = getStoredSessionUser<AuthUser>();
      const hasToken = Boolean(getSessionValue('ruchi_access_token') || getSessionValue('ruchi_refresh_token'));
      setUser(hasToken ? storedUser : null);
    };

    window.addEventListener('storage', syncFromStorage);
    window.addEventListener(AUTH_CHANGE_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener('storage', syncFromStorage);
      window.removeEventListener(AUTH_CHANGE_EVENT, syncFromStorage);
    };
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const data = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setSessionAuth({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
    setUser(data.user);
  };

  const register = async (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    emailOtp: string;
  }) => {
    const data = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSessionAuth({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
    setUser(data.user);
  };

  const logout = async () => {
    const refreshToken = getSessionValue('ruchi_refresh_token');
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
    } catch {
      // ignore
    }
    clearSessionAuth();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
