// 视频地址 /<类型>/<编号>（编号表 data/numbers.json，见 scripts/numbers.mjs）。
//   /<类型>/<编号>：有这条 → 页面壳 + 这条视频的标题和分享卡；没有 → 页面壳，状态 404。
//   /v/<YouTube id>（旧地址）：301 到新地址，查询串照带；没有这条 → 404。
import numbers from '../data/numbers.json';

const pathOf = new Map();
for (const [slug, ids] of Object.entries(numbers)) ids.forEach((id, i) => { if (id && !pathOf.has(id)) pathOf.set(id, `/${slug}/${i + 1}`); });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const shardOf = (id) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h % 512; };

const iso = (d) => (/^\d{8}$/.test(d || '') ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : '');
const dur = (sec) => { const n = Math.max(0, Math.round(Number(sec) || 0)); return `PT${Math.floor(n / 3600)}H${Math.floor((n % 3600) / 60)}M${n % 60}S`; };
function ld(v, url, desc) {
  const o = { '@context': 'https://schema.org', '@type': 'VideoObject', name: v.title, description: desc, url,
    thumbnailUrl: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, embedUrl: `https://www.youtube-nocookie.com/embed/${v.id}` };
  // 上传时间：有带时区的完整时间（uploadedAt，YouTube Data API 给的）就用它，否则用日期。都没有的不输出 VideoObject（见 shell），不编日期
  o.uploadDate = /^\d{4}-\d{2}-\d{2}T/.test(v.uploadedAt || '') ? v.uploadedAt : iso(v.uploaded);
  if (v.duration) o.duration = dur(v.duration);
  if (v.channel) o.author = { '@type': 'Organization', name: v.channel, ...(/^UC[\w-]{22}$/.test(v.channelId || '') ? { url: `https://www.youtube.com/channel/${v.channelId}` } : {}) };
  return JSON.stringify(o).replace(/</g, '\\u003c');
}
function article(v) {
  const mins = v.duration ? `${Math.round(v.duration / 60)} min` : '';
  const meta = [v.channel, mins, iso(v.uploaded).slice(0, 4), v.topic].filter(Boolean).map(esc).join(' · ');
  const cats = (v.categories || []).map((c) => c && c.name).filter(Boolean);
  const tags = [...cats, ...(v.tags || [])].slice(0, 16);
  return `<article class="ssr"><h1>${esc(v.title)}</h1>${v.tz ? `<p>${esc(v.tz)}</p>` : ''}<p>${meta}</p>`
    + (v.summary ? `<p>${esc(v.summary)}</p>` : '') + (v.sz ? `<p>${esc(v.sz)}</p>` : '')
    + (v.why ? `<p>${esc(v.why)}</p>` : '') + (v.wz ? `<p>${esc(v.wz)}</p>` : '')
    + (tags.length ? `<p>${tags.map(esc).join(' · ')}</p>` : '')
    + `<p><a href="https://www.youtube.com/watch?v=${esc(v.id)}" rel="noopener">YouTube</a> · <a href="/">JIC Tube</a></p></article>`;
}

const SITEMAP_HEADERS = { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' };
function sitemap(origin) {
  const urls = [`<url><loc>${origin}/</loc></url>`];
  for (const [slug, ids] of Object.entries(numbers)) ids.forEach((id, i) => { if (id && pathOf.get(id) === `/${slug}/${i + 1}`) urls.push(`<url><loc>${origin}/${slug}/${i + 1}</loc></url>`); });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
const ROBOTS = 'User-agent: *\nAllow: /\nDisallow: /v1/\nDisallow: /api/\n\nSitemap: https://tube.jic.io/sitemap.xml\n';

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
    // 给搜索引擎的正文：标题、频道、简介、推荐理由。app.js 装入后整块替换 #main。
    html = html
      .replace('</head>', () => (iso(v.uploaded) || v.uploadedAt ? `<script type="application/ld+json">${ld(v, url, desc)}</script>\n  </head>` : '</head>'))
      .replace(/<main class="main" id="main">[\s\S]*?<\/main>/, `<main class="main" id="main">${article(v)}</main>`);
  }
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate' } });
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname;
  let m;
  if (path === '/robots.txt') return new Response(ROBOTS, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
  if (path === '/sitemap.xml') return new Response(sitemap('https://tube.jic.io'), { headers: SITEMAP_HEADERS });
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
