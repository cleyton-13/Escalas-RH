// /trocar-senha - troca obrigatória da senha padrão (fiel ao portal)
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast, authHeaders } from '../ui';

export default function TrocarSenhaPage() {
  const [nova, setNova] = useState('');
  const [confirma, setConfirma] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const nav = useNavigate();

  async function salvar(e) {
    e.preventDefault();
    if (nova.length < 8) return toast.error('A senha deve ter ao menos 8 caracteres.');
    if (nova !== confirma) return toast.error('As senhas não conferem.');
    setBusy(true);
    try {
      const r = await fetch('/api/trocar-senha', {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ senhaNova: nova }),
      });
      if (!r.ok) throw new Error((await r.json()).message);
      toast.success('Senha atualizada.');
      nav('/dashboard');
    } catch (err) {
      toast.error(err.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="login-bg">
      <div className="card card-pad" style={{ width: '100%', maxWidth: 420 }}>
        <div className="font-bold" style={{ fontSize: 20 }}>Trocar senha</div>
        <p className="text-sm text-muted mb">Você está usando a senha padrão. Defina uma nova senha para continuar.</p>
        <form onSubmit={salvar} className="space-y">
          <div>
            <div className="label">Nova senha</div>
            <input type="password" required minLength={8} value={nova} onChange={e => setNova(e.target.value)} className="input" />
          </div>
          <div>
            <div className="label">Confirmar nova senha</div>
            <input type="password" required minLength={8} value={confirma} onChange={e => setConfirma(e.target.value)} className="input" />
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>Salvar nova senha</button>
        </form>
      </div>
    </div>
  );
}