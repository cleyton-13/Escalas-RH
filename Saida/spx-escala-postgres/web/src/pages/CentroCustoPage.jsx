// /centro-de-custo - unidades + grade da semana com regra fixa de plantão 12h (fiel ao portal)
import { useMemo, useState } from 'react';
import { Card, CardPad, Button, Input, Badge, useApi } from '../ui';
import { semanaDe, validarEscalas } from '../engine';

// Regra fixa embutida no portal para a grade de unidades (plantão 12h)
const REGRA_PLANTAO = {
  limite_semanal: 36, limite_diario: 12, intervalo_min: 60,
  janela_inicio: null, janela_fim: null, dias_bloqueados: [],
  observacoes: 'Plantão 12h é 36h/semana é intervalo mínimo 60min',
};

export default function CentroCustoPage() {
  const [semana, setSemana] = useState(() => {
    const d = new Date();
    const dia = d.getDay();
    d.setDate(d.getDate() + (dia === 0 ? -6 : 1 - dia));
    return d.toISOString().slice(0, 10);
  });
  const [busca, setBusca] = useState('');

  const dias = useMemo(() => semanaDe(new Date(semana)), [semana]);
  const ini = dias[0].iso, fim = dias[6].iso;

  const { data: unidades } = useApi('/api/centros-custo', { params: { ativo: 1 } });
  const { data: colabs } = useApi('/api/colaboradores', { params: { ativo: 1 } });
  const ids = useMemo(() => (colabs || []).filter(c => ['radiologia', 'enfermagem'].includes(c.grupo)).map(c => c.id).join(','), [colabs]);
  const { data: escalas } = useApi('/api/escalas', {
    params: { gte: ini, lte: fim, colaborador_id: ids },
    enabled: ids.length > 0,
    chaveExtra: ini,
  });

  const filtradas = useMemo(() => {
    const s = busca.trim().toLowerCase();
    return s ? (unidades || []).filter(u => u.codigo.toLowerCase().includes(s) || u.descricao.toLowerCase().includes(s)) : unidades || [];
  }, [unidades, busca]);

  const grupo = (colabs || []).filter(c => ['radiologia', 'enfermagem'].includes(c.grupo));
  const issues = useMemo(() => validarEscalas(escalas || [], REGRA_PLANTAO, grupo), [escalas, grupo]);
  const erros = issues.filter(i => i.severity === 'erro');
  const avisos = issues.filter(i => i.severity === 'aviso');

  const porColabData = useMemo(() => {
    const m = new Map();
    (escalas || []).forEach(e => m.set(`${e.colaborador_id}|${e.data}`, [...(m.get(`${e.colaborador_id}|${e.data}`) || []), e]));
    return m;
  }, [escalas]);

  function navegar(semanas) {
    const d = new Date(semana);
    d.setDate(d.getDate() + semanas * 7);
    setSemana(d.toISOString().slice(0, 10));
  }

  return (
    <div className="space-y">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">Centro de Custo</h1>
          <p className="page-sub">Unidades SPX e escala da unidade é {ini} a {fim}</p>
        </div>
        <div className="row">
          <Button variant="outline" size="icon" onClick={() => navegar(-1)}>‹</Button>
          <Button variant="outline" onClick={() => setSemana(new Date().toISOString().slice(0, 10))}>Hoje</Button>
          <Button variant="outline" size="icon" onClick={() => navegar(1)}>›</Button>
        </div>
      </div>

      <CardPad>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="card-title">Unidades / Centros de custo <Badge variant="outline">{filtradas.length}</Badge></div>
          <Input placeholder="Pesquisar por número ou unidade." value={busca} onChange={e => setBusca(e.target.value)} style={{ maxWidth: 280 }} />
        </div>
        <div style={{ maxHeight: 320, overflowY: 'auto', marginTop: 10 }}>
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 110 }}>C. Custo</th>
                <th>Descrição</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 && <tr><td colSpan={2} className="text-muted">Nenhuma unidade encontrada.</td></tr>}
              {filtradas.map(u => (
                <tr key={u.id} style={{ borderBottom: '1px solid #f0f0f2' }}>
                  <td className="mono">{u.codigo}</td>
                  <td>{u.descricao}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardPad>

      <CardPad className="text-sm">
        <div className="row" style={{ gap: 24 }}>
          <span><strong>Regime:</strong> Plantão 12h</span>
          <span><strong>Limite semanal:</strong> {REGRA_PLANTAO.limite_semanal}h</span>
          <span><strong>Limite diário:</strong> {REGRA_PLANTAO.limite_diario}h</span>
          <span><strong>Intervalo mínimo:</strong> {REGRA_PLANTAO.intervalo_min} min</span>
          <span className="text-muted">{REGRA_PLANTAO.observacoes}</span>
        </div>
        {issues.length > 0 && (
          <div className="mt">
            {erros.length > 0 && <div className="issue-danger text-sm"><strong>{erros.length} conflito(s) crítico(s).</strong> {erros.slice(0, 3).map(p => p.mensagem).join(' ')}{erros.length > 3 ? ` (+${erros.length - 3} outros)` : ''}</div>}
            {avisos.length > 0 && <div className="issue-warn text-sm">{avisos.length} aviso(s) na semana.</div>}
          </div>
        )}
      </CardPad>

      <Card pad className="card-pad">
        <div className="table-wrap">
          <table className="tbl" style={{ width: 'max-content', minWidth: '100%' }}>
            <thead>
              <tr>
                <th>Colaborador</th>
                {dias.map(d => <th key={d.iso}>{d.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {grupo.map(co => (
                <tr key={co.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{co.nome}</td>
                  {dias.map(d => {
                    const lancs = porColabData.get(`${co.id}|${d.iso}`) || [];
                    const temErro = lancs.some(e => issues.find(i => i.escala_id === e.id));
                    return (
                      <td key={d.iso}>
                        {lancs.length === 0 && <span className="text-muted">-</span>}
                        {lancs.map(e => (
                          <span key={e.id} className={`preview-card ${temErro ? 'issue-danger' : 'text-muted'}`}>
                            {e.tipo === 'trabalho' ? `${e.hora_inicio?.slice(0, 5)}-${e.hora_fim?.slice(0, 5)}` : e.tipo}
                          </span>
                        ))}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {grupo.length === 0 && <tr><td colSpan={8} className="text-muted">Sem colaboradores de Radiologia/Enfermagem.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}