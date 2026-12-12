#!/usr/bin/env node
/**
 * Drafts the social media post about a release as an entry in the Notion
 * calendar "Zadania". The post is prepared from the entry before the release
 * pull request is merged, so the entry is made when that pull request
 * (release/X.Y.Z -> main) is opened, and holds the text to copy: a LinkedIn /
 * Facebook version and a short one, built from the CHANGELOG.md section of the
 * version, plus the full section in a toggle.
 *
 *   node scripts/social-post.mjs [--version X.Y.Z] [--link URL] [--dry-run] [--today YYYY-MM-DD]
 *
 * The entry: title "Notion ZIP → PDF X.Y.Z: <first sentence>", Typ "Post BMC"
 * ("Post BMC - Patch" for X.Y.Z with Z > 0), Status "Planowany", Link to the
 * pull request (--link), Termin at the earliest tomorrow (Polish date) and at
 * least 3 days after the latest Termin of any post entry.
 *
 * One entry per version: an entry whose title starts with "Notion ZIP → PDF
 * X.Y.Z" means the version has one already. Then a run only points its Link at
 * --link when that differs; the release workflow does that after the merge,
 * with the address of the GitHub release, and creates the entry if the pull
 * request step never did.
 *
 * Secrets come in NOTION_TOKEN and NOTION_CALENDAR_DATA_SOURCE_ID (the same
 * names as in MystticRock). Without them --dry-run prints the entry; a real run
 * warns. A failure never fails the job, because the release is already out:
 * the script prints a GitHub Actions warning and a line in the job summary.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const ROOT = new URL('..', import.meta.url);
const PRODUCT = 'Notion ZIP → PDF';
const APP_URL = 'https://notion-zip-to-pdf.programistticsolutions.com';
const REPO_URL = 'https://github.com/Mysttic/notion-zip-to-pdf';
const HASHTAGS = '#Notion #PDF #OpenSource #Documentation';
const NOTION_VERSION = '2026-03-11';
const POST_TYPES = ['Post BMC', 'Post BMC - Patch'];
const GAP_DAYS = 3;
// Notion takes up to 2000 characters in one piece of rich text and 100 blocks in one array.
const MAX_TEXT = 2000;
const MAX_BLOCKS = 100;

const VERSION_LINE = /^\d+\.\d+\.\d+$/;

// ---------------------------------------------------------------- changelog

export function changelogSection(text, version) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start === -1) throw new Error(`CHANGELOG.md has no section for ${version}`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^## /.test(lines[i]) || /^\[[^\]]+\]:\s+\S/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end).join('\n').trim();
  if (!body) throw new Error(`the CHANGELOG.md section for ${version} is empty`);
  return body;
}

/** Headings, list items (with their continuation lines) and paragraphs. */
export function splitMarkdown(text) {
  const blocks = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      current = null;
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      current = null;
      blocks.push({ kind: 'heading', text: heading[1].trim() });
    } else if (/^[-*] /.test(line)) {
      current = { kind: 'item', text: line.slice(2).trim() };
      blocks.push(current);
    } else if (current) {
      current.text += ` ${line}`;
    } else {
      current = { kind: 'text', text: line };
      blocks.push(current);
    }
  }
  return blocks;
}

export const plain = (text) =>
  text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');

/** The first sentence, without Markdown. */
export function firstSentence(text) {
  const clean = plain(text).trim();
  const match = /[.!?](?=\s+[A-Z"(]|\s*$)/.exec(clean);
  return (match ? clean.slice(0, match.index) : clean).trim();
}

/** The post: paragraphs before the first heading, then every list item. */
export function postText(blocks, version) {
  const intro = [];
  for (const block of blocks) {
    if (block.kind === 'heading') break;
    if (block.kind === 'text') intro.push(plain(block.text));
  }
  const items = blocks.filter((block) => block.kind === 'item').map((block) => plain(block.text));
  const lead = firstSentence(intro[0] ?? items[0] ?? '');

  const long = [`${PRODUCT} ${version} is out.`, '', ...intro.flatMap((paragraph) => [paragraph, ''])];
  if (items.length > 0) long.push("What's new:", ...items.map((item) => `• ${item}`), '');
  long.push(
    `Try it: ${APP_URL}`,
    `Code: ${REPO_URL}`,
    '',
    'If an export comes out wrong, let me know in the comments or open an issue on GitHub.',
    '',
    HASHTAGS,
  );
  const short = `${PRODUCT} ${version}: ${lead || 'a new release'}.\n${APP_URL}`;
  return { lead, long: long.join('\n'), short };
}

// ---------------------------------------------------------------- Notion blocks

function richText(content, { bold = false, link = '' } = {}) {
  const parts = [];
  for (let i = 0; i < content.length; i += MAX_TEXT) {
    const text = { content: content.slice(i, i + MAX_TEXT) };
    if (link) text.link = { url: link };
    const part = { type: 'text', text };
    if (bold) part.annotations = { bold: true };
    parts.push(part);
  }
  return parts;
}

const block = (type, content, extra = {}) => ({ object: 'block', type, [type]: { ...content, ...extra } });
const paragraph = (text, options) => block('paragraph', { rich_text: richText(text, options) });
const heading2 = (text) => block('heading_2', { rich_text: richText(text) });
const code = (text) => block('code', { rich_text: richText(text), language: 'plain text' });
const todo = (text) => block('to_do', { rich_text: richText(text), checked: false });

function changelogBlock({ kind, text }) {
  const type = kind === 'heading' ? 'heading_3' : kind === 'item' ? 'bulleted_list_item' : 'paragraph';
  return block(type, { rich_text: richText(plain(text)) });
}

export function pageContent(post, blocks, kindName) {
  let full = blocks.map(changelogBlock);
  if (full.length > MAX_BLOCKS) {
    full = [...full.slice(0, MAX_BLOCKS - 1), paragraph('The rest of the section is in CHANGELOG.md.')];
  }
  const notes = [
    block('bulleted_list_item', {
      rich_text: richText(
        'Szkic z CHANGELOG.md. Przed publikacją dopracuj tekst (agent może go przepisać na podstawie pełnego changelogu poniżej).',
      ),
    }),
    block('bulleted_list_item', { rich_text: richText(`Wersja ${kindName}. Publikacja ze strony firmowej ProgramistticSolutions.`) }),
    block('bulleted_list_item', { rich_text: richText(`Hashtagi na końcu, osobnym akapitem: ${HASHTAGS}.`) }),
  ];
  return [
    block(
      'callout',
      { rich_text: richText('Instrukcja publikacji (nie kopiować)', { bold: true }), children: notes },
      { icon: { type: 'emoji', emoji: '📌' }, color: 'gray_background' },
    ),
    heading2('Post (LinkedIn, Facebook)'),
    code(post.long),
    heading2('Short version (X, Threads, Bluesky)'),
    code(post.short),
    heading2('Grafiki'),
    paragraph('Zrzut ekranu aplikacji albo strony PDF, jeśli zmiana jest widoczna.'),
    heading2('Przed publikacją'),
    todo('Dopracować tekst posta'),
    todo('Scalić PR release → main (wydanie)'),
    todo('Sprawdzić, że wersja działa na produkcji'),
    block('toggle', { rich_text: richText('Pełny changelog'), children: full }),
  ];
}

function preview(blocks, indent = '') {
  const prefix = { heading_2: '## ', heading_3: '### ', bulleted_list_item: '- ', to_do: '[ ] ', callout: '[callout] ', toggle: '[toggle] ' };
  return blocks.flatMap((item) => {
    const content = item[item.type];
    const text = content.rich_text.map((part) => part.text.content).join('');
    const lines = item.type === 'code' ? ['```', ...text.split('\n'), '```'] : [`${prefix[item.type] ?? ''}${text}`];
    return [...lines.map((line) => indent + line), ...preview(content.children ?? [], `${indent}    `)];
  });
}

// ---------------------------------------------------------------- Notion API

async function notion(path, body, what, method = 'POST') {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(`https://api.notion.com/v1/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.NOTION_TOKEN}`,
        'Notion-Version': NOTION_VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (response.status === 429 && attempt < 3) {
      const wait = Math.min(30, Math.max(1, Number(response.headers.get('retry-after')) || 2));
      console.log(`Notion rate limit (HTTP 429), retrying in ${wait} s.`);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      continue;
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Notion, ${what} (HTTP ${response.status}): ${data.code ?? ''} ${data.message ?? ''}`.trim());
    return data;
  }
}

const postTypeFilter = { or: POST_TYPES.map((name) => ({ property: 'Typ', select: { equals: name } })) };

async function findExisting(dataSource, version) {
  const prefix = `${PRODUCT} ${version}`;
  const body = {
    filter: {
      and: [
        postTypeFilter,
        {
          or: [
            { property: 'Zadanie', title: { equals: prefix } },
            { property: 'Zadanie', title: { starts_with: `${prefix}:` } },
          ],
        },
      ],
    },
    page_size: 1,
  };
  return (await notion(`data_sources/${dataSource}/query`, body, 'looking for an existing entry')).results?.[0];
}

async function latestTermin(dataSource) {
  const body = {
    filter: { and: [postTypeFilter, { property: 'Termin', date: { is_not_empty: true } }] },
    sorts: [{ property: 'Termin', direction: 'descending' }],
    page_size: 10,
  };
  const { results = [] } = await notion(`data_sources/${dataSource}/query`, body, 'latest post date');
  let latest = null;
  for (const page of results) {
    const date = page.properties?.Termin?.date;
    for (const value of [date?.start, date?.end]) {
      if (value && (!latest || value.slice(0, 10) > latest)) latest = value.slice(0, 10);
    }
  }
  return latest;
}

// ---------------------------------------------------------------- dates

export const addDays = (day, days) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const todayInPoland = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());

/** Tomorrow, or GAP_DAYS after the latest post when that is later. */
export function postDate(today, latest) {
  const tomorrow = addDays(today, 1);
  if (!latest) return tomorrow;
  const spaced = addDays(latest, GAP_DAYS);
  return spaced > tomorrow ? spaced : tomorrow;
}

// ---------------------------------------------------------------- main

function summary(text) {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

async function main() {
  const { values } = parseArgs({
    options: {
      version: { type: 'string' },
      link: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      today: { type: 'string' },
    },
  });
  const read = (name) => readFileSync(new URL(name, ROOT), 'utf8');
  const version =
    values.version ?? read('VERSION.md').split(/\r?\n/).map((line) => line.trim()).find((line) => VERSION_LINE.test(line));
  if (!version || !VERSION_LINE.test(version)) throw new Error(`the version has the form X.Y.Z (got "${version}")`);

  const blocks = splitMarkdown(changelogSection(read('CHANGELOG.md'), version));
  const post = postText(blocks, version);
  const patch = Number(version.split('.')[2]) > 0;
  const type = patch ? 'Post BMC - Patch' : 'Post BMC';
  const title = post.lead ? `${PRODUCT} ${version}: ${post.lead}` : `${PRODUCT} ${version}`;
  const link = values.link || `${REPO_URL}/releases/tag/v${version}`;
  if (!/^https:\/\//.test(link)) throw new Error(`--link must be an https address (got "${link}")`);

  const token = process.env.NOTION_TOKEN;
  const dataSource = (process.env.NOTION_CALENDAR_DATA_SOURCE_ID ?? '').replace(/^collection:\/\//, '').trim();
  const connected = Boolean(token && dataSource);
  if (!connected && !values['dry-run']) throw new Error('the secret NOTION_TOKEN or NOTION_CALENDAR_DATA_SOURCE_ID is missing');

  let latest = null;
  if (connected) {
    const existing = await findExisting(dataSource, version);
    if (existing) {
      const current = existing.properties?.Link?.url;
      if (current === link) {
        summary(`The entry for ${version} is already in the Notion calendar (${existing.url}), not adding another.`);
      } else if (values['dry-run']) {
        summary(`The entry for ${version} is in the Notion calendar (${existing.url}); a real run would set its Link to ${link}.`);
      } else {
        await notion(`pages/${existing.id}`, { properties: { Link: { url: link } } }, 'updating the Link', 'PATCH');
        summary(`The entry for ${version} is in the Notion calendar (${existing.url}); its Link now points to ${link}.`);
      }
      return;
    }
    latest = await latestTermin(dataSource);
  }
  const today = values.today ?? todayInPoland();
  const termin = postDate(today, latest);
  const children = pageContent(post, blocks, patch ? 'Patch' : 'Minor/Major');
  const lines = [
    `Zadanie: ${title}`,
    `Typ:     ${type}`,
    'Status:  Planowany',
    `Termin:  ${termin}${connected ? (latest ? ` (latest post: ${latest})` : '') : ' (calendar not checked)'}`,
    `Link:    ${link}`,
    ...preview(children, '    '),
  ];

  if (values['dry-run']) {
    console.log(lines.join('\n'));
    summary(`Preview of "${title}" for the Notion calendar, not saved. Termin ${termin}.`);
    return;
  }

  const page = await notion(
    'pages',
    {
      parent: { type: 'data_source_id', data_source_id: dataSource },
      properties: {
        Zadanie: { title: richText(title) },
        Typ: { select: { name: type } },
        Status: { status: { name: 'Planowany' } },
        Termin: { date: { start: termin } },
        Link: { url: link },
        Description: { rich_text: richText(`Post o wydaniu ${PRODUCT} ${version}.`) },
      },
      children,
    },
    'creating the entry',
  );
  console.log(lines.join('\n'));
  summary(`Social post draft in the Notion calendar: "${title}", Termin ${termin}: ${page.url}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await main();
  } catch (error) {
    let message = `The social post draft was not created: ${error.message}`;
    for (const secret of [process.env.NOTION_TOKEN, process.env.NOTION_CALENDAR_DATA_SOURCE_ID]) {
      if (secret) message = message.split(secret).join('***');
    }
    console.log(`::warning::${message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`);
    summary(message);
  }
}
