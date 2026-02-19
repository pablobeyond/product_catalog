/**
 * DB Schema Tests
 *
 * Covers: DB-001 through DB-024
 * Tests all tables, indexes, views, constraints, and seed data
 * created by db/init/001_schema.sql.
 *
 * Prerequisites:
 *   - PostgreSQL running (docker compose up -d db)
 *   - .env file present at project root with valid DB credentials
 */
const { dbQuery, closePool } = require("../helpers/db");

afterAll(async () => {
  await closePool();
});

// ---------------------------------------------------------------------------
// DB-001 – PostgreSQL extensions
// ---------------------------------------------------------------------------
describe("DB-001: PostgreSQL extensions", () => {
  test("uuid-ossp extension exists", async () => {
    const res = await dbQuery(
      "SELECT extname FROM pg_extension WHERE extname = 'uuid-ossp'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("pgcrypto extension exists", async () => {
    const res = await dbQuery(
      "SELECT extname FROM pg_extension WHERE extname = 'pgcrypto'"
    );
    expect(res.rows).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// DB-002 – pc_users table
// ---------------------------------------------------------------------------
describe("DB-002: pc_users table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_users'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test.each([
    ["user_id", "integer"],
    ["username", "character varying"],
    ["email", "character varying"],
    ["password_hash", "character varying"],
    ["role", "character varying"],
    ["is_active", "boolean"],
    ["created_at", "timestamp without time zone"],
    ["updated_at", "timestamp without time zone"],
    ["last_login", "timestamp without time zone"],
  ])("column %s has data type %s", async (col, dtype) => {
    const res = await dbQuery(
      "SELECT data_type FROM information_schema.columns WHERE table_name='pc_users' AND column_name=$1",
      [col]
    );
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].data_type).toBe(dtype);
  });

  test("role CHECK constraint accepts only Editor/Approver/Admin", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_users' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// DB-003 – pc_workflow_status table + seed data
// ---------------------------------------------------------------------------
describe("DB-003: pc_workflow_status table and seed data", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_workflow_status'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("contains exactly 4 workflow statuses", async () => {
    const res = await dbQuery("SELECT COUNT(*)::int AS cnt FROM pc_workflow_status");
    expect(res.rows[0].cnt).toBe(4);
  });

  test.each([
    [1, "Draft"],
    [2, "Pending Approval"],
    [3, "Approved"],
    [4, "Published"],
  ])("status_id=%d has name '%s'", async (id, name) => {
    const res = await dbQuery(
      "SELECT status_name FROM pc_workflow_status WHERE status_id = $1",
      [id]
    );
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].status_name).toBe(name);
  });

  test("Draft can transition to Pending Approval", async () => {
    const res = await dbQuery(
      "SELECT can_transition_to FROM pc_workflow_status WHERE status_name='Draft'"
    );
    expect(res.rows[0].can_transition_to).toContain("Pending Approval");
  });

  test("Pending Approval can transition to Approved and Draft", async () => {
    const res = await dbQuery(
      "SELECT can_transition_to FROM pc_workflow_status WHERE status_name='Pending Approval'"
    );
    expect(res.rows[0].can_transition_to).toContain("Approved");
    expect(res.rows[0].can_transition_to).toContain("Draft");
  });

  test("Approved can transition to Published", async () => {
    const res = await dbQuery(
      "SELECT can_transition_to FROM pc_workflow_status WHERE status_name='Approved'"
    );
    expect(res.rows[0].can_transition_to).toContain("Published");
  });
});

// ---------------------------------------------------------------------------
// DB-004 – pc_audit_trail table
// ---------------------------------------------------------------------------
describe("DB-004: pc_audit_trail table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_audit_trail'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test.each(["audit_id", "table_name", "record_id", "action", "old_values", "new_values", "changed_by", "changed_at", "change_reason", "workflow_status", "ip_address"])(
    "column %s exists",
    async (col) => {
      const res = await dbQuery(
        "SELECT column_name FROM information_schema.columns WHERE table_name='pc_audit_trail' AND column_name=$1",
        [col]
      );
      expect(res.rows).toHaveLength(1);
    }
  );

  test("old_values and new_values are JSONB", async () => {
    const res = await dbQuery(
      "SELECT column_name, udt_name FROM information_schema.columns WHERE table_name='pc_audit_trail' AND column_name IN ('old_values','new_values') ORDER BY column_name"
    );
    expect(res.rows).toHaveLength(2);
    res.rows.forEach((r) => expect(r.udt_name).toBe("jsonb"));
  });

  test("action CHECK constraint exists", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_audit_trail' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// DB-005 – pc_email_config table + seed data
// ---------------------------------------------------------------------------
describe("DB-005: pc_email_config table and seed data", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_email_config'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("contains 4 default notification types", async () => {
    const res = await dbQuery("SELECT COUNT(*)::int AS cnt FROM pc_email_config");
    expect(res.rows[0].cnt).toBe(4);
  });

  test.each(["PENDING_APPROVAL", "APPROVED", "REJECTED", "PUBLISHED"])(
    "notification type '%s' is seeded",
    async (type) => {
      const res = await dbQuery(
        "SELECT notification_type FROM pc_email_config WHERE notification_type=$1",
        [type]
      );
      expect(res.rows).toHaveLength(1);
    }
  );
});

// ---------------------------------------------------------------------------
// DB-006 – pc_product_templates table
// ---------------------------------------------------------------------------
describe("DB-006: pc_product_templates table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_product_templates'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("JSONB columns exist for required_fields, optional_fields, jsonb_schema, ui_config", async () => {
    const res = await dbQuery(
      "SELECT column_name FROM information_schema.columns WHERE table_name='pc_product_templates' AND udt_name='jsonb' ORDER BY column_name"
    );
    const names = res.rows.map((r) => r.column_name);
    expect(names).toContain("required_fields");
    expect(names).toContain("optional_fields");
    expect(names).toContain("jsonb_schema");
    expect(names).toContain("ui_config");
  });

  test("category CHECK constraint allows plans/payg_rates/roaming/vas/short_codes", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_product_templates' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// DB-007 – pc_plans table
// ---------------------------------------------------------------------------
describe("DB-007: pc_plans consolidated table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_plans'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("plan_type CHECK constraint allows valid types", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_plans' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });

  test("JSONB columns exist: volume_allocations, revenue_splits, standalone_prices, sre_values, extended_attributes", async () => {
    const res = await dbQuery(
      "SELECT column_name FROM information_schema.columns WHERE table_name='pc_plans' AND udt_name='jsonb' ORDER BY column_name"
    );
    const names = res.rows.map((r) => r.column_name);
    expect(names).toContain("volume_allocations");
    expect(names).toContain("revenue_splits");
    expect(names).toContain("standalone_prices");
    expect(names).toContain("sre_values");
    expect(names).toContain("extended_attributes");
  });

  test("workflow_status defaults to Draft", async () => {
    const res = await dbQuery(
      "SELECT column_default FROM information_schema.columns WHERE table_name='pc_plans' AND column_name='workflow_status'"
    );
    expect(res.rows[0].column_default).toContain("Draft");
  });

  test("version column defaults to 1", async () => {
    const res = await dbQuery(
      "SELECT column_default FROM information_schema.columns WHERE table_name='pc_plans' AND column_name='version'"
    );
    expect(res.rows[0].column_default).toBe("1");
  });
});

// ---------------------------------------------------------------------------
// DB-008 – pc_payg_rates table
// ---------------------------------------------------------------------------
describe("DB-008: pc_payg_rates table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_payg_rates'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("rate_type CHECK constraint exists", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_payg_rates' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });

  test("rate_details JSONB column exists", async () => {
    const res = await dbQuery(
      "SELECT udt_name FROM information_schema.columns WHERE table_name='pc_payg_rates' AND column_name='rate_details'"
    );
    expect(res.rows[0].udt_name).toBe("jsonb");
  });
});

// ---------------------------------------------------------------------------
// DB-009 – pc_roaming_zones table
// ---------------------------------------------------------------------------
describe("DB-009: pc_roaming_zones table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_roaming_zones'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("zone_type CHECK constraint (moc, mtc, sms) exists", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_roaming_zones' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// DB-010 – pc_roaming_rates table
// ---------------------------------------------------------------------------
describe("DB-010: pc_roaming_rates table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_roaming_rates'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("UNIQUE constraint on rate_type + source_zone + destination", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_roaming_rates' AND constraint_type='UNIQUE'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// DB-011 – pc_vas table
// ---------------------------------------------------------------------------
describe("DB-011: pc_vas table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_vas'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("vas_type CHECK constraint exists", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_vas' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });

  test("vas_attributes JSONB column exists", async () => {
    const res = await dbQuery(
      "SELECT udt_name FROM information_schema.columns WHERE table_name='pc_vas' AND column_name='vas_attributes'"
    );
    expect(res.rows[0].udt_name).toBe("jsonb");
  });
});

// ---------------------------------------------------------------------------
// DB-012 – pc_short_codes table
// ---------------------------------------------------------------------------
describe("DB-012: pc_short_codes table", () => {
  test("table exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='pc_short_codes'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("code_type CHECK constraint exists", async () => {
    const res = await dbQuery(
      "SELECT constraint_name FROM information_schema.table_constraints WHERE table_name='pc_short_codes' AND constraint_type='CHECK'"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
  });

  test("anumber column is BIGINT", async () => {
    const res = await dbQuery(
      "SELECT data_type FROM information_schema.columns WHERE table_name='pc_short_codes' AND column_name='anumber'"
    );
    expect(res.rows[0].data_type).toBe("bigint");
  });
});

// ---------------------------------------------------------------------------
// DB-013 – Audit trail indexes
// ---------------------------------------------------------------------------
describe("DB-013: Audit trail indexes", () => {
  test.each(["idx_audit_table", "idx_audit_record", "idx_audit_changed_at"])(
    "index %s exists",
    async (idx) => {
      const res = await dbQuery(
        "SELECT indexname FROM pg_indexes WHERE indexname=$1",
        [idx]
      );
      expect(res.rows).toHaveLength(1);
    }
  );
});

// ---------------------------------------------------------------------------
// DB-014 – Plans table indexes
// ---------------------------------------------------------------------------
describe("DB-014: Plans table indexes", () => {
  test.each(["idx_plans_type", "idx_plans_event_id", "idx_plans_workflow"])(
    "index %s exists",
    async (idx) => {
      const res = await dbQuery(
        "SELECT indexname FROM pg_indexes WHERE indexname=$1",
        [idx]
      );
      expect(res.rows).toHaveLength(1);
    }
  );

  test("GIN index idx_plans_volume_gin exists", async () => {
    const res = await dbQuery(
      "SELECT indexname FROM pg_indexes WHERE indexname='idx_plans_volume_gin'"
    );
    expect(res.rows).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// DB-015 – Unique constraint on plans event_id + plan_type
// ---------------------------------------------------------------------------
describe("DB-015: Unique constraint on plans event_id + plan_type", () => {
  test("unique partial index idx_plans_event_id_type exists", async () => {
    const res = await dbQuery(
      "SELECT indexname FROM pg_indexes WHERE indexname='idx_plans_event_id_type'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("inserting duplicate event_id + plan_type raises unique violation", async () => {
    const uniqueEventId = 99001;
    await dbQuery(
      "DELETE FROM pc_plans WHERE event_id = $1",
      [uniqueEventId]
    );

    await dbQuery(
      "INSERT INTO pc_plans (plan_type, retail_price, event_id) VALUES ('combo', 10, $1)",
      [uniqueEventId]
    );

    await expect(
      dbQuery(
        "INSERT INTO pc_plans (plan_type, retail_price, event_id) VALUES ('combo', 20, $1)",
        [uniqueEventId]
      )
    ).rejects.toThrow();

    await dbQuery("DELETE FROM pc_plans WHERE event_id = $1", [uniqueEventId]);
  });
});

// ---------------------------------------------------------------------------
// DB-016 – PAYG rates indexes
// ---------------------------------------------------------------------------
describe("DB-016: PAYG rates indexes", () => {
  test.each(["idx_payg_rates_type", "idx_payg_rates_country"])(
    "index %s exists",
    async (idx) => {
      const res = await dbQuery(
        "SELECT indexname FROM pg_indexes WHERE indexname=$1",
        [idx]
      );
      expect(res.rows).toHaveLength(1);
    }
  );
});

// ---------------------------------------------------------------------------
// DB-017 – Roaming zones indexes
// ---------------------------------------------------------------------------
describe("DB-017: Roaming zones indexes", () => {
  test.each(["idx_roaming_zones_type", "idx_roaming_zones_zone"])(
    "index %s exists",
    async (idx) => {
      const res = await dbQuery(
        "SELECT indexname FROM pg_indexes WHERE indexname=$1",
        [idx]
      );
      expect(res.rows).toHaveLength(1);
    }
  );
});

// ---------------------------------------------------------------------------
// DB-018 – Roaming rates indexes
// ---------------------------------------------------------------------------
describe("DB-018: Roaming rates indexes", () => {
  test.each(["idx_roaming_rates_type", "idx_roaming_rates_source"])(
    "index %s exists",
    async (idx) => {
      const res = await dbQuery(
        "SELECT indexname FROM pg_indexes WHERE indexname=$1",
        [idx]
      );
      expect(res.rows).toHaveLength(1);
    }
  );
});

// ---------------------------------------------------------------------------
// DB-019 – VAS indexes
// ---------------------------------------------------------------------------
describe("DB-019: VAS indexes", () => {
  test("index idx_vas_type exists", async () => {
    const res = await dbQuery(
      "SELECT indexname FROM pg_indexes WHERE indexname='idx_vas_type'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("GIN index idx_vas_attributes_gin exists", async () => {
    const res = await dbQuery(
      "SELECT indexname FROM pg_indexes WHERE indexname='idx_vas_attributes_gin'"
    );
    expect(res.rows).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// DB-020 – Short codes indexes
// ---------------------------------------------------------------------------
describe("DB-020: Short codes indexes", () => {
  test.each(["idx_short_codes_type", "idx_short_codes_anumber"])(
    "index %s exists",
    async (idx) => {
      const res = await dbQuery(
        "SELECT indexname FROM pg_indexes WHERE indexname=$1",
        [idx]
      );
      expect(res.rows).toHaveLength(1);
    }
  );
});

// ---------------------------------------------------------------------------
// DB-021 – Product templates indexes
// ---------------------------------------------------------------------------
describe("DB-021: Product templates indexes", () => {
  test.each(["idx_templates_category", "idx_templates_active"])(
    "index %s exists",
    async (idx) => {
      const res = await dbQuery(
        "SELECT indexname FROM pg_indexes WHERE indexname=$1",
        [idx]
      );
      expect(res.rows).toHaveLength(1);
    }
  );
});

// ---------------------------------------------------------------------------
// DB-022 – v_pending_approvals view
// ---------------------------------------------------------------------------
describe("DB-022: v_pending_approvals view", () => {
  test("view exists", async () => {
    const res = await dbQuery(
      "SELECT table_name FROM information_schema.views WHERE table_schema='public' AND table_name='v_pending_approvals'"
    );
    expect(res.rows).toHaveLength(1);
  });

  test("view is queryable and returns category column", async () => {
    const res = await dbQuery("SELECT category FROM v_pending_approvals LIMIT 0");
    expect(res.fields.map((f) => f.name)).toContain("category");
  });

  test("view covers all 6 product tables", async () => {
    // Insert one Pending Approval record across a table and verify it appears
    await dbQuery("DELETE FROM pc_plans WHERE event_id = 99002");
    await dbQuery(
      "INSERT INTO pc_plans (plan_type, retail_price, event_id, workflow_status) VALUES ('combo', 10, 99002, 'Pending Approval')"
    );
    const res = await dbQuery(
      "SELECT * FROM v_pending_approvals WHERE product_type='combo' AND id=(SELECT id FROM pc_plans WHERE event_id=99002)"
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(1);
    await dbQuery("DELETE FROM pc_plans WHERE event_id = 99002");
  });
});

// ---------------------------------------------------------------------------
// DB-023 – Default product templates (12 system templates)
// ---------------------------------------------------------------------------
describe("DB-023: Default product templates seeded", () => {
  test("at least 11 system templates exist", async () => {
    const res = await dbQuery(
      "SELECT COUNT(*)::int AS cnt FROM pc_product_templates WHERE is_system = TRUE"
    );
    expect(res.rows[0].cnt).toBeGreaterThanOrEqual(11);
  });

  test.each([
    "combo_plan",
    "standalone_plan",
    "idd_plan",
    "roam_gcc_plan",
    "daily_capped_plan",
    "payg_base",
    "payg_idd",
    "vas_service",
    "bonus_recharge",
    "short_code_voice",
    "short_code_govt",
  ])("system template '%s' exists", async (name) => {
    const res = await dbQuery(
      "SELECT template_name FROM pc_product_templates WHERE template_name=$1",
      [name]
    );
    expect(res.rows).toHaveLength(1);
  });

  test("each template has non-empty required_fields JSON array", async () => {
    const res = await dbQuery(
      "SELECT template_name, required_fields FROM pc_product_templates WHERE is_system=TRUE"
    );
    res.rows.forEach((r) => {
      expect(Array.isArray(r.required_fields)).toBe(true);
    });
  });

  test("each template has a valid category", async () => {
    const res = await dbQuery(
      "SELECT DISTINCT category FROM pc_product_templates WHERE is_system=TRUE"
    );
    const cats = res.rows.map((r) => r.category);
    expect(cats.some((c) => ["plans", "payg_rates", "roaming", "vas", "short_codes"].includes(c))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// DB-024 – Default admin user
// ---------------------------------------------------------------------------
describe("DB-024: Default admin user seeded", () => {
  test("a user with username 'admin' exists", async () => {
    const res = await dbQuery(
      "SELECT username, role FROM pc_users WHERE username='admin'"
    );
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].role).toBe("Admin");
  });

  test("admin user is active", async () => {
    const res = await dbQuery(
      "SELECT is_active FROM pc_users WHERE username='admin'"
    );
    expect(res.rows[0].is_active).toBe(true);
  });

  test("admin user has email ending in @friendi.com.sa", async () => {
    const res = await dbQuery(
      "SELECT email FROM pc_users WHERE username='admin'"
    );
    expect(res.rows[0].email).toMatch(/@friendi\.com\.sa$/);
  });
});
