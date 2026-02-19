/**
 * One-shot script: loads initial_data_load.sql into the database.
 * Run from the backend/ directory:
 *   node load-data.js
 *
 * Expects the same .env file as the main app.
 */
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const dotenv = require("dotenv");
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const pool = new Pool({
  host: process.env.POSTGRES_HOST,
  port: Number(process.env.POSTGRES_PORT || 5432),
  database: process.env.POSTGRES_DATABASE,
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  ssl: process.env.POSTGRES_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  connectionTimeoutMillis: 15_000,
});

const SQL_FILE = path.resolve(__dirname, "../initial files/initial_data_load.sql");

async function main() {
  console.log("Connecting to DB:", process.env.POSTGRES_HOST, process.env.POSTGRES_DATABASE);

  const client = await pool.connect();
  console.log("Connected.");

  const sql = fs.readFileSync(SQL_FILE, "utf8");
  console.log(`SQL file loaded (${Math.round(sql.length / 1024)} KB, ~${sql.split("\n").length} lines)`);

  try {
    console.log("Executing data load (this may take a few seconds)...");
    await client.query(sql);
    console.log("SUCCESS: Initial data loaded.");

    // Print row counts per table
    const tables = [
      "pc_plans",
      "pc_payg_rates",
      "pc_roaming_zones",
      "pc_roaming_rates",
      "pc_vas",
      "pc_short_codes",
    ];
    console.log("\nRow counts after load:");
    for (const t of tables) {
      const r = await client.query(`SELECT COUNT(*)::int AS n FROM ${t}`);
      console.log(`  ${t}: ${r.rows[0].n} rows`);
    }
  } catch (err) {
    console.error("ERROR:", err.message);
    if (err.detail) console.error("DETAIL:", err.detail);
    if (err.hint) console.error("HINT:", err.hint);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
