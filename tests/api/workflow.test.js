/**
 * Workflow Transition API Tests
 *
 * Covers:
 *   WF-001 – POST /api/workflow/submit/:table/:id   (Draft → Pending Approval)
 *   WF-002 – POST /api/workflow/approve/:table/:id  (Pending Approval → Approved)
 *   WF-003 – POST /api/workflow/reject/:table/:id   (Pending Approval → Draft)
 *   WF-004 – POST /api/workflow/publish/:table/:id  (Approved → Published)
 *
 * Also verifies:
 *   - Status transitions enforce the correct fromStatus (returns 409 if wrong)
 *   - Reject requires a mandatory reason (returns 400 if missing)
 *   - Approve sets approved_by and approved_at
 *   - Publish sets published_at
 *
 * Prerequisites:
 *   - API server running
 *   - devIdentity middleware active
 */
const { asAdmin } = require("../helpers/http");
const { dbQuery, closePool } = require("../helpers/db");

const http = asAdmin();

const TEST_EVENT_BASE = 99200;
let createdIds = [];

async function createDraftPlan(eventIdOffset) {
  const res = await http.post("/api/products/plans", {
    plan_type: "combo",
    retail_price: 19,
    event_id: TEST_EVENT_BASE + eventIdOffset,
  });
  const id = res.data.data.id;
  createdIds.push(id);
  return id;
}

afterAll(async () => {
  if (createdIds.length) {
    await dbQuery("DELETE FROM pc_plans WHERE id = ANY($1::int[])", [createdIds]);
  }
  await closePool();
});

// ---------------------------------------------------------------------------
// WF-001 – Submit for Approval
// ---------------------------------------------------------------------------
describe("WF-001: POST /api/workflow/submit/pc_plans/:id", () => {
  test("transitions Draft → Pending Approval and returns 200", async () => {
    const id = await createDraftPlan(1);
    const res = await http.post(`/api/workflow/submit/pc_plans/${id}`);
    expect(res.status).toBe(200);
    expect(res.data.data.workflow_status).toBe("Pending Approval");
  });

  test("returns 409 when plan is not in Draft status", async () => {
    const id = await createDraftPlan(2);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/submit/pc_plans/${id}`);
    expect(res.status).toBe(409);
  });

  test("returns 404 for non-existent plan", async () => {
    const res = await http.post("/api/workflow/submit/pc_plans/999999999");
    expect(res.status).toBe(404);
  });

  test("returns 400 for unsupported table name", async () => {
    const res = await http.post("/api/workflow/submit/pc_invalid_table/1");
    expect(res.status).toBe(400);
  });

  test("works for all supported product tables (pc_payg_rates, pc_vas, etc.)", async () => {
    const supportedTables = [
      "pc_payg_rates",
      "pc_roaming_zones",
      "pc_roaming_rates",
      "pc_vas",
      "pc_short_codes",
    ];
    for (const table of supportedTables) {
      const res = await http.post(`/api/workflow/submit/${table}/999999999`);
      // Should return 404 (record not found) not 400 (bad table), meaning table is recognised
      expect(res.status).toBe(404);
    }
  });
});

// ---------------------------------------------------------------------------
// WF-002 – Approve
// ---------------------------------------------------------------------------
describe("WF-002: POST /api/workflow/approve/pc_plans/:id", () => {
  test("transitions Pending Approval → Approved and returns 200", async () => {
    const id = await createDraftPlan(10);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/approve/pc_plans/${id}`);
    expect(res.status).toBe(200);
    expect(res.data.data.workflow_status).toBe("Approved");
  });

  test("sets approved_by and approved_at on approval", async () => {
    const id = await createDraftPlan(11);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/approve/pc_plans/${id}`, {
      comment: "Looks good",
    });
    expect(res.status).toBe(200);
    const plan = res.data.data;
    expect(plan.approved_by).not.toBeNull();
    expect(plan.approved_at).not.toBeNull();
  });

  test("approve without comment body still succeeds (comment is optional)", async () => {
    const id = await createDraftPlan(12);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/approve/pc_plans/${id}`, {});
    expect(res.status).toBe(200);
    expect(res.data.data.workflow_status).toBe("Approved");
  });

  test("returns 409 when plan is in Draft status (not Pending Approval)", async () => {
    const id = await createDraftPlan(13);
    const res = await http.post(`/api/workflow/approve/pc_plans/${id}`);
    expect(res.status).toBe(409);
  });

  test("returns 404 for non-existent plan", async () => {
    const res = await http.post("/api/workflow/approve/pc_plans/999999999");
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// WF-003 – Reject
// ---------------------------------------------------------------------------
describe("WF-003: POST /api/workflow/reject/pc_plans/:id", () => {
  test("transitions Pending Approval → Draft with reason and returns 200", async () => {
    const id = await createDraftPlan(20);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/reject/pc_plans/${id}`, {
      reason: "Missing event description",
    });
    expect(res.status).toBe(200);
    expect(res.data.data.workflow_status).toBe("Draft");
  });

  test("returns 400 when reason is missing (reason is mandatory)", async () => {
    const id = await createDraftPlan(21);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/reject/pc_plans/${id}`, {});
    expect(res.status).toBe(400);
  });

  test("returns 400 when reason is an empty string", async () => {
    const id = await createDraftPlan(22);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/reject/pc_plans/${id}`, {
      reason: "",
    });
    expect(res.status).toBe(400);
  });

  test("returns 409 when plan is not in Pending Approval status", async () => {
    const id = await createDraftPlan(23);
    const res = await http.post(`/api/workflow/reject/pc_plans/${id}`, {
      reason: "Not ready",
    });
    expect(res.status).toBe(409);
  });

  test("after rejection plan can be re-submitted for approval", async () => {
    const id = await createDraftPlan(24);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    await http.post(`/api/workflow/reject/pc_plans/${id}`, {
      reason: "Revisions needed",
    });
    // Plan is back to Draft – should be able to re-submit
    const res = await http.post(`/api/workflow/submit/pc_plans/${id}`);
    expect(res.status).toBe(200);
    expect(res.data.data.workflow_status).toBe("Pending Approval");
  });
});

// ---------------------------------------------------------------------------
// WF-004 – Publish
// ---------------------------------------------------------------------------
describe("WF-004: POST /api/workflow/publish/pc_plans/:id", () => {
  test("transitions Approved → Published and returns 200", async () => {
    const id = await createDraftPlan(30);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    await http.post(`/api/workflow/approve/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/publish/pc_plans/${id}`);
    expect(res.status).toBe(200);
    expect(res.data.data.workflow_status).toBe("Published");
  });

  test("sets published_at timestamp on publish", async () => {
    const id = await createDraftPlan(31);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    await http.post(`/api/workflow/approve/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/publish/pc_plans/${id}`);
    expect(res.status).toBe(200);
    expect(res.data.data.published_at).not.toBeNull();
  });

  test("returns 409 when plan is in Draft (not Approved)", async () => {
    const id = await createDraftPlan(32);
    const res = await http.post(`/api/workflow/publish/pc_plans/${id}`);
    expect(res.status).toBe(409);
  });

  test("returns 409 when plan is in Pending Approval (not Approved)", async () => {
    const id = await createDraftPlan(33);
    await http.post(`/api/workflow/submit/pc_plans/${id}`);
    const res = await http.post(`/api/workflow/publish/pc_plans/${id}`);
    expect(res.status).toBe(409);
  });

  test("returns 404 for non-existent plan", async () => {
    const res = await http.post("/api/workflow/publish/pc_plans/999999999");
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Full workflow: Draft → Pending → Approved → Published
// ---------------------------------------------------------------------------
describe("Full workflow: end-to-end status lifecycle", () => {
  test("plan progresses through all 4 statuses successfully", async () => {
    const id = await createDraftPlan(40);

    // 1. Draft
    let res = await http.get(`/api/products/plans/${id}`);
    expect(res.data.data.workflow_status).toBe("Draft");

    // 2. Pending Approval
    res = await http.post(`/api/workflow/submit/pc_plans/${id}`);
    expect(res.data.data.workflow_status).toBe("Pending Approval");

    // 3. Approved
    res = await http.post(`/api/workflow/approve/pc_plans/${id}`, {
      comment: "Approved in e2e test",
    });
    expect(res.data.data.workflow_status).toBe("Approved");

    // 4. Published
    res = await http.post(`/api/workflow/publish/pc_plans/${id}`);
    expect(res.data.data.workflow_status).toBe("Published");
    expect(res.data.data.published_at).not.toBeNull();
    expect(res.data.data.approved_by).not.toBeNull();
  });
});
