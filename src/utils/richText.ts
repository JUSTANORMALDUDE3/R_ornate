import type { RichTextDoc, RichTextMark, RichTextNode } from '../types/forum';

const ALLOWED_NODE_TYPES = new Set([
  'doc',
  'paragraph',
  'text',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'taskList',
  'taskItem',
  'codeBlock',
  'horizontalRule',
  'hardBreak',
]);

const ALLOWED_MARK_TYPES = new Set([
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'link',
]);

/**
 * Validates URLs strictly to prevent XSS schemes (javascript:, data:, vbscript:, etc.).
 */
export function sanitizeRichLinkUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return null;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/api/media/')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates user-entered URLs inside the editor link popover.
 * Allows bare domains like "example.com/path" by upgrading cleanly to https://,
 * while strictly blocking unsafe protocols such as javascript: or data:.
 */
export function normalizeAndValidateUserUrl(input: string): { url: string | null; error?: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { url: null, error: 'Please enter a URL.' };
  }
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) {
    return { url: null, error: 'URL cannot contain spaces or control characters.' };
  }

  let candidate = trimmed;
  if (!trimmed.includes(':')) {
    if (!trimmed.includes('.')) {
      return { url: null, error: 'Enter a valid URL starting with https:// or http://.' };
    }
    candidate = `https://${trimmed}`;
  }

  const safe = sanitizeRichLinkUrl(candidate);
  if (!safe || (!safe.startsWith('http://') && !safe.startsWith('https://'))) {
    return { url: null, error: 'Only valid http:// or https:// URLs are allowed.' };
  }

  return { url: safe };
}

function sanitizeMarks(marks: unknown): RichTextMark[] | undefined {
  if (!Array.isArray(marks)) return undefined;
  const clean: RichTextMark[] = [];

  for (const m of marks) {
    if (!m || typeof m !== 'object') continue;
    const raw = m as { type?: unknown; attrs?: Record<string, unknown> };
    if (typeof raw.type !== 'string' || !ALLOWED_MARK_TYPES.has(raw.type)) continue;

    if (raw.type === 'link') {
      const href = typeof raw.attrs?.href === 'string' ? sanitizeRichLinkUrl(raw.attrs.href) : null;
      if (!href) continue;
      clean.push({
        type: 'link',
        attrs: {
          href,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      });
    } else {
      clean.push({ type: raw.type });
    }
  }

  return clean.length > 0 ? clean : undefined;
}

function sanitizeNode(node: unknown, depth = 0): RichTextNode | null {
  if (!node || typeof node !== 'object' || depth > 32) return null;
  const raw = node as Record<string, unknown>;
  if (typeof raw.type !== 'string' || !ALLOWED_NODE_TYPES.has(raw.type)) return null;

  if (raw.type === 'text') {
    const text = typeof raw.text === 'string' ? raw.text : '';
    const marks = sanitizeMarks(raw.marks);
    return marks ? { type: 'text', text, marks } : { type: 'text', text };
  }

  const out: RichTextNode = { type: raw.type };
  const rawAttrs = raw.attrs && typeof raw.attrs === 'object' ? (raw.attrs as Record<string, unknown>) : null;

  if (raw.type === 'heading') {
    const lvl = Number(rawAttrs?.level);
    out.attrs = { level: lvl === 1 || lvl === 2 || lvl === 3 ? lvl : 2 };
  } else if (raw.type === 'orderedList') {
    const start = Number(rawAttrs?.start);
    out.attrs = { start: Number.isInteger(start) && start >= 1 && start <= 9999 ? start : 1 };
  } else if (raw.type === 'taskItem') {
    out.attrs = { checked: Boolean(rawAttrs?.checked) };
  } else if (raw.type === 'codeBlock' && typeof rawAttrs?.language === 'string') {
    out.attrs = { language: rawAttrs.language.slice(0, 32) };
  }

  if (Array.isArray(raw.content)) {
    const children: RichTextNode[] = [];
    for (const child of raw.content) {
      const cleanChild = sanitizeNode(child, depth + 1);
      if (cleanChild) children.push(cleanChild);
    }
    if (children.length > 0) {
      out.content = children;
    }
  }

  return out;
}

/**
 * Strips disallowed node types, script attributes, and unsafe URLs from rich JSON AST.
 */
export function sanitizeRichTextDoc(raw: unknown): RichTextDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const clean = sanitizeNode(raw, 0);
  if (!clean || clean.type !== 'doc') return null;
  return {
    type: 'doc',
    content: Array.isArray(clean.content) ? clean.content : [],
  };
}

function isEmptyParagraphNode(node: RichTextNode): boolean {
  if (node.type !== 'paragraph') return false;
  if (!node.content || node.content.length === 0) return true;
  return node.content.every((child) => {
    if (child.type === 'hardBreak') return true;
    if (child.type === 'text') return !child.text || child.text.trim().length === 0;
    return false;
  });
}

/**
 * Trims leading/trailing empty paragraphs so posts don't save or render blank trailing whitespace.
 */
export function normalizeRichDocBeforeSave(raw: unknown): RichTextDoc | null {
  const sanitized = sanitizeRichTextDoc(raw);
  if (!sanitized || !sanitized.content) return null;

  const blocks = [...sanitized.content];
  while (blocks.length > 0 && isEmptyParagraphNode(blocks[0])) {
    blocks.shift();
  }
  while (blocks.length > 0 && isEmptyParagraphNode(blocks[blocks.length - 1])) {
    blocks.pop();
  }

  if (blocks.length === 0) return null;
  return { type: 'doc', content: blocks };
}

function collectNodeText(node: RichTextNode): string {
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'horizontalRule') return '---';
  if (!node.content || node.content.length === 0) return '';

  if (node.type === 'taskItem') {
    const prefix = node.attrs?.checked ? '[x] ' : '[ ] ';
    return prefix + node.content.map(collectNodeText).join('');
  }

  const inner = node.content
    .map(collectNodeText)
    .join(
      node.type === 'doc' ||
        node.type === 'blockquote' ||
        node.type === 'bulletList' ||
        node.type === 'orderedList' ||
        node.type === 'taskList'
        ? '\n'
        : ''
    );
  return inner;
}

export function extractPlainTextFromDoc(doc: RichTextDoc | null | undefined): string {
  if (!doc || !Array.isArray(doc.content)) return '';
  return doc.content
    .map(collectNodeText)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function hasMeaningfulRichContent(
  doc: RichTextDoc | null | undefined,
  plainFallback = ''
): boolean {
  const text = doc ? extractPlainTextFromDoc(doc) : plainFallback.trim();
  return text.trim().length > 0;
}

function parseInlineMarkdownToNodes(text: string): RichTextNode[] {
  const nodes: RichTextNode[] = [];
  const pattern =
    /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*]+)\*|`([^`]+)`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', text: text.slice(lastIndex, match.index) });
    }

    if (match[2] && match[3]) {
      const safeHref = sanitizeRichLinkUrl(match[3]);
      if (safeHref) {
        nodes.push({
          type: 'text',
          text: match[2],
          marks: [{ type: 'link', attrs: { href: safeHref, target: '_blank', rel: 'noopener noreferrer' } }],
        });
      } else {
        nodes.push({ type: 'text', text: match[2] });
      }
    } else if (match[4]) {
      nodes.push({ type: 'text', text: match[4], marks: [{ type: 'bold' }] });
    } else if (match[5]) {
      nodes.push({ type: 'text', text: match[5], marks: [{ type: 'strike' }] });
    } else if (match[6]) {
      nodes.push({ type: 'text', text: match[6], marks: [{ type: 'italic' }] });
    } else if (match[7]) {
      nodes.push({ type: 'text', text: match[7], marks: [{ type: 'code' }] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: 'text', text: text.slice(lastIndex) });
  }

  return nodes.length > 0 ? nodes : [];
}

/**
 * Converts legacy Markdown or plain-text posts cleanly into a Tiptap-compatible JSON document
 * so existing posts can be edited seamlessly in the WYSIWYG editor without losing formatting.
 */
export function legacyMarkdownToRichDoc(rawText: string): RichTextDoc {
  const normalized = rawText.replace(/\r\n/g, '\n');
  if (!normalized.trim()) {
    return { type: 'doc', content: [{ type: 'paragraph' }] };
  }

  const lines = normalized.split('\n');
  const blocks: RichTextNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({
        type: 'codeBlock',
        content: codeLines.length > 0 ? [{ type: 'text', text: codeLines.join('\n') }] : undefined,
      });
      i += 1;
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push({ type: 'horizontalRule' });
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3;
      const inline = parseInlineMarkdownToNodes(headingMatch[2]);
      blocks.push({
        type: 'heading',
        attrs: { level },
        content: inline.length > 0 ? inline : undefined,
      });
      i += 1;
      continue;
    }

    if (line.trimStart().startsWith('> ')) {
      const quoteParagraphs: RichTextNode[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('> ')) {
        const inner = lines[i].trimStart().slice(2);
        const inline = parseInlineMarkdownToNodes(inner);
        quoteParagraphs.push({
          type: 'paragraph',
          content: inline.length > 0 ? inline : undefined,
        });
        i += 1;
      }
      blocks.push({ type: 'blockquote', content: quoteParagraphs });
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: RichTextNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*[-*]\s+/, '');
        const inline = parseInlineMarkdownToNodes(itemText);
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: inline.length > 0 ? inline : undefined }],
        });
        i += 1;
      }
      blocks.push({ type: 'bulletList', content: items });
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: RichTextNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*\d+\.\s+/, '');
        const inline = parseInlineMarkdownToNodes(itemText);
        items.push({
          type: 'listItem',
          content: [{ type: 'paragraph', content: inline.length > 0 ? inline : undefined }],
        });
        i += 1;
      }
      blocks.push({ type: 'orderedList', attrs: { start: 1 }, content: items });
      continue;
    }

    if (!line.trim()) {
      i += 1;
      continue;
    }

    const inline = parseInlineMarkdownToNodes(line);
    blocks.push({
      type: 'paragraph',
      content: inline.length > 0 ? inline : undefined,
    });
    i += 1;
  }

  return {
    type: 'doc',
    content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }],
  };
}
