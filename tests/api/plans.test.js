/**
 * Plans CRUD API Tests
 *
 * Covers:
 *   API-003 – GET /api/products/plans  (list with filters)
 *   API-004 – GET /api/products/plans/:id
 *   API-005 – POST /api/products/plans
 *   API-006 – PUT /api/products/plans/:id
 *
 * Note: DELETE endpoint (API-007) is not yet implemented; no tests for it here.
 *
 * Prerequisites:
 *   - API server running (npm run dev inside backend/)
 *   - PostgreSQL running
 *   - devIdentity middleware active (default userId=1, role=Admin)
 */
const { asAdmin } = require("../helpers/http");
const { dbQuery, closePool } = require("../helpers/db");

const http = asAdmin();

// Test event_ids are in the 99100–99199 range to avoid collision with real data.
const TEST_EVENT_BASE = 99100;
let createdIds = [];

afterAll(async () => {
  if (createdIds.length) {
    await dbQuery(
      "DELETE FROM pc_plans WHERE id = ANY($1::int[])",
      [createdIds]
    );
  }
  await closePool();
});

// ---------------------------------------------------------------------------
// POST /api/products/plans
// ---------------------------------------------------------------------------
describe("API-005: POST /api/products/plans – create plan", () => {
  test("creates a combo plan and returns 201 with data", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 29,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 1,
      validity: "30D",
      atl_btl: "ATL",
      product_name_qlik: "TestCombo30",
    });

    expect(res.status).toBe(201);
    expect(res.data.data).toBeDefined();
    const plan = res.data.data;
    createdIds.push(plan.id);

    expect(plan.plan_type).toBe("combo");
    expect(Number(plan.retail_price)).toBe(29);
    expect(plan.workflow_status).toBe("Draft");
    expect(plan.version).toBe(1);
  });

  test("auto-calculates vat_amount (retail_price × vat_rate)", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "standalone",
      retail_price: 100,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 2,
    });
    expect(res.status).toBe(201);
    const plan = res.data.data;
    createdIds.push(plan.id);
    expect(Number(plan.vat_amount)).toBeCloseTo(15, 1);
    expect(Number(plan.collected_revenue)).toBeCloseTo(85, 1);
  });

  test("auto-calculates collected_revenue = retail_price - vat_amount", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "idd",
      retail_price: 50,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 3,
    });
    expect(res.status).toBe(201);
    const plan = res.data.data;
    createdIds.push(plan.id);
    expect(Number(plan.collected_revenue)).toBeCloseTo(42.5, 1);
  });

  test("new plan defaults to workflow_status = 'Draft'", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "roam_gcc",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 4,
    });
    expect(res.status).toBe(201);
    const plan = res.data.data;
    createdIds.push(plan.id);
    expect(plan.workflow_status).toBe("Draft");
  });

  test("stores volume_allocations as JSONB", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 39,
      event_id: TEST_EVENT_BASE + 5,
      volume_allocations: { data_volume: "15GB", nat_voice: "120 Min" },
    });
    expect(res.status).toBe(201);
    const plan = res.data.data;
    createdIds.push(plan.id);
    expect(plan.volume_allocations).toEqual(
      expect.objectContaining({ data_volume: "15GB", nat_voice: "120 Min" })
    );
  });

  test("accepts all 5 plan_type values", async () => {
    const types = ["combo", "standalone", "idd", "roam_gcc", "daily_capped"];
    for (let i = 0; i < types.length; i++) {
      const res = await http.post("/api/products/plans", {
        plan_type: types[i],
        retail_price: 10 + i,
        event_id: TEST_EVENT_BASE + 10 + i,
      });
      expect(res.status).toBe(201);
      createdIds.push(res.data.data.id);
    }
  });

  test("returns 400 for invalid plan_type", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "invalid_type",
      retail_price: 10,
    });
    expect(res.status).toBe(400);
  });

  test("returns 400 when retail_price is missing", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
    });
    expect(res.status).toBe(400);
  });

  test("returns 400 when retail_price is negative", async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: -5,
    });
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// GET /api/products/plans/:id
// ---------------------------------------------------------------------------
describe("API-004: GET /api/products/plans/:id – get single plan", () => {
  let testPlanId;

  beforeAll(async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 20,
      product_name_qlik: "SingleFetchTest",
    });
    testPlanId = res.data.data.id;
    createdIds.push(testPlanId);
  });

  test("returns 200 with plan data for existing id", async () => {
    const res = await http.get(`/api/products/plans/${testPlanId}`);
    expect(res.status).toBe(200);
    expect(res.data.data).toBeDefined();
    expect(res.data.data.id).toBe(testPlanId);
  });

  test("returns 404 for non-existent id", async () => {
    const res = await http.get("/api/products/plans/999999999");
    expect(res.status).toBe(404);
    expect(res.data.error).toBeDefined();
  });

  test("returned plan includes all JSONB fields", async () => {
    const res = await http.get(`/api/products/plans/${testPlanId}`);
    const plan = res.data.data;
    expect(plan).toHaveProperty("volume_allocations");
    expect(plan).toHaveProperty("revenue_splits");
    expect(plan).toHaveProperty("standalone_prices");
    expect(plan).toHaveProperty("sre_values");
    expect(plan).toHaveProperty("extended_attributes");
  });
});

// ---------------------------------------------------------------------------
// GET /api/products/plans (list + filtering)
// ---------------------------------------------------------------------------
describe("API-003: GET /api/products/plans – list and filter", () => {
  let comboId, standaloneId;

  beforeAll(async () => {
    const r1 = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 29,
      event_id: TEST_EVENT_BASE + 30,
      atl_btl: "ATL",
      product_name_qlik: "FilterTestCombo",
    });
    comboId = r1.data.data.id;
    createdIds.push(comboId);

    const r2 = await http.post("/api/products/plans", {
      plan_type: "standalone",
      retail_price: 15,
      event_id: TEST_EVENT_BASE + 31,
      atl_btl: "BTL",
      product_name_qlik: "FilterTestStandalone",
    });
    standaloneId = r2.data.data.id;
    createdIds.push(standaloneId);
  });

  test("returns 200 with data array and pagination", async () => {
    const res = await http.get("/api/products/plans");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.data.data)).toBe(true);
    expect(res.data.pagination).toBeDefined();
    expect(res.data.pagination).toHaveProperty("limit");
    expect(res.data.pagination).toHaveProperty("offset");
  });

  test("filters by plan_type=combo returns only combo plans", async () => {
    const res = await http.get("/api/products/plans?plan_type=combo");
    expect(res.status).toBe(200);
    res.data.data.forEach((p) => expect(p.plan_type).toBe("combo"));
  });

  test("filters by plan_type (comma-separated) returns multiple types", async () => {
    const res = await http.get("/api/products/plans?plan_type=combo,standalone");
    expect(res.status).toBe(200);
    const types = [...new Set(res.data.data.map((p) => p.plan_type))];
    expect(types).toContain("combo");
    expect(types).toContain("standalone");
    types.forEach((t) => expect(["combo", "standalone"]).toContain(t));
  });

  test("filters by event_id returns the matching plan", async () => {
    const res = await http.get(`/api/products/plans?event_id=${TEST_EVENT_BASE + 30}`);
    expect(res.status).toBe(200);
    expect(res.data.data.length).toBeGreaterThanOrEqual(1);
    res.data.data.forEach((p) => expect(p.event_id).toBe(TEST_EVENT_BASE + 30));
  });

  test("filters by atl_btl=ATL returns only ATL plans", async () => {
    const res = await http.get("/api/products/plans?atl_btl=ATL");
    expect(res.status).toBe(200);
    res.data.data.forEach((p) => expect(p.atl_btl).toBe("ATL"));
  });

  test("filters by workflow_status=Draft returns only Draft plans", async () => {
    const res = await http.get("/api/products/plans?workflow_status=Draft");
    expect(res.status).toBe(200);
    res.data.data.forEach((p) => expect(p.workflow_status).toBe("Draft"));
  });

  test("free-text search (q) finds plans by product_name_qlik", async () => {
    const res = await http.get("/api/products/plans?q=FilterTestCombo");
    expect(res.status).toBe(200);
    expect(res.data.data.some((p) => p.id === comboId)).toBe(true);
  });

  test("JSONB search (jsonb_q) finds plans by JSONB content", async () => {
    // Create a plan with a specific JSONB value
    const r = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 25,
      event_id: TEST_EVENT_BASE + 32,
      volume_allocations: { data_volume: "UNIQUESEARCHTERM999" },
    });
    createdIds.push(r.data.data.id);

    const res = await http.get("/api/products/plans?jsonb_q=UNIQUESEARCHTERM999");
    expect(res.status).toBe(200);
    expect(res.data.data.some((p) => p.event_id === TEST_EVENT_BASE + 32)).toBe(true);
  });

  test("pagination: limit param caps results", async () => {
    const res = await http.get("/api/products/plans?limit=2");
    expect(res.status).toBe(200);
    expect(res.data.data.length).toBeLessThanOrEqual(2);
    expect(res.data.pagination.limit).toBe(2);
  });

  test("pagination: offset param skips records", async () => {
    const res1 = await http.get("/api/products/plans?limit=5&offset=0");
    const res2 = await http.get("/api/products/plans?limit=5&offset=1");
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    if (res1.data.data.length >= 2) {
      expect(res1.data.data[1].id).toBe(res2.data.data[0].id);
    }
  });

  test("launch_date_from filter excludes earlier records", async () => {
    const res = await http.get("/api/products/plans?launch_date_from=2099-01-01");
    expect(res.status).toBe(200);
    res.data.data.forEach((p) => {
      if (p.launch_date) {
        expect(new Date(p.launch_date) >= new Date("2099-01-01")).toBe(true);
      }
    });
  });
});

// ---------------------------------------------------------------------------
// PUT /api/products/plans/:id
// ---------------------------------------------------------------------------
describe("API-006: PUT /api/products/plans/:id – update plan", () => {
  let planId;

  beforeAll(async () => {
    const res = await http.post("/api/products/plans", {
      plan_type: "combo",
      retail_price: 19,
      event_id: TEST_EVENT_BASE + 40,
      product_name_qlik: "UpdateTest",
    });
    planId = res.data.data.id;
    createdIds.push(planId);
  });

  test("updates plan fields and returns 200 with updated data", async () => {
    const res = await http.put(`/api/products/plans/${planId}`, {
      plan_type: "combo",
      retail_price: 39,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 40,
      product_name_qlik: "UpdatedName",
    });
    expect(res.status).toBe(200);
    expect(res.data.data.id).toBe(planId);
    expect(Number(res.data.data.retail_price)).toBe(39);
    expect(res.data.data.product_name_qlik).toBe("UpdatedName");
  });

  test("recalculates vat_amount after price update", async () => {
    const res = await http.put(`/api/products/plans/${planId}`, {
      plan_type: "combo",
      retail_price: 200,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 40,
    });
    expect(res.status).toBe(200);
    expect(Number(res.data.data.vat_amount)).toBeCloseTo(30, 1);
    expect(Number(res.data.data.collected_revenue)).toBeCloseTo(170, 1);
  });

  test("updates volume_allocations JSONB", async () => {
    const res = await http.put(`/api/products/plans/${planId}`, {
      plan_type: "combo",
      retail_price: 200,
      vat_rate: 0.15,
      event_id: TEST_EVENT_BASE + 40,
      volume_allocations: { data_volume: "20GB", streaming_services: "Yes" },
    });
    expect(res.status).toBe(200);
    expect(res.data.data.volume_allocations).toEqual(
      expect.objectContaining({ data_volume: "20GB" })
    );
  });

  test("returns 404 when updating non-existent plan", async () => {
    const res = await http.put("/api/products/plans/999999999", {
      plan_type: "combo",
      retail_price: 10,
    });
    expect(res.status).toBe(404);
  });

  test("returns 400 for invalid plan_type on update", async () => {
    const res = await http.put(`/api/products/plans/${planId}`, {
      plan_type: "not_a_type",
      retail_price: 10,
    });
    expect(res.status).toBe(400);
  });
});
