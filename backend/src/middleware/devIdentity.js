/**
 * Dev-only identity placeholder until authentication is implemented.
 *
 * - Sets req.user = { userId, role }
 * - Defaults to userId=1 (the seeded admin user) and role=Admin
 * - Supports overriding with headers:
 *   - x-user-id: integer
 *   - x-user-role: Editor|Approver|Admin
 */
function devIdentity(req, _res, next) {
  const userIdRaw = req.header("x-user-id");
  const roleRaw = req.header("x-user-role");

  const userId =
    userIdRaw && Number.isInteger(Number(userIdRaw)) ? Number(userIdRaw) : 1;
  const role = roleRaw || "Admin";

  req.user = { userId, role };
  next();
}

module.exports = { devIdentity };

