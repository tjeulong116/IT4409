const express = require("express");
const Role = require("../models/Role");
const User = require("../models/User");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions } = require("../utils/rbac");
const { isText } = require("../utils/validate");
const { parseUserListQuery, listUsers } = require("./users");
const {
  fail,
  detail,
  notAllowedFields,
  isObjectId,
  parsePaging,
  parseSort,
  escapeRegex,
  pageMeta,
  roleView,
  permissionView,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate);

const CODE_RE = /^[a-z][a-z0-9-]{2,49}$/;

// Số người dùng (chưa bị xóa) đang mang role
const countUsers = (roleId) => User.countDocuments({ roles: roleId, status: { $ne: "deleted" } });

async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

// Kiểm tra mảng mã quyền: đúng kiểu và tồn tại trong danh mục
function checkPermissionType(perms, details) {
  if (!Array.isArray(perms) || !perms.every((p) => typeof p === "string"))
    details.push(detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền."));
}
async function findUnknownPermissions(perms) {
  const known = new Set((await Permission.find({ code: { $in: perms } })).map((p) => p.code));
  return perms.filter((p) => !known.has(p));
}
const permissionNotFound = (res, unknown) =>
  fail(
    res,
    400,
    "PERMISSION_NOT_FOUND",
    "Danh sách quyền chứa mã không tồn tại.",
    unknown.map((p) => detail("permissions", "NOT_FOUND", `Quyền '${p}' không tồn tại.`))
  );

// Tên và mô tả vai trò (dùng chung cho tạo mới và sửa)
function checkNameDescription(body, details, { required }) {
  if (required || "name" in body) {
    if (!isText(body.name)) details.push(detail("name", "REQUIRED", "Tên vai trò không được để trống."));
    else if (body.name.trim().length < 2 || body.name.trim().length > 100)
      details.push(detail("name", "INVALID_VALUE", "Tên vai trò phải từ 2 đến 100 ký tự."));
  }
  if ("description" in body && body.description !== null && typeof body.description !== "string")
    details.push(detail("description", "INVALID_VALUE", "Mô tả phải là chuỗi."));
}
const cleanDescription = (d) => (typeof d === "string" && d.trim() ? d.trim() : null);

// R1. Danh sách vai trò
router.get("/", requirePermission("roles:read"), async (req, res) => {
  const q = req.query;
  const details = [];
  const { page, limit } = parsePaging(q, details);
  const sort = parseSort(q.sort || "name", ["name", "code", "createdAt"], details);
  if (q.q !== undefined && typeof q.q !== "string")
    details.push(detail("q", "INVALID_VALUE", "q phải là chuỗi."));
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);

  const filter = {};
  if (q.q && q.q.trim()) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: "i" };
    filter.$or = [{ name: re }, { code: re }];
  }
  const [items, totalItems] = await Promise.all([
    Role.find(filter)
      .sort({ ...sort, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Role.countDocuments(filter),
  ]);
  const counts = await Promise.all(items.map((r) => countUsers(r._id)));
  res.json({ data: items.map((r, i) => roleView(r, counts[i])), meta: pageMeta(page, limit, totalItems) });
});

// R2. Tạo vai trò
router.post("/", requirePermission("roles:create"), async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["code", "name", "description", "permissions"]);
  if (!isText(body.code)) details.push(detail("code", "REQUIRED", "Mã vai trò không được để trống."));
  else if (!CODE_RE.test(body.code.trim()))
    details.push(
      detail("code", "INVALID_VALUE", "Mã vai trò: chữ thường, số, gạch nối; 3–50 ký tự; bắt đầu bằng chữ.")
    );
  checkNameDescription(body, details, { required: true });
  if (body.permissions !== undefined) checkPermissionType(body.permissions, details);
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  const perms = [...new Set(body.permissions || [])].sort();
  const unknown = await findUnknownPermissions(perms);
  if (unknown.length) return permissionNotFound(res, unknown);
  // Chống leo thang: chỉ được cấp cho vai trò những quyền mình có (BR-02)
  const missing = missingPermissions(perms, req.permissions);
  if (missing.length)
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Bạn không thể cấp các quyền mà mình không có: ${missing.join(", ")}.`);

  const code = body.code.trim();
  if (await Role.exists({ code })) return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");

  const role = await Role.create({
    code,
    name: body.name.trim(),
    description: cleanDescription(body.description),
    permissions: perms,
  });
  res.status(201).location(`${req.baseUrl}/${role._id}`).json(roleView(role, 0));
});

// R3. Chi tiết vai trò
router.get("/:roleId", requirePermission("roles:read"), loadRole, async (req, res) => {
  res.json(roleView(req.role, await countUsers(req.role._id)));
});

// R4. Sửa tên, mô tả (mã, isSystem, bộ quyền không sửa ở đây)
router.patch("/:roleId", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["name", "description"]);
  checkNameDescription(body, details, { required: false });
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  if ("name" in body) req.role.name = body.name.trim();
  if ("description" in body) req.role.description = cleanDescription(body.description);
  await req.role.save();
  res.json(roleView(req.role, await countUsers(req.role._id)));
});

// R5. Xóa vai trò
router.delete("/:roleId", requirePermission("roles:delete"), loadRole, async (req, res) => {
  if (req.role.isSystem)
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Vai trò hệ thống không được xóa hoặc đổi bộ quyền.");
  const inUse = await countUsers(req.role._id);
  if (inUse > 0)
    return fail(res, 409, "ROLE_IN_USE", `Vai trò đang được gán cho ${inUse} người dùng, hãy gỡ vai trò trước khi xóa.`);
  await req.role.deleteOne();
  // Dọn tham chiếu còn sót ở các tài khoản đã xóa mềm
  await User.updateMany({ roles: req.role._id }, { $pull: { roles: req.role._id } });
  res.status(204).end();
});

// RP1. Quyền của vai trò
router.get("/:roleId/permissions", requirePermission("roles:read"), loadRole, async (req, res) => {
  const items = await Permission.find({ code: { $in: req.role.permissions } }).sort({ resource: 1, code: 1 });
  res.json({ data: items.map(permissionView), meta: { totalItems: items.length } });
});

// RP2. Thay TOÀN BỘ bộ quyền
router.put("/:roleId/permissions", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["permissions"]);
  if (body.permissions === undefined) details.push(detail("permissions", "REQUIRED", "Thiếu permissions."));
  else checkPermissionType(body.permissions, details);
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  const perms = [...new Set(body.permissions)].sort();
  const unknown = await findUnknownPermissions(perms);
  if (unknown.length) return permissionNotFound(res, unknown);
  if (req.role.isSystem)
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Vai trò hệ thống không được xóa hoặc đổi bộ quyền.");

  // Chống leo thang trên PHẦN THAY ĐỔI: quyền thêm vào và quyền bị bớt đi đều phải là quyền mình có
  const current = req.role.permissions;
  const changed = [...perms.filter((p) => !current.includes(p)), ...current.filter((p) => !perms.includes(p))];
  const missing = missingPermissions(changed, req.permissions);
  if (missing.length)
    return fail(
      res,
      403,
      "PRIVILEGE_ESCALATION",
      `Bạn không thể thêm hoặc bớt các quyền mà mình không có: ${missing.join(", ")}.`
    );

  req.role.permissions = perms;
  await req.role.save();
  res.json(roleView(req.role, await countUsers(req.role._id)));
});

// Mở rộng: người dùng đang mang vai trò (phân trang như GET /users)
router.get("/:roleId/users", requirePermission("roles:read", "users:read"), loadRole, async (req, res) => {
  const details = [];
  const q = { ...req.query };
  delete q.roleId; // vai trò lấy từ URI
  const paging = parseUserListQuery(q, details);
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  const filter = { roles: req.role._id, status: q.status || { $ne: "deleted" } };
  if (q.q) {
    const re = { $regex: escapeRegex(q.q.trim()), $options: "i" };
    filter.$or = [{ fullName: re }, { email: re }];
  }
  res.json(await listUsers(filter, paging));
});

module.exports = router;
