// /regras - cards por grupo, edição versionada (admin/rh) - fiel ao portal
import { useState } from 'react';
import { CardPad, Button, Input, Dialog, Field, Select, Badge, useApi, useToast, useAuth, apiSend, invalidar, GRUPOS, DIAS } from '../ui';

function RegraCard({ regra, podeEditar, onSave }) {
  const toast = useToast();
  const [edicao, setEdicao] = useState(regra);
  const [aberto, setAberto] = useState(false);

  const label = (GRUPOS.find(g => g.value === regra.grupo) || {}).label || regra.grupo;

  async function salvar() {
    if (edicao.limite_semanal != null && Number(edicao.limite_semanal) <= 0) {
      toast.error('Limite semanal deve ser maior que zero (vazio mantém o atual).');
      return;
    }
    if (edicao.limite_diario != null && Number(edicao.limite_diario) <= 0) {
      toast.error('Limite diário deve ser maior que zero ou vazio (sem limite diário).');
      return;
    }
    if (edicao.intervalo_min != null && Number(edicao.intervalo_min) < 0) {
      toast.error('Intervalo mínimo não pode ser negativo.');
      return;
    }
    try {
      const campos = { ...edicao };
      if (campos.limite_semanal == null) delete campos.limite_semanal; // vazio = mantém atual
      await onSave(campos);
      setAberto(false);
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <CardPad>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="card-title">{label} <Badge variant="outline">v{regra.versao}</Badge> <Badge tone="ok">Ativa</Badge></div>
        {podeEditar && <Button size="sm" onClick={() => { setEdicao(regra); setAberto(true); }}>Editar</Button>}
      </div>
      <div className="text-sm" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 24px', marginTop: 8 }}>
        <span><strong>Limite semanal:</strong> {regra.limite_semanal}h</span>
        {regra.limite_diario != null && <span><strong>Limite diário:</strong> {regra.limite_diario}h</span>}
        <span><strong>Intervalo mínimo:</strong> {regra.intervalo_min} min</span>
        {regra.janela_inicio && <span><strong>Janela:</strong> {regra.janela_inicio.slice(0, 5)}-{regra.janela_fim?.slice(0, 5)}</span>}
        {(regra.dias_bloqueados || []).length > 0 && <span><strong>Dias bloqueados:</strong> {regra.dias_bloqueados.map(d => DIAS[d]).join(', ')}</span>}
      </div>
      {regra.observacoes && <p className="text-xs text-muted mt">{regra.observacoes}</p>}

      <Dialog open={aberto} onOpenChange={setAberto} title={`Editar regra - ${label}`}>
        <p className="text-sm text-muted mb">Cada alteração cria uma nova versão para auditoria.</p>
        <div className="form-grid">
          <Field label="Limite semanal (h)">
            <Input type="number" step="0.1" value={edicao.limite_semanal ?? ''} onChange={e => setEdicao({ ...edicao, limite_semanal: e.target.value === '' ? null : Number(e.target.value) })} />
          </Field>
          <Field label="Limite diário (h)">
            <Input type="number" step="0.1" value={edicao.limite_diario ?? ''} onChange={e => setEdicao({ ...edicao, limite_diario: e.target.value === '' ? null : Number(e.target.value) })} />
          </Field>
          <Field label="Intervalo mínimo (min)">
            <Input type="number" value={edicao.intervalo_min} onChange={e => setEdicao({ ...edicao, intervalo_min: Number(e.target.value) || 0 })} />
          </Field>
          <Field label="Janela início">
            <input type="time" className="input" value={edicao.janela_inicio || ''} onChange={e => setEdicao({ ...edicao, janela_inicio: e.target.value || null })} />
          </Field>
          <Field label="Janela fim">
            <input type="time" className="input" value={edicao.janela_fim || ''} onChange={e => setEdicao({ ...edicao, janela_fim: e.target.value || null })} />
          </Field>
          <Field label="Dias bloqueados">
            <Select multiple size={7} value={(edicao.dias_bloqueados || []).map(String)}
              onChange={e => setEdicao({ ...edicao, dias_bloqueados: [...e.target.selectedOptions].map(o => Number(o.value)) })}>
              {DIAS.map((d, i) => <option key={i} value={i}>{d}</option>)}
            </Select>
          </Field>
          <Field label="Observações" className="span2">
            <textarea className="textarea" rows={2} value={edicao.observacoes || ''} onChange={e => setEdicao({ ...edicao, observacoes: e.target.value })} />
          </Field>
        </div>
        <div className="row mt">
          <Button onClick={salvar}>Salvar nova versão</Button>
          <Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
        </div>
      </Dialog>
    </CardPad>
  );
}

export default function RegrasPage() {
  const { hasAnyRole } = useAuth();
  const toast = useToast();
  const podeEditar = hasAnyRole(['admin', 'rh']);

  const { data: regras, refetch } = useApi('/api/regras', { params: { ativa: 1 } });

  async function salvarRegra(r) {
    const { id, ...campos } = r;
    const resultado = await apiSend(`/api/regras/${id}/versao`, 'POST', campos);
    invalidar(['/api/regras']);
    refetch();
    toast.success('Regra atualizada (nova versão registrada).');
    return resultado;
  }

  return (
    <div className="space-y">
      <div>
        <h1 className="page-title">Regras de escala</h1>
        <p className="page-sub">
          {podeEditar ? 'Edite com cuidado — cada alteração cria uma nova versão para auditoria.' : 'Somente RH e administradores podem editar.'}
        </p>
      </div>
      <div className="grid grid-2">
        {GRUPOS.map(g => {
          const regra = (regras || []).find(r => r.grupo === g.value);
          return regra
            ? <RegraCard key={g.value} regra={regra} podeEditar={podeEditar} onSave={salvarRegra} />
            : <CardPad key={g.value}><div className="card-title">{g.label}</div><p className="text-sm text-muted">Sem regra ativa.</p></CardPad>;
        })}
      </div>
    </div>
  );
}