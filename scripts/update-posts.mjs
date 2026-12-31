#!/usr/bin/env node
// 从清吾小屋的 RSS 拉最近几篇文章，重写 README 里 posts 标记之间的列表。
// 用法：node scripts/update-posts.mjs
// 换源：FEED_URL=https://www.qingwu.ink/rss.xml node scripts/update-posts.mjs

import fs from 'node:fs';

const FEED = process.env.FEED_URL || 'https://www.qingwu.ink/rss.xml';
const COUNT = Number(process.env.POST_COUNT || 5);
const README = new URL('../README.md', import.meta.url);
const START = '<!-- posts:start -->';
const END = '<!-- posts:end -->';

/** RSS 里是 XML 转义过的文本，还原成纯文本 */
const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();

function parseItems(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const pick = (tag) => {
      const r = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
      return r ? decode(r[1]) : '';
    };
    const title = pick('title');
    const link = pick('link');
    const pub = pick('pubDate');
    if (!title || !link) continue;
    const date = new Date(pub);
    if (Number.isNaN(date.getTime())) continue;
    items.push({ title, link, date });
  }
  return items;
}

/** 按北京时间取 月.日，免得按 UTC 把凌晨发的文章算到前一天 */
function stamp(date) {
  const bj = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const mm = String(bj.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(bj.getUTCDate()).padStart(2, '0');
  return `${mm}.${dd}`;
}

/** 标题里如果有方括号会破坏 Markdown 链接，转义掉 */
const escapeText = (s) => s.replace(/([\[\]])/g, '\\$1');

const res = await fetch(FEED, {
  headers: { 'user-agent': 'hjphh11-readme-bot (+https://www.qingwu.ink)' },
});
if (!res.ok) throw new Error(`读取 RSS 失败：HTTP ${res.status}`);
const items = parseItems(await res.text()).slice(0, COUNT);
if (items.length === 0) throw new Error('RSS 里没有文章，README 保持原样');

const body = items
  .map((it) => `- **${stamp(it.date)}** ｜ [${escapeText(it.title)}](${it.link})`)
  .join('\n');

const md = fs.readFileSync(README, 'utf8');
const range = new RegExp(`${START}[\\s\\S]*?${END}`);
if (!range.test(md)) throw new Error('README 里找不到 posts 标记，无法更新');

const next = md.replace(range, `${START}\n${body}\n${END}`);
if (next === md) {
  console.log('最近文章没有变化');
} else {
  fs.writeFileSync(README, next);
  console.log(`已更新 ${items.length} 篇文章：`);
  console.log(body);
}
