// API local replicando o contrato do portal (antiga API Supabase) - agora sobre Postgres (driver `pg`)
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { pool, verificarSenha, hashSenha } = require('./db');
const engine = require('./engine');

const SENHA_PADRAO = process.env.SENHA_PADRAO;
if (!SENHA_PADRAO) {
  throw new Error('SENHA_PADRAO não definida. Configure server/.env (veja server/.env.example).');
}

const app = express();
app.use(express.json({ limit: '25mb' }));

// ---------------- Helpers de acesso a dados ----------------
const all = async (sql, params = []) => (await pool.query(sql, params)).rows;
const one = async (sql, params = []) => (await pool.query(sql, params)).rows[0];
const run = async (sql, params = []) => pool.query(sql, params);

// Encapsula rotas assíncronas para que erros caiam no middleware de erro (Express 4 não faz isso sozinho)
const ah = fn => (req, res, next) => fn(req, res, next).catch(next);

// ---------------- Helpers ----------------
const agora = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();

async function regAuditoria(entidade, entidadeId, acao, usuarioId, antes, depois) {
  await run(
    'INSERT INTO auditoria (id, entidade, entidade_id, acao, usuario_id, antes, depois, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [uuid(), entidade, entidadeId, acao, usuarioId, antes ? JSON.stringify(antes) : null, depois ? JSON.stringify(depois) : null, agora()]
  );
}

function formatarEscala(row) {
  return { ...row, intervalo_min: Number(row.intervalo_min || 0) };
}

function paraBooleano(v) {
  return v === '1' || v === 1 || v === true || v === 'true';
}

// ---------------- Sessões (memória) ----------------
const sessoes = new Map(); // token -> userId
const TTL_SESSAO = 1000 * 60 * 60 * 12;

// ---------------- Middlewares ----------------
async function autenticar(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '').trim();
    const userId = sessoes.get(token);
    if (!userId) return res.status(401).json({ message: 'Não autenticado.' });
    const user = await one('SELECT id, email FROM auth_users WHERE id = $1', [userId]);
    if (!user) return res.status(401).json({ message: 'Usuário não encontrado.' });
    const profile = await one('SELECT * FROM profiles WHERE id = $1', [userId]);
    const roles = (await all('SELECT role FROM user_roles WHERE user_id = $1', [userId])).map(r => r.role);
    req.user = {
      id: userId,
      email: user.email,
      nome: profile?.nome || '',
      senha_temporaria: !!profile?.senha_temporaria,
      roles,
      token,
    };
    next();
  } catch (err) {
    next(err);
  }
}

function exigirRoles(...roles) {
  return (req, res, next) => {
    if (!req.user.roles.some(r => roles.includes(r))) {
      return res.status(403).json({ message: 'Acesso negado para este perfil.' });
    }
    next();
  };
}

// ---------------- Auth ----------------
app.post('/api/auth/login', ah(async (req, res) => {
  const { email, senha } = req.body || {};
  const user = await one('SELECT * FROM auth_users WHERE email = $1', [String(email || '').trim().toLowerCase()]);
  if (!user || !verificarSenha(senha || '', user.senha_hash)) {
    return res.status(401).json({ message: 'E-mail ou senha inválidos.' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  sessoes.set(token, user.id);
  const profile = await one('SELECT * FROM profiles WHERE id = $1', [user.id]);
  const roles = (await all('SELECT role FROM user_roles WHERE user_id = $1', [user.id])).map(r => r.role);
  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      nome: profile?.nome || '',
      senha_temporaria: !!profile?.senha_temporaria,
      roles,
    },
  });
}));

app.post('/api/auth/logout', autenticar, (req, res) => {
  sessoes.delete(req.user.token);
  res.json({ ok: true });
});

app.get('/api/auth/me', autenticar, (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/trocar-senha', autenticar, ah(async (req, res) => {
  const { senhaNova } = req.body || {};
  if (!senhaNova || String(senhaNova).length < 8) {
    return res.status(400).json({ message: 'A senha deve ter ao menos 8 caracteres.' });
  }
  if (senhaNova === SENHA_PADRAO) {
    return res.status(400).json({ message: 'Escolha uma senha diferente da padrão.' });
  }
  await run('UPDATE auth_users SET senha_hash = $1, updated_at = $2 WHERE id = $3', [hashSenha(senhaNova), agora(), req.user.id]);
  await run('UPDATE profiles SET senha_temporaria = false, updated_at = $1 WHERE id = $2', [agora(), req.user.id]);
  await regAuditoria('profiles', req.user.id, 'TROCAR_SENHA', req.user.id, null, null);
  res.json({ ok: true });
}));

// ---------------- Usuários e perfis ----------------
app.get('/api/usuarios', autenticar, ah(async (req, res) => {
  const profiles = await all('SELECT id, nome, email FROM profiles ORDER BY nome');
  const roles = await all('SELECT user_id, role FROM user_roles');
  const map = new Map();
  roles.forEach(r => map.set(r.user_id, [...(map.get(r.user_id) || []), r.role]));
  res.json(profiles.map(p => ({ ...p, roles: map.get(p.id) || [] })));
}));

app.put('/api/usuarios/:id/role', autenticar, exigirRoles('admin', 'rh'), ah(async (req, res) => {
  const { role } = req.body || {};
  const perfil = await one('SELECT * FROM profiles WHERE id = $1', [req.params.id]);
  if (!perfil) return res.status(404).json({ message: 'Usuário não encontrado.' });
  const antigo = await all('SELECT role FROM user_roles WHERE user_id = $1', [req.params.id]);
  await run('DELETE FROM user_roles WHERE user_id = $1', [req.params.id]);
  await run('INSERT INTO user_roles (id, user_id, role, created_at) VALUES ($1,$2,$3,$4)', [uuid(), req.params.id, role, agora()]);
  await regAuditoria('user_roles', req.params.id, 'ALTERAR_PERFIL', req.user.id, antigo, [{ role }]);
  res.json({ ok: true });
}));

app.post('/api/usuarios', autenticar, exigirRoles('admin', 'rh'), ah(async (req, res) => {
  const { nome, email, role } = req.body || {};
  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!nome || !emailLimpo || !role) return res.status(400).json({ message: 'Nome, e-mail e perfil são obrigatórios.' });
  const existe = await one('SELECT id FROM auth_users WHERE email = $1', [emailLimpo]);
  if (existe) return res.status(409).json({ message: 'Já existe um usuário com este e-mail.' });
  const uid = uuid();
  await run('INSERT INTO auth_users (id, email, senha_hash, created_at, updated_at) VALUES ($1,$2,$3,$4,$5)',
    [uid, emailLimpo, hashSenha(SENHA_PADRAO), agora(), agora()]);
  await run('INSERT INTO profiles (id, nome, email, telefone, senha_temporaria, created_at, updated_at) VALUES ($1,$2,$3,$4,true,$5,$6)',
    [uid, nome, emailLimpo, null, agora(), agora()]);
  await run('INSERT INTO user_roles (id, user_id, role, created_at) VALUES ($1,$2,$3,$4)', [uuid(), uid, role, agora()]);
  await regAuditoria('profiles', uid, 'CRIAR_USUARIO', req.user.id, null, { nome, email: emailLimpo, role });
  res.json({ ok: true, senha: SENHA_PADRAO });
}));

app.post('/api/usuarios/:id/reset-senha', autenticar, exigirRoles('admin', 'rh'), ah(async (req, res) => {
  const perfil = await one('SELECT id FROM profiles WHERE id = $1', [req.params.id]);
  if (!perfil) return res.status(404).json({ message: 'Usuário não encontrado.' });
  await run('UPDATE auth_users SET senha_hash = $1, updated_at = $2 WHERE id = $3', [hashSenha(SENHA_PADRAO), agora(), req.params.id]);
  await run('UPDATE profiles SET senha_temporaria = true, updated_at = $1 WHERE id = $2', [agora(), req.params.id]);
  await regAuditoria('profiles', req.params.id, 'RESET_SENHA', req.user.id, null, null);
  res.json({ ok: true, senha: SENHA_PADRAO });
}));

// Convites
app.get('/api/convites', autenticar, ah(async (req, res) => {
  res.json(await all('SELECT * FROM convites_perfil ORDER BY email'));
}));

app.post('/api/convites', autenticar, exigirRoles('admin', 'rh'), ah(async (req, res) => {
  const { email, role } = req.body || {};
  const emailLimpo = String(email || '').trim().toLowerCase();
  if (!emailLimpo.includes('@')) return res.status(400).json({ message: 'Informe um e-mail válido.' });
  const existente = await one('SELECT id FROM convites_perfil WHERE email = $1', [emailLimpo]);
  if (existente) {
    await run('UPDATE convites_perfil SET role = $1, updated_at = $2 WHERE email = $3', [role, agora(), emailLimpo]);
  } else {
    await run('INSERT INTO convites_perfil (id, email, role, criado_por, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [uuid(), emailLimpo, role, req.user.id, agora(), agora()]);
  }
  res.json({ ok: true });
}));

app.delete('/api/convites/:id', autenticar, exigirRoles('admin', 'rh'), ah(async (req, res) => {
  await run('DELETE FROM convites_perfil WHERE id = $1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------------- Centros de custo ----------------
app.get('/api/centros-custo', autenticar, ah(async (req, res) => {
  const { ativo } = req.query;
  const params = [];
  let sql = 'SELECT * FROM centros_custo';
  if (ativo !== undefined) {
    params.push(paraBooleano(ativo));
    sql += ` WHERE ativo = $${params.length}`;
  }
  sql += ' ORDER BY codigo';
  res.json(await all(sql, params));
}));

// ---------------- Colaboradores ----------------
app.get('/api/colaboradores', autenticar, ah(async (req, res) => {
  const { grupo, ativo, busca } = req.query;
  const where = [];
  const params = [];
  if (grupo) { params.push(grupo); where.push(`grupo = $${params.length}`); }
  if (ativo !== undefined) { params.push(paraBooleano(ativo)); where.push(`ativo = $${params.length}`); }
  if (busca) {
    params.push(`%${busca}%`);
    where.push(`(nome ILIKE $${params.length} OR matricula ILIKE $${params.length})`);
  }
  const sql = `SELECT * FROM colaboradores${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY nome`;
  res.json(await all(sql, params));
}));

app.post('/api/colaboradores', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const c = req.body || {};
  if (!c.nome) return res.status(400).json({ message: 'Nome é obrigatório.' });
  const row = {
    id: uuid(),
    nome: c.nome,
    cpf: c.cpf || null,
    matricula: c.matricula || null,
    grupo: c.grupo || 'atendente',
    turno_preferencial: c.turno_preferencial || null,
    horas_contratadas: Number(c.horas_contratadas) || 0,
    email: c.email || null,
    telefone: c.telefone || null,
    observacoes: c.observacoes || null,
    ativo: c.ativo === undefined ? true : !!c.ativo,
    centro_custo_id: c.centro_custo_id || null,
    user_id: c.user_id || null,
    created_at: agora(),
    updated_at: agora(),
  };
  await run(`INSERT INTO colaboradores (id, nome, cpf, matricula, grupo, turno_preferencial, horas_contratadas, email, telefone, observacoes, ativo, centro_custo_id, user_id, created_at, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [row.id, row.nome, row.cpf, row.matricula, row.grupo, row.turno_preferencial, row.horas_contratadas, row.email, row.telefone, row.observacoes, row.ativo, row.centro_custo_id, row.user_id, row.created_at, row.updated_at]);
  await regAuditoria('colaboradores', row.id, 'INSERT', req.user.id, null, row);
  res.json({ ...row });
}));

app.put('/api/colaboradores/:id', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const antigo = await one('SELECT * FROM colaboradores WHERE id = $1', [req.params.id]);
  if (!antigo) return res.status(404).json({ message: 'Colaborador não encontrado.' });
  const c = req.body || {};
  const novo = {
    ...antigo,
    nome: c.nome ?? antigo.nome,
    cpf: c.cpf !== undefined ? c.cpf || null : antigo.cpf,
    matricula: c.matricula !== undefined ? c.matricula || null : antigo.matricula,
    grupo: c.grupo ?? antigo.grupo,
    turno_preferencial: c.turno_preferencial !== undefined ? c.turno_preferencial || null : antigo.turno_preferencial,
    horas_contratadas: c.horas_contratadas !== undefined ? Number(c.horas_contratadas) || 0 : antigo.horas_contratadas,
    email: c.email !== undefined ? c.email || null : antigo.email,
    telefone: c.telefone !== undefined ? c.telefone || null : antigo.telefone,
    observacoes: c.observacoes !== undefined ? c.observacoes || null : antigo.observacoes,
    ativo: c.ativo !== undefined ? !!c.ativo : antigo.ativo,
    centro_custo_id: c.centro_custo_id !== undefined ? c.centro_custo_id || null : antigo.centro_custo_id,
    user_id: c.user_id !== undefined ? c.user_id || null : antigo.user_id,
    updated_at: agora(),
  };
  await run(`UPDATE colaboradores SET nome=$1, cpf=$2, matricula=$3, grupo=$4, turno_preferencial=$5,
    horas_contratadas=$6, email=$7, telefone=$8, observacoes=$9, ativo=$10,
    centro_custo_id=$11, user_id=$12, updated_at=$13 WHERE id=$14`,
    [novo.nome, novo.cpf, novo.matricula, novo.grupo, novo.turno_preferencial, novo.horas_contratadas, novo.email, novo.telefone, novo.observacoes, novo.ativo, novo.centro_custo_id, novo.user_id, novo.updated_at, novo.id]);
  await regAuditoria('colaboradores', antigo.id, 'UPDATE', req.user.id, antigo, novo);
  res.json({ ...novo });
}));

app.delete('/api/colaboradores/:id', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const antigo = await one('SELECT * FROM colaboradores WHERE id = $1', [req.params.id]);
  if (!antigo) return res.status(404).json({ message: 'Colaborador não encontrado.' });
  await run('DELETE FROM colaboradores WHERE id = $1', [req.params.id]);
  await regAuditoria('colaboradores', antigo.id, 'DELETE', req.user.id, antigo, null);
  res.json({ ok: true });
}));

// ---------------- Escalas ----------------
function normalizarEscala(body, regraId) {
  return {
    colaborador_id: body.colaborador_id,
    data: body.data,
    hora_inicio: body.hora_inicio || null,
    hora_fim: body.hora_fim || null,
    intervalo_min: Number(body.intervalo_min || 0),
    tipo: body.tipo || 'trabalho',
    motivo_extra: body.motivo_extra || null,
    observacoes: body.observacoes || null,
    regra_id: body.regra_id || regraId || null,
    criado_por: body.criado_por || null,
  };
}

// Verifica se já existe lançamento idêntico (mesmo colaborador, data, tipo e horários)
async function duplicataExiste(linha, ignorarId) {
  const existentes = await all(
    'SELECT id, tipo, hora_inicio, hora_fim, intervalo_min FROM escalas WHERE colaborador_id = $1 AND data = $2',
    [linha.colaborador_id, linha.data]
  );
  return existentes.some(e => e.id !== ignorarId &&
    e.tipo === linha.tipo &&
    (e.hora_inicio ?? null) === (linha.hora_inicio ?? null) &&
    (e.hora_fim ?? null) === (linha.hora_fim ?? null) &&
    (Number(e.intervalo_min || 0) === Number(linha.intervalo_min || 0)));
}

app.get('/api/escalas', autenticar, ah(async (req, res) => {
  const { gte, lte, tipo } = req.query;
  const colaboradoresIds = (req.query.colaborador_id || '').split(',').filter(Boolean);
  const where = [];
  const params = [];
  if (gte) { params.push(gte); where.push(`data >= $${params.length}`); }
  if (lte) { params.push(lte); where.push(`data <= $${params.length}`); }
  if (tipo) { params.push(tipo); where.push(`tipo = $${params.length}`); }
  if (colaboradoresIds.length) {
    const placeholders = colaboradoresIds.map((_, i) => `$${params.length + i + 1}`).join(',');
    where.push(`colaborador_id IN (${placeholders})`);
    params.push(...colaboradoresIds);
  }
  const sql = `SELECT * FROM escalas${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY data, hora_inicio`;
  res.json((await all(sql, params)).map(formatarEscala));
}));

app.post('/api/escalas', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const body = req.body || {};
  if (!body.colaborador_id || !body.data) return res.status(400).json({ message: 'Colaborador e data são obrigatórios.' });
  const regraRow = await one('SELECT id FROM regras_escala WHERE grupo = (SELECT grupo FROM colaboradores WHERE id = $1) AND ativa = true', [body.colaborador_id]);
  const id = uuid();
  const linha = { id, ...normalizarEscala(body, regraRow?.id || null), created_at: agora(), updated_at: agora(), criado_por: req.user.id };
  if (await duplicataExiste(linha)) return res.status(409).json({ message: 'Lançamento duplicado já existe nesta data.' });
  await run(`INSERT INTO escalas (id, colaborador_id, data, hora_inicio, hora_fim, intervalo_min, tipo, motivo_extra, observacoes, regra_id, criado_por, created_at, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [linha.id, linha.colaborador_id, linha.data, linha.hora_inicio, linha.hora_fim, linha.intervalo_min, linha.tipo, linha.motivo_extra, linha.observacoes, linha.regra_id, linha.criado_por, linha.created_at, linha.updated_at]);
  await regAuditoria('escalas', id, 'INSERT', req.user.id, null, linha);
  res.json({ ...linha });
}));

app.put('/api/escalas/:id', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const antigo = await one('SELECT * FROM escalas WHERE id = $1', [req.params.id]);
  if (!antigo) return res.status(404).json({ message: 'Escala não encontrada.' });
  const body = req.body || {};
  const novo = {
    ...antigo,
    colaborador_id: body.colaborador_id ?? antigo.colaborador_id,
    data: body.data ?? antigo.data,
    hora_inicio: body.hora_inicio !== undefined ? body.hora_inicio || null : antigo.hora_inicio,
    hora_fim: body.hora_fim !== undefined ? body.hora_fim || null : antigo.hora_fim,
    intervalo_min: body.intervalo_min !== undefined ? Number(body.intervalo_min || 0) : antigo.intervalo_min,
    tipo: body.tipo ?? antigo.tipo,
    motivo_extra: body.motivo_extra !== undefined ? body.motivo_extra || null : antigo.motivo_extra,
    observacoes: body.observacoes !== undefined ? body.observacoes || null : antigo.observacoes,
    regra_id: body.regra_id !== undefined ? body.regra_id || null : antigo.regra_id,
    updated_at: agora(),
  };
  if (await duplicataExiste(novo, antigo.id)) return res.status(409).json({ message: 'Lançamento duplicado já existe nesta data.' });
  await run(`UPDATE escalas SET colaborador_id=$1, data=$2, hora_inicio=$3, hora_fim=$4,
    intervalo_min=$5, tipo=$6, motivo_extra=$7, observacoes=$8, regra_id=$9,
    updated_at=$10 WHERE id=$11`,
    [novo.colaborador_id, novo.data, novo.hora_inicio, novo.hora_fim, novo.intervalo_min, novo.tipo, novo.motivo_extra, novo.observacoes, novo.regra_id, novo.updated_at, novo.id]);
  await regAuditoria('escalas', antigo.id, 'UPDATE', req.user.id, antigo, novo);
  res.json(formatarEscala(novo));
}));

app.delete('/api/escalas/:id', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const antigo = await one('SELECT * FROM escalas WHERE id = $1', [req.params.id]);
  if (!antigo) return res.status(404).json({ message: 'Escala não encontrada.' });
  await run('DELETE FROM escalas WHERE id = $1', [req.params.id]);
  await regAuditoria('escalas', antigo.id, 'DELETE', req.user.id, antigo, null);
  res.json({ ok: true });
}));

app.post('/api/escalas/:id/troca', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const { novo_colaborador_id, motivo } = req.body || {};
  const atual = await one('SELECT e.*, c.nome AS nome_atual FROM escalas e LEFT JOIN colaboradores c ON c.id = e.colaborador_id WHERE e.id = $1', [req.params.id]);
  if (!atual) return res.status(404).json({ message: 'Escala não encontrada.' });
  const antigoColab = await one('SELECT nome FROM colaboradores WHERE id = $1', [atual.colaborador_id]);
  const obs = `[Troca] Originalmente: ${antigoColab?.nome || '-'}. Motivo: ${motivo || '-'}. ${atual.observacoes || ''}`.trim();
  const novo = { ...atual, colaborador_id: novo_colaborador_id, observacoes: obs, updated_at: agora() };
  await run('UPDATE escalas SET colaborador_id = $1, observacoes = $2, updated_at = $3 WHERE id = $4', [novo_colaborador_id, obs, agora(), atual.id]);
  await regAuditoria('escalas', atual.id, 'TROCA', req.user.id, atual, novo);
  res.json({ ok: true });
}));

// ---------------- Regras ----------------
app.get('/api/regras', autenticar, ah(async (req, res) => {
  const { ativa, grupo } = req.query;
  const where = [];
  const params = [];
  if (ativa !== undefined) { params.push(paraBooleano(ativa)); where.push(`ativa = $${params.length}`); }
  if (grupo) { params.push(grupo); where.push(`grupo = $${params.length}`); }
  const sql = `SELECT * FROM regras_escala${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY grupo, versao DESC`;
  res.json(await all(sql, params));
}));

app.post('/api/regras/:id/versao', autenticar, exigirRoles('admin', 'rh'), ah(async (req, res) => {
  const atual = await one('SELECT * FROM regras_escala WHERE id = $1', [req.params.id]);
  if (!atual) return res.status(404).json({ message: 'Regra não encontrada.' });
  const r = req.body || {};
  const grupoFinal = r.grupo ?? atual.grupo;
  const maxVersao = await one('SELECT MAX(versao) AS v FROM regras_escala WHERE grupo = $1', [grupoFinal]);
  const nova = {
    id: uuid(),
    grupo: grupoFinal,
    versao: (maxVersao?.v || 0) + 1,
    limite_semanal: r.limite_semanal ?? atual.limite_semanal,
    limite_diario: r.limite_diario !== undefined ? r.limite_diario ?? null : atual.limite_diario,
    intervalo_min: r.intervalo_min ?? atual.intervalo_min,
    janela_inicio: r.janela_inicio || null,
    janela_fim: r.janela_fim || null,
    dias_bloqueados: r.dias_bloqueados ?? atual.dias_bloqueados ?? [],
    ativa: true,
    observacoes: r.observacoes ?? null,
    criado_por: req.user.id,
    created_at: agora(),
    updated_at: agora(),
  };
  if (!(Number(nova.limite_semanal) > 0)) return res.status(400).json({ message: 'Limite semanal deve ser maior que zero.' });
  if (nova.limite_diario != null && !(Number(nova.limite_diario) > 0)) return res.status(400).json({ message: 'Limite diário deve ser maior que zero ou vazio (sem limite).' });
  if (!(Number(nova.intervalo_min) >= 0)) return res.status(400).json({ message: 'Intervalo mínimo não pode ser negativo.' });
  await run('UPDATE regras_escala SET ativa = false, updated_at = $1 WHERE grupo = $2 AND ativa = true', [agora(), nova.grupo]);
  await run(`INSERT INTO regras_escala (id, grupo, versao, limite_semanal, limite_diario, intervalo_min, janela_inicio, janela_fim, dias_bloqueados, ativa, observacoes, criado_por, created_at, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [nova.id, nova.grupo, nova.versao, nova.limite_semanal, nova.limite_diario, nova.intervalo_min, nova.janela_inicio, nova.janela_fim, JSON.stringify(nova.dias_bloqueados), nova.ativa, nova.observacoes, nova.criado_por, nova.created_at, nova.updated_at]);
  await regAuditoria('regras_escala', atual.id, 'NOVA_VERSAO', req.user.id, atual, nova);
  res.json(nova);
}));

// ---------------- Auditoria ----------------
app.get('/api/auditoria', autenticar, ah(async (req, res) => {
  const { busca } = req.query;
  let sql = 'SELECT * FROM auditoria ORDER BY created_at DESC LIMIT 1000';
  const params = [];
  if (busca) {
    params.push(`%${busca}%`);
    sql = `SELECT * FROM auditoria WHERE entidade ILIKE $1 OR acao ILIKE $1 OR usuario_id::text ILIKE $1 OR entidade_id::text ILIKE $1 ORDER BY created_at DESC LIMIT 1000`;
  }
  res.json(await all(sql, params));
}));

// ---------------- Dashboard ----------------
app.get('/api/dashboard', autenticar, ah(async (req, res) => {
  const semana = req.query.semana ? new Date(req.query.semana + 'T00:00:00') : new Date();
  const [inicio, fim] = [engine.semanaDe(semana)[0].iso, engine.semanaDe(semana)[6].iso];
  const colaboradores = await all('SELECT * FROM colaboradores WHERE ativo = true');
  const regras = await all('SELECT * FROM regras_escala WHERE ativa = true');
  const escalas = (await all('SELECT * FROM escalas WHERE data >= $1 AND data <= $2', [inicio, fim])).map(formatarEscala);
  const grupos = engine.GRUPOS.map(g => {
    const cols = colaboradores.filter(c => c.grupo === g.value);
    const regra = regras.find(r => r.grupo === g.value);
    const lancs = escalas.filter(e => cols.some(c => c.id === e.colaborador_id));
    const issuesRegra = regra ? engine.validarRegra(lancs, regra) : [];
    const issuesAlerta = engine.validarAlertas(lancs, cols);
    const issues = [...issuesRegra, ...issuesAlerta];
    const horas = lancs.reduce((acc, l) => acc + engine.horasDecimal(l), 0);
    const contratadas = cols.reduce((acc, c) => acc + Number(c.horas_contratadas || 0), 0);
    return { grupo: g, cols: cols.length, horas, contratadas, issues, regra: regra || null };
  });
  const todosIssues = grupos.flatMap(g => g.issues);
  res.json({
    semana: { inicio, fim },
    totalColaboradores: colaboradores.length,
    totalHoras: grupos.reduce((a, g) => a + g.horas, 0),
    totaisContratadas: grupos.reduce((a, g) => a + g.contratadas, 0),
    conflitosCriticos: todosIssues.filter(i => i.severity === 'erro').length,
    avisos: todosIssues.filter(i => i.severity === 'aviso').length,
    grupos,
  });
}));

// ---------------- Relatórios ----------------
app.get('/api/relatorios', autenticar, ah(async (req, res) => {
  const inicio = req.query.inicio;
  const fim = req.query.fim;
  const grupo = req.query.grupo || 'todos';
  const colaboradores = await all('SELECT * FROM colaboradores ORDER BY nome');
  const escalas = (await all('SELECT * FROM escalas WHERE data >= $1 AND data <= $2 ORDER BY data', [inicio, fim])).map(formatarEscala);
  const filtrados = grupo === 'todos' ? colaboradores : colaboradores.filter(c => c.grupo === grupo);
  const ids = new Set(filtrados.map(c => c.id));
  const detalhado = escalas.filter(e => ids.has(e.colaborador_id)).map(e => {
    const colab = colaboradores.find(c => c.id === e.colaborador_id);
    return {
      Data: e.data,
      Colaborador: colab?.nome || '',
      Grupo: engine.nomeGrupo(colab?.grupo || ''),
      Tipo: e.tipo,
      'Hora início': e.hora_inicio?.slice(0, 5) || '',
      'Hora fim': e.hora_fim?.slice(0, 5) || '',
      'Intervalo (min)': e.intervalo_min || 0,
      'Horas trabalhadas': engine.horasDecimal(e),
      Observações: e.observacoes || '',
    };
  });
  const resumo = filtrados.map(c => {
    const lancs = escalas.filter(e => e.colaborador_id === c.id);
    const horas = lancs.reduce((acc, l) => acc + engine.horasDecimal(l), 0);
    const diasTrabalhados = new Set(lancs.filter(l => l.tipo === 'trabalho').map(l => l.data)).size;
    return {
      Colaborador: c.nome,
      Grupo: engine.nomeGrupo(c.grupo),
      'Contratadas (h/sem)': Number(c.horas_contratadas),
      'Horas no período': horas,
      'Dias trabalhados': diasTrabalhados,
      Folgas: lancs.filter(l => l.tipo === 'folga').length,
      Cursos: lancs.filter(l => l.tipo === 'curso').length,
      Ativo: c.ativo ? 'Sim' : 'Não',
    };
  });
  res.json({ detalhado, resumo });
}));

// ---------------- Importação (parser local, substitui a IA remota) ----------------
function normalizarNome(texto) {
  return String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
}

function mapearColaborador(nome, colaboradores) {
  const map = new Map(colaboradores.map(c => [normalizarNome(c.nome), c.id]));
  const chave = normalizarNome(nome);
  if (map.has(chave)) return map.get(chave);
  const primeiro = chave.split(' ')[0];
  const candidatos = colaboradores.filter(c => {
    const cn = normalizarNome(c.nome);
    return cn.includes(chave) || chave.includes(cn) || (primeiro.length > 3 && cn.startsWith(primeiro));
  });
  return candidatos.length === 1 ? candidatos[0].id : null;
}

function parsearTexto(texto) {
  // Aceita CSV (; ou ,), TSV ou linhas "dd/mm/aaaa;hh:mm;hh:mm;nome"
  const linhas = [];
  const separador = texto.includes(';') ? ';' : texto.includes('\t') ? '\t' : ',';
  const linhasBrutas = String(texto || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (const linha of linhasBrutas) {
    const cols = linha.split(separador).map(c => c.trim()).filter(c => c !== '');
    if (cols.length < 2) continue;
    const [dataRaw, horaIni, horaFim, nome, tipoRaw, intervaloRaw] = cols;
    if (!/^\d/.test(dataRaw) || !nome) continue;
    const partesData = dataRaw.split('/');
    const data = partesData.length === 3 ? `${partesData[2]}-${partesData[1]}-${partesData[0]}` : dataRaw;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) continue;
    const tipo = String(tipoRaw || 'trabalho').toLowerCase();
    const intervalo = Number(intervaloRaw || 0) || 0;
    linhas.push({
      nome,
      colaborador_id: null,
      data,
      hora_inicio: horaIni || null,
      hora_fim: horaFim || null,
      intervalo_min: tipo === 'trabalho' ? intervalo : 0,
      tipo: ['trabalho', 'folga', 'curso'].includes(tipo) ? tipo : 'trabalho',
      observacoes: null,
    });
  }
  return linhas;
}

app.post('/api/importar/analisar', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const { texto, mime } = req.body || {};
  if (mime && String(mime).startsWith('image/')) {
    // Análise de imagem exige OCR - não disponível 100% local. O parser local aceita CSV/XLSX.
    return res.status(400).json({ message: 'OCR de imagens não está disponível nesta versão local. Envie a planilha em CSV ou Excel.' });
  }
  if (!texto) return res.status(400).json({ message: 'Nenhum conteúdo para analisar.' });
  const colaboradores = await all('SELECT id, nome FROM colaboradores WHERE ativo = true ORDER BY nome');
  const linhas = parsearTexto(texto);
  const nomeados = linhas.map(l => ({ ...l, colaborador_id: l.colaborador_id || mapearColaborador(l.nome, colaboradores) }));
  res.json({ linhas: nomeados });
}));

app.post('/api/importar/salvar', autenticar, exigirRoles('admin', 'rh', 'gestor'), ah(async (req, res) => {
  const { linhas, substituir } = req.body || {};
  if (!Array.isArray(linhas) || !linhas.length) return res.status(400).json({ message: 'Nenhuma linha válida.' });
  const comColaborador = linhas.filter(l => l.colaborador_id);
  if (!comColaborador.length) return res.status(400).json({ message: 'Nenhuma linha com colaborador definido.' });
  const datas = [...new Set(comColaborador.map(l => l.data))];
  const colaboradoresIds = [...new Set(comColaborador.map(l => l.colaborador_id))];
  const colabPlaceholders = colaboradoresIds.map((_, i) => `$${i + 1}`).join(',');
  const dataPlaceholders = datas.map((_, i) => `$${colaboradoresIds.length + i + 1}`).join(',');
  const existentes = await all(
    `SELECT id, colaborador_id, data FROM escalas WHERE colaborador_id IN (${colabPlaceholders}) AND data IN (${dataPlaceholders})`,
    [...colaboradoresIds, ...datas]
  );
  const chave = (c, d) => `${c}|${d}`;
  const porChave = new Map();
  existentes.forEach(e => porChave.set(chave(e.colaborador_id, e.data), [...(porChave.get(chave(e.colaborador_id, e.data)) || []), e.id]));
  const vistos = new Set();
  let ignoradas = 0;
  const novas = [];
  for (const l of comColaborador) {
    const k = chave(l.colaborador_id, l.data);
    if (vistos.has(k)) { ignoradas++; continue; }
    vistos.add(k);
    const jaExiste = porChave.get(k);
    if (jaExiste && !substituir) { ignoradas++; continue; }
    if (jaExiste && substituir) {
      const placeholders = jaExiste.map((_, i) => `$${i + 1}`).join(',');
      await run(`DELETE FROM escalas WHERE id IN (${placeholders})`, jaExiste);
    }
    novas.push(l);
  }
  if (substituir && novas.length) {
    const idsExistentes = porChave.get(chave(novas[0].colaborador_id, novas[0].data)) || [];
    for (const id of idsExistentes) {
      const antigo = await one('SELECT * FROM escalas WHERE id = $1', [id]);
      if (antigo) await regAuditoria('escalas', id, 'DELETE', req.user.id, antigo, null);
    }
  }
  for (const l of novas) {
    const regraRow = await one('SELECT id FROM regras_escala WHERE grupo = (SELECT grupo FROM colaboradores WHERE id = $1) AND ativa = true', [l.colaborador_id]);
    const id = uuid();
    const linha = {
      id,
      colaborador_id: l.colaborador_id,
      data: l.data,
      hora_inicio: l.tipo === 'trabalho' ? l.hora_inicio : null,
      hora_fim: l.tipo === 'trabalho' ? l.hora_fim : null,
      intervalo_min: l.tipo === 'trabalho' ? Number(l.intervalo_min || 0) : 0,
      tipo: l.tipo || 'trabalho',
      motivo_extra: l.motivo_extra || null,
      observacoes: l.observacoes || null,
      regra_id: regraRow?.id || null,
      criado_por: req.user.id,
      created_at: agora(),
      updated_at: agora(),
    };
    await run(`INSERT INTO escalas (id, colaborador_id, data, hora_inicio, hora_fim, intervalo_min, tipo, motivo_extra, observacoes, regra_id, criado_por, created_at, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [linha.id, linha.colaborador_id, linha.data, linha.hora_inicio, linha.hora_fim, linha.intervalo_min, linha.tipo, linha.motivo_extra, linha.observacoes, linha.regra_id, linha.criado_por, linha.created_at, linha.updated_at]);
    await regAuditoria('escalas', id, 'INSERT', req.user.id, null, linha);
  }
  res.json({ inseridas: novas.length, ignoradas });
}));

// ---------------- Vínculo "Minha escala" ----------------
app.get('/api/minha-escala', autenticar, ah(async (req, res) => {
  const colab = await one('SELECT * FROM colaboradores WHERE user_id = $1', [req.user.id]);
  if (!colab) return res.json({ colab: null, escalas: [] });
  const { gte, lte } = req.query;
  const escalas = (await all('SELECT * FROM escalas WHERE colaborador_id = $1 AND data >= $2 AND data <= $3 ORDER BY data', [colab.id, gte, lte])).map(formatarEscala);
  res.json({ colab, escalas });
}));

// ---------------- Static (frontend build) ----------------
const distDir = path.join(__dirname, '..', '..', 'web', 'dist');
app.use(express.static(distDir));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(distDir, 'index.html'), (err) => { if (err) next(); });
});

// ---------------- Erros ----------------
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ message: 'Erro interno do servidor.' });
});

module.exports = app;
