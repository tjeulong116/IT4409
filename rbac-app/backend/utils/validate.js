const { detail } = require("./http");

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;
const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
const PASSWORD_MESSAGE = "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt.";

const isText = (v) => typeof v === "string" && v.trim().length > 0;

// Kiểm tra các trường hồ sơ người dùng trước khi ghi, gom MỌI lỗi vào details một lần.
// required = true: dùng khi tạo mới (email, fullName bắt buộc); false: chỉ kiểm tra trường có gửi lên.
function checkProfile(body, details, { required }) {
  if (required || "email" in body) {
    if (!isText(body.email)) details.push(detail("email", "REQUIRED", "Email không được để trống."));
    else if (!EMAIL_RE.test(body.email.trim())) details.push(detail("email", "INVALID_VALUE", "Email không đúng định dạng."));
  }
  if (required || "fullName" in body) {
    if (!isText(body.fullName)) details.push(detail("fullName", "REQUIRED", "Họ tên không được để trống."));
    else if (body.fullName.trim().length < 2 || body.fullName.trim().length > 100)
      details.push(detail("fullName", "INVALID_VALUE", "Họ tên phải từ 2 đến 100 ký tự."));
  }
  if ("phone" in body && body.phone !== null) {
    if (typeof body.phone !== "string" || !PHONE_RE.test(body.phone.trim()))
      details.push(detail("phone", "INVALID_VALUE", "Số điện thoại theo định dạng E.164, ví dụ +84912345678."));
  }
}

// Mật khẩu mạnh (chỉ nhận khi tạo người dùng hoặc đổi mật khẩu)
function checkPassword(value, field, details) {
  if (typeof value !== "string" || !value) details.push(detail(field, "REQUIRED", "Mật khẩu không được để trống."));
  else if (!PASSWORD_RE.test(value)) details.push(detail(field, "WEAK_PASSWORD", PASSWORD_MESSAGE));
}

module.exports = { checkProfile, checkPassword, isText };
