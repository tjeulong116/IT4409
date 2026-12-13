require("dotenv").config({ quiet: true });
const app = require("./app");
const { connectDB } = require("./db");

const PORT = Number(process.env.PORT || 3001);

async function main() {
  try {
    await connectDB();
    console.log("Connected to MongoDB");
    app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  } catch (err) {
    console.error("MongoDB Error:", err.message);
    process.exit(1);
  }
}

main();
