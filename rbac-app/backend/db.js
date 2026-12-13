const mongoose = require("mongoose");

let connecting = null;

// Kết nối MongoDB một lần rồi dùng lại cho các request sau.
// Trên Vercel (serverless) mỗi instance giữ kết nối giữa các lần gọi; ở local chỉ gọi một lần khi khởi động.
async function connectDB(uri = process.env.MONGODB_URI) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (!uri) throw new Error("Thiếu biến môi trường MONGODB_URI");
  if (!connecting) connecting = mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await connecting;
  } catch (err) {
    connecting = null; // lần sau thử kết nối lại
    throw err;
  }
  return mongoose.connection;
}

module.exports = { connectDB };
