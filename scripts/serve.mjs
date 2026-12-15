import { fileURLToPath } from "node:url";
import { openDatabase } from "./mongo.mjs";
import { createBlog } from "./app.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { client, db } = await openDatabase();
if (!await db.collection("site").findOne({ _id: "initialized" })) {
  await client.close();
  throw new Error("먼저 npm run migrate를 실행하세요.");
}
const { server, local } = await createBlog(root, db);
server.once("close", () => client.close());
process.once("SIGTERM", () => server.close());
process.once("SIGINT", () => server.close());
server.listen(4321, "127.0.0.1", () => {
  console.log("k3rn  http://127.0.0.1:4321/");
  if (local) {
    local.on("error", (error) => console.error("관리자 초기 설정 서버를 열 수 없습니다.", error.code));
    local.listen(4323, "127.0.0.1", () => console.log("관리자 최초 설정  http://127.0.0.1:4323/"));
  }
});
