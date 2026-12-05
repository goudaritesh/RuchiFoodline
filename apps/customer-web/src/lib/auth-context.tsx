'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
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
import { auth } from './firebase';
import { getFirebaseUserProfile, upsertFirebaseUserProfile } from './firebase-db';

export interface AuthUser {
  id: string;
  firebaseUid?: string;
  email: string;
  fullName: string;
  phone?: string;
  primaryRole: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    emailOtp?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: any): string {
  const code = err?.code || '';
  if (code === 'auth/email-already-in-use') return 'An account with this email already exists in Firebase Authentication.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password. Please verify your credentials or register a new account.';
  }
  if (code === 'auth/weak-password') return 'Password must be at least 6 characters long.';
  if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
  if (code === 'auth/too-many-requests') return 'Too many sign-in attempts. Please wait a moment and try again.';
  return err?.message || 'Authentication failed';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = getSessionValue('ruchi_access_token');
    const refreshToken = getSessionValue('ruchi_refresh_token');
    const cachedUser = getStoredSessionUser<AuthUser>();

    if (cachedUser) {
      setUser(cachedUser);
    }

    if (!token && !refreshToken) {
      if (auth.currentUser) {
        const fb = auth.currentUser;
        try {
          const prof = await getFirebaseUserProfile(fb.uid);
          const resolved: AuthUser = {
            id: fb.uid,
            firebaseUid: fb.uid,
            email: fb.email || prof?.email || '',
            fullName: fb.displayName || prof?.fullName || fb.email?.split('@')[0] || 'Shopper',
            phone: prof?.phone,
            primaryRole: prof?.role || 'CUSTOMER',
          };
          setStoredSessionUser(resolved);
          setUser(resolved);
        } catch {
          // ignore offline Firestore fetch error
        }
      } else {
        setUser(null);
      }
      setLoading(false);
      return;
    }

    try {
      const me = await apiFetch<AuthUser>('/auth/me');
      const merged: AuthUser = {
        ...me,
        firebaseUid: auth.currentUser?.uid || cachedUser?.firebaseUid,
      };
      setStoredSessionUser(merged);
      setUser(merged);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearSessionAuth();
        if (!auth.currentUser) {
          setUser(null);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();

    const unsubFirebase = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        try {
          const profile = await getFirebaseUserProfile(fbUser.uid);
          const cached = getStoredSessionUser<AuthUser>();
          if (!cached) {
            const resolved: AuthUser = {
              id: fbUser.uid,
              firebaseUid: fbUser.uid,
              email: fbUser.email || '',
              fullName: fbUser.displayName || profile?.fullName || 'Shopper',
              phone: profile?.phone,
              primaryRole: profile?.role || 'CUSTOMER',
            };
            setStoredSessionUser(resolved);
            setUser(resolved);
          }
        } catch {
          // non-blocking
        }
      }
      setLoading(false);
    });

    const syncFromStorage = () => {
      const storedUser = getStoredSessionUser<AuthUser>();
      const hasToken = Boolean(getSessionValue('ruchi_access_token') || getSessionValue('ruchi_refresh_token'));
      setUser(hasToken || auth.currentUser ? storedUser : null);
    };

    window.addEventListener('storage', syncFromStorage);
    window.addEventListener(AUTH_CHANGE_EVENT, syncFromStorage);
    return () => {
      unsubFirebase();
      window.removeEventListener('storage', syncFromStorage);
      window.removeEventListener(AUTH_CHANGE_EVENT, syncFromStorage);
    };
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const cleanEmail = email.trim();
    let fbCredUser: FirebaseUser | null = null;
    let apiData: { user: AuthUser; accessToken: string; refreshToken: string } | null = null;

    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      fbCredUser = cred.user;
    } catch (fbErr: any) {
      // Allow pre-seeded portfolio demo user to auto-provision in Firebase Auth on first demo login
      if (
        cleanEmail.endsWith('@ruchifoodline.demo') &&
        (fbErr?.code === 'auth/user-not-found' || fbErr?.code === 'auth/invalid-credential')
      ) {
        try {
          apiData = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: cleanEmail, password }),
          });
          const created = await createUserWithEmailAndPassword(auth, cleanEmail, password);
          await updateProfile(created.user, { displayName: apiData.user.fullName });
          fbCredUser = created.user;
        } catch (nestedErr: any) {
          throw new Error(formatFirebaseAuthError(nestedErr?.code ? nestedErr : fbErr));
        }
      } else {
        throw new Error(formatFirebaseAuthError(fbErr));
      }
    }

    if (!fbCredUser) {
      throw new Error('Firebase authentication failed');
    }

    // Best-effort sync with NestJS REST API session (if backend has matching account)
    if (!apiData) {
      try {
        apiData = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail, password }),
        });
      } catch {
        // Pure Firebase Auth user without NestJS Postgres row continues seamlessly
      }
    }

    let profileName = fbCredUser.displayName || apiData?.user.fullName || cleanEmail.split('@')[0];
    let profileRole = apiData?.user.primaryRole || 'CUSTOMER';
    try {
      const prof = await upsertFirebaseUserProfile({
        uid: fbCredUser.uid,
        email: cleanEmail,
        fullName: profileName,
        phone: apiData?.user.phone,
      });
      profileName = prof.fullName;
      profileRole = apiData?.user.primaryRole || prof.role;
    } catch {
      // ignore if Firestore network temporarily unavailable
    }

    const finalUser: AuthUser = apiData
      ? { ...apiData.user, firebaseUid: fbCredUser.uid }
      : {
          id: fbCredUser.uid,
          firebaseUid: fbCredUser.uid,
          email: cleanEmail,
          fullName: profileName,
          primaryRole: profileRole,
        };

    if (apiData) {
      setSessionAuth({ accessToken: apiData.accessToken, refreshToken: apiData.refreshToken, user: finalUser });
    } else {
      setStoredSessionUser(finalUser);
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
    }
    setFirebaseUser(fbCredUser);
    setUser(finalUser);
  };

  const register = async (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    emailOtp?: string;
  }) => {
    const cleanEmail = payload.email.trim();
    const cleanName = payload.fullName.trim();

    let fbUser: FirebaseUser;
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, payload.password);
      await updateProfile(cred.user, { displayName: cleanName });
      fbUser = cred.user;
    } catch (fbErr: any) {
      throw new Error(formatFirebaseAuthError(fbErr));
    }

    try {
      await upsertFirebaseUserProfile({
        uid: fbUser.uid,
        email: cleanEmail,
        fullName: cleanName,
        phone: payload.phone,
      });
    } catch {
      // non-blocking
    }

    let apiData: { user: AuthUser; accessToken: string; refreshToken: string } | null = null;
    if (payload.emailOtp?.trim()) {
      try {
        apiData = await apiFetch<{ user: AuthUser; accessToken: string; refreshToken: string }>('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: cleanEmail,
            password: payload.password,
            fullName: cleanName,
            phone: payload.phone,
            emailOtp: payload.emailOtp.trim(),
          }),
        });
      } catch {
        // Continue with pure Firebase account if backend OTP sync isn't configured
      }
    }

    const finalUser: AuthUser = apiData
      ? { ...apiData.user, firebaseUid: fbUser.uid }
      : {
          id: fbUser.uid,
          firebaseUid: fbUser.uid,
          email: cleanEmail,
          fullName: cleanName,
          phone: payload.phone,
          primaryRole: 'CUSTOMER',
        };

    if (apiData) {
      setSessionAuth({ accessToken: apiData.accessToken, refreshToken: apiData.refreshToken, user: finalUser });
    } else {
      setStoredSessionUser(finalUser);
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
    }
    setFirebaseUser(fbUser);
    setUser(finalUser);
  };

  const logout = async () => {
    const refreshToken = getSessionValue('ruchi_refresh_token');
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    try {
      if (refreshToken) {
        await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) });
      }
    } catch {
      // ignore
    }
    clearSessionAuth();
    setFirebaseUser(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, firebaseUser, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
