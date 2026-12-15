import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { createEditor } from "../scripts/editor.mjs";
import { testDb } from "./test-db.mjs";

async function fixture(t, render = async state => state) {
  const db = await testDb(t);
  const profile = { name: "k3rn", bio: "", links: [], avatar: "/images/cat.webp" };
  await db.collection("site").insertOne({ _id:"author", profile, about:"# 소개", photo: null });
  const editor = await createEditor(db, render);
  return { db, editor, profile };
}

test("프로필·링크·WebP와 마크다운 변경은 재시작 후에도 보존된다", async t => {
  const { db, editor } = await fixture(t);
  const png = await sharp({ create: { width:40, height:20, channels:3, background:"red" } }).png().toBuffer();
  const links = ["https://open.spotify.com/user/example", "https://github.com/example"];
  const { profile } = await editor.change("profile", {
    name:"새 이름", bio:"새 소개", links, avatar:"data:image/png;base64," + png.toString("base64"),
  });
  assert.match(profile.avatar, /^\/images\/avatar-[0-9a-f]{24}\.webp$/);
  await editor.change("about", { about:"# 나의 소개" });
  const next = await createEditor(db, async x=>x);
  assert.deepEqual(next.read().profile, profile);
  assert.equal(next.read().about,"# 나의 소개");
  const photo = await sharp(next.current().photo).metadata();
  assert.equal(photo.format,"webp");
  assert.equal(photo.width,512);
  await next.change("profile",{name:"새 이름", bio:"", avatar:null});
  assert.equal(next.current().photo,null);
  assert.deepEqual(next.read().profile.links, links);
});

test("유효하지 않은 링크·사진·이름과 색인 실패는 공개본과 DB에 반영되지 않는다", async t => {
  const { db, editor, profile } = await fixture(t, async view => {
    if (view.about === "오류") throw new Error("색인 오류");
    return view;
  });
  for (const fields of [{name:" "}, { links:["http://example.com/"] }, {links:Array(9).fill("https://example.com/")}, {avatar:"data:image/jpeg;base64,AA=="}]) {
    await assert.rejects(editor.change("profile", {name:"이름",bio:"",...fields}), {statusCode:400});
  }
  await assert.rejects(editor.change("about",{about:"오류"}), /색인 오류/);
  assert.deepEqual(editor.read().profile,profile);
  assert.equal((await db.collection("site").findOne({_id:"author"})).about,"# 소개");
});

test("동시 저장 시 완성된 상태만 노출된다", async t => {
  const { promise, resolve }=Promise.withResolvers();
  const { editor }=await fixture(t, async view=>{
    if (view.about==="변경") await promise;
    return view;
  });
  const saving=editor.change("about",{about:"변경"});
  await assert.rejects(editor.change("about",{about:"다른 변경"}),{statusCode:409});
  assert.equal(editor.current().about,"# 소개");
  resolve();
  await saving;
  assert.equal(editor.current().about,"변경");
});
