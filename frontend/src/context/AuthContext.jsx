import { useCallback, useEffect, useMemo, useState } from 'react';
import AuthContext from './authContextObject';
import { setUnauthorizedHandler } from '../services/api';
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

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setSessionNotice('Your session has expired. Please sign in again.');
    });

    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    getCurrentUser()
      .then((data) => {
        if (isMounted) {
          setUser(data?.user || null);
        }
      })
      .catch(() => {
        if (isMounted) {
          setUser(null);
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
  }, []);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const login = useCallback(async (credentials) => {
    setSessionNotice('');
    const data = await loginUser(credentials);
    setUser(data?.user || null);
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    setSessionNotice('');
    const data = await registerUser(payload);
    setUser(data?.user || null);
    return data;
  }, []);

  const logout = useCallback(async () => {
    setSessionNotice('');
    try {
      await logoutUser();
    } finally {
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const data = await updateProfileApi(payload);
    if (data?.user) {
      setUser(data.user);
    }
    return data;
  }, []);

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
