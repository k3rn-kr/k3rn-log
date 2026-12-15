import { MongoClient } from "mongodb";
import { randomUUID } from "node:crypto";

// Tests always use a brand new, local database. Never use the production URI here.
export async function testDb(t) {
  const client = new MongoClient("mongodb://127.0.0.1:27017", { serverSelectionTimeoutMS: 3000 });
  const db = client.db("k3rn_test_" + randomUUID().replaceAll("-", ""));
  t.after(async () => {
    try { await db.dropDatabase(); } finally { await client.close(); }
  });
  return db;
}
