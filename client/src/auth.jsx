import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setToken, getToken } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (getToken()) {
        try {
          const me = await api.get('/auth/me');
          setUser(me);
        } catch {
          setToken(null);
        }
      }
      setLoading(false);
    })();
  }, []);

  const login = useCallback(async (email, password) => {
    const { token, user } = await api.post('/auth/login', { email, password });
    setToken(token);
    setUser(user);
    return user;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    location.href = '/login';
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await api.get('/auth/me');
    setUser(me);
    return me;
  }, []);

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

/** Role & Permission helper — can(user, 'admin', 'properties:write') */
export function can(user, ...requirements) {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (user.role === 'admin') return true;
  
  // Check direct role match
  if (requirements.includes(user.role)) return true;

  // Check granular permissions
  if (Array.isArray(user.permissions)) {
    if (user.permissions.includes('*')) return true;
    return requirements.some((req) => user.permissions.includes(req));
  }

  return false;
}
