// /importar - importação de escala via planilha/CSV (parser local, substitui a IA remota)
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { CardPad, Button, Input, Select, Badge, Table, useApi, useToast, apiSend, authHeaders, invalidar } from '../ui';

export default function ImportarPage() {
  const toast = useToast();
  const fileRef = useRef(null);
  const [arquivo, setArquivo] = useState('');
  const [linhas, setLinhas] = useState(null);
  const [substituir, setSubstituir] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const { data: colaboradores, refetch } = useApi('/api/colaboradores', { params: { ativo: 1 } });

  function lerArquivo(file) {
    setArquivo(file.name);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dados = new Uint8Array(reader.result);
        const wb = XLSX.read(dados, { type: 'array' });
        const texto = wb.SheetNames.map(nome => `### Planilha: ${nome}\n${XLSX.utils.sheet_to_csv(wb.Sheets[nome], { FS: ';' })}`).join('\n');
        await analisar(texto);
      } catch (e) {
        toast.error('Não foi possível ler o arquivo. Use CSV ou Excel.');
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function analisar(texto) {
    setOcupado(true);
    try {
      const r = await fetch('/api/importar/analisar', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ texto, nomesConhecidos: (colaboradores || []).map(c => c.nome) }),
      });
      if (!r.ok) throw new Error((await r.json()).message || 'Falha ao analisar a escala.');
      const { linhas: resultado } = await r.json();
      setLinhas(resultado);
      if (resultado.length === 0) toast.error('Nenhum lançamento identificado. Verifique o formato da planilha.');
      else toast.success(`${resultado.length} lançamento(s) identificado(s). Revise antes de salvar.`);
    } catch (e) {
      toast.error(e.message);
    } finally { setOcupado(false); }
  }

  async function salvar() {
    const comMapa = (linhas || []).filter(l => l.colaborador_id);
    if (comMapa.length === 0) return toast.error('Nenhuma linha com colaborador definido.');
    setOcupado(true);
    try {
      const { inseridas, ignoradas } = await apiSend('/api/importar/salvar', 'POST', { linhas: comMapa, substituir });
      invalidar(['/api/escalas', '/api/dashboard', '/api/relatorios']);
      refetch();
      if (inseridas === 0) toast.info(`Nada novo para cadastrar ${ignoradas ? `- ${ignoradas} duplicados ignorados` : ''}.`);
      else toast.success(`${inseridas} lançamentos cadastrados${ignoradas ? ` - ${ignoradas} duplicados ignorados` : ''}.`);
      setLinhas(null);
      setArquivo('');
    } catch (e) {
      toast.error(e.message || 'Falha ao salvar as escalas.');
    } finally { setOcupado(false); }
  }

  function editar(idx, campo, valor) {
    setLinhas(lista => lista.map((l, i) => i === idx ? { ...l, [campo]: valor } : l));
  }

  const comColaborador = (linhas || []).filter(l => l.colaborador_id).length;

  return (
    <div className="space-y">
      <div>
        <h1 className="page-title">Importar escala</h1>
        <p className="page-sub">Envie a planilha (Excel/CSV). O sistema local analisa, mapeia os colaboradores e cadastra os lançamentos.</p>
      </div>

      <CardPad>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" hidden
          onChange={e => e.target.files[0] && lerArquivo(e.target.files[0])} />
        <div className="dropzone" onClick={() => fileRef.current.click()}>
          {arquivo ? <div><strong>{arquivo}</strong></div> : <div><strong>Clique para selecionar</strong><div className="text-sm">Formatos aceitos: .xlsx, .xls, .csv, .tsv</div></div>}
        </div>
        <p className="text-xs text-muted mt">
          Formato esperado: data;hora_inicio;hora_fim;nome (ex.: 10/08/2026;08:00;12:00;Maria da Silva). Colunas opcionais: tipo (trabalho|folga|curso), intervalo (min).
        </p>
        <div className="row mt">
          <label className="row" style={{ fontSize: 14 }}>
            <input type="checkbox" checked={substituir} onChange={e => setSubstituir(e.target.checked)} />
            Substituir lançamentos já existentes no período
          </label>
        </div>
      </CardPad>

      {linhas && (
        <CardPad>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="card-title">{linhas.length} lançamentos identificados — {comColaborador} com colaborador definido</div>
            <div className="row">
              <Button onClick={salvar} disabled={ocupado || comColaborador === 0}>Salvar escalas</Button>
              <Button variant="outline" onClick={() => setLinhas(null)}>Descartar</Button>
            </div>
          </div>
          <p className="text-sm text-muted mt">
            Formato da planilha: <span className="mono">data;hora_inicio;hora_fim;nome[;tipo[;intervalo]]</span>. Ex.: <span className="mono">10/08/2026;08:00;12:00;Maria da Silva;trabalho;60</span>
          </p>
          <div className="mt">
            <Table
              head={['Nome', 'Colaborador', 'Data', 'Início', 'Fim', 'Intervalo', 'Tipo', 'Status']}
              rows={linhas}
              empty="Nenhum lançamento."
              render={(l, i) => (
                <>
                  <td>
                    <Input style={{ minWidth: 170 }} value={l.nome} onChange={e => editar(i, 'nome', e.target.value)} />
                  </td>
                  <td>
                    <Select value={l.colaborador_id || ''} onChange={e => editar(i, 'colaborador_id', e.target.value)} style={{ minWidth: 180 }}>
                      <option value="">Sem vínculo</option>
                      {(colaboradores || []).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </Select>
                  </td>
                  <td>
                    <Input style={{ minWidth: 120 }} value={l.data} onChange={e => editar(i, 'data', e.target.value)} />
                  </td>
                  <td><Input style={{ maxWidth: 90 }} type={l.tipo === 'trabalho' ? 'time' : 'text'} disabled={l.tipo !== 'trabalho'} value={l.hora_inicio || ''} onChange={e => editar(i, 'hora_inicio', e.target.value)} /></td>
                  <td><Input style={{ maxWidth: 90 }} type={l.tipo === 'trabalho' ? 'time' : 'text'} disabled={l.tipo !== 'trabalho'} value={l.hora_fim || ''} onChange={e => editar(i, 'hora_fim', e.target.value)} /></td>
                  <td><Input style={{ maxWidth: 80 }} type="number" value={Number(l.intervalo_min || 0)} onChange={e => editar(i, 'intervalo_min', Number(e.target.value))} /></td>
                  <td>
                    <Select value={l.tipo || 'trabalho'} onChange={e => editar(i, 'tipo', e.target.value)} style={{ maxWidth: 110 }}>
                      <option value="trabalho">Trabalho</option>
                      <option value="folga">Folga</option>
                      <option value="curso">Curso</option>
                    </Select>
                  </td>
                  <td>{l.colaborador_id ? <Badge tone="ok">Map</Badge> : <Badge>Sem vínculo</Badge>}</td>
                </>
              )}
            />
          </div>
        </CardPad>
      )}
    </div>
  );
}