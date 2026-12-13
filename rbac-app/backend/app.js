const express = require("express");
const cors = require("cors");
const { connectDB } = require("./db");
const { fail, detail } = require("./utils/http");

const app = express();
app.disable("x-powered-by");
app.set("etag", false); // ETag chỉ dùng có chủ đích ở GET /permissions

// CORS: chỉ cho phép các origin trong danh sách trắng (KHÔNG dùng cors() mở cho mọi origin)
const allowed = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, cb) => cb(null, !origin || allowed.includes(origin)),
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "If-None-Match"],
    exposedHeaders: ["Location", "ETag"],
    maxAge: 600,
  })
);
app.use(express.json({ limit: "100kb" }));

// Dữ liệu người dùng/phân quyền không được cache ở trình duyệt hay proxy
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Bảo đảm đã kết nối CSDL (server.js kết nối sẵn khi khởi động; trên Vercel kết nối ở request đầu tiên)
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (err) {
    console.error("MongoDB Error:", err.message);
    fail(res, 503, "SERVICE_UNAVAILABLE", "Không kết nối được cơ sở dữ liệu. Vui lòng thử lại sau.");
  }
});

// Routes
app.get("/api/v1/health", (req, res) => res.json({ status: "ok", time: new Date().toISOString() }));
app.use("/api/v1", require("./routes/auth")); // /auth/tokens, /me
app.use("/api/v1/users", require("./routes/users"));
app.use("/api/v1/roles", require("./routes/roles"));
app.use("/api/v1/permissions", require("./routes/permissions"));

// 404 cho endpoint không tồn tại
app.use((req, res) => fail(res, 404, "ENDPOINT_NOT_FOUND", `Không có endpoint ${req.method} ${req.path}.`));

// Error handler chung
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return fail(res, 400, "MALFORMED_JSON", "Body không phải JSON hợp lệ.");
  if (err.type === "entity.too.large") return fail(res, 413, "PAYLOAD_TOO_LARGE", "Body vượt quá giới hạn 100 KB.");
  if (err.name === "ValidationError") {
    const details = Object.values(err.errors).map((e) =>
      detail(e.path, e.kind === "required" ? "REQUIRED" : "INVALID_VALUE", e.message)
    );
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }
  if (err.code === 11000) {
    // Unique index là lưới an toàn khi hai request ghi trùng cùng lúc
    const field = Object.keys(err.keyPattern || {})[0];
    if (field === "email") return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    if (field === "code") return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
    return fail(res, 409, "CONFLICT", "Dữ liệu bị trùng.");
  }
  console.error(err); // chi tiết chỉ ghi log phía server
  return fail(res, 500, "INTERNAL_ERROR", "Đã có lỗi phía server. Vui lòng thử lại sau.");
});

module.exports = app;
