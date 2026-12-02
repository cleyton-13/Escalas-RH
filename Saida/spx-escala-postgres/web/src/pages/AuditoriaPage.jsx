// /auditoria - histórico das últimas 1000 alterações com exportação (fiel ao portal)
import { useState } from 'react';
import * as XLSX from 'xlsx';
import { CardPad, Button, Input, Table, useApi, useToast } from '../ui';

function downloadCSV(linhas, nome) {
  const cab = Object.keys(linhas[0] || {});
  const csv = [cab.join(';'), ...linhas.map(l => cab.map(k => String(l[k] ?? '').replace(/;/g, ',')).join(';'))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${nome}.csv`;
  a.click();
}

export default function AuditoriaPage() {
  const toast = useToast();
  const [busca, setBusca] = useState('');
  const { data: registros } = useApi('/api/auditoria', { params: { busca } });

  const lista = registros || [];

  function exportar(tipo) {
    if (lista.length === 0) return toast.info('Sem registros para exportar.');
    const linhas = lista.map(a => ({
      Quando: new Date(a.created_at + (a.created_at.endsWith('Z') ? '' : 'Z')).toLocaleString('pt-BR'),
      Entidade: a.entidade,
      'ID Entidade': a.entidade_id ?? '',
      Ação: a.acao,
      'Usuário ID': a.usuario_id ?? '',
      Antes: a.antes ? JSON.stringify(a.antes) : '',
      Depois: a.depois ? JSON.stringify(a.depois) : '',
    }));
    const nome = `spx-auditoria-${new Date().toISOString().slice(0, 10)}`;
    if (tipo === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(linhas);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Auditoria');
      XLSX.writeFile(wb, `${nome}.xlsx`);
    } else {
      downloadCSV(linhas, nome);
    }
    toast.success(`Auditoria exportada (${linhas.length} registros).`);
  }

  return (
    <div className="space-y">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">Auditoria</h1>
          <p className="page-sub">Histórico das últimas 1000 alterações. {lista.length} exibindo.</p>
        </div>
        <div className="row">
          <Button onClick={() => exportar('xlsx')}>XLSX</Button>
          <Button variant="outline" onClick={() => exportar('csv')}>CSV</Button>
        </div>
      </div>

      <Input placeholder="Buscar por entidade, ação ou usuário..." value={busca} onChange={e => setBusca(e.target.value)} style={{ maxWidth: 420 }} />

      <CardPad>
        <Table
          head={['Quando', 'Entidade', 'Ação', 'Usuário']}
          rows={lista}
          empty="Sem registros."
          render={a => (
            <>
              <td>{new Date(a.created_at + (a.created_at.endsWith('Z') ? '' : 'Z')).toLocaleString('pt-BR')}</td>
              <td>{a.entidade}</td>
              <td>{a.acao}</td>
              <td className="font-mono text-xs">{String(a.usuario_id || '').slice(0, 8)}</td>
            </>
          )}
        />
      </CardPad>
    </div>
  );
}