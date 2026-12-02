// Banco de dados Postgres (driver `pg`), conexão via DATABASE_URL (.env)
const { Pool, types } = require('pg');
const crypto = require('crypto');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL não definida. Configure server/.env (veja server/.env.example).');
}

// node-pg por padrão devolve DATE como objeto Date (risco de troca de dia por fuso)
// e NUMERIC como string (perde comparação numérica direta). Mantemos o mesmo
// comportamento do SQLite: data como texto 'AAAA-MM-DD' e numéricos como number.
types.setTypeParser(1082, val => val); // date
types.setTypeParser(1700, val => (val === null ? null : parseFloat(val))); // numeric

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

function hashSenha(senha) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(senha, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verificarSenha(senha, stored) {
  const [salt, hash] = (stored || '').split(':');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(senha, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(calc, 'hex'), Buffer.from(hash, 'hex'));
}

// Schema idempotente (defesa extra; os dados reais vêm do dump restaurado via psql)
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS auth_users (
  id uuid PRIMARY KEY,
  email text UNIQUE NOT NULL,
  senha_hash text NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY,
  nome text NOT NULL,
  email text NOT NULL,
  telefone text,
  senha_temporaria boolean NOT NULL DEFAULT false,
  created_at timestamptz,
  updated_at timestamptz
);

CREATE TABLE IF NOT EXISTS user_roles (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  role text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS convites_perfil (
  id uuid PRIMARY KEY,
  email text UNIQUE NOT NULL,
  role text NOT NULL,
  criado_por uuid REFERENCES auth_users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS centros_custo (
  id uuid PRIMARY KEY,
  codigo text NOT NULL,
  descricao text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz,
  updated_at timestamptz
);

CREATE TABLE IF NOT EXISTS colaboradores (
  id uuid PRIMARY KEY,
  nome text NOT NULL,
  cpf text,
  matricula text,
  grupo text NOT NULL DEFAULT 'atendente',
  turno_preferencial text,
  horas_contratadas numeric NOT NULL DEFAULT 44,
  email text,
  telefone text,
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  centro_custo_id uuid REFERENCES centros_custo(id),
  user_id uuid REFERENCES auth_users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS regras_escala (
  id uuid PRIMARY KEY,
  grupo text NOT NULL,
  versao integer NOT NULL DEFAULT 1,
  limite_semanal numeric,
  limite_diario numeric,
  intervalo_min integer NOT NULL DEFAULT 0,
  janela_inicio time,
  janela_fim time,
  dias_bloqueados jsonb NOT NULL DEFAULT '[]',
  ativa boolean NOT NULL DEFAULT true,
  observacoes text,
  criado_por uuid REFERENCES auth_users(id),
  created_at timestamptz,
  updated_at timestamptz
);

CREATE TABLE IF NOT EXISTS escalas (
  id uuid PRIMARY KEY,
  colaborador_id uuid NOT NULL REFERENCES colaboradores(id) ON DELETE CASCADE,
  data date NOT NULL,
  hora_inicio time,
  hora_fim time,
  intervalo_min integer NOT NULL DEFAULT 0,
  tipo text NOT NULL DEFAULT 'trabalho',
  motivo_extra text,
  observacoes text,
  regra_id uuid REFERENCES regras_escala(id),
  criado_por uuid REFERENCES auth_users(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auditoria (
  id uuid PRIMARY KEY,
  entidade text NOT NULL,
  entidade_id uuid,
  acao text NOT NULL,
  usuario_id uuid,
  antes jsonb,
  depois jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_escalas_colaborador ON escalas (colaborador_id, data);
CREATE INDEX IF NOT EXISTS idx_escalas_data ON escalas (data);
CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles (user_id);
CREATE INDEX IF NOT EXISTS idx_auditoria_created ON auditoria (created_at DESC);
`;

async function init() {
  await pool.query(SCHEMA_SQL);
  const { rows } = await pool.query('SELECT COUNT(*)::int AS c FROM auth_users');
  console.log(`[db] Conectado ao Postgres. auth_users: ${rows[0].c}${rows[0].c === 0 ? ' (banco vazio — restaure o dump em Saida/BKP Postgree/backup-spx-escala-postgres.sql)' : ''}`);
}

module.exports = { pool, hashSenha, verificarSenha, init };
