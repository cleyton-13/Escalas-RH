// /minha-escala - colaborador vê apenas a própria escala semanal (fiel ao portal)
import { useMemo, useState } from 'react';
import { Card, useApi, useAuth } from '../ui';
import { semanaDe, fmtHoras, horasDec } from '../engine';

export default function MinhaEscalaPage() {
  const { user } = useAuth();
  const [semana, setSemana] = useState(() => {
    const d = new Date();
    const dia = d.getDay();
    d.setDate(d.getDate() + (dia === 0 ? -6 : 1 - dia));
    return d.toISOString().slice(0, 10);
  });

  const dias = useMemo(() => semanaDe(new Date(semana)), [semana]);
  const ini = dias[0].iso, fim = dias[6].iso;

  const { data } = useApi('/api/minha-escala', {
    params: { gte: ini, lte: fim },
    enabled: !!user,
    chaveExtra: `${ini}`,
  });

  const colab = data?.colab || null;
  const escalas = data?.escalas || [];
  const total = escalas.reduce((a, e) => a + horasDec(e), 0);

  function navegar(semanas) {
    const d = new Date(semana);
    d.setDate(d.getDate() + semanas * 7);
    setSemana(d.toISOString().slice(0, 10));
  }

  return (
    <div className="space-y">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">Minha escala</h1>
          <p className="page-sub">{ini} a {fim}</p>
        </div>
        <div className="row">
          <Button variant="outline" size="icon" onClick={() => navegar(-1)}>‹</Button>
          <Button variant="outline" size="icon" onClick={() => navegar(1)}>›</Button>
        </div>
      </div>

      {!colab && (
        <Card className="card-pad text-sm text-muted">
          Seu usuário ainda não está vinculado a um cadastro de colaborador. Solicite ao RH.
        </Card>
      )}

      {colab && (
        <Card className="card-pad">
          <div className="text-sm">{colab.nome} - {colab.horas_contratadas}h/semana</div>
          <div className="divider" />
          {dias.map(d => {
            const lancs = escalas.filter(e => e.data === d.iso);
            return (
              <div key={d.iso} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f0f2' }}>
                <span style={{ fontSize: 14 }}>{d.label}</span>
                <span style={{ fontSize: 14, textAlign: 'right' }}>
                  {lancs.length === 0 && <span className="text-muted">-</span>}
                  {lancs.map(e => (
                    <div key={e.id}>
                      {e.tipo === 'trabalho' ? `${e.hora_inicio?.slice(0, 5)}-${e.hora_fim?.slice(0, 5)} (int ${e.intervalo_min}min)` : e.tipo}
                    </div>
                  ))}
                </span>
              </div>
            );
          })}
          <div className="row" style={{ justifyContent: 'space-between', paddingTop: 10, fontWeight: 600 }}>
            <span>Total da semana</span>
            <span>{fmtHoras(total)}</span>
          </div>
        </Card>
      )}
    </div>
  );
}

import { Button } from '../ui';