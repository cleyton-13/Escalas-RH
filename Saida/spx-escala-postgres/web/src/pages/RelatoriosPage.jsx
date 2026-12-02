// /relatorios - filtros, escala detalhada e resumo por colaborador, export XLSX/CSV (fiel ao portal)
import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { CardPad, Button, Input, Select, Table, useApi, useToast } from '../ui';
import { fmtHoras, horasDec } from '../engine';
import { GRUPOS } from '../ui';

const hoje = () => new Date().toISOString().slice(0, 10);
const mesAtras = () => new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);

function downloadCSV(linhas, nome) {
  const cab = Object.keys(linhas[0] || {});
  const csv = [cab.join(';'), ...linhas.map(l => cab.map(k => String(l[k] ?? '').replace(/;/g, ',')).join(';'))].join('\n');
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${nome}.csv`;
  a.click();
}

export default function RelatoriosPage() {
  const toast = useToast();
  const [inicio, setInicio] = useState(mesAtras());
  const [fim, setFim] = useState(hoje());
  const [grupo, setGrupo] = useState('todos');

  const { data, loading } = useApi('/api/relatorios', { params: { inicio, fim, grupo } });

  const detalhado = data?.detalhado || [];
  const resumo = data?.resumo || [];

  function exportar(tipoArquivo, relatorio) {
    const linhas = relatorio === 'detalhado' ? detalhado : resumo;
    if (linhas.length === 0) return toast.info('Nenhum dado no período selecionado.');
    const nome = `spx-escala-${relatorio}-${inicio}_a_${fim}`;
    if (tipoArquivo === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(linhas);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, relatorio === 'detalhado' ? 'Escala' : 'Resumo');
      XLSX.writeFile(wb, `${nome}.xlsx`);
    } else {
      downloadCSV(linhas, nome);
    }
    toast.success(`Relatório exportado (${linhas.length} linhas).`);
  }

  return (
    <div className="space-y">
      <div>
        <h1 className="page-title">Relatórios</h1>
        <p className="page-sub">Exporte escalas e resumo de horas por colaborador em XLSX ou CSV.</p>
      </div>

      <CardPad>
        <div className="card-title">Filtros</div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))', alignItems: 'end' }}>
          <div>
            <div className="label">Início</div>
            <Input type="date" value={inicio} onChange={e => setInicio(e.target.value)} />
          </div>
          <div>
            <div className="label">Fim</div>
            <Input type="date" value={fim} onChange={e => setFim(e.target.value)} />
          </div>
          <div>
            <div className="label">Grupo</div>
            <Select value={grupo} onChange={e => setGrupo(e.target.value)}>
              <option value="todos">Todos</option>
              {GRUPOS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
            </Select>
          </div>
          <div className="text-sm text-muted">{detalhado.length} lançamentos — {resumo.length} colaboradores</div>
        </div>
      </CardPad>

      <CardPad>
        <div className="card-title">Escala detalhada</div>
        <p className="text-sm text-muted mb">Um lançamento por linha: colaborador, data, tipo, horários, intervalo e horas.</p>
        <div className="row mb">
          <Button onClick={() => exportar('xlsx', 'detalhado')}>XLSX detalhado</Button>
          <Button variant="outline" onClick={() => exportar('csv', 'detalhado')}>CSV detalhado</Button>
        </div>
        {loading ? <p className="text-muted">Carregando.</p> : (
          <Table
            head={['Data', 'Colaborador', 'Grupo', 'Tipo', 'Hora início', 'Hora fim', 'Intervalo (min)', 'Horas trabalhadas', 'Observações']}
            rows={detalhado}
            render={l => (
              <>
                <td>{l.Data}</td>
                <td>{l.Colaborador}</td>
                <td>{l.Grupo}</td>
                <td>{l.Tipo}</td>
                <td>{l['Hora início']}</td>
                <td>{l['Hora fim']}</td>
                <td>{l['Intervalo (min)']}</td>
                <td>{fmtHoras(l['Horas trabalhadas'])}</td>
                <td className="text-xs text-muted">{l.Observações}</td>
              </>
            )}
          />
        )}
      </CardPad>

      <CardPad>
        <div className="card-title">Resumo por colaborador</div>
        <p className="text-sm text-muted mb">Horas no período, dias trabalhados, folgas e cursos.</p>
        <div className="row mb">
          <Button onClick={() => exportar('xlsx', 'resumo')}>XLSX resumo</Button>
          <Button variant="outline" onClick={() => exportar('csv', 'resumo')}>CSV resumo</Button>
        </div>
        {loading ? <p className="text-muted">Carregando.</p> : (
          <Table
            head={['Colaborador', 'Grupo', 'Contratadas (h/sem)', 'Horas no período', 'Dias trabalhados', 'Folgas', 'Cursos', 'Ativo']}
            rows={resumo}
            render={l => (
              <>
                <td>{l.Colaborador}</td>
                <td>{l.Grupo}</td>
                <td>{l['Contratadas (h/sem)']}</td>
                <td>{fmtHoras(l['Horas no período'])}</td>
                <td>{l['Dias trabalhados']}</td>
                <td>{l.Folgas}</td>
                <td>{l.Cursos}</td>
                <td>{l.Ativo}</td>
              </>
            )}
          />
        )}
      </CardPad>
    </div>
  );
}