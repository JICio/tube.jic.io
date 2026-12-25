#!/usr/bin/env node
// 给视频补真实的上传时间（和频道 id）。数据来自 YouTube Data API，问不到就留空，不编。
//   YT_API_KEY=… node scripts/uploaded.mjs fetch   问：缺上传时间的 id → data/uploaded.jsonl（一行 {id, at, channelId}；可中断重跑，已有的跳过）
//   node scripts/uploaded.mjs apply   写：data/uploaded.jsonl → public/data/c/<n>.json 的 uploaded / uploadedAt / channelId，catalog.json 的 y
// scripts/build.mjs 重建时也读 data/uploaded.jsonl，所以重建不会丢。
import { readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = `${ROOT}data/uploaded.jsonl`, CARDS = `${ROOT}public/data/c/`, CATALOG = `${ROOT}public/data/catalog.json`;
export function loadUploaded() {
  const m = new Map();
  if (existsSync(OUT)) for (const l of readFileSync(OUT, 'utf8').split('\n')) { if (!l) continue; try { const r = JSON.parse(l); m.set(r.id, r); } catch {} }
  return m;
}
const ymd = (at) => (/^\d{4}-\d{2}-\d{2}/.test(at || '') ? at.slice(0, 10).replace(/-/g, '') : '');

// 用 YouTube Data API（videos.list，一次 50 个 id，一次 1 个配额点）。2026-12-25 试过直接读观看页：约 500 条后 YouTube 跳人机验证，不走那条路。
// 密钥放环境变量 YT_API_KEY（Google Cloud 控制台开「YouTube Data API v3」后建的 API 密钥）。
async function batch(ids, key) {
  const u = new URL('https://www.googleapis.com/youtube/v3/videos');
  u.searchParams.set('part', 'snippet'); u.searchParams.set('id', ids.join(',')); u.searchParams.set('key', key);
  const res = await fetch(u, { signal: AbortSignal.timeout(40000) });
  if (!res.ok) throw new Error(`http ${res.status} ${(await res.text()).slice(0, 200)}`);
  const got = new Map(((await res.json()).items || []).map((x) => [x.id, x.snippet || {}]));
  // API 没返回的 id = 视频已删除或转私有：记一行空的，下次不再问
  return ids.map((id) => { const sn = got.get(id); return sn ? { id, at: sn.publishedAt || '', channelId: sn.channelId || '' } : { id, at: '', channelId: '', gone: true }; });
}

async function fetchAll() {
  const key = process.env.YT_API_KEY;
  if (!key) { console.log('缺 YT_API_KEY'); process.exit(1); }
  const have = loadUploaded(), todo = [];
  // 没有完整时间（uploadedAt）的都问一遍：只有日期的那些也要带时区的时间
  for (const f of readdirSync(CARDS)) for (const c of Object.values(JSON.parse(readFileSync(CARDS + f, 'utf8')))) if (!c.uploadedAt && !have.has(c.id)) todo.push(c.id);
  console.log(`要问 ${todo.length} 条，已有 ${have.size} 条`);
  let ok = 0, miss = 0;
  for (let i = 0; i < todo.length; i += 50) {
    const rows = await batch(todo.slice(i, i + 50), key);
    appendFileSync(OUT, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    for (const r of rows) r.at ? ok++ : miss++;
    if ((i / 50) % 20 === 0) console.log(`${i + rows.length}/${todo.length} 有日期 ${ok} 没有 ${miss}`);
  }
  console.log(`完成：有日期 ${ok}，已删除或私有 ${miss}`);
}

function apply() {
  const have = loadUploaded(), years = new Map();
  let n = 0, ch = 0;
  for (const f of readdirSync(CARDS)) {
    const shard = JSON.parse(readFileSync(CARDS + f, 'utf8'));
    let dirty = false;
    for (const c of Object.values(shard)) {
      const r = have.get(c.id);
      if (!r) continue;
      if (ymd(r.at) && !c.uploadedAt) { if (!c.uploaded) { c.uploaded = ymd(r.at); years.set(c.id, Number(r.at.slice(0, 4))); } c.uploadedAt = r.at; n++; dirty = true; }
      if (!c.channelId && r.channelId) { c.channelId = r.channelId; ch++; dirty = true; }
    }
    if (dirty) writeFileSync(CARDS + f, JSON.stringify(shard));
  }
  const cat = JSON.parse(readFileSync(CATALOG, 'utf8'));
  for (const v of cat) if (!v.y && years.has(v.id)) v.y = years.get(v.id);
  writeFileSync(CATALOG, JSON.stringify(cat));
  console.log(`补上传时间 ${n} 条，补频道 id ${ch} 条`);
}

const cmd = process.argv[2];
if (cmd === 'fetch') await fetchAll();
else if (cmd === 'apply') apply();
else if (import.meta.url === `file://${process.argv[1]}`) console.log('用法：node scripts/uploaded.mjs fetch | apply');
