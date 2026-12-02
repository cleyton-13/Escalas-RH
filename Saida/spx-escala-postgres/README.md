# SPX Escala — Versão Postgres

Sistema de escala de colaboradores da SPX Imagem. Mesma aplicação de
[`Saida/spx-escala`](../spx-escala), migrada de SQLite para **PostgreSQL**
(driver [`pg`](https://node-postgres.com/)), com a identidade visual da SPX
aplicada (logo, favicon e cor da marca). Layout e fluxos de uso não mudaram.

## Requisitos

- Node.js 22 ou superior (usa `node --env-file` para carregar o `.env`)
- PostgreSQL local (ou acessível via rede) já em execução

## 1. Criar o banco e restaurar o dump

```bash
createdb -U postgres spx_escala
psql -U postgres -d spx_escala -f "../BKP Postgree/backup-spx-escala-postgres.sql"
```

> `scripts/gerar-backup.js` (na versão SQLite) gravava colunas boolean como
> `1`/`0` literais — o SQLite aceita isso, mas o Postgres rejeita (`column is
> of type boolean but expression is of type integer`) e aborta a transação
> inteira. Isso já foi corrigido no gerador (agora emite `true`/`false`) e o
> `backup-spx-escala-postgres.sql` mais recente já foi regravado com a
> correção — pode restaurar esse arquivo normalmente. Se precisar de um
> backup gerado antes dessa correção, use
> `backup-spx-escala-postgres.fixed.sql` (cópia manual equivalente, mantida
> aqui por segurança).

O dump já cria as tabelas (`CREATE TABLE IF NOT EXISTS`) e insere os dados reais
extraídos do portal (usuários, perfis, papéis, centros de custo e regras de
escala). `colaboradores` e `escalas` costumam vir vazios nesse snapshot — é
esperado, a importação é feita depois pela própria aplicação.

> Observação: a regra "Atendentes v3" (versão ativa) tinha o campo
> `observacoes` com caracteres corrompidos (`"Intervalo de refei??o..."`) —
> já vinha assim no dump original, não foi introduzido por esta migração.
> **Corrigido** diretamente no banco Postgres desta cópia via `UPDATE`,
> usando o texto correto das versões anteriores da mesma regra. A versão 2
> (inativa, id `99dc2d3f-...`) também tem caracteres corrompidos, mas não foi
> alterada por estar fora de uso — avise se quiser corrigir essa também.

## 2. Configurar a conexão

```bash
cp server/.env.example server/.env
```

Edite `server/.env` com os dados do seu Postgres e a senha padrão:

```
DATABASE_URL=postgres://usuario:senha@host:porta/spx_escala
PORT=3000
SENHA_PADRAO=senha-temporaria-dos-novos-usuarios
```

`SENHA_PADRAO` é a senha usada ao criar ou redefinir usuários (o usuário é
obrigado a trocá-la no primeiro acesso). Ela fica só no `.env`, que não é
versionado — peça o valor em uso a um administrador.

## 3. Instalar e rodar

```bash
npm run install:all   # instala dependências do servidor (express + pg) e da web
npm run build         # gera o frontend em web/dist
npm start             # sobe API + frontend em http://localhost:3000
```

O servidor recusa iniciar se `DATABASE_URL` ou `SENHA_PADRAO` não estiverem definidas, e loga
quantos usuários existem em `auth_users` ao conectar — se aparecer 0, o dump
não foi restaurado ainda.

Para desenvolver a web com hot-reload: `npm run dev:web`
(http://localhost:5173, aponta para a API local em `:3000`).

## Acessos iniciais

Mesmos e-mails/senhas do dump restaurado (ver
[`documentacao-spx-escala.md`](../documentacao-spx-escala.md) na raiz de `Saida/`).

## O que mudou em relação à versão SQLite

- `server/src/db.js`: `node:sqlite` → `pg.Pool`, conexão via `DATABASE_URL`.
  Sem seed automático — os dados vêm do dump restaurado; o schema
  (`CREATE TABLE IF NOT EXISTS`) é recriado apenas como rede de segurança.
- `server/src/app.js`: todas as rotas que acessam o banco viraram `async`,
  placeholders `?`/`@nome` → `$1,$2...`, e os erros assíncronos passam por um
  middleware de erro no fim do arquivo (Express 4 não captura rejeições de
  Promise sozinho).
- `server/src/db.js` normaliza dois comportamentos do driver `pg` que
  diferem do SQLite: colunas `date` voltam como texto (`'AAAA-MM-DD'`, não
  `Date`) e `numeric` volta como `number` (não `string`) — evita bugs de
  fuso horário e de comparação numérica.
- `server/src/engine.js`: pequeno ajuste em `validarRegra` porque
  `dias_bloqueados` (jsonb) já chega como array do Postgres, sem precisar de
  `JSON.parse`.
- `server/src/seed-data.js` e `scripts/gerar-backup.js` foram removidos
  (specíficos do SQLite); para gerar backups agora use `pg_dump`.
- Frontend (`web/src`): favicon, logo da SPX no menu lateral e na tela de
  login, e cor de destaque (`--primary`) trocada para o azul da marca
  (`#1582ac`). Nenhuma tela, rota ou fluxo mudou.

## Limitações (herdadas da versão SQLite)

- Sessões em memória: reiniciar o servidor desloga todos os usuários.
- OCR de imagem não disponível na importação (apenas CSV/Excel).
- `npm run dev:web` (porta 5173) acessa a API (3000) sem CORS configurado;
  use sempre `npm start` em produção.
