const crypto = require("crypto");
const express = require("express");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { fail, detail, permissionView } = require("../utils/http");

const router = express.Router();

// P1. Danh mục quyền (chỉ đọc), lọc theo resource, sắp xếp theo resource, code
router.get("/", authenticate, requirePermission("permissions:read"), async (req, res) => {
  const filter = {};
  if (req.query.resource !== undefined) {
    if (typeof req.query.resource !== "string" || !req.query.resource.trim())
      return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", [
        detail("resource", "INVALID_VALUE", "resource phải là chuỗi, ví dụ users."),
      ]);
    filter.resource = req.query.resource.trim();
  }
  const items = await Permission.find(filter).sort({ resource: 1, code: 1 });
  const body = { data: items.map(permissionView), meta: { totalItems: items.length } };

  // Mở rộng: ETag / 304 Not Modified – danh mục cố định nên client kiểm tra lại bằng If-None-Match
  const etag = `"${crypto.createHash("sha1").update(JSON.stringify(body)).digest("base64url")}"`;
  res.set("ETag", etag);
  res.set("Cache-Control", "private, no-cache");
  if (req.fresh) return res.status(304).end();
  res.json(body);
});

module.exports = router;
