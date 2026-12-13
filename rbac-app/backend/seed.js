require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem vai trò và quyền của vai trò"],
  ["roles:create", "Tạo vai trò"],
  ["roles:update", "Sửa vai trò, thay bộ quyền của vai trò"],
  ["roles:delete", "Xóa vai trò"],
  ["roles:assign", "Gán / gỡ vai trò cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({ code, resource: code.split(":")[0], action: code.split(":")[1], description }));

// Ma trận quyền mặc định (mục II.1.5)
const ROLES = [
  {
    code: "super-admin",
    name: "Quản trị viên tối cao",
    description: "Toàn quyền, kể cả quản lý vai trò và quyền",
    isSystem: true,
    permissions: PERMISSIONS.map((p) => p.code),
  },
  {
    code: "user-manager",
    name: "Quản lý người dùng",
    description: "Tạo, sửa, khóa tài khoản; gán vai trò trong phạm vi quyền của mình",
    isSystem: true,
    permissions: ["users:read", "users:create", "users:update", "roles:read", "roles:assign", "permissions:read"],
  },
  {
    code: "auditor",
    name: "Kiểm toán viên",
    description: "Chỉ xem người dùng, vai trò và danh mục quyền",
    isSystem: true,
    permissions: ["users:read", "roles:read", "permissions:read"],
  },
  { code: "member", name: "Thành viên", description: "Người dùng thông thường", isSystem: true, permissions: [] },
  // Vai trò tự tạo (không phải hệ thống)
  {
    code: "tro-giang",
    name: "Trợ giảng",
    description: "Hỗ trợ xem danh sách người dùng",
    isSystem: false,
    permissions: ["roles:read", "users:read"],
  },
];

// Mật khẩu ban đầu lấy từ biến môi trường, không ghi trong mã nguồn (repository là public)
const PASSWORD = process.env.SEED_PASSWORD;
const GV_PASSWORD = process.env.SEED_GV_PASSWORD;

// Dữ liệu tối thiểu (mục III.1.11). Bản thân ở vị trí đầu tiên.
const USERS = [
  { email: "hieu.nm235328@sis.hust.edu.vn", fullName: "Nguyễn Minh Hiếu", roles: ["super-admin"] },
  // Thành viên nhóm BTL 22
  { email: "kiet.ntt2416257@sis.hust.edu.vn", fullName: "Nguyễn Trần Tuấn Kiệt", roles: ["user-manager"] },
  { email: "anh.nd235259@sis.hust.edu.vn", fullName: "Ngô Đức Anh", roles: ["auditor"] },
  { email: "truong.pp235448@sis.hust.edu.vn", fullName: "Phạm Phú Trường", roles: ["member", "tro-giang"] },
  // Người dùng minh họa cho tìm kiếm, lọc, phân trang
  { email: "an.nguyen@example.edu.vn", fullName: "Nguyễn Văn An", phone: "+84912345678", roles: ["member"] },
  { email: "binh.tran@example.edu.vn", fullName: "Trần Thị Bình", roles: ["member"] },
  { email: "cuong.le@example.edu.vn", fullName: "Lê Văn Cường", phone: "+84901112233", roles: ["member"] },
  { email: "dung.pham@example.edu.vn", fullName: "Phạm Thị Dung", roles: ["member"], status: "locked" },
  { email: "em.hoang@example.edu.vn", fullName: "Hoàng Văn Em", roles: ["tro-giang"] },
  // Tài khoản dành cho giảng viên kiểm tra bản online (mục 1.2 của báo cáo)
  { email: "gv.admin@example.edu.vn", fullName: "Giảng viên (super-admin)", roles: ["super-admin"], gv: true },
  { email: "gv.manager@example.edu.vn", fullName: "Giảng viên (user-manager)", roles: ["user-manager"], gv: true },
  { email: "gv.auditor@example.edu.vn", fullName: "Giảng viên (auditor)", roles: ["auditor"], gv: true },
  { email: "gv.member@example.edu.vn", fullName: "Giảng viên (member)", roles: ["member"], gv: true },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([Permission.deleteMany({}), Role.deleteMany({}), User.deleteMany({})]);
  await Promise.all([Permission.init(), Role.init(), User.init()]); // tạo unique index

  await Permission.insertMany(PERMISSIONS);
  const roles = await Role.insertMany(ROLES);
  const roleId = Object.fromEntries(roles.map((r) => [r.code, r._id]));

  const [hash, gvHash] = await Promise.all([bcrypt.hash(PASSWORD, 10), bcrypt.hash(GV_PASSWORD, 10)]);
  // Tạo theo thứ tự ngược để người đầu danh sách có createdAt mới nhất,
  // nhờ đó đứng đầu khi xem danh sách với sắp xếp mặc định -createdAt
  for (const u of [...USERS].reverse()) {
    await User.create({
      email: u.email,
      fullName: u.fullName,
      phone: u.phone ?? null,
      status: u.status ?? "active",
      passwordHash: u.gv ? gvHash : hash,
      roles: u.roles.map((code) => roleId[code]),
    });
    await sleep(5);
  }
  console.log(`Đã tạo ${PERMISSIONS.length} quyền, ${roles.length} vai trò, ${USERS.length} người dùng.`);
}

(async () => {
  if (!process.env.MONGODB_URI || !PASSWORD || !GV_PASSWORD) {
    console.error("Cần đặt MONGODB_URI, SEED_PASSWORD và SEED_GV_PASSWORD trong .env trước khi chạy seed.");
    process.exit(1);
  }
  try {
    await seed();
  } catch (err) {
    console.error("Seed lỗi:", err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
