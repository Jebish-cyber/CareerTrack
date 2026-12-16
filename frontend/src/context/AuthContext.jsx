import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AuthContext from './authContextObject';
import { clearAccessToken, setUnauthorizedHandler } from '../services/api';
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  updateProfile as updateProfileApi,
} from '../services/authService';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');
  const userRef = useRef(null);
  const isLoggingOutRef = useRef(false);

  const updateUserState = useCallback((nextUser) => {
    userRef.current = nextUser || null;
    setUser(nextUser || null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (!userRef.current || isLoggingOutRef.current) {
        return;
      }
      clearAccessToken();
      updateUserState(null);
      setSessionNotice('Your session has expired. Please sign in again.');
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [updateUserState]);

  useEffect(() => {
    let isMounted = true;

    getCurrentUser()
      .then((data) => {
        if (isMounted) {
          updateUserState(data?.user || null);
        }
      })
      .catch(() => {
        if (isMounted) {
          updateUserState(null);
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [updateUserState]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const login = useCallback(async (credentials) => {
    setSessionNotice('');
    isLoggingOutRef.current = false;
    const data = await loginUser(credentials);
    updateUserState(data?.user || null);
    return data;
  }, [updateUserState]);

  const register = useCallback(async (payload) => {
    setSessionNotice('');
    isLoggingOutRef.current = false;
    const data = await registerUser(payload);
    updateUserState(data?.user || null);
    return data;
  }, [updateUserState]);

  const logout = useCallback(async () => {
    isLoggingOutRef.current = true;
    setSessionNotice('');
    clearAccessToken();
    try {
      await logoutUser();
    } finally {
      updateUserState(null);
      isLoggingOutRef.current = false;
    }
  }, [updateUserState]);

  const updateProfile = useCallback(async (payload) => {
    const data = await updateProfileApi(payload);
    if (data?.user) {
      updateUserState(data.user);
    }
    return data;
  }, [updateUserState]);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      sessionNotice,
      clearSessionNotice,
      login,
      register,
      logout,
      updateProfile,
    }),
    [user, isLoading, sessionNotice, clearSessionNotice, login, register, logout, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
