const { init } = require('./db');
const app = require('./app');

const PORT = process.env.PORT || 3000;

init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SPX Escala (Postgres) rodando em http://localhost:${PORT}`);
    });
  })
  .catch(err => {
    console.error('[db] Falha ao conectar no Postgres:', err.message);
    process.exit(1);
  });
