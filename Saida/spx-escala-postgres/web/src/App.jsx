// Roteamento + guarda de autenticação + layout (fiel ao portal)
import { Routes, Route, Navigate, NavLink, useLocation, Link } from 'react-router-dom';
import { useAuth } from './ui';
import iconeSpx from './assets/icon-x.svg';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import EscalasPage from './pages/EscalasPage';
import ImportarPage from './pages/ImportarPage';
import RelatoriosPage from './pages/RelatoriosPage';
import MinhaEscalaPage from './pages/MinhaEscalaPage';
import ColaboradoresPage from './pages/ColaboradoresPage';
import CentroCustoPage from './pages/CentroCustoPage';
import RegrasPage from './pages/RegrasPage';
import AuditoriaPage from './pages/AuditoriaPage';
import UsuariosPage from './pages/UsuariosPage';
import TrocarSenhaPage from './pages/TrocarSenhaPage';

const ICONES = {
  dashboard: '◧', escalas: '▦', importar: '⇪', relatorios: '▤',
  'minha-escala': '☰', colaboradores: '☺', 'centro-de-custo': '▣',
  regras: '⚙', auditoria: '◔', usuarios: '✦', 'trocar-senha': '🔑',
};

function Item({ to, label }) {
  const loc = useLocation();
  const ativo = loc.pathname.startsWith(to);
  return (
    <NavLink to={to} className={`nav-link ${ativo ? 'active' : ''}`}>
      <span>{ICONES[to.replace('/', '')]}</span>{label}
    </NavLink>
  );
}

function AppLayout({ children }) {
  const { user, signOut } = useAuth();
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-title">
          <div className="sidebar-brand">
            <img src={iconeSpx} alt="" />
            SPX Escala
          </div>
          <small>{user?.nome}</small>
        </div>
        <Item to="/dashboard" label="Dashboard" />
        <Item to="/escalas" label="Escalas" />
        <Item to="/importar" label="Importar escala" />
        <Item to="/relatorios" label="Relatórios" />
        <Item to="/minha-escala" label="Minha escala" />
        <Item to="/colaboradores" label="Colaboradores" />
        <Item to="/centro-de-custo" label="Centro de Custo" />
        <Item to="/regras" label="Regras de escala" />
        <Item to="/auditoria" label="Auditoria" />
        <Item to="/usuarios" label="Usuários e perfis" />
        <div className="sidebar-footer">
          <button className="btn btn-ghost btn-block" onClick={signOut}>Sair</button>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="content"><p className="text-muted">Carregando.</p></div>;
  if (!user) return <Navigate to="/auth" replace />;
  if (user.senha_temporaria && !window.location.pathname.startsWith('/trocar-senha')) {
    return <Navigate to="/trocar-senha" replace />;
  }
  return <AppLayout>{children}</AppLayout>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/trocar-senha" element={<Protected><TrocarSenhaPage /></Protected>} />
      <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
      <Route path="/escalas" element={<Protected><EscalasPage /></Protected>} />
      <Route path="/importar" element={<Protected><ImportarPage /></Protected>} />
      <Route path="/relatorios" element={<Protected><RelatoriosPage /></Protected>} />
      <Route path="/minha-escala" element={<Protected><MinhaEscalaPage /></Protected>} />
      <Route path="/colaboradores" element={<Protected><ColaboradoresPage /></Protected>} />
      <Route path="/centro-de-custo" element={<Protected><CentroCustoPage /></Protected>} />
      <Route path="/regras" element={<Protected><RegrasPage /></Protected>} />
      <Route path="/auditoria" element={<Protected><AuditoriaPage /></Protected>} />
      <Route path="/usuarios" element={<Protected><UsuariosPage /></Protected>} />
      <Route path="*" element={<Link to="/dashboard">Ir para o dashboard</Link>} />
    </Routes>
  );
}