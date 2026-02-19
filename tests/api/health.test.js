/**
 * Health Check Tests
 *
 * Covers: API-002 (DB connection), general server liveness
 *
 * Prerequisites:
 *   - API server running (npm run dev inside backend/)
 *   - PostgreSQL running and reachable
 */
const { api } = require("../helpers/http");

describe("GET /health", () => {
  test("returns 200 with { ok: true }", async () => {
    const res = await api.get("/health");
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ ok: true });
  });

  test("responds with Content-Type application/json", async () => {
    const res = await api.get("/health");
    expect(res.headers["content-type"]).toMatch(/application\/json/);
  });
});
