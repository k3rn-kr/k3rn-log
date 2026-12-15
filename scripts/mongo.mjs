import { MongoClient } from "mongodb";

export async function openDatabase() {
  const client = new MongoClient(process.env.K3RN_MONGODB_URI || "mongodb://127.0.0.1:27017", {
    serverSelectionTimeoutMS: 4000, maxPoolSize: 6, minPoolSize: 0, maxIdleTimeMS: 60000,
  });
  const db = client.db("k3rn_blog");
  try {
    await db.command({ ping: 1 });
    return { client, db };
  } catch {
    await client.close();
    throw new Error("블로그 MongoDB 연결을 확인해 주세요.");
  }
}
