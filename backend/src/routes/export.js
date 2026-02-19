const express = require("express");
const { asyncHandler } = require("../http");
const { query } = require("../db");

const router = express.Router();

function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const s =
    typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(rows) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const lines = [];
  lines.push(headers.map(csvEscape).join(","));
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(","));
  }
  return lines.join("\n") + "\n";
}

router.get(
  "/:table",
  asyncHandler(async (req, res) => {
    const table = String(req.params.table);
    if (table !== "plans") {
      return res.status(400).json({ error: "Unsupported export table" });
    }

    const { plan_type, workflow_status } = req.query;
    const where = [];
    const params = [];
    let i = 1;

    if (plan_type) {
      const types = String(plan_type)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (types.length) {
        where.push(`plan_type = ANY($${i}::text[])`);
        params.push(types);
        i++;
      }
    }

    if (workflow_status) {
      const statuses = String(workflow_status)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (statuses.length) {
        where.push(`workflow_status = ANY($${i}::text[])`);
        params.push(statuses);
        i++;
      }
    }

    const sql = `
      SELECT *
      FROM pc_plans
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY updated_at DESC, id DESC
    `;
    const rows = (await query(sql, params)).rows;

    const csv = toCsv(rows);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="plans_export.csv"`
    );
    res.send(csv);
  })
);

module.exports = { exportRouter: router };

