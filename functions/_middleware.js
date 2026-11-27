// 视频地址 /<类型>/<编号>（编号表 data/numbers.json，见 scripts/numbers.mjs）。
//   /<类型>/<编号>：有这条 → 页面壳 + 这条视频的标题和分享卡；没有 → 页面壳，状态 404。
//   /v/<YouTube id>（旧地址）：301 到新地址，查询串照带；没有这条 → 404。
import numbers from '../data/numbers.json';

const pathOf = new Map();
for (const [slug, ids] of Object.entries(numbers)) ids.forEach((id, i) => { if (id && !pathOf.has(id)) pathOf.set(id, `/${slug}/${i + 1}`); });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const shardOf = (id) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 512; };

async function shell(context, status, v, here) {
  const res = await context.env.ASSETS.fetch(new URL('/', context.request.url));
  let html = await res.text();
  if (v) {
    const title = `${v.title} · JIC Tube`;
    const desc = (v.summary || `${v.channel} · tube.jic.io`).slice(0, 300);
    const url = `https://tube.jic.io${here}`;
    html = html
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`)
      .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(title)}">`)
      .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(desc)}">`
        + `\n    <meta property="og:type" content="video.other"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg"><meta name="twitter:card" content="summary_large_image"><link rel="canonical" href="${esc(url)}">`);
  }
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate' } });
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname;
  let m;
  if ((m = path.match(/^\/v\/([A-Za-z0-9_-]{11})\/?$/))) {
    const to = pathOf.get(m[1]);
    if (!to) return shell(context, 404);
    return Response.redirect(`${url.origin}${to}${url.search}`, 301);
  }
  if ((m = path.match(/^\/([a-z]+)\/([^/]*)\/?$/)) && Object.hasOwn(numbers, m[1])) {
    const n = /^[1-9]\d*$/.test(m[2]) ? Number(m[2]) : 0;
    const id = n ? numbers[m[1]][n - 1] : null;
    if (!id) return shell(context, 404);
    const here = `/${m[1]}/${n}`;
    if (pathOf.get(id) !== here) return Response.redirect(`${url.origin}${pathOf.get(id)}${url.search}`, 301);
    if (path !== here) return Response.redirect(`${url.origin}${here}${url.search}`, 301);
    const res = await context.env.ASSETS.fetch(new URL(`/data/c/${shardOf(id)}.json`, url));
    const v = res.ok ? (await res.json())[id] : null;
    return shell(context, 200, v, here);
  }
  return context.next();
}
