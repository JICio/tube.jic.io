#!/usr/bin/env node
// 视频编号：地址 /<类型>/<编号>，如 /documentary/12、/talk/3。规则（JIC 全站）：
//   每个类型从 1 起；只追加，不重排，不回收；领到号以后类型改了，地址也不变。
//   号段存在 data/numbers.json = { 类型: [YouTube id, …] }，第 n 号 = 数组第 n-1 项。提交进仓库。
// 用法：build.mjs 写目录前调 numberCatalog(catalog)；单独跑 `node scripts/numbers.mjs` 给现有的 public/data/catalog.json 补号。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FILE = new URL('../data/numbers.json', import.meta.url).pathname;
// 内容类型 → 地址里的类型名。other 改叫 video，其余照用。
export const SLUG = { talk: 'talk', lecture: 'lecture', course: 'course', explainer: 'explainer', documentary: 'documentary', tutorial: 'tutorial', interview: 'interview', podcast: 'podcast', demo: 'demo', news: 'news', commentary: 'commentary', comedy: 'comedy', music: 'music', other: 'video' };

export function numberCatalog(catalog) {
  const nums = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const pathOf = new Map();
  for (const [slug, ids] of Object.entries(nums)) ids.forEach((id, i) => { if (id && !pathOf.has(id)) pathOf.set(id, `/${slug}/${i + 1}`); });
  let added = 0;
  for (const v of catalog) {
    if (!pathOf.has(v.id)) {
      const slug = SLUG[v.ct] || 'video';
      const list = (nums[slug] ||= []);
      list.push(v.id); added++;
      pathOf.set(v.id, `/${slug}/${list.length}`);
    }
    v.p = pathOf.get(v.id);
  }
  writeFileSync(FILE, JSON.stringify(nums, null, 0).replace(/\],"/g, '],\n"') + '\n');
  return { added, total: pathOf.size };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const CAT = new URL('../public/data/catalog.json', import.meta.url).pathname;
  const catalog = JSON.parse(readFileSync(CAT, 'utf8'));
  const r = numberCatalog(catalog);
  writeFileSync(CAT, JSON.stringify(catalog));
  console.log(`numbered: +${r.added}, total ${r.total}`);
}
