import { useState, type ChangeEvent, type RefObject } from 'react';
import {
  Bold,
  Code2,
  Eye,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  X,
} from 'lucide-react';
import { forumRepository } from '../../services/repository';
import { useToast } from '../../hooks/useToast';

interface ComposerToolbarProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (nextValue: string) => void;
  previewMode: boolean;
  onTogglePreview: () => void;
  charCount: number;
  maxChars: number;
}

export function ComposerToolbar({
  textareaRef,
  value,
  onChange,
  previewMode,
  onTogglePreview,
  charCount,
  maxChars,
}: ComposerToolbarProps) {
  const { showToast } = useToast();
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkHref, setLinkHref] = useState('');
  const [uploadingInline, setUploadingInline] = useState(false);

  function applyWrap(prefix: string, suffix: string, fallbackText: string) {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end);
    const inner = selected || fallbackText;
    const next = `${value.slice(0, start)}${prefix}${inner}${suffix}${value.slice(end)}`;
    onChange(next);

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      const cursorEnd = cursorStart + inner.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  }

  function applyLinePrefix(prefix: string, fallbackText: string) {
    const el = textareaRef.current;
    if (!el) return;

    const start = el.selectionStart;
    const end = el.selectionEnd;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const selected = value.slice(lineStart, end);

    if (!selected) {
      const insert = `${value.slice(0, start)}${start > 0 && value[start - 1] !== '\n' ? '\n' : ''}${prefix}${fallbackText}${value.slice(end)}`;
      onChange(insert);
      requestAnimationFrame(() => {
        el.focus();
        const offset = insert.length - value.slice(end).length;
        el.setSelectionRange(offset - fallbackText.length, offset);
      });
      return;
    }

    const prefixed = selected
      .split('\n')
      .map((line, i) => {
        if (prefix === '1. ') {
          return `${i + 1}. ${line.replace(/^\d+\.\s+/, '')}`;
        }
        return line.startsWith(prefix) ? line : `${prefix}${line}`;
      })
      .join('\n');

    const next = `${value.slice(0, lineStart)}${prefixed}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(lineStart, lineStart + prefixed.length);
    });
  }

  function applyCodeBlock() {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || 'code';
    const leadingNewline = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
    const block = `${leadingNewline}\`\`\`\n${selected}\n\`\`\`\n`;
    const next = `${value.slice(0, start)}${block}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const codeStart = start + leadingNewline.length + 4;
      el.setSelectionRange(codeStart, codeStart + selected.length);
    });
  }

  function openLinkPrompt() {
    const el = textareaRef.current;
    const selected = el ? value.slice(el.selectionStart, el.selectionEnd) : '';
    setLinkLabel(selected);
    setLinkHref('');
    setLinkPopoverOpen((prev) => !prev);
  }

  function insertHyperlink() {
    const url = linkHref.trim();
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      showToast('Enter a valid URL starting with http:// or https://', 'error');
      return;
    }
    const label = linkLabel.trim() || url;
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const markdown = `[${label}](${url})`;
    onChange(`${value.slice(0, start)}${markdown}${value.slice(end)}`);
    setLinkPopoverOpen(false);
    setLinkLabel('');
    setLinkHref('');
    requestAnimationFrame(() => el?.focus());
  }

  async function handleInlineImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Inline image must be 4 MB or smaller.', 'error');
      return;
    }
    setUploadingInline(true);
    try {
      let uploadedUrl = '';
      if (forumRepository.uploadMedia) {
        const media = await forumRepository.uploadMedia(file);
        uploadedUrl = media.url;
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Could not read file.'));
          reader.readAsDataURL(file);
        });
        const res = await forumRepository.uploadImage(dataUrl);
        uploadedUrl = res.url;
      }
      const el = textareaRef.current;
      const start = el ? el.selectionStart : value.length;
      const end = el ? el.selectionEnd : value.length;
      const prefix = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
      const snippet = `${prefix}![${file.name.replace(/\.[^.]+$/, '')}](${uploadedUrl})\n`;
      onChange(`${value.slice(0, start)}${snippet}${value.slice(end)}`);
      showToast('Image inserted into post body.', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Could not upload inline image.', 'error');
    } finally {
      setUploadingInline(false);
    }
  }

  const iconBtnClass =
    'inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--th-text-secondary)] transition hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)] disabled:opacity-40';

  return (
    <div className="relative border-t border-[var(--th-border)] pt-2.5">
      {/* Inline link popover */}
      {linkPopoverOpen && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] p-2.5">
          <input
            type="text"
            value={linkLabel}
            onChange={(e) => setLinkLabel(e.target.value)}
            placeholder="Link text"
            className="h-8 flex-1 min-w-[120px] rounded-lg border border-[var(--th-border)] bg-[var(--th-input-bg)] px-2.5 text-xs text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
          />
          <input
            type="url"
            value={linkHref}
            onChange={(e) => setLinkHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                insertHyperlink();
              }
            }}
            placeholder="https://example.com"
            className="h-8 flex-1 min-w-[180px] rounded-lg border border-[var(--th-border)] bg-[var(--th-input-bg)] px-2.5 text-xs text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
          />
          <button
            type="button"
            onClick={insertHyperlink}
            className="h-8 rounded-lg bg-[var(--th-btn-primary-bg)] px-3 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
          >
            Insert
          </button>
          <button
            type="button"
            onClick={() => setLinkPopoverOpen(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
            aria-label="Cancel link insertion"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-0.5">
          <button
            type="button"
            disabled={previewMode}
            onClick={() => applyWrap('**', '**', 'bold text')}
            title="Bold"
            aria-label="Bold"
            className={iconBtnClass}
          >
            <Bold className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => applyWrap('*', '*', 'italic text')}
            title="Italic"
            aria-label="Italic"
            className={iconBtnClass}
          >
            <Italic className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => applyWrap('~~', '~~', 'strikethrough')}
            title="Strikethrough"
            aria-label="Strikethrough"
            className={iconBtnClass}
          >
            <Strikethrough className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => applyLinePrefix('## ', 'Heading')}
            title="Heading"
            aria-label="Heading"
            className={iconBtnClass}
          >
            <Heading2 className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-[var(--th-border)]" />

          <button
            type="button"
            disabled={previewMode}
            onClick={openLinkPrompt}
            title="Insert hyperlink"
            aria-label="Insert hyperlink"
            className={iconBtnClass}
          >
            <Link2 className="h-4 w-4" />
          </button>
          <label
            title={uploadingInline ? 'Uploading image...' : 'Insert image into body'}
            aria-label="Insert image into body"
            className={`${iconBtnClass} cursor-pointer ${previewMode || uploadingInline ? 'pointer-events-none opacity-40' : ''}`}
          >
            <ImagePlus className="h-4 w-4" />
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleInlineImageUpload}
              className="hidden"
              disabled={previewMode || uploadingInline}
            />
          </label>

          <span className="mx-1 h-4 w-px bg-[var(--th-border)]" />

          <button
            type="button"
            disabled={previewMode}
            onClick={() => applyLinePrefix('- ', 'List item')}
            title="Bulleted list"
            aria-label="Bulleted list"
            className={iconBtnClass}
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => applyLinePrefix('1. ', 'List item')}
            title="Numbered list"
            aria-label="Numbered list"
            className={iconBtnClass}
          >
            <ListOrdered className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={() => applyLinePrefix('> ', 'Quote')}
            title="Quote"
            aria-label="Quote"
            className={iconBtnClass}
          >
            <Quote className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={previewMode}
            onClick={applyCodeBlock}
            title="Code block"
            aria-label="Code block"
            className={iconBtnClass}
          >
            <Code2 className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          {charCount > 0 && (
            <span
              className={`text-[11px] tabular-nums ${
                charCount > maxChars * 0.9 ? 'text-[var(--th-accent)] font-medium' : 'text-[var(--th-text-secondary)]'
              }`}
            >
              {charCount}/{maxChars}
            </span>
          )}
          <button
            type="button"
            onClick={onTogglePreview}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
              previewMode
                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                : 'text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {previewMode ? 'Edit' : 'Preview'}
          </button>
        </div>
      </div>
    </div>
  );
}
