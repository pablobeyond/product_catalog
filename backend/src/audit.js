const { query } = require("./db");

/**
 * Writes an audit trail entry.
 *
 * oldValues/newValues should be plain JS objects (will be stored as JSONB).
 */
async function writeAudit({
  tableName,
  recordId,
  action,
  oldValues,
  newValues,
  changedBy,
  workflowStatus,
  changeReason,
  ipAddress,
}) {
  await query(
    `
    INSERT INTO pc_audit_trail
      (table_name, record_id, action, old_values, new_values, changed_by, workflow_status, change_reason, ip_address)
    VALUES
      ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9)
    `,
    [
      tableName,
      recordId,
      action,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null,
      changedBy ?? null,
      workflowStatus ?? null,
      changeReason ?? null,
      ipAddress ?? null,
    ]
  );
}

module.exports = { writeAudit };

