import type { ReactNode } from 'react';

interface RichContentProps {
  content: string;
  className?: string;
}

function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/uploads/')
  );
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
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
      const src = match[3].trim();
      if (isSafeUrl(src)) {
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
      const href = match[5].trim();
      if (isSafeUrl(href)) {
        tokens.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--th-accent)] underline decoration-[var(--th-accent)]/50 underline-offset-2 hover:decoration-[var(--th-accent)]"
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
          className="rounded bg-[var(--th-input-bg)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--th-text-primary)] border border-[var(--th-border)]"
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

export function RichContent({ content, className = '' }: RichContentProps) {
  if (!content.trim()) return null;

  const lines = content.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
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

    // Heading
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const headingClass =
        level === 1
          ? 'mt-3 mb-1.5 text-lg font-bold text-[var(--th-text-primary)]'
          : 'mt-2.5 mb-1 text-base font-semibold text-[var(--th-text-primary)]';
      blocks.push(
        <h3 key={`h-${i}`} className={headingClass}>
          {renderInline(text, `h-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (line.trimStart().startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('> ')) {
        quoteLines.push(lines[i].trimStart().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-2 border-l-2 border-[var(--th-accent)] pl-3.5 text-sm italic text-[var(--th-text-secondary)]"
        >
          {quoteLines.map((qLine, qIdx) => (
            <p key={`ql-${qIdx}`}>{renderInline(qLine, `q-${i}-${qIdx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Bulleted list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 list-disc space-y-1 pl-5 text-sm sm:text-[15px]">
          {items.map((item, idx) => (
            <li key={`uli-${idx}`}>{renderInline(item, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-1.5 list-decimal space-y-1 pl-5 text-sm sm:text-[15px]">
          {items.map((item, idx) => (
            <li key={`oli-${idx}`}>{renderInline(item, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Blank line spacer
    if (!line.trim()) {
      blocks.push(<div key={`sp-${i}`} className="h-2" />);
      i += 1;
      continue;
    }

    // Regular paragraph line
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInline(line, `p-${i}`)}
      </p>
    );
    i += 1;
  }

  return <div className={`space-y-1 text-[var(--th-text-primary)] ${className}`}>{blocks}</div>;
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
