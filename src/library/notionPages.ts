// Notion pages (from a Markdown & CSV export) turned into notes. Pure, so it's tested
// with made-up Markdown. Links between the exported pages become [[links]].

import type { DocNode } from '../pages/links';

/** Notion's 32-character page id from a file name or link, or '' if there isn't one. */
export function notionId(name: string): string {
  const m = /([0-9a-f]{32})$/i.exec(safeDecode(name).replace(/\.md$/i, '').trim());
  return m ? m[1].toLowerCase() : '';
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export interface NotionPage {
  id: string; // Notion's id, from the file name
  file: string;
  title: string;
  props: Record<string, string>; // "Key: value" lines under the title (a database row's columns)
  body: string; // the Markdown after the title and props
  links: string[]; // Notion ids of other pages it links to, in order
}

const PROP = /^([^:\n]{1,40}):\s(.*)$/;

/** Splits a Notion page into its title, its column lines and its body. */
export function readNotionPage(file: string, md: string): NotionPage {
  const lines = md.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  let title = '';
  if (/^#\s+/.test(lines[i] ?? '')) title = lines[i++].replace(/^#\s+/, '').trim();
  if (!title) title = safeDecode(file).replace(/\.md$/i, '').replace(/\s+[0-9a-f]{32}$/i, '').trim();
  while (i < lines.length && !lines[i].trim()) i++;
  // The first block is the row's columns when every line is "Key: value" (and not a link or a list).
  const props: Record<string, string> = {};
  let j = i;
  while (j < lines.length && lines[j].trim()) j++;
  const block = lines.slice(i, j);
  if (block.length && block.every((l) => PROP.test(l) && !/^(https?|\[|!\[|-|\*|>|\d+\.)/.test(l.trim()))) {
    for (const l of block) {
      const m = PROP.exec(l)!;
      props[m[1].trim()] = m[2].trim();
    }
    i = j;
  }
  const body = lines.slice(i).join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
  const links: string[] = [];
  for (const m of body.matchAll(/\]\(((?:[^()\s]|\([^()\s]*\))+\.md)\)/g)) {
    const id = notionId(m[1]);
    if (id && !links.includes(id)) links.push(id);
  }
  return { id: notionId(file), file, title, props, body, links };
}

export interface Target {
  id: string; // the app's id
  label: string;
}

type Mark = { type: string; attrs?: Record<string, unknown> };
type Inline = { type: string; text?: string; marks?: Mark[]; attrs?: Record<string, unknown> };

/** Bold, italic, code, strikethrough, links and links to other pages, as editor text. */
export function inlineNodes(text: string, resolve: (href: string) => Target | null): Inline[] {
  const out: Inline[] = [];
  const push = (t: string, marks: Mark[]) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && last.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += t;
    else out.push(marks.length ? { type: 'text', text: t, marks } : { type: 'text', text: t });
  };
  const walk = (s: string, marks: Mark[]) => {
    // Link text may hold [brackets]; Notion's file links may hold (brackets) too.
    const re = /(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)|\*\*(.+?)\*\*|__(.+?)__|~~(.+?)~~|`([^`]+)`|\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
    let at = 0;
    for (const m of s.matchAll(re)) {
      push(s.slice(at, m.index), marks);
      at = m.index! + m[0].length;
      if (m[3] !== undefined) {
        const [, bang, label, href] = m;
        if (bang) {
          // Notes can't show pictures yet: a web picture becomes a link, a file from the export is left out.
          if (/^https?:/i.test(href)) walk(label.trim() || 'Picture', [...marks, { type: 'link', attrs: { href } }]);
          continue;
        }
        const t = /\.md$/i.test(href) ? resolve(href) : null;
        if (t) out.push({ type: 'ref', attrs: { id: t.id, label: t.label } });
        else if (/^(https?:|mailto:)/i.test(href)) walk(label || href, [...marks, { type: 'link', attrs: { href } }]);
        else walk(label, marks);
      } else if (m[4] !== undefined || m[5] !== undefined) walk(m[4] ?? m[5], [...marks, { type: 'bold' }]);
      else if (m[6] !== undefined) walk(m[6], [...marks, { type: 'strike' }]);
      else if (m[7] !== undefined) push(m[7], [...marks, { type: 'code' }]);
      else if (m[8] !== undefined || m[9] !== undefined) walk(m[8] ?? m[9], [...marks, { type: 'italic' }]);
      else if (m[10] !== undefined) push(m[10], [...marks, { type: 'link', attrs: { href: m[10] } }]);
    }
    push(s.slice(at), marks);
  };
  walk(text.replace(/<\/?(aside|span|u|mark)[^>]*>/g, ''), []);
  return out;
}

const indentOf = (l: string) => {
  const m = /^[\t ]*/.exec(l)![0];
  return m.replace(/\t/g, '    ').length;
};
const LIST = /^([\t ]*)([-*+]|\d+[.)])\s+(\[( |x|X)\]\s+)?(.*)$/;

/** Notion's Markdown as an editor document. */
export function markdownToDoc(md: string, resolve: (href: string) => Target | null = () => null): DocNode {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const para = (text: string): DocNode => {
    const parts = text.split('\n');
    const content: Inline[] = [];
    parts.forEach((p, k) => {
      if (k) content.push({ type: 'hardBreak' });
      content.push(...inlineNodes(p, resolve));
    });
    return content.length ? { type: 'paragraph', content: content as DocNode[] } : { type: 'paragraph' };
  };

  /** A run of list lines, nested by indent. */
  const list = (items: { indent: number; kind: string; check: string | undefined; text: string }[]): DocNode[] => {
    const out: DocNode[] = [];
    let k = 0;
    const build = (base: number): DocNode[] => {
      const nodes: DocNode[] = [];
      let current: DocNode | null = null;
      let currentKind = '';
      while (k < items.length && items[k].indent >= base) {
        const it = items[k];
        if (it.indent > base && current) {
          const lastItem = current.content![current.content!.length - 1];
          lastItem.content!.push(...build(it.indent));
          continue;
        }
        const kind = it.check !== undefined ? 'taskList' : /\d/.test(it.kind) ? 'orderedList' : 'bulletList';
        if (!current || currentKind !== kind) {
          current = { type: kind, content: [] };
          currentKind = kind;
          nodes.push(current);
        }
        const item: DocNode =
          kind === 'taskList'
            ? { type: 'taskItem', attrs: { checked: /x/i.test(it.check!) }, content: [para(it.text)] }
            : { type: 'listItem', content: [para(it.text)] };
        current.content!.push(item);
        k++;
      }
      return nodes;
    };
    while (k < items.length) out.push(...build(items[k].indent));
    return out;
  };

  const blocks: DocNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = /^\s*```/.exec(line);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      i++;
      blocks.push(code.length ? { type: 'codeBlock', content: [{ type: 'text', text: code.join('\n') }] } : { type: 'codeBlock' });
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const content = inlineNodes(h[2].trim(), resolve) as DocNode[];
      blocks.push({ type: 'heading', attrs: { level: Math.min(3, h[1].length) }, ...(content.length ? { content } : {}) });
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: 'horizontalRule' });
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quoted.push(lines[i++].replace(/^\s*>\s?/, ''));
      const inner = markdownToDoc(quoted.join('\n'), resolve).content ?? [];
      blocks.push({ type: 'blockquote', content: inner.length ? inner : [{ type: 'paragraph' }] });
      continue;
    }
    if (LIST.test(line)) {
      const items: { indent: number; kind: string; check: string | undefined; text: string }[] = [];
      while (i < lines.length) {
        const m = LIST.exec(lines[i]);
        if (m) {
          items.push({ indent: indentOf(m[1]), kind: m[2], check: m[4], text: m[5] });
          i++;
        } else if (lines[i].trim() && /^[\t ]+/.test(lines[i]) && items.length) {
          items[items.length - 1].text += '\n' + lines[i++].trim(); // a list item carried onto the next line
        } else if (!lines[i].trim() && LIST.test(lines[i + 1] ?? '')) i++; // a blank line between items
        else break;
      }
      blocks.push(...list(items));
      continue;
    }
    if (/^<\/?aside>\s*$/.test(line.trim())) {
      i++;
      continue;
    }
    const text: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*(```|#{1,6}\s|>|<\/?aside>\s*$)/.test(lines[i]) && !LIST.test(lines[i])) text.push(lines[i++].replace(/\s+$/, ''));
    if (text.length) {
      const p = para(text.join('\n'));
      // A line that held only a picture file from the export comes out empty: leave it out.
      if (p.content?.some((n) => n.type !== 'hardBreak')) blocks.push(p);
    }
    else i++;
  }
  return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
}

/** The plain text of a document, a line per block, for search. */
export function docText(doc: DocNode): string {
  const out: string[] = [];
  const inline = (n: DocNode): string =>
    n.type === 'text' ? (n.text ?? '') : n.type === 'ref' ? String(n.attrs?.label ?? '') : n.type === 'hardBreak' ? '\n' : (n.content ?? []).map(inline).join('');
  const block = (n: DocNode) => {
    if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'codeBlock') out.push(inline(n));
    else n.content?.forEach(block);
  };
  doc.content?.forEach(block);
  return out.join('\n');
}

export interface PagePlan {
  main: NotionPage | null; // the book's own page
  pages: NotionPage[]; // its subpages, in the order the book's page lists them
}

/**
 * Works out which file is the book's own page (the one the others hang from) and the
 * order of its subpages. Pages it doesn't link to go at the end, A to Z.
 */
export function planPages(pages: NotionPage[], bookTitle: string): PagePlan {
  const fold = (s: string) => s.toLocaleLowerCase('en-GB').replace(/[^a-z0-9]+/g, ' ').trim();
  const linkedTo = new Set(pages.flatMap((p) => p.links));
  const main =
    pages.find((p) => fold(p.title) === fold(bookTitle)) ??
    pages.filter((p) => !linkedTo.has(p.id) && p.links.length).sort((a, b) => b.links.length - a.links.length)[0] ??
    null;
  const rest = pages.filter((p) => p !== main);
  const order = main?.links ?? [];
  const rank = (p: NotionPage) => {
    const k = order.indexOf(p.id);
    return k === -1 ? Infinity : k;
  };
  rest.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, 'en-GB', { numeric: true }));
  return { main, pages: rest };
}
