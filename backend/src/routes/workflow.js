const express = require("express");
const { z } = require("zod");
const { asyncHandler } = require("../http");
const { query } = require("../db");
const { writeAudit } = require("../audit");

const router = express.Router();

const allowedTables = new Set([
  "pc_plans",
  "pc_payg_rates",
  "pc_roaming_zones",
  "pc_roaming_rates",
  "pc_vas",
  "pc_short_codes",
]);

function assertAllowedTable(table) {
  if (!allowedTables.has(table)) {
    const err = new Error("Unsupported table");
    err.statusCode = 400;
    throw err;
  }
}

async function getRow(table, id) {
  const res = await query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  return res.rows[0] || null;
}

async function transition({
  req,
  table,
  id,
  fromStatus,
  toStatus,
  extraSetSql,
  extraParams,
  reason,
}) {
  const userId = req.user?.userId ?? null;
  const ipAddress = req.ip;

  const before = await getRow(table, id);
  if (!before) {
    const err = new Error("Not found");
    err.statusCode = 404;
    throw err;
  }
  if (before.workflow_status !== fromStatus) {
    const err = new Error(
      `Invalid status transition (expected ${fromStatus}, got ${before.workflow_status})`
    );
    err.statusCode = 409;
    throw err;
  }

  const params = [toStatus, userId, id].concat(extraParams || []);
  const updated = (
    await query(
      `
      UPDATE ${table}
      SET
        workflow_status = $1,
        updated_by = $2,
        updated_at = CURRENT_TIMESTAMP
        ${extraSetSql || ""}
      WHERE id = $3
      RETURNING *
      `,
      params
    )
  ).rows[0];

  await writeAudit({
    tableName: table,
    recordId: id,
    action: "STATUS_CHANGE",
    oldValues: before,
    newValues: updated,
    changedBy: userId,
    workflowStatus: updated.workflow_status,
    changeReason: reason ?? null,
    ipAddress,
  });

  return updated;
}

// POST /api/workflow/submit/:table/:id
router.post(
  "/submit/:table/:id",
  asyncHandler(async (req, res) => {
    const table = String(req.params.table);
    const id = Number(req.params.id);
    assertAllowedTable(table);

    const updated = await transition({
      req,
      table,
      id,
      fromStatus: "Draft",
      toStatus: "Pending Approval",
      reason: null,
    });

    res.json({ data: updated });
  })
);

// POST /api/workflow/approve/:table/:id
router.post(
  "/approve/:table/:id",
  asyncHandler(async (req, res) => {
    const table = String(req.params.table);
    const id = Number(req.params.id);
    assertAllowedTable(table);

    const body = z
      .object({ comment: z.string().optional().nullable() })
      .parse(req.body ?? {});

    const userId = req.user?.userId ?? null;
    const updated = await transition({
      req,
      table,
      id,
      fromStatus: "Pending Approval",
      toStatus: "Approved",
      extraSetSql: `,
        approved_by = $4,
        approved_at = CURRENT_TIMESTAMP
      `,
      extraParams: [userId],
      reason: body.comment ?? null,
    });

    res.json({ data: updated });
  })
);

// POST /api/workflow/reject/:table/:id
router.post(
  "/reject/:table/:id",
  asyncHandler(async (req, res) => {
    const table = String(req.params.table);
    const id = Number(req.params.id);
    assertAllowedTable(table);

    const body = z
      .object({ reason: z.string().min(1) })
      .parse(req.body ?? {});

    const updated = await transition({
      req,
      table,
      id,
      fromStatus: "Pending Approval",
      toStatus: "Draft",
      reason: body.reason,
    });

    res.json({ data: updated });
  })
);

// POST /api/workflow/publish/:table/:id
router.post(
  "/publish/:table/:id",
  asyncHandler(async (req, res) => {
    const table = String(req.params.table);
    const id = Number(req.params.id);
    assertAllowedTable(table);

    const updated = await transition({
      req,
      table,
      id,
      fromStatus: "Approved",
      toStatus: "Published",
      extraSetSql: `,
        published_at = CURRENT_TIMESTAMP
      `,
      extraParams: [],
      reason: null,
    });

    res.json({ data: updated });
  })
);

module.exports = { workflowRouter: router };

