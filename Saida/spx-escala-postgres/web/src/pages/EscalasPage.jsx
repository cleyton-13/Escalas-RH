// /escalas - grade semanal com validação em tempo real, CRUD e troca (fiel ao portal)
import { useEffect, useMemo, useState } from 'react';
import { Card, CardPad, Button, Input, Select, Badge, Dialog, Field, useApi, useToast, apiSend, invalidar, GRUPOS, DIAS } from '../ui';
import { semanaDe, validarEscalas, fmtHoras, horasDec } from '../engine';

const VAZIO = { colaborador_id: null, data: '', hora_inicio: '08:00', hora_fim: '12:00', intervalo_min: 0, tipo: 'trabalho', motivo_extra: '', observacoes: '' };

export default function EscalasPage() {
  const toast = useToast();
  const [dataRef, setDataRef] = useState(() => {
    const d = new Date();
    const dia = d.getDay();
    d.setDate(d.getDate() + (dia === 0 ? -6 : 1 - dia));
    return d.toISOString().slice(0, 10);
  });
  const [grupo, setGrupo] = useState('atendente');
  const [busca, setBusca] = useState('');
  const [edicao, setEdicao] = useState(null);
  const [dialogAberto, setDialogAberto] = useState(false);
  const [troca, setTroca] = useState(null);
  const [trocaMotivo, setTrocaMotivo] = useState('');
  const [novoColab, setNovoColab] = useState('');

  const dias = useMemo(() => semanaDe(new Date(dataRef)), [dataRef]);
  const ini = dias[0].iso, fim = dias[6].iso;

  const { data: colaboradores, refetch: refColabs } = useApi('/api/colaboradores', { params: { grupo, ativo: 1 } });
  const { data: regraData } = useApi('/api/regras', { params: { grupo }, chaveExtra: 'escalas' });
  const regra = (regraData || []).find(r => r.ativa) || null;
  const { data: escalas, refetch: refEscalas } = useApi('/api/escalas', {
    params: { gte: ini, lte: fim, colaborador_id: (colaboradores || []).map(c => c.id).join(',') },
    enabled: !!colaboradores && colaboradores.length > 0,
    chaveExtra: `${grupo}-${ini}`,
  });

  const filtrar = useMemo(() => {
    const s = busca.trim().toLowerCase();
    return s ? (colaboradores || []).filter(c => c.nome.toLowerCase().includes(s)) : colaboradores || [];
  }, [colaboradores, busca]);

  const issues = useMemo(
    () => regra ? validarEscalas(escalas || [], regra, colaboradores || []) : [],
    [escalas, regra, colaboradores]
  );
  const erros = issues.filter(i => i.severity === 'erro');
  const avisos = issues.filter(i => i.severity === 'aviso');

  const lancamentosPorColabDia = useMemo(() => {
    const m = new Map();
    (escalas || []).forEach(e => {
      const chave = `${e.colaborador_id}|${e.data}`;
      m.set(chave, [...(m.get(chave) || []), e]);
    });
    return m;
  }, [escalas]);

  function navegar(semanas) {
    const d = new Date(dataRef);
    d.setDate(d.getDate() + semanas * 7);
    setDataRef(d.toISOString().slice(0, 10));
  }

  function novo(co) {
    setEdicao({ ...VAZIO, colaborador_id: co.id, data: ini, intervalo_min: regra?.intervalo_min || 0 });
    setDialogAberto(true);
  }

  async function salvar() {
    try {
      if (edicao.id) {
        await apiSend(`/api/escalas/${edicao.id}`, 'PUT', edicao);
        toast.success('Escala salva.');
      } else {
        await apiSend('/api/escalas', 'POST', edicao);
        toast.success('Escala salva.');
      }
      setDialogAberto(false);
      invalidar(['/api/escalas', '/api/dashboard']);
      refEscalas();
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function remover(id) {
    if (!confirm('Remover este lançamento?')) return;
    try {
      await apiSend(`/api/escalas/${id}`, 'DELETE');
      toast.success('Removida.');
      invalidar(['/api/escalas', '/api/dashboard']);
      refEscalas();
    } catch (e) { toast.error(e.message); }
  }

  async function efetuarTroca() {
    if (!troca || !novoColab) return;
    try {
      await apiSend(`/api/escalas/${troca.id}/troca`, 'POST', { novo_colaborador_id: novoColab, motivo: trocaMotivo });
      toast.success('Troca realizada.');
      setTroca(null);
      setTrocaMotivo('');
      setNovoColab('');
      invalidar(['/api/escalas', '/api/dashboard']);
      refEscalas();
    } catch (e) { toast.error(e.message); }
  }

  const lanc = edicao ? (escalas || []).find(e => e.id === edicao.id) : null;
  const candidatosTroca = useMemo(() => {
    if (!troca) return [];
    const atual = (colaboradores || []).find(c => c.id === troca.colaborador_id);
    return (colaboradores || []).filter(c => c.id !== atual?.id).map(c => {
      const alt = (escalas || []).map(e => e.id === troca.id ? { ...e, colaborador_id: c.id } : e)
        .filter(e => e.colaborador_id === c.id);
      const prob = regra ? validarEscalas(alt, regra, [c]) : [];
      const erro = prob.find(p => p.severity === 'erro');
      return { id: c.id, nome: c.nome, ok: !erro, motivo: erro?.mensagem };
    });
  }, [troca, colaboradores, escalas, regra]);

  return (
    <div className="space-y">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">Escalas</h1>
          <p className="page-sub">Grade semanal é {ini} a {fim}</p>
        </div>
        <div className="row">
          <Button variant="outline" size="icon" onClick={() => navegar(-1)}>‹</Button>
          <Button variant="outline" onClick={() => setDataRef(new Date().toISOString().slice(0, 10))}>Hoje</Button>
          <Button variant="outline" size="icon" onClick={() => navegar(1)}>›</Button>
        </div>
      </div>

      <div className="row">
        <Select value={grupo} onChange={e => setGrupo(e.target.value)} style={{ maxWidth: 200 }}>
          {GRUPOS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
        </Select>
        <Input placeholder="Pesquisar colaborador." value={busca} onChange={e => setBusca(e.target.value)} style={{ maxWidth: 260 }} />
      </div>

      {regra && (
        <CardPad className="pt-4 text-sm">
          <div className="row" style={{ gap: 24 }}>
            <span><strong>Limite semanal:</strong> {regra.limite_semanal}h</span>
            {regra.limite_diario != null && <span><strong>Limite diário:</strong> {regra.limite_diario}h</span>}
            <span><strong>Intervalo mínimo:</strong> {regra.intervalo_min} min</span>
            {regra.janela_inicio && <span><strong>Janela:</strong> {regra.janela_inicio.slice(0, 5)}-{regra.janela_fim?.slice(0, 5)}</span>}
            {regra.dias_bloqueados.length > 0 && <span><strong>Dias bloqueados:</strong> {regra.dias_bloqueados.map(d => DIAS[d]).join(', ')}</span>}
            {regra.observacoes && <span className="text-muted">{regra.observacoes}</span>}
          </div>
        </CardPad>
      )}

      {(erros.length > 0 || avisos.length > 0) && (
        <CardPad>
          {erros.length > 0 && (
            <div className="issue-danger text-sm">
              <strong>{erros.length} conflito(s) crítico(s).</strong>{' '}
              {erros.slice(0, 3).map(p => p.mensagem).join(' ')}{erros.length > 3 ? ` (+${erros.length - 3} outros)` : ''}
            </div>
          )}
          {avisos.length > 0 && (
            <div className="issue-warn text-sm"><strong>{avisos.length} aviso(s).</strong> {avisos.slice(0, 3).map(p => p.mensagem).join(' ')}</div>
          )}
        </CardPad>
      )}

      <Card className="card-pad">
        <div className="table-wrap">
          <table className="tbl" style={{ width: 'max-content', minWidth: '100%' }}>
            <thead>
              <tr>
                <th className="mono">Colaborador</th>
                {dias.map(d => <th key={d.iso}>{d.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {filtrar.map(co => (
                <tr key={co.id}>
                  <td style={{ whiteSpace: 'nowrap', fontWeight: 500 }}>{co.nome}
                    <span className="text-xs text-muted"> {fmtHoras((escalas || []).filter(e => e.colaborador_id === co.id).reduce((a, e) => a + horasDec(e), 0))}</span>
                  </td>
                  {dias.map(d => {
                    const lancs = lancamentosPorColabDia.get(`${co.id}|${d.iso}`) || [];
                    return (
                      <td key={d.iso} style={{ verticalAlign: 'top', minWidth: 110 }}>
                        {lancs.length === 0 && (
                          <button className="btn btn-outline btn-sm" onClick={() => novo(co)}>+</button>
                        )}
                        {lancs.map(e => {
                          const temErro = issues.find(i => i.escala_id === e.id);
                          return (
                            <div key={e.id} className="preview-card" style={{ borderLeftColor: temErro ? '#dc2626' : '#059669' }}>
                              <div className="row" style={{ gap: 4 }}>
                                <span>{e.tipo === 'trabalho' ? `${e.hora_inicio?.slice(0, 5)}-${e.hora_fim?.slice(0, 5)} (int ${e.intervalo_min}min)` : e.tipo}</span>
                                <Button variant="ghost" size="sm" onClick={() => { setEdicao({ ...e }); setDialogAberto(true); }}>✎</Button>
                                <Button variant="ghost" size="sm" onClick={() => { setTroca(e); setNovoColab(''); setTrocaMotivo(''); }}>⇄</Button>
                                <Button variant="ghost" size="sm" onClick={() => remover(e.id)}>🗑</Button>
                              </div>
                            </div>
                          );
                        })}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {filtrar.length === 0 && (
                <tr><td colSpan={10} className="text-muted">Nenhum colaborador encontrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={dialogAberto} onOpenChange={setDialogAberto} title={edicao?.id ? 'Editar lançamento' : 'Novo lançamento'}>
        <div className="form-grid">
          <Field label="Data" required>
            <input type="date" className="input" value={edicao?.data || ''} onChange={e => setEdicao({ ...edicao, data: e.target.value })} />
          </Field>
          <Field label="Tipo">
            <Select value={edicao?.tipo || 'trabalho'} onChange={e => setEdicao({ ...edicao, tipo: e.target.value })}>
              <option value="trabalho">Trabalho</option>
              <option value="folga">Folga</option>
              <option value="curso">Curso</option>
            </Select>
          </Field>
          {(edicao?.tipo || 'trabalho') === 'trabalho' && (
            <>
              <Field label="Hora início">
                <input type="time" className="input" value={edicao?.hora_inicio || ''} onChange={e => setEdicao({ ...edicao, hora_inicio: e.target.value })} />
              </Field>
              <Field label="Hora fim">
                <input type="time" className="input" value={edicao?.hora_fim || ''} onChange={e => setEdicao({ ...edicao, hora_fim: e.target.value })} />
              </Field>
              <Field label="Intervalo mínimo (min)" className="span2">
                <Input type="number" value={Number(edicao?.intervalo_min || 0)} onChange={e => setEdicao({ ...edicao, intervalo_min: Number(e.target.value) })} />
              </Field>
            </>
          )}
          <Field label="Motivo extra" className="span2">
            <Input value={edicao?.motivo_extra || ''} onChange={e => setEdicao({ ...edicao, motivo_extra: e.target.value })} placeholder="Opcional" />
          </Field>
          <Field label="Observações" className="span2">
            <textarea className="textarea" rows={2} value={edicao?.observacoes || ''} onChange={e => setEdicao({ ...edicao, observacoes: e.target.value })} />
          </Field>
        </div>
        <div className="row mt">
          <Button onClick={salvar}>Salvar</Button>
          <Button variant="outline" onClick={() => setDialogAberto(false)}>Cancelar</Button>
        </div>
      </Dialog>

      <Dialog open={!!troca} onOpenChange={v => !v && setTroca(null)} title="Troca de escala">
        <p className="text-sm text-muted mb">
          Originalmente: {troca && (colaboradores || []).find(c => c.id === troca.colaborador_id)?.nome} em {troca?.data}
        </p>
        <Field label="Novo colaborador" required>
          <Select value={novoColab} onChange={e => setNovoColab(e.target.value)}>
            <option value="">Selecione...</option>
            {candidatosTroca.map(c => (
              <option key={c.id} value={c.id} disabled={!c.ok}>{c.nome}{!c.ok ? ` (⚠ ${c.motivo})` : ''}</option>
            ))}
          </Select>
        </Field>
        <Field label="Motivo" className="mt">
          <Input value={trocaMotivo} onChange={e => setTrocaMotivo(e.target.value)} />
        </Field>
        <div className="row mt">
          <Button onClick={efetuarTroca} disabled={!novoColab}>Confirmar troca</Button>
          <Button variant="outline" onClick={() => setTroca(null)}>Cancelar</Button>
        </div>
      </Dialog>
    </div>
  );
}