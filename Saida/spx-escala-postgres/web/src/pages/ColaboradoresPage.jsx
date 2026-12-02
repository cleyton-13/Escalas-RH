// /colaboradores - CRUD completo com filtros (fiel ao portal)
import { useState } from 'react';
import { CardPad, Button, Input, Select, Badge, Dialog, Field, Table, useApi, useToast, apiSend, invalidar, GRUPOS } from '../ui';

const VAZIO = {
  nome: '', cpf: '', matricula: '', grupo: 'atendente', turno_preferencial: '',
  horas_contratadas: 44, email: '', telefone: '', observacoes: '', ativo: true, centro_custo_id: '',
};

export default function ColaboradoresPage() {
  const toast = useToast();
  const [grupoFiltro, setGrupoFiltro] = useState('todos');
  const [busca, setBusca] = useState('');
  const [edicao, setEdicao] = useState(null);
  const [aberto, setAberto] = useState(false);

  const { data: colaboradores, refetch } = useApi('/api/colaboradores');
  const { data: centros } = useApi('/api/centros-custo', { params: { ativo: 1 } });

  const filtrados = (colaboradores || []).filter(c => {
    const okGrupo = grupoFiltro === 'todos' || c.grupo === grupoFiltro;
    const s = busca.trim().toLowerCase();
    const okBusca = s === '' || c.nome.toLowerCase().includes(s) || String(c.matricula || '').includes(s);
    return okGrupo && okBusca;
  });

  function nomeCentro(id) {
    const cc = (centros || []).find(c => c.id === id);
    return cc ? `${cc.codigo} - ${cc.descricao}` : '-';
  }

  async function salvar() {
    try {
      const payload = { ...edicao, horas_contratadas: Number(edicao.horas_contratadas) || 0, centro_custo_id: edicao.centro_custo_id || null };
      if (edicao.id) {
        await apiSend(`/api/colaboradores/${edicao.id}`, 'PUT', payload);
      } else {
        await apiSend('/api/colaboradores', 'POST', payload);
      }
      toast.success('Colaborador salvo.');
      setAberto(false);
      invalidar(['/api/colaboradores']);
      refetch();
    } catch (e) { toast.error(e.message ?? 'Erro ao salvar'); }
  }

  async function remover(c) {
    if (!confirm(`Remover ${c.nome}?`)) return;
    try {
      await apiSend(`/api/colaboradores/${c.id}`, 'DELETE');
      toast.success('Colaborador removido.');
      invalidar(['/api/colaboradores']);
      refetch();
    } catch (e) { toast.error(e.message); }
  }

  return (
    <div className="space-y">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1 className="page-title">Colaboradores</h1>
          <p className="page-sub">{(colaboradores || []).length} cadastrados</p>
        </div>
        <Button onClick={() => { setEdicao({ ...VAZIO }); setAberto(true); }}>+ Novo</Button>
      </div>

      <div className="row">
        <Input placeholder="Buscar por nome ou matrícula." value={busca} onChange={e => setBusca(e.target.value)} style={{ maxWidth: 300 }} />
        <Select value={grupoFiltro} onChange={e => setGrupoFiltro(e.target.value)} style={{ maxWidth: 220 }}>
          <option value="todos">Todos os grupos</option>
          {GRUPOS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
        </Select>
      </div>

      <CardPad>
        <Table
          head={['Nome', 'Matrícula', 'Grupo', 'Centro de custo', 'Horas contratadas', 'Status', 'Ações']}
          rows={filtrados}
          empty="Nenhum colaborador encontrado."
          render={c => (
            <>
              <td style={{ fontWeight: 500 }}>{c.nome}</td>
              <td>{c.matricula ?? '-'}</td>
              <td><Badge variant="outline">{c.grupo}</Badge></td>
              <td className="text-xs text-muted">{nomeCentro(c.centro_custo_id)}</td>
              <td>{c.horas_contratadas}h</td>
              <td>{c.ativo ? <Badge tone="ok">Ativo</Badge> : <Badge>Inativo</Badge>}</td>
              <td>
                <div className="row">
                  <Button variant="ghost" size="sm" onClick={() => { setEdicao({ ...c }); setAberto(true); }}>✎</Button>
                  <Button variant="ghost" size="sm" onClick={() => remover(c)}>🗑</Button>
                </div>
              </td>
            </>
          )}
        />
      </CardPad>

      <Dialog open={aberto} onOpenChange={setAberto} title={edicao?.id ? 'Editar colaborador' : 'Novo colaborador'} wide>
        <div className="form-grid">
          <Field label="Nome" required className="span2">
            <Input required value={edicao?.nome || ''} onChange={e => setEdicao({ ...edicao, nome: e.target.value })} />
          </Field>
          <Field label="CPF">
            <Input value={edicao?.cpf || ''} onChange={e => setEdicao({ ...edicao, cpf: e.target.value })} />
          </Field>
          <Field label="Matrícula">
            <Input value={edicao?.matricula || ''} onChange={e => setEdicao({ ...edicao, matricula: e.target.value })} />
          </Field>
          <Field label="Grupo" required>
            <Select value={edicao?.grupo || 'atendente'} onChange={e => setEdicao({ ...edicao, grupo: e.target.value })}>
              {GRUPOS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
            </Select>
          </Field>
          <Field label="Turno preferencial">
            <Input value={edicao?.turno_preferencial || ''} onChange={e => setEdicao({ ...edicao, turno_preferencial: e.target.value })} />
          </Field>
          <Field label="Horas contratadas (semana)">
            <Input type="number" value={edicao?.horas_contratadas || 0} onChange={e => setEdicao({ ...edicao, horas_contratadas: Number(e.target.value) || 0 })} />
          </Field>
          <Field label="Centro de custo">
            <Select value={edicao?.centro_custo_id || ''} onChange={e => setEdicao({ ...edicao, centro_custo_id: e.target.value })}>
              <option value="">Sem centro de custo</option>
              {(centros || []).map(cc => <option key={cc.id} value={cc.id}>{cc.codigo} - {cc.descricao}</option>)}
            </Select>
          </Field>
          <Field label="E-mail">
            <Input type="email" value={edicao?.email || ''} onChange={e => setEdicao({ ...edicao, email: e.target.value })} />
          </Field>
          <Field label="Telefone">
            <Input value={edicao?.telefone || ''} onChange={e => setEdicao({ ...edicao, telefone: e.target.value })} />
          </Field>
          <Field label="Observações" className="span2">
            <textarea className="textarea" rows={2} value={edicao?.observacoes || ''} onChange={e => setEdicao({ ...edicao, observacoes: e.target.value })} />
          </Field>
          <Field label="Ativo" className="span2">
            <select className="select" value={edicao?.ativo ? '1' : '0'} onChange={e => setEdicao({ ...edicao, ativo: e.target.value === '1' })}>
              <option value="1">Ativo</option>
              <option value="0">Inativo</option>
            </select>
          </Field>
        </div>
        <div className="row mt">
          <Button onClick={salvar}>Salvar</Button>
          <Button variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
        </div>
      </Dialog>
    </div>
  );
}