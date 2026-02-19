/**
 * Export API Tests
 *
 * Covers:
 *   API-024 – GET /api/export/plans  (CSV export with optional filters)
 *
 * Prerequisites:
 *   - API server running
 *   - At least one plan record in the database
 */
const { asAdmin } = require("../helpers/http");
const { dbQuery, closePool } = require("../helpers/db");

const http = asAdmin();
const TEST_EVENT_BASE = 99300;
let createdIds = [];

beforeAll(async () => {
  const res = await http.post("/api/products/plans", {
    plan_type: "combo",
    retail_price: 29,
    event_id: TEST_EVENT_BASE + 1,
    product_name_qlik: "ExportTestCombo",
    atl_btl: "ATL",
  });
  createdIds.push(res.data.data.id);

  const res2 = await http.post("/api/products/plans", {
    plan_type: "standalone",
    retail_price: 15,
    event_id: TEST_EVENT_BASE + 2,
    product_name_qlik: "ExportTestStandalone",
    atl_btl: "BTL",
  });
  createdIds.push(res2.data.data.id);
});

afterAll(async () => {
  if (createdIds.length) {
    await dbQuery("DELETE FROM pc_plans WHERE id = ANY($1::int[])", [createdIds]);
  }
  await closePool();
});

describe("API-024: GET /api/export/plans", () => {
  test("returns 200 with Content-Type text/csv", async () => {
    const res = await http.get("/api/export/plans");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
  });

  test("response has Content-Disposition attachment header for download", async () => {
    const res = await http.get("/api/export/plans");
    expect(res.headers["content-disposition"]).toMatch(/attachment/);
    expect(res.headers["content-disposition"]).toMatch(/\.csv/);
  });

  test("CSV response starts with a header row", async () => {
    const res = await http.get("/api/export/plans");
    const lines = res.data.trim().split("\n");
    const headers = lines[0].split(",");
    // Should have at least the core column names
    expect(headers).toContain("id");
    expect(headers).toContain("plan_type");
    expect(headers).toContain("retail_price");
    expect(headers).toContain("workflow_status");
  });

  test("CSV contains data rows for seeded test records", async () => {
    const res = await http.get("/api/export/plans");
    expect(res.data).toContain("ExportTestCombo");
    expect(res.data).toContain("ExportTestStandalone");
  });

  test("filter by plan_type=combo returns only combo rows", async () => {
    const res = await http.get("/api/export/plans?plan_type=combo");
    expect(res.status).toBe(200);
    const lines = res.data.trim().split("\n");
    const headerLine = lines[0];
    const headers = headerLine.split(",");
    const planTypeIdx = headers.indexOf("plan_type");
    expect(planTypeIdx).toBeGreaterThanOrEqual(0);

    const dataLines = lines.slice(1).filter((l) => l.trim());
    dataLines.forEach((line) => {
      const cols = line.split(",");
      expect(cols[planTypeIdx]).toBe("combo");
    });
  });

  test("filter by workflow_status=Draft returns only Draft rows", async () => {
    const res = await http.get("/api/export/plans?workflow_status=Draft");
    expect(res.status).toBe(200);
    const lines = res.data.trim().split("\n");
    if (lines.length < 2) return; // no data rows is acceptable
    const headers = lines[0].split(",");
    const statusIdx = headers.indexOf("workflow_status");
    const dataLines = lines.slice(1).filter((l) => l.trim());
    dataLines.forEach((line) => {
      const cols = line.split(",");
      expect(cols[statusIdx]).toBe("Draft");
    });
  });

  test("returns 400 for unsupported export table", async () => {
    const res = await http.get("/api/export/payg_rates");
    expect(res.status).toBe(400);
    expect(res.data.error).toBeDefined();
  });

  test("returns empty CSV (header only) when filters match nothing", async () => {
    const res = await http.get("/api/export/plans?workflow_status=Published&plan_type=daily_capped&event_id=99999999");
    expect(res.status).toBe(200);
    // Either empty string or just a header row
    const lines = res.data.trim().split("\n").filter((l) => l.trim());
    expect(lines.length).toBeLessThanOrEqual(1);
  });
});
