const express = require("express");
const { z } = require("zod");
const { asyncHandler } = require("../http");
const { query } = require("../db");
const { writeAudit } = require("../audit");

const router = express.Router();

function computeVat({ retailPrice, vatRate }) {
  const vat = Number((retailPrice * vatRate).toFixed(2));
  const net = Number((retailPrice - vat).toFixed(2));
  return { vatAmount: vat, collectedRevenue: net };
}

const planUpsertSchema = z.object({
  plan_type: z.enum(["combo", "standalone", "idd", "roam_gcc", "daily_capped"]),
  retail_price: z.coerce.number().nonnegative(),
  vat_rate: z.coerce.number().nonnegative().default(0.15),

  product_type: z.string().optional().nullable(),
  validity: z.string().optional().nullable(),
  event_id: z.coerce.number().int().optional().nullable(),
  atl_btl: z.string().optional().nullable(),
  product_name_qlik: z.string().optional().nullable(),
  event_description: z.string().optional().nullable(),
  launch_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  counter_description: z.string().optional().nullable(),
  counter_id: z.string().optional().nullable(),
  comments: z.string().optional().nullable(),

  volume_allocations: z.record(z.any()).optional().default({}),
  revenue_splits: z.record(z.any()).optional().default({}),
  standalone_prices: z.record(z.any()).optional().default({}),
  sre_values: z.record(z.any()).optional().default({}),
  extended_attributes: z.record(z.any()).optional().default({}),
});

// GET /api/products/plans
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const {
      plan_type,
      workflow_status,
      event_id,
      atl_btl,
      q,
      jsonb_q,
      launch_date_from,
      launch_date_to,
      limit,
      offset,
    } = req.query;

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

    if (event_id) {
      where.push(`event_id = $${i}`);
      params.push(Number(event_id));
      i++;
    }

    if (atl_btl) {
      where.push(`atl_btl = $${i}`);
      params.push(String(atl_btl));
      i++;
    }

    if (launch_date_from) {
      where.push(`launch_date >= $${i}::date`);
      params.push(String(launch_date_from));
      i++;
    }
    if (launch_date_to) {
      where.push(`launch_date <= $${i}::date`);
      params.push(String(launch_date_to));
      i++;
    }

    if (q) {
      const like = `%${String(q)}%`;
      where.push(
        `(
          product_name_qlik ILIKE $${i}
          OR event_description ILIKE $${i}
          OR comments ILIKE $${i}
          OR counter_description ILIKE $${i}
          OR counter_id ILIKE $${i}
        )`
      );
      params.push(like);
      i++;
    }

    if (jsonb_q) {
      const like = `%${String(jsonb_q)}%`;
      where.push(
        `(
          volume_allocations::text ILIKE $${i}
          OR revenue_splits::text ILIKE $${i}
          OR standalone_prices::text ILIKE $${i}
          OR sre_values::text ILIKE $${i}
          OR extended_attributes::text ILIKE $${i}
        )`
      );
      params.push(like);
      i++;
    }

    const lim = Math.min(Number(limit ?? 50), 500);
    const off = Math.max(Number(offset ?? 0), 0);
    params.push(lim, off);

    const sql = `
      SELECT *
      FROM pc_plans
      ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY updated_at DESC, id DESC
      LIMIT $${i} OFFSET $${i + 1}
    `;

    const rows = (await query(sql, params)).rows;
    res.json({ data: rows, pagination: { limit: lim, offset: off } });
  })
);

// GET /api/products/plans/:id
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const row = (await query(`SELECT * FROM pc_plans WHERE id = $1`, [id]))
      .rows[0];
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  })
);

// POST /api/products/plans
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = planUpsertSchema.parse(req.body);
    const { vatAmount, collectedRevenue } = computeVat({
      retailPrice: body.retail_price,
      vatRate: body.vat_rate,
    });

    const userId = req.user?.userId ?? null;
    const ipAddress = req.ip;

    const result = await query(
      `
      INSERT INTO pc_plans (
        plan_type, retail_price, vat_rate, collected_revenue, vat_amount,
        product_type, validity, event_id, atl_btl, product_name_qlik, event_description,
        launch_date, end_date, counter_description, counter_id, comments,
        volume_allocations, revenue_splits, standalone_prices, sre_values, extended_attributes,
        workflow_status, created_by, updated_by
      ) VALUES (
        $1,$2,$3,$4,$5,
        $6,$7,$8,$9,$10,$11,
        $12,$13,$14,$15,$16,
        $17::jsonb,$18::jsonb,$19::jsonb,$20::jsonb,$21::jsonb,
        'Draft',$22,$22
      )
      RETURNING *
      `,
      [
        body.plan_type,
        body.retail_price,
        body.vat_rate,
        collectedRevenue,
        vatAmount,
        body.product_type ?? null,
        body.validity ?? null,
        body.event_id ?? null,
        body.atl_btl ?? null,
        body.product_name_qlik ?? null,
        body.event_description ?? null,
        body.launch_date ?? null,
        body.end_date ?? null,
        body.counter_description ?? null,
        body.counter_id ?? null,
        body.comments ?? null,
        JSON.stringify(body.volume_allocations ?? {}),
        JSON.stringify(body.revenue_splits ?? {}),
        JSON.stringify(body.standalone_prices ?? {}),
        JSON.stringify(body.sre_values ?? {}),
        JSON.stringify(body.extended_attributes ?? {}),
        userId,
      ]
    );

    const created = result.rows[0];
    await writeAudit({
      tableName: "pc_plans",
      recordId: created.id,
      action: "INSERT",
      oldValues: null,
      newValues: created,
      changedBy: userId,
      workflowStatus: created.workflow_status,
      changeReason: null,
      ipAddress,
    });

    res.status(201).json({ data: created });
  })
);

// PUT /api/products/plans/:id
router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing =
      (await query(`SELECT * FROM pc_plans WHERE id = $1`, [id])).rows[0] ||
      null;
    if (!existing) return res.status(404).json({ error: "Not found" });

    const body = planUpsertSchema.parse(req.body);
    const { vatAmount, collectedRevenue } = computeVat({
      retailPrice: body.retail_price,
      vatRate: body.vat_rate,
    });

    const userId = req.user?.userId ?? null;
    const ipAddress = req.ip;

    const result = await query(
      `
      UPDATE pc_plans
      SET
        plan_type=$1,
        retail_price=$2,
        vat_rate=$3,
        collected_revenue=$4,
        vat_amount=$5,
        product_type=$6,
        validity=$7,
        event_id=$8,
        atl_btl=$9,
        product_name_qlik=$10,
        event_description=$11,
        launch_date=$12,
        end_date=$13,
        counter_description=$14,
        counter_id=$15,
        comments=$16,
        volume_allocations=$17::jsonb,
        revenue_splits=$18::jsonb,
        standalone_prices=$19::jsonb,
        sre_values=$20::jsonb,
        extended_attributes=$21::jsonb,
        updated_by=$22,
        updated_at=CURRENT_TIMESTAMP
      WHERE id=$23
      RETURNING *
      `,
      [
        body.plan_type,
        body.retail_price,
        body.vat_rate,
        collectedRevenue,
        vatAmount,
        body.product_type ?? null,
        body.validity ?? null,
        body.event_id ?? null,
        body.atl_btl ?? null,
        body.product_name_qlik ?? null,
        body.event_description ?? null,
        body.launch_date ?? null,
        body.end_date ?? null,
        body.counter_description ?? null,
        body.counter_id ?? null,
        body.comments ?? null,
        JSON.stringify(body.volume_allocations ?? {}),
        JSON.stringify(body.revenue_splits ?? {}),
        JSON.stringify(body.standalone_prices ?? {}),
        JSON.stringify(body.sre_values ?? {}),
        JSON.stringify(body.extended_attributes ?? {}),
        userId,
        id,
      ]
    );

    const updated = result.rows[0];
    await writeAudit({
      tableName: "pc_plans",
      recordId: updated.id,
      action: "UPDATE",
      oldValues: existing,
      newValues: updated,
      changedBy: userId,
      workflowStatus: updated.workflow_status,
      changeReason: null,
      ipAddress,
    });

    res.json({ data: updated });
  })
);

module.exports = { plansRouter: router };

