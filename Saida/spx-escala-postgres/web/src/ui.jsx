// Linhas: componentes de UI simples (substituem o kit shadcn do portal)

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import './styles.css';

export function Card({ children, className = '', style }) {
  return <div className={`card ${className}`} style={style}>{children}</div>;
}

export function CardPad({ children, className = '', style }) {
  return <div className={`card card-pad ${className}`} style={style}>{children}</div>;
}

export function Button({ children, variant = 'primary', size, className = '', ...props }) {
  const v = variant === 'outline' ? 'btn-outline' : variant === 'ghost' ? 'btn-ghost' : variant === 'danger' ? 'btn-danger' : 'btn-primary';
  const s = size === 'sm' ? 'btn-sm' : size === 'icon' ? 'btn-icon' : '';
  return <button className={`btn ${v} ${s} ${className}`} {...props}>{children}</button>;
}

export function Link({ children, variant, className = '', ...props }) {
  const v = variant === 'outline' ? 'btn-outline' : 'btn-primary';
  return <a className={`btn ${v} ${className}`} {...props}>{children}</a>;
}

export function Input(props) {
  return <input className="input" {...props} />;
}

export function Textarea(props) {
  return <textarea className="textarea" {...props} />;
}

export function Label({ children, className = '' }) {
  return <label className={`label ${className}`}>{children}</label>;
}

export function Select({ children, className = '', ...props }) {
  return (
    <select className={`select ${className}`} {...props}>{children}</select>
  );
}

export function Badge({ children, tone, className = '' }) {
  const t = tone === 'ok' ? 'badge-ok' : tone === 'warn' ? 'badge-warn' : tone === 'danger' ? 'badge-danger' : '';
  return <span className={`badge ${t} ${className}`}>{children}</span>;
}

export function Table({ head, rows, render, empty = 'Nenhum registro.' }) {
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr><td colSpan={head.length} className="text-muted">{empty}</td></tr>
          )}
          {rows.map((row, i) => <tr key={row?.id ?? i}>{render(row, i)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function Dialog({ open, onOpenChange, title, children, wide }) {
  if (!open) return null;
  return (
    <div className="overlay" onClick={() => onOpenChange(false)}>
      <div className="dialog" style={wide ? { maxWidth: 760 } : {}} onClick={e => e.stopPropagation()}>
        <h2 className="dialog-title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, required, className = '', children }) {
  return (
    <div className={className}>
      <Label>{label}{required && ' *'}</Label>
      {children}
    </div>
  );
}

// ---------------- Toasts ----------------
const ToastCtx = createContext(null);
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((tipo, msg) => {
    const id = Date.now() + Math.random();
    setToasts(list => [...list, { id, tipo, msg }]);
    setTimeout(() => setToasts(list => list.filter(t => t.id !== id)), 4000);
  }, []);
  const api = {
    success: m => push('success', m),
    error: m => push('error', m),
    info: m => push('info', m),
  };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toast-wrap">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.tipo}`}>{t.msg}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------- useApi (fetch simples com cache por URL) ----------------
const cache = new Map();

export function useApi(rota, { params, enabled = true, chaveExtra = '' } = {}) {
  const [estado, setEstado] = useState({ data: null, loading: enabled, error: null });
  const [, force] = useReducer(x => x + 1, 0);

  const url = useMemo(() => {
    const u = new URL(rota, window.location.origin);
    if (params) Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, v);
    });
    return u.pathname + u.search;
  }, [rota, JSON.stringify(params)]);

  useEffect(() => {
    if (!enabled) return;
    let vivo = true;
    const cacheKey = url + chaveExtra;
    if (cache.has(cacheKey)) {
      setEstado({ data: cache.get(cacheKey), loading: false, error: null });
      return;
    }
    setEstado(s => ({ ...s, loading: true }));
    fetch(url, { headers: authHeaders() })
      .then(async r => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Erro na requisição.');
        return r.json();
      })
      .then(d => { if (vivo) { cache.set(cacheKey, d); setEstado({ data: d, loading: false, error: null }); } })
      .catch(e => { if (vivo) setEstado({ data: null, loading: false, error: e.message }); });
    return () => { vivo = false; };
  }, [url, enabled, chaveExtra]);

  const refetch = useCallback(() => {
    const cacheKey = url + chaveExtra;
    cache.delete(cacheKey);
    force(x => x + 1);
  }, [url, chaveExtra]);

  return { ...estado, refetch };
}

import { useMemo, useReducer } from 'react';
export { cache };

export function invalidar(rotas) {
  [...cache.keys()].forEach(k => {
    if (rotas.some(r => k.startsWith(r))) cache.delete(k);
  });
}

// ---------------- Auth ----------------
const AuthCtx = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('spx_token');
    if (!token) { setLoading(false); return; }
    fetch('/api/auth/me', { headers: authHeaders() })
      .then(async r => {
        if (!r.ok) throw new Error();
        const { user } = await r.json();
        setUser(user);
      })
      .catch(() => localStorage.removeItem('spx_token'))
      .finally(() => setLoading(false));
  }, []);

  const api = {
    user,
    roles: user?.roles || [],
    loading,
    hasRole: r => (user?.roles || []).includes(r),
    hasAnyRole: rs => rs.some(r => (user?.roles || []).includes(r)),
    setUser,
    signOut: async () => {
      try { await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() }); } catch {}
      localStorage.removeItem('spx_token');
      setUser(null);
    },
  };
  return <AuthCtx.Provider value={api}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);

// ---------------- Cliente ----------------
export function authHeaders() {
  const token = localStorage.getItem('spx_token');
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export async function apiGet(rota, params = {}) {
  const u = new URL(rota, window.location.origin);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, v);
  });
  const r = await fetch(u.pathname + u.search, { headers: authHeaders() });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Erro na requisição.');
  return r.json();
}

export async function apiSend(rota, metodo, body) {
  const r = await fetch(rota, { method: metodo, headers: authHeaders(), body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Erro na requisição.');
  return r.json();
}

export const GRUPOS = [
  { value: 'atendente', label: 'Atendentes' },
  { value: 'radiologia', label: 'Radiologia' },
  { value: 'enfermagem', label: 'Enfermagem' },
  { value: 'jovem_aprendiz', label: 'Jovem Aprendiz' },
];
export const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const DIAS_LONGOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];