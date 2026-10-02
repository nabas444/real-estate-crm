// Thin fetch wrapper with auth-token handling and JSON/FormData support.
// In dev, Vite proxies /api and /uploads to the backend, so API_BASE is empty.
const API_BASE = import.meta.env.VITE_API_URL || '';

let authToken = localStorage.getItem('token') || null;

export function setToken(token) {
  authToken = token;
  if (token) localStorage.setItem('token', token);
  else localStorage.removeItem('token');
}

export function getToken() {
  return authToken;
}

/** Prefix a stored asset path (e.g. /uploads/x.jpg) with the API origin. */
export function assetUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path}`;
}

async function request(method, path, body, isForm = false) {
  const headers = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  let payload;
  if (isForm) {
    payload = body; // FormData — let the browser set the Content-Type boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: payload });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {}

  if (res.status === 401) {
    // If this is the login endpoint, return the backend credential error directly
    if (path.startsWith('/auth/login') || path.startsWith('/portal/auth')) {
      throw new Error((data && data.error) || 'Invalid email or password.');
    }

    // Token invalid/expired on protected routes — clear token and redirect
    setToken(null);
    const isPublic = location.pathname === '/' || location.pathname.startsWith('/portal') || location.pathname.startsWith('/login') || path.startsWith('/public');
    if (!isPublic) {
      location.href = '/login';
    }
    throw new Error((data && data.error) || 'Session expired. Please sign in again.');
  }

  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  del: (path) => request('DELETE', path),
  upload: (path, formData) => request('POST', path, formData, true),
};

export const publicApi = {
  get: (path) => request('GET', `/public${path}`),
  post: (path, body) => request('POST', `/public${path}`, body),
};

let clientPortalToken = localStorage.getItem('client_portal_token') || null;

export function setPortalToken(token) {
  clientPortalToken = token;
  if (token) localStorage.setItem('client_portal_token', token);
  else localStorage.removeItem('client_portal_token');
}

export function getPortalToken() {
  return clientPortalToken;
}

async function portalRequest(method, path, body) {
  const headers = {};
  if (clientPortalToken) headers.Authorization = `Bearer ${clientPortalToken}`;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}/api/portal${path}`, { method, headers, body: payload });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}

export const portalApi = {
  get: (path) => portalRequest('GET', path),
  post: (path, body) => portalRequest('POST', path, body),
  del: (path) => portalRequest('DELETE', path),
};


