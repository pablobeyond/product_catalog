const { Pool } = require("pg");
const { env } = require("./config");

function buildSslConfig() {
  if (!env.POSTGRES_SSL) return undefined;

  // For local/dev: allow self-signed when ssl enabled.
  // Tighten this for production deployments.
  return {
    rejectUnauthorized: env.POSTGRES_SSL_MODE === "verify-full",
  };
}

const pool = new Pool({
  host: env.POSTGRES_HOST,
  port: env.POSTGRES_PORT,
  database: env.POSTGRES_DATABASE,
  user: env.POSTGRES_USER,
  password: env.POSTGRES_PASSWORD,
  ssl: buildSslConfig(),
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

async function query(text, params) {
  return pool.query(text, params);
}

module.exports = {
  pool,
  query,
};

