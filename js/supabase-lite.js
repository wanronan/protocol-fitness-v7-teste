/* Protocol Fitness V7.2.1
   Cliente Supabase leve para GitHub Pages.
   Evita depender do carregamento externo do SDK em CDN. */
(() => {
  'use strict';

  const STORAGE_KEY = 'pf-supabase-auth-v721';
  const listeners = new Set();

  class SupabaseLiteError extends Error {
    constructor(message, status = 0, code = '') {
      super(message || 'Erro de comunicação com o Supabase.');
      this.name = 'SupabaseLiteError';
      this.status = status;
      this.code = code;
    }
  }

  const safeJson = async response => {
    const text = await response.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch { return { message: text }; }
  };

  const readStoredSession = () => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); }
    catch { return null; }
  };

  const saveStoredSession = session => {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  };

  const emit = (event, session) => {
    listeners.forEach(callback => {
      try { callback(event, session); } catch (error) { console.error(error); }
    });
  };

  const normalizeSession = payload => {
    if (!payload) return null;
    const now = Math.floor(Date.now() / 1000);
    const expiresIn = Number(payload.expires_in || 3600);
    return {
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
      token_type: payload.token_type || 'bearer',
      expires_in: expiresIn,
      expires_at: Number(payload.expires_at || (now + expiresIn)),
      user: payload.user || null
    };
  };

  function createClient(projectUrl, publishableKey) {
    const baseUrl = String(projectUrl || '').replace(/\/$/, '');
    const apiKey = String(publishableKey || '').trim();

    if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/i.test(baseUrl)) {
      throw new SupabaseLiteError('URL do projeto Supabase inválida.');
    }
    if (!apiKey.startsWith('sb_publishable_')) {
      throw new SupabaseLiteError('Chave publicável do Supabase inválida.');
    }

    const request = async (path, options = {}, useAuth = false) => {
      const headers = new Headers(options.headers || {});
      headers.set('apikey', apiKey);
      headers.set('Accept', 'application/json');
      if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

      if (useAuth) {
        const session = await ensureSession();
        if (!session?.access_token) throw new SupabaseLiteError('Sessão expirada. Entre novamente.', 401, 'session_missing');
        headers.set('Authorization', `Bearer ${session.access_token}`);
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(`${baseUrl}${path}`, { ...options, headers, signal: controller.signal });
        const payload = await safeJson(response);
        if (!response.ok) {
          const message = payload?.msg || payload?.message || payload?.error_description || payload?.error || `Erro HTTP ${response.status}`;
          throw new SupabaseLiteError(message, response.status, payload?.code || payload?.error_code || '');
        }
        return payload;
      } catch (error) {
        if (error?.name === 'AbortError') throw new SupabaseLiteError('Tempo de conexão esgotado. Tente novamente.', 0, 'timeout');
        if (error instanceof SupabaseLiteError) throw error;
        throw new SupabaseLiteError('Falha de rede ao acessar o Supabase.', 0, 'network_error');
      } finally {
        clearTimeout(timeout);
      }
    };

    const refreshSession = async refreshToken => {
      if (!refreshToken) return null;
      const payload = await request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      const session = normalizeSession(payload);
      saveStoredSession(session);
      emit('TOKEN_REFRESHED', session);
      return session;
    };

    const ensureSession = async () => {
      let session = readStoredSession();
      if (!session) return null;
      const now = Math.floor(Date.now() / 1000);
      if (Number(session.expires_at || 0) <= now + 30) {
        try { session = await refreshSession(session.refresh_token); }
        catch {
          saveStoredSession(null);
          emit('SIGNED_OUT', null);
          return null;
        }
      }
      return session;
    };

    const recoverSessionFromUrl = () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const accessToken = hash.get('access_token');
      const refreshToken = hash.get('refresh_token');
      if (!accessToken) return;
      const session = normalizeSession({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: Number(hash.get('expires_in') || 3600),
        token_type: hash.get('token_type') || 'bearer'
      });
      saveStoredSession(session);
      history.replaceState(null, document.title, window.location.pathname + window.location.search);
      emit(hash.get('type') === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN', session);
    };

    recoverSessionFromUrl();

    const auth = {
      async signInWithPassword({ email, password }) {
        try {
          const payload = await request('/auth/v1/token?grant_type=password', {
            method: 'POST',
            body: JSON.stringify({ email, password })
          });
          const session = normalizeSession(payload);
          saveStoredSession(session);
          emit('SIGNED_IN', session);
          return { data: { user: session?.user || null, session }, error: null };
        } catch (error) {
          return { data: { user: null, session: null }, error };
        }
      },

      async getSession() {
        try {
          const session = await ensureSession();
          return { data: { session }, error: null };
        } catch (error) {
          return { data: { session: null }, error };
        }
      },

      async signOut() {
        const session = readStoredSession();
        try {
          if (session?.access_token) {
            await request('/auth/v1/logout', {
              method: 'POST',
              headers: { Authorization: `Bearer ${session.access_token}` }
            });
          }
        } catch (error) {
          console.warn('Logout remoto não concluído:', error);
        }
        saveStoredSession(null);
        emit('SIGNED_OUT', null);
        return { error: null };
      },

      async resetPasswordForEmail(email, { redirectTo } = {}) {
        try {
          const suffix = redirectTo ? `?redirect_to=${encodeURIComponent(redirectTo)}` : '';
          await request(`/auth/v1/recover${suffix}`, {
            method: 'POST',
            body: JSON.stringify({ email })
          });
          return { data: {}, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },

      async updateUser(attributes) {
        try {
          const payload = await request('/auth/v1/user', {
            method: 'PUT',
            body: JSON.stringify(attributes)
          }, true);
          const session = readStoredSession();
          if (session) {
            session.user = payload;
            saveStoredSession(session);
          }
          emit('USER_UPDATED', session || null);
          return { data: { user: payload }, error: null };
        } catch (error) {
          return { data: { user: null }, error };
        }
      },

      onAuthStateChange(callback) {
        listeners.add(callback);
        return { data: { subscription: { unsubscribe: () => listeners.delete(callback) } } };
      }
    };

    const from = table => {
      const params = new URLSearchParams();
      const builder = {
        select(columns = '*') { params.set('select', columns); return builder; },
        eq(column, value) { params.set(column, `eq.${value}`); return builder; },
        async single() {
          try {
            const payload = await request(`/rest/v1/${encodeURIComponent(table)}?${params.toString()}`, { method: 'GET' }, true);
            const data = Array.isArray(payload) ? payload[0] : payload;
            if (!data) throw new SupabaseLiteError('Perfil não encontrado.', 404, 'not_found');
            return { data, error: null };
          } catch (error) {
            return { data: null, error };
          }
        }
      };
      return builder;
    };

    return { auth, from };
  }

  window.supabase = { createClient, SupabaseLiteError };
})();
