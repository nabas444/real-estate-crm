// Thin fetch wrapper with httpOnly cookie auth and X-CSRF-Token support.
// In dev, Vite proxies /api and /uploads to the backend, so API_BASE is empty.
const API_BASE = import.meta.env.VITE_API_URL || '';

// Clean up any legacy tokens stored in localStorage to close NEW-02
try {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('token');
    localStorage.removeItem('client_portal_token');
  }
} catch (_) {}

// In-memory token reference for non-cookie fallback only (never persisted to storage)
let authToken = null;

export function setToken(token) {
  authToken = token || null;
}

export function getToken() {
  return authToken;
}

export function isValidUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 4096) return false;
  // Disallow line breaks, tabs, or ASCII control characters
  if (/[\r\n\t\x00-\x1F]/.test(trimmed)) return false;
  // Disallow raw multi-word text blocks without protocol
  if (/\s/.test(trimmed) && !trimmed.startsWith('data:image/')) return false;

  // Valid protocols or relative paths
  if (/^(https?:\/\/|data:image\/|blob:)/i.test(trimmed)) return true;
  if (/^(\/|\.\/)[\w\-./%?#&=+~]+$/i.test(trimmed)) return true;
  return false;
}

/** Prefix a stored asset path (e.g. /uploads/x.jpg) with the API origin safely. */
export function assetUrl(path) {
  if (!path || typeof path !== 'string') return '';
  const trimmed = path.trim();
  if (!isValidUrl(trimmed)) return '';
  if (/^(https?:\/\/|data:image\/|blob:)/i.test(trimmed)) return trimmed;
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${API_BASE}${cleanPath}`;
}

function getCsrfToken() {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function request(method, path, body, isForm = false) {
  const headers = {};
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const csrf = getCsrfToken();
  if (csrf) headers['X-CSRF-Token'] = csrf;

  let payload;
  if (isForm) {
    payload = body; // FormData — let the browser set the Content-Type boundary
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers,
    body: payload,
    credentials: 'include'
  });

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
  del: (path, body) => request('DELETE', path, body),
  delete: (path, body) => request('DELETE', path, body),
  upload: (path, formData) => request('POST', path, formData, true),
};

export const publicApi = {
  get: (path) => request('GET', `/public${path}`),
  post: (path, body) => request('POST', `/public${path}`, body),
  del: (path, body) => request('DELETE', `/public${path}`, body),
  delete: (path, body) => request('DELETE', `/public${path}`, body),
};

// In-memory portal token for non-cookie fallback only (never persisted to storage)
let clientPortalToken = null;

export function setPortalToken(token) {
  clientPortalToken = token || null;
}

export function getPortalToken() {
  return clientPortalToken;
}

async function portalRequest(method, path, body) {
  const headers = {};
  if (clientPortalToken) headers.Authorization = `Bearer ${clientPortalToken}`;
  const csrf = getCsrfToken();
  if (csrf) headers['X-CSRF-Token'] = csrf;

  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}/api/portal${path}`, {
    method,
    headers,
    body: payload,
    credentials: 'include'
  });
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


