// Điểm vào serverless trên Vercel: vercel.json rewrite mọi đường dẫn về /api,
// Express nhận nguyên URL gốc (/api/v1/...) và tự định tuyến. Kết nối DB nằm trong middleware của app.js.
module.exports = require("../app");
