const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { authenticate } = require("../middleware/auth");
const { fail, detail, notAllowedFields, userView } = require("../utils/http");
const { checkProfile, checkPassword } = require("../utils/validate");

const router = express.Router();
const ACCESS_TTL = Number(process.env.ACCESS_TOKEN_TTL || 3600);
// Hash giả: khi email không tồn tại vẫn chạy bcrypt.compare để thời gian phản hồi như nhau (chống dò email)
const DUMMY_HASH = "$2b$10$agOniLh6pxtsJKGdWnukAendB7RSgOPv9Cpto0IbzvTjnqNkohVBy";

const meView = (user, permissions) => ({ ...userView(user), permissions: [...permissions].sort() });

// A1. Đăng nhập
router.post("/auth/tokens", async (req, res) => {
  const { grantType, email, password } = req.body || {};
  const details = [];
  if (grantType !== "password") details.push(detail("grantType", "UNSUPPORTED", "grantType phải là 'password'."));
  if (typeof email !== "string" || !email.trim()) details.push(detail("email", "REQUIRED", "Thiếu email."));
  if (typeof password !== "string" || !password) details.push(detail("password", "REQUIRED", "Thiếu mật khẩu."));
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  // Tài khoản deleted coi như không tồn tại (BR-08)
  const user = await User.findOne({ email: email.trim().toLowerCase(), status: { $ne: "deleted" } }).select(
    "+passwordHash"
  );
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) return fail(res, 401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");

  // Chỉ báo bị khóa khi mật khẩu đúng, người không biết mật khẩu không dò được trạng thái tài khoản
  if (user.status === "locked") return fail(res, 403, "ACCOUNT_LOCKED", "Tài khoản của bạn đã bị khóa.");

  user.lastLoginAt = new Date();
  await user.save();

  // Payload chỉ chứa sub, KHÔNG nhúng danh sách quyền vào token (BR-07)
  const accessToken = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: ACCESS_TTL });
  res.set("Cache-Control", "no-store");
  res.json({ tokenType: "Bearer", accessToken, expiresIn: ACCESS_TTL });
});

// M1. Hồ sơ của tôi + vai trò + quyền hiệu lực
router.get("/me", authenticate, (req, res) => {
  res.json(meView(req.user, req.permissions));
});

// Mở rộng: tự sửa hồ sơ (chỉ họ tên, số điện thoại)
router.patch("/me", authenticate, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["fullName", "phone"]);
  checkProfile(body, details, { required: false });
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  if ("fullName" in body) req.user.fullName = body.fullName.trim();
  if ("phone" in body) req.user.phone = body.phone === null ? null : body.phone.trim();
  await req.user.save();
  res.json(meView(req.user, req.permissions));
});

// Mở rộng: đổi mật khẩu của chính mình
router.put("/me/password", authenticate, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["currentPassword", "newPassword"]);
  if (typeof body.currentPassword !== "string" || !body.currentPassword)
    details.push(detail("currentPassword", "REQUIRED", "Nhập mật khẩu hiện tại."));
  checkPassword(body.newPassword, "newPassword", details);
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  const user = await User.findById(req.user._id).select("+passwordHash");
  if (!(await bcrypt.compare(body.currentPassword, user.passwordHash)))
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", [
      detail("currentPassword", "INCORRECT", "Mật khẩu hiện tại không đúng."),
    ]);
  if (body.currentPassword === body.newPassword)
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", [
      detail("newPassword", "SAME_AS_CURRENT", "Mật khẩu mới phải khác mật khẩu hiện tại."),
    ]);

  user.passwordHash = await bcrypt.hash(body.newPassword, 10);
  await user.save();
  res.status(204).end();
});

module.exports = router;
