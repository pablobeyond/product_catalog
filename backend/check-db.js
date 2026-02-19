/**
 * Quick DB health + row-count check.
 * Writes results to ../db-check.log so it can be read back.
 */
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const LOG = path.resolve(__dirname, "../db-check.log");

function log(msg) {
  console.log(msg);
  fs.appendFileSync(LOG, msg + "\n");
}

const pool = new Pool({
  host: process.env.POSTGRES_HOST || "localhost",
  port: Number(process.env.POSTGRES_PORT || 5432),
  database: process.env.POSTGRES_DATABASE,
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  ssl: process.env.POSTGRES_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  connectionTimeoutMillis: 10_000,
});

// Clear previous log
if (fs.existsSync(LOG)) fs.unlinkSync(LOG);

async function main() {
  log("=== DB CHECK ===");
  log(`Host: ${process.env.POSTGRES_HOST}:${process.env.POSTGRES_PORT}`);
  log(`Database: ${process.env.POSTGRES_DATABASE}`);
  log(`User: ${process.env.POSTGRES_USER}`);

  let client;
  try {
    client = await pool.connect();
    log("✓ Connected successfully\n");
  } catch (err) {
    log(`✗ Connection FAILED: ${err.message}`);
    process.exit(1);
  }

  try {
    // Check PostgreSQL version
    const vr = await client.query("SELECT version()");
    log(`PG Version: ${vr.rows[0].version.split(",")[0]}`);

    // Check schema tables exist
    const tables = [
      "pc_users", "pc_workflow_status", "pc_audit_trail", "pc_email_config",
      "pc_product_templates", "pc_plans", "pc_payg_rates", "pc_roaming_zones",
      "pc_roaming_rates", "pc_vas", "pc_short_codes",
    ];
    log("\n--- Table Row Counts ---");
    for (const t of tables) {
      try {
        const r = await client.query(`SELECT COUNT(*)::int AS n FROM ${t}`);
        log(`  ${t.padEnd(25)} ${r.rows[0].n} rows`);
      } catch (e) {
        log(`  ${t.padEnd(25)} ERROR: ${e.message}`);
      }
    }

    // Check view
    const vv = await client.query("SELECT COUNT(*)::int AS n FROM v_pending_approvals");
    log(`\n  v_pending_approvals       ${vv.rows[0].n} pending items`);

    log("\n--- Workflow Status Seed ---");
    const ws = await client.query("SELECT status_id, status_name FROM pc_workflow_status ORDER BY status_id");
    ws.rows.forEach(r => log(`  ${r.status_id}. ${r.status_name}`));

    log("\n--- Admin User ---");
    const au = await client.query("SELECT username, role, is_active, email FROM pc_users WHERE username='admin'");
    if (au.rows.length) {
      const u = au.rows[0];
      log(`  username=${u.username}  role=${u.role}  active=${u.is_active}  email=${u.email}`);
    } else {
      log("  WARNING: admin user not found");
    }

    log("\n✓ DB check complete.");
  } catch (err) {
    log(`ERROR during checks: ${err.message}`);
  } finally {
    client.release();
    await pool.end();
  }
}

main();
