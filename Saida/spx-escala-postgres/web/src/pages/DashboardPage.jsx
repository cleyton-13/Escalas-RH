// /dashboard - resumo semanal por grupo (fiel ao portal)
import { useState } from 'react';
import { CardPad, Badge, useApi, GRUPOS } from '../ui';
import { fmtHoras } from '../engine';

function hojeInicio() {
  const d = new Date();
  const dia = d.getDay();
  d.setDate(d.getDate() + (dia === 0 ? -6 : 1 - dia));
  return d.toISOString().slice(0, 10);
}

export default function DashboardPage() {
  const [semana, setSemana] = useState(hojeInicio());
  const { data, loading } = useApi('/api/dashboard', { params: { semana } });

  if (loading || !data) return <p className="text-muted">Carregando.</p>;

  return (
    <div className="space-y">
      <div>
        <h1 className="page-title">Dashboard</h1>
        <p className="page-sub">Semana de {data.semana.inicio} a {data.semana.fim}.</p>
      </div>

      <div className="grid grid-4">
        <CardPad>
          <div className="text-muted text-sm">Colaboradores ativos</div>
          <div className="font-bold" style={{ fontSize: 24 }}>{data.totalColaboradores}</div>
        </CardPad>
        <CardPad>
          <div className="text-muted text-sm">Horas escaladas</div>
          <div className="font-bold" style={{ fontSize: 24 }}>{fmtHoras(data.totalHoras)}</div>
        </CardPad>
        <CardPad>
          <div className="text-muted text-sm">Conflitos críticos</div>
          <div className="font-bold" style={{ fontSize: 24, color: data.conflitosCriticos > 0 ? '#dc2626' : undefined }}>{data.conflitosCriticos}</div>
        </CardPad>
        <CardPad>
          <div className="text-muted text-sm">Avisos</div>
          <div className="font-bold" style={{ fontSize: 24, color: data.avisos > 0 ? '#b45309' : undefined }}>{data.avisos}</div>
        </CardPad>
      </div>

      <div className="grid grid-2">
        {data.grupos.map(g => {
          const erros = g.issues.filter(i => i.severity === 'erro').length;
          const avisos = g.issues.filter(i => i.severity === 'aviso').length;
          const pct = g.contratadas ? Math.min(100, (g.horas / g.contratadas) * 100) : 0;
          return (
            <CardPad key={g.grupo.value}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="card-title">{g.grupo.label}</div>
                <div className="row">
                  {erros > 0 && <Badge tone="danger">{erros} erro(s)</Badge>}
                  {avisos > 0 && <Badge tone="warn">{avisos} aviso(s)</Badge>}
                  {erros === 0 && avisos === 0 && <Badge tone="ok">OK</Badge>}
                </div>
              </div>
              <div className="text-sm text-muted">{g.cols} colaborador(es) — {g.regra?.limite_semanal ?? '-'}h/semana por regra</div>
              <div className="divider" />
              <div className="small-stat"><span>Realizadas</span><span className="font-bold">{fmtHoras(g.horas)}</span></div>
              <div className="small-stat"><span>Contratadas</span><span>{fmtHoras(g.contratadas)}</span></div>
              <div className="bar"><div style={{ width: `${pct}%` }} /></div>
              <div className="small-stat mt"><span>Conflitos</span><span className={erros ? 'issue-danger' : ''}>{erros}</span></div>
              <div className="small-stat"><span>Avisos</span><span className={avisos ? 'issue-warn' : ''}>{avisos}</span></div>
            </CardPad>
          );
        })}
      </div>
    </div>
  );
}