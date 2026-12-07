import { Fragment, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { RichTextDoc, RichTextMark, RichTextNode } from '../../types/forum';
import { sanitizeRichLinkUrl, sanitizeRichTextDoc } from '../../utils/richText';

interface RichContentProps {
  content: string;
  contentJson?: RichTextDoc | null;
  compact?: boolean;
  className?: string;
}

function renderInlineMarkdown(text: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern =
    /(!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*]+)\*|`([^`]+)`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${idx++}`;
    if (match[1].startsWith('![') && match[3]) {
      const alt = match[2] || 'Embedded image';
      const src = sanitizeRichLinkUrl(match[3]);
      if (src) {
        tokens.push(
          <img
            key={key}
            src={src}
            alt={alt}
            className="my-2 max-h-96 rounded-xl border border-[var(--th-border)] bg-[var(--th-bg)] object-contain"
          />
        );
      } else {
        tokens.push(match[0]);
      }
    } else if (match[4] && match[5]) {
      const label = match[4];
      const href = sanitizeRichLinkUrl(match[5]);
      if (href) {
        tokens.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[#D0B1A3] underline decoration-[#B98576]/70 underline-offset-2 transition hover:text-[#E6D8CF] hover:decoration-[#E6D8CF]"
          >
            {label}
          </a>
        );
      } else {
        tokens.push(label);
      }
    } else if (match[6]) {
      tokens.push(
        <strong key={key} className="font-semibold text-[var(--th-text-primary)]">
          {match[6]}
        </strong>
      );
    } else if (match[7]) {
      tokens.push(
        <del key={key} className="text-[var(--th-text-secondary)] line-through">
          {match[7]}
        </del>
      );
    } else if (match[8]) {
      tokens.push(
        <em key={key} className="italic">
          {match[8]}
        </em>
      );
    } else if (match[9]) {
      tokens.push(
        <code
          key={key}
          className="rounded border border-[var(--th-border)] bg-[var(--th-input-bg)] px-1.5 py-0.5 font-mono text-[0.875em] text-[var(--th-text-primary)]"
        >
          {match[9]}
        </code>
      );
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function applyMarks(children: ReactNode, marks: RichTextMark[] | undefined, keyPrefix: string): ReactNode {
  if (!marks || marks.length === 0) return children;

  let wrapped: ReactNode = children;
  marks.forEach((mark, idx) => {
    const key = `${keyPrefix}-m${idx}`;
    switch (mark.type) {
      case 'bold':
        wrapped = (
          <strong key={key} className="font-semibold text-[var(--th-text-primary)]">
            {wrapped}
          </strong>
        );
        break;
      case 'italic':
        wrapped = (
          <em key={key} className="italic">
            {wrapped}
          </em>
        );
        break;
      case 'underline':
        wrapped = (
          <u key={key} className="underline underline-offset-2">
            {wrapped}
          </u>
        );
        break;
      case 'strike':
        wrapped = (
          <del key={key} className="text-[var(--th-text-secondary)] line-through">
            {wrapped}
          </del>
        );
        break;
      case 'code':
        wrapped = (
          <code
            key={key}
            className="rounded border border-[var(--th-border)] bg-[var(--th-input-bg)] px-1.5 py-0.5 font-mono text-[0.85em] text-[#E6D8CF]"
          >
            {wrapped}
          </code>
        );
        break;
      case 'link': {
        const href = typeof mark.attrs?.href === 'string' ? sanitizeRichLinkUrl(mark.attrs.href) : null;
        if (href) {
          wrapped = (
            <a
              key={key}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-[#D0B1A3] underline decoration-[#B98576]/70 underline-offset-2 transition hover:text-[#E6D8CF] hover:decoration-[#E6D8CF]"
            >
              {wrapped}
            </a>
          );
        }
        break;
      }
      default:
        break;
    }
  });

  return wrapped;
}

function renderRichNode(node: RichTextNode, key: string, compact: boolean): ReactNode {
  const children = Array.isArray(node.content)
    ? node.content.map((child, idx) => renderRichNode(child, `${key}-${idx}`, compact))
    : null;

  switch (node.type) {
    case 'doc':
      return <Fragment key={key}>{children}</Fragment>;

    case 'text':
      return <Fragment key={key}>{applyMarks(node.text || '', node.marks, key)}</Fragment>;

    case 'hardBreak':
      return <br key={key} />;

    case 'horizontalRule':
      return <hr key={key} className={compact ? 'my-2.5 border-[var(--th-border)]' : 'my-4 border-[var(--th-border)]'} />;

    case 'paragraph': {
      const hasChildren = Boolean(children && children.length > 0);
      return (
        <p key={key} className="leading-relaxed">
          {hasChildren ? children : <br />}
        </p>
      );
    }

    case 'heading': {
      const level = Number(node.attrs?.level);
      if (level === 1) {
        return (
          <h1
            key={key}
            className={`font-[var(--font-display)] font-bold text-[#E6D8CF] ${
              compact ? 'mt-2 mb-1 text-base leading-snug' : 'mt-4 mb-1.5 text-xl sm:text-2xl leading-snug'
            }`}
          >
            {children}
          </h1>
        );
      }
      if (level === 2) {
        return (
          <h2
            key={key}
            className={`font-[var(--font-display)] font-semibold text-[#E6D8CF] ${
              compact ? 'mt-1.5 mb-0.5 text-[15px] leading-snug' : 'mt-3.5 mb-1 text-lg sm:text-xl leading-snug'
            }`}
          >
            {children}
          </h2>
        );
      }
      return (
        <h3
          key={key}
          className={`font-[var(--font-display)] font-semibold text-[#E6D8CF] ${
            compact ? 'mt-1.5 mb-0.5 text-sm leading-snug' : 'mt-3 mb-1 text-base sm:text-lg leading-snug'
          }`}
        >
          {children}
        </h3>
      );
    }

    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-2 rounded-r-lg border-l-[3px] border-[#B98576] bg-[var(--th-surface-soft)]/55 px-3.5 py-1.5 italic text-[var(--th-text-secondary)]"
        >
          {children}
        </blockquote>
      );

    case 'bulletList':
      return (
        <ul key={key} className="my-1.5 list-disc space-y-1 pl-5">
          {children}
        </ul>
      );

    case 'orderedList': {
      const start = typeof node.attrs?.start === 'number' ? node.attrs.start : 1;
      return (
        <ol key={key} start={start} className="my-1.5 list-decimal space-y-1 pl-5">
          {children}
        </ol>
      );
    }

    case 'listItem':
      return (
        <li key={key} className="leading-relaxed">
          {children}
        </li>
      );

    case 'taskList':
      return (
        <ul key={key} className="my-1.5 space-y-1.5 pl-0.5">
          {children}
        </ul>
      );

    case 'taskItem': {
      const checked = Boolean(node.attrs?.checked);
      return (
        <li key={key} className="flex items-start gap-2 leading-relaxed">
          <span
            aria-hidden="true"
            className={`mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
              checked
                ? 'border-[#B98576] bg-[#B98576] text-[#4B2F2B]'
                : 'border-[var(--th-border-strong)] bg-[var(--th-input-bg)]'
            }`}
          >
            {checked && <Check className="h-3 w-3 stroke-[3]" />}
          </span>
          <div className={`min-w-0 flex-1 ${checked ? 'text-[var(--th-text-secondary)] line-through' : ''}`}>
            {children}
          </div>
        </li>
      );
    }

    case 'codeBlock': {
      const codeText = (node.content || []).map((c) => c.text || '').join('');
      return (
        <pre
          key={key}
          className="my-2 overflow-x-auto rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3.5 font-mono text-xs leading-relaxed text-[var(--th-text-primary)]"
        >
          <code>{codeText}</code>
        </pre>
      );
    }

    default:
      return null;
  }
}

function renderLegacyMarkdown(content: string, compact: boolean): ReactNode[] {
  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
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
      blocks.push(
        <pre
          key={`code-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] p-3.5 font-mono text-xs leading-relaxed text-[var(--th-text-primary)]"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      i += 1;
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push(<hr key={`hr-${i}`} className="my-3 border-[var(--th-border)]" />);
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const headingClass =
        level === 1
          ? compact
            ? 'mt-2 mb-1 text-base font-bold text-[#E6D8CF]'
            : 'mt-3.5 mb-1.5 text-xl font-bold text-[#E6D8CF]'
          : compact
            ? 'mt-1.5 mb-0.5 text-[15px] font-semibold text-[#E6D8CF]'
            : 'mt-3 mb-1 text-base sm:text-lg font-semibold text-[#E6D8CF]';
      blocks.push(
        <h3 key={`h-${i}`} className={headingClass}>
          {renderInlineMarkdown(text, `h-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    if (line.trimStart().startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('> ')) {
        quoteLines.push(lines[i].trimStart().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-2 rounded-r-lg border-l-[3px] border-[#B98576] bg-[var(--th-surface-soft)]/55 py-1.5 pl-3.5 pr-3 italic text-[var(--th-text-secondary)]"
        >
          {quoteLines.map((qLine, qIdx) => (
            <p key={`ql-${qIdx}`}>{renderInlineMarkdown(qLine, `q-${i}-${qIdx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 list-disc space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={`uli-${idx}`}>{renderInlineMarkdown(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-1.5 list-decimal space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={`oli-${idx}`}>{renderInlineMarkdown(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      blocks.push(<div key={`sp-${i}`} className="h-2" />);
      i += 1;
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInlineMarkdown(line, `p-${i}`)}
      </p>
    );
    i += 1;
  }

  return blocks;
}

export function RichContent({
  content,
  contentJson,
  compact = false,
  className = '',
}: RichContentProps) {
  const cleanDoc = contentJson ? sanitizeRichTextDoc(contentJson) : null;

  if (cleanDoc && cleanDoc.content && cleanDoc.content.length > 0) {
    return (
      <div
        className={`space-y-1.5 break-words text-[var(--th-text-primary)] ${
          compact ? 'max-h-48 overflow-hidden' : ''
        } ${className}`}
      >
        {cleanDoc.content.map((node, idx) => renderRichNode(node, `rc-${idx}`, compact))}
      </div>
    );
  }

  if (!content.trim()) return null;

  return (
    <div
      className={`space-y-1 break-words text-[var(--th-text-primary)] ${
        compact ? 'max-h-48 overflow-hidden' : ''
      } ${className}`}
    >
      {renderLegacyMarkdown(content, compact)}
    </div>
  );
}

export function stripMarkdownPreview(content: string): string {
  return content
    .replace(/```[\s\S]*?```/g, '[code snippet]')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^(#{1,3}|>)\s+/gm, '')
    .replace(/[*~`]/g, '')
    .trim();
}
