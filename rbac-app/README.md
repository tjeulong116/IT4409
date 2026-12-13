# Ex4 – Fullstack RBAC (IT4409)

Nguyễn Minh Hiếu – MSSV 20235328

| Phần | Công nghệ | Online |
|---|---|---|
| Frontend | React 18 (CDN) + Axios, 1 file `frontend/index.html` | https://it4409.vercel.app/rbac-app/frontend/ |
| Backend | Node.js + Express 5 + Mongoose 9 + JWT | https://it4409-rbac-api-20235328.vercel.app/api/v1/health |
| CSDL | MongoDB Atlas, database `it4409_rbac` | |
| Kiểm thử | Postman `postman/IT4409-Ex4-RBAC.postman_collection.json` (T01–T24) | |

## Chạy local

```bash
cd backend
npm install
cp .env.example .env      # điền MONGODB_URI, JWT_SECRET, SEED_PASSWORD, SEED_GV_PASSWORD
npm run seed              # 10 quyền, 5 vai trò, 13 người dùng
npm run dev               # http://localhost:3001/api/v1
```

Mở `frontend/index.html` bằng Live Server (cổng 5500). Trang chạy ở localhost tự gọi backend local, chạy online thì gọi backend online.

Chạy bộ kiểm thử: `npx newman run postman/IT4409-Ex4-RBAC.postman_collection.json --env-var baseUrl=http://localhost:3001/api/v1 --env-var saPassword=... --env-var umPassword=... --env-var auPassword=... --env-var mbPassword=...`

## Triển khai backend lên Vercel

Tạo project mới từ repo này: Root Directory `rbac-app/backend`, Framework Preset `Other`.
Biến môi trường: `MONGODB_URI`, `JWT_SECRET`, `ACCESS_TOKEN_TTL=3600`, `CORS_ORIGINS=https://it4409.vercel.app`.
`api/index.js` export app Express, `vercel.json` rewrite mọi đường dẫn về hàm đó.

## Cấu trúc

```
backend/
  api/index.js          entry serverless (Vercel)
  server.js             entry chạy local
  app.js                middleware chung, CORS, xử lý lỗi thống nhất
  db.js                 kết nối MongoDB (cache cho serverless)
  middleware/auth.js    authenticate (JWT) + requirePermission
  models/               Permission, Role, User
  routes/               auth.js, users.js, roles.js, permissions.js
  utils/                http.js, validate.js, rbac.js
  seed.js               dữ liệu mẫu
frontend/index.html     giao diện React
postman/                collection kiểm thử T01–T24
```
