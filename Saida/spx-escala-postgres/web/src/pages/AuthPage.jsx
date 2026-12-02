// /auth - Login (fiel ao portal: e-mail + senha, senha temporária força troca)
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useToast } from '../ui';
import logoSpx from '../assets/logo-spx.png';

export default function AuthPage() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);
  const { setUser } = useAuth();
  const toast = useToast();
  const nav = useNavigate();

  async function entrar(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, senha }),
      });
      if (!r.ok) throw new Error((await r.json()).message || 'Falha no login.');
      const { token, user } = await r.json();
      localStorage.setItem('spx_token', token);
      setUser(user);
      nav(user.senha_temporaria ? '/trocar-senha' : '/dashboard');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-bg">
      <div className="card card-pad" style={{ width: '100%', maxWidth: 420 }}>
        <div style={{ marginBottom: 16, textAlign: 'center' }}>
          <img src={logoSpx} alt="SPX Diagnóstico por Imagem" className="login-logo" />
          <div className="font-bold" style={{ fontSize: 22 }}>SPX Escala</div>
          <div className="text-sm text-muted">Gestão para o RH.</div>
        </div>
        <form onSubmit={entrar} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div className="label">E-mail</div>
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="input" />
          </div>
          <div>
            <div className="label">Senha</div>
            <input type="password" required value={senha} onChange={e => setSenha(e.target.value)} className="input" />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>Entrar</button>
          <button type="button" className="btn btn-ghost btn-block text-xs text-muted" onClick={() => toast.info('Novos acessos são criados apenas pelo administrador.')}>
            Esqueci minha senha
          </button>
          <p className="text-xs text-muted" style={{ textAlign: 'center' }}>Novos acessos são criados apenas pelo administrador.</p>
        </form>
      </div>
    </div>
  );
}