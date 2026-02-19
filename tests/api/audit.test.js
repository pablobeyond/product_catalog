/**
 * Audit Trail Tests
 *
 * Covers:
 *   AUDIT-001 – INSERT operation is recorded in pc_audit_trail
 *   AUDIT-002 – UPDATE operation is recorded (old_values + new_values)
 *   AUDIT-004 – STATUS_CHANGE is recorded with workflow_status + change_reason
 *
 * Note: AUDIT-003 (DELETE) is not yet implemented in the backend.
 *
 * Strategy: trigger operations via the API, then query pc_audit_trail directly
 * to verify correct entries were written.
 *
 * Prerequisites:
 *   - API server running
 *   - Direct DB access via helpers/db.js
 */
const { asAdmin } = require("../helpers/http");
const { dbQuery, closePool } = require("../helpers/db");

const http = asAdmin();
const TEST_EVENT_BASE = 99400;
let createdIds = [];

afterAll(async () => {
  if (createdIds.length) {
    await dbQuery("DELETE FROM pc_plans WHERE id = ANY($1::int[])", [createdIds]);
  }
  await closePool();
});

// ---------------------------------------------------------------------------
// AUDIT-001 – INSERT audit entry
// ---------------------------------------------------------------------------
describe("AUDIT-001: Audit trail entry created on INSERT", () => {
  test("creating a plan writes an INSERT entry to pc_audit_trail", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 1,
    });
    expect(res.status).toBe(201);
    const planId = res.data.data.id;
    createdIds.push(planId);

    const audit = await dbQuery(
      "SELECT * FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='INSERT' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows).toHaveLength(1);
  });

  test("INSERT audit entry has null old_values and non-null new_values", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "standalone",
      retail_price: 25,
      event_id: TEST_EVENT_BASE + 2,
    });
    expect(res.status).toBe(201);
    const planId = res.data.data.id;
    createdIds.push(planId);

    const audit = await dbQuery(
      "SELECT old_values, new_values FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='INSERT' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].old_values).toBeNull();
    expect(audit.rows[0].new_values).not.toBeNull();
  });

  test("INSERT audit new_values contains the plan data", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "idd",
      retail_price: 15,
      event_id: TEST_EVENT_BASE + 3,
    });
    expect(res.status).toBe(201);
    const planId = res.data.data.id;
    createdIds.push(planId);

    const audit = await dbQuery(
      "SELECT new_values FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='INSERT' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    const newVals = audit.rows[0].new_values;
    expect(newVals.id).toBe(planId);
    expect(newVals.plan_type).toBe("idd");
  });

  test("INSERT audit records the workflow_status as Draft", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 20,
      event_id: TEST_EVENT_BASE + 4,
    });
    const planId = res.data.data.id;
    createdIds.push(planId);

    const audit = await dbQuery(
      "SELECT workflow_status FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='INSERT' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows[0].workflow_status).toBe("Draft");
  });
});

// ---------------------------------------------------------------------------
// AUDIT-002 – UPDATE audit entry
// ---------------------------------------------------------------------------
describe("AUDIT-002: Audit trail entry created on UPDATE", () => {
  let planId;

  beforeAll(async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 29,
      event_id: TEST_EVENT_BASE + 10,
      product_name_qlik: "AuditUpdateBase",
    });
    planId = res.data.data.id;
    createdIds.push(planId);
  });

  test("updating a plan writes an UPDATE entry to pc_audit_trail", async () => {
    await http.put(`/api/products/plans/${planId}`, {
      plan_type: "combo",
      retail_price: 49,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 10,
      product_name_qlik: "AuditUpdateChanged",
    });

    const audit = await dbQuery(
      "SELECT * FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='UPDATE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows).toHaveLength(1);
  });

  test("UPDATE audit entry has non-null old_values and new_values", async () => {
    await http.put(`/api/products/plans/${planId}`, {
      plan_type: "combo",
      retail_price: 59,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 10,
    });

    const audit = await dbQuery(
      "SELECT old_values, new_values FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='UPDATE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].old_values).not.toBeNull();
    expect(audit.rows[0].new_values).not.toBeNull();
  });

  test("UPDATE audit old_values.retail_price differs from new_values.retail_price", async () => {
    const before = await http.get(`/api/products/plans/${planId}`);
    const oldPrice = Number(before.data.data.retail_price);

    await http.put(`/api/products/plans/${planId}`, {
      plan_type: "combo",
      retail_price: oldPrice + 10,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 10,
    });

    const audit = await dbQuery(
      "SELECT old_values, new_values FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='UPDATE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    const old = audit.rows[0].old_values;
    const newv = audit.rows[0].new_values;
    expect(Number(old.retail_price)).toBe(oldPrice);
    expect(Number(newv.retail_price)).toBe(oldPrice + 10);
  });
});

// ---------------------------------------------------------------------------
// AUDIT-004 – STATUS_CHANGE audit entry
// ---------------------------------------------------------------------------
describe("AUDIT-004: Audit trail entry created on STATUS_CHANGE", () => {
  test("submitting for approval writes STATUS_CHANGE entry", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 20,
    });
    const planId = res.data.data.id;
    createdIds.push(planId);

    await http.post(`/api/workflow/submit/pc_plans/${planId}`);

    const audit = await dbQuery(
      "SELECT * FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='STATUS_CHANGE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].workflow_status).toBe("Pending Approval");
  });

  test("STATUS_CHANGE audit has old status in old_values and new status in new_values", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 21,
    });
    const planId = res.data.data.id;
    createdIds.push(planId);

    await http.post(`/api/workflow/submit/pc_plans/${planId}`);

    const audit = await dbQuery(
      "SELECT old_values, new_values, workflow_status FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='STATUS_CHANGE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows[0].old_values.workflow_status).toBe("Draft");
    expect(audit.rows[0].new_values.workflow_status).toBe("Pending Approval");
  });

  test("rejecting a plan records the rejection reason in change_reason", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 22,
    });
    const planId = res.data.data.id;
    createdIds.push(planId);

    await http.post(`/api/workflow/submit/pc_plans/${planId}`);
    await http.post(`/api/workflow/reject/pc_plans/${planId}`, {
      reason: "Incorrect data - audit test",
    });

    const audit = await dbQuery(
      "SELECT change_reason, workflow_status FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='STATUS_CHANGE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows[0].change_reason).toBe("Incorrect data - audit test");
    expect(audit.rows[0].workflow_status).toBe("Draft");
  });

  test("approving a plan records STATUS_CHANGE with workflow_status=Approved", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 23,
    });
    const planId = res.data.data.id;
    createdIds.push(planId);

    await http.post(`/api/workflow/submit/pc_plans/${planId}`);
    await http.post(`/api/workflow/approve/pc_plans/${planId}`, {
      comment: "LGTM",
    });

    const audit = await dbQuery(
      "SELECT workflow_status, change_reason FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='STATUS_CHANGE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows[0].workflow_status).toBe("Approved");
    expect(audit.rows[0].change_reason).toBe("LGTM");
  });

  test("publishing a plan records STATUS_CHANGE with workflow_status=Published", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 24,
    });
    const planId = res.data.data.id;
    createdIds.push(planId);

    await http.post(`/api/workflow/submit/pc_plans/${planId}`);
    await http.post(`/api/workflow/approve/pc_plans/${planId}`);
    await http.post(`/api/workflow/publish/pc_plans/${planId}`);

    const audit = await dbQuery(
      "SELECT workflow_status FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 AND action='STATUS_CHANGE' ORDER BY changed_at DESC LIMIT 1",
      [planId]
    );
    expect(audit.rows[0].workflow_status).toBe("Published");
  });

  test("multiple STATUS_CHANGE entries accumulate for full lifecycle", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 25,
    });
    const planId = res.data.data.id;
    createdIds.push(planId);

    await http.post(`/api/workflow/submit/pc_plans/${planId}`);
    await http.post(`/api/workflow/approve/pc_plans/${planId}`);
    await http.post(`/api/workflow/publish/pc_plans/${planId}`);

    const audit = await dbQuery(
      "SELECT action FROM pc_audit_trail WHERE table_name='pc_plans' AND record_id=$1 ORDER BY changed_at ASC",
      [planId]
    );
    const actions = audit.rows.map((r) => r.action);
    expect(actions).toContain("INSERT");
    expect(actions.filter((a) => a === "STATUS_CHANGE").length).toBe(3);
  });
});
