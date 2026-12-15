import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./mongo.mjs";
import { importCommunity } from "./import-community.mjs";
import { importProfile } from "./editor.mjs";
import { importPosts } from "./posts.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { db, client } = await openDatabase();
try {
  const config = db.collection("site");
  if (await config.findOne({ _id: "initialized" })) {
    console.log("이미 이전을 완료했습니다. MongoDB 데이터를 유지합니다.");
  } else {
    const filename = join(root, ".blog-data/community.sqlite");
    if (existsSync(filename)) console.log("SQLite 검증 완료", await importCommunity(filename, db));
    await importProfile(root, db);
    const entries = await importPosts(root, db);
    console.log("글", entries.length, "휴지통", entries.filter(post => post.deletedAt).length);
    await config.insertOne({ _id: "initialized", createdAt: new Date() });
  }
} finally {
  await client.close();
}
