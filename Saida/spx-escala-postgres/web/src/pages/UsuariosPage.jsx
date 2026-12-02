// /usuarios - criação de usuário, convites por e-mail, papéis e reset de senha (fiel ao portal)
import { useState } from 'react';
import { CardPad, Button, Input, Badge, Table, useApi, useToast, apiSend, invalidar } from '../ui';

export const PERFIS = {
  admin: 'Administrador',
  rh: 'RH (acesso total)',
  gestor: 'Supervisor',
  colaborador: 'Colaborador',
};

const DESCRICOES = {
  admin: 'Acesso total à plataforma.',
  rh: 'Acesso total: escalas, colaboradores, regras, auditoria e usuários.',
  gestor: 'Visualiza tudo, cadastra colaboradores e faz trocas de escala. Não edita regras.',
  colaborador: 'Vê apenas a própria escala.',
};

const OPCOES = ['admin', 'rh', 'gestor', 'colaborador'];

export default function UsuariosPage() {
  const toast = useToast();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [perfil, setPerfil] = useState('gestor');

  const { data: usuarios, refetch: refUsuarios } = useApi('/api/usuarios');
  const { data: convites, refetch: refConvites } = useApi('/api/convites');

  async function criarUsuario() {
    try {
      const r = await apiSend('/api/usuarios', 'POST', { nome, email, role: perfil });
      toast.success(`Usuário criado. Senha padrão: ${r.senha} (troca obrigatória no 1º acesso).`);
      setNome(''); setEmail(''); setPerfil('gestor');
      invalidar(['/api/usuarios']);
      refUsuarios();
    } catch (e) { toast.error(e.message); }
  }

  async function resetSenha(id) {
    try {
      const r = await apiSend(`/api/usuarios/${id}/reset-senha`, 'POST', {});
      toast.success(`Senha redefinida para ${r.senha}. O usuário trocará no próximo acesso.`);
    } catch (e) { toast.error(e.message); }
  }

  async function alterarPerfil(userId, role) {
    try {
      await apiSend(`/api/usuarios/${userId}/role`, 'PUT', { role });
      toast.success('Perfil atualizado.');
      invalidar(['/api/usuarios']);
      refUsuarios();
    } catch (e) { toast.error(e.message); }
  }

  async function salvarConvite() {
    try {
      await apiSend('/api/convites', 'POST', { email, role: perfil });
      toast.success('Convite salvo. Ao se cadastrar, o usuário já entra com esse perfil.');
      setEmail('');
      invalidar(['/api/convites']);
      refConvites();
    } catch (e) { toast.error(e.message); }
  }

  async function removerConvite(id) {
    try {
      await apiSend(`/api/convites/${id}`, 'DELETE');
      toast.success('Convite removido.');
      invalidar(['/api/convites']);
      refConvites();
    } catch (e) { toast.error(e.message); }
  }

  return (
    <div className="space-y">
      <div>
        <h1 className="page-title">Usuários e perfis</h1>
        <p className="page-sub">Defina o nível de acesso de cada usuário. RH tem acesso total à plataforma; Supervisores gerenciam escalas e colaboradores; Colaboradores só veem a própria escala.</p>
      </div>

      <CardPad>
        <div className="card-title">Criar usuário com senha padrão</div>
        <p className="text-sm text-muted mb">
          A conta é criada já ativa com a senha padrão do sistema (exibida ao criar). No primeiro acesso o usuário é obrigado a trocar a senha.
        </p>
        <div className="row">
          <Input placeholder="Nome completo" value={nome} onChange={e => setNome(e.target.value)} style={{ maxWidth: 220 }} />
          <Input placeholder="email@spximagem.com.br" value={email} onChange={e => setEmail(e.target.value)} style={{ maxWidth: 260 }} />
          {OPCOES.map(o => (
            <Button key={o} size="sm" variant={perfil === o ? 'primary' : 'outline'} onClick={() => setPerfil(o)}>{PERFIS[o]}</Button>
          ))}
          <Button size="sm" onClick={criarUsuario} disabled={!nome || !email.includes('@')}>Criar usuário</Button>
        </div>
      </CardPad>

      <CardPad>
        <div className="card-title">Criar acesso (convite por e-mail)</div>
        <p className="text-sm text-muted mb">
          Cadastre o e-mail e o perfil. Quando a pessoa criar a conta em /auth com esse e-mail, o perfil é aplicado automaticamente.
        </p>
        <div className="row">
          <Input placeholder="email@spximagem.com.br" value={email} onChange={e => setEmail(e.target.value)} style={{ maxWidth: 260 }} />
          {OPCOES.map(o => (
            <Button key={o} size="sm" variant={perfil === o ? 'primary' : 'outline'} onClick={() => setPerfil(o)}>{PERFIS[o]}</Button>
          ))}
          <Button size="sm" onClick={salvarConvite} disabled={!email.includes('@')}>Salvar convite</Button>
        </div>
        {(convites || []).length > 0 && (
          <div className="divider" />
        )}
        {(convites || []).map(c => (
          <div key={c.id} className="row" style={{ justifyContent: 'space-between', padding: '8px 0' }}>
            <span style={{ fontSize: 14 }}>{c.email}</span>
            <div className="row">
              <Badge variant="outline">{PERFIS[c.role] || c.role}</Badge>
              <Button variant="ghost" size="sm" onClick={() => removerConvite(c.id)}>🗑</Button>
            </div>
          </div>
        ))}
        {(convites || []).length === 0 && <p className="text-sm text-muted mt">Nenhum convite cadastrado.</p>}
      </CardPad>

      <CardPad>
        <div className="card-title">Legenda de perfis</div>
        <div className="grid grid-2 mt">
          {OPCOES.map(o => (
            <div key={o} className="row" style={{ fontSize: 14, gap: 8 }}>
              <Badge variant="outline">{PERFIS[o]}</Badge>
              <span className="text-muted text-sm">{DESCRICOES[o]}</span>
            </div>
          ))}
        </div>
      </CardPad>

      <CardPad>
        <div className="card-title">Usuários cadastrados</div>
        <div className="mt">
          <Table
            head={['Nome', 'E-mail', 'Perfil', 'Ações']}
            rows={usuarios || []}
            empty="Nenhum usuário encontrado."
            render={u => {
              const principal = (u.roles || [])[0] || 'colaborador';
              return (
                <>
                  <td style={{ fontWeight: 500 }}>{u.nome}</td>
                  <td className="text-xs text-muted">{u.email}</td>
                  <td><Badge variant="outline">{PERFIS[principal] || principal}</Badge></td>
                  <td>
                    <div className="row">
                      {OPCOES.filter(o => o !== 'admin' || principal === 'admin').map(o => (
                        <Button key={o} size="sm" variant={principal === o ? 'primary' : 'outline'}
                          disabled={principal === o} onClick={() => alterarPerfil(u.id, o)}>{PERFIS[o]}</Button>
                      ))}
                      <Button size="sm" variant="ghost" onClick={() => resetSenha(u.id)} title="Redefinir para a senha padrão">🔑 Senha padrão</Button>
                    </div>
                  </td>
                </>
              );
            }}
          />
        </div>
      </CardPad>
    </div>
  );
}