import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { Extension } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  MoreHorizontal,
  Pilcrow,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from 'lucide-react';
import { DROPDOWN_TRANSITION, REDUCED_FADE_TRANSITION } from '../../animations';
import type { RichTextDoc } from '../../types/forum';
import {
  extractPlainTextFromDoc,
  legacyMarkdownToRichDoc,
  normalizeAndValidateUserUrl,
  sanitizeRichLinkUrl,
  sanitizeRichTextDoc,
} from '../../utils/richText';

interface RichTextEditorProps {
  initialJson?: RichTextDoc | null;
  initialLegacyText?: string;
  loadKey: string;
  placeholder?: string;
  maxChars?: number;
  onChange: (payload: { doc: RichTextDoc | null; plainText: string; charCount: number }) => void;
  focusFnRef?: MutableRefObject<(() => void) | null>;
}

interface ToolbarButtonProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function ToolbarButton({ label, active = false, disabled = false, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-medium transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--th-accent)] disabled:cursor-not-allowed disabled:opacity-35 ${
        active
          ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)] shadow-xs'
          : 'text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]'
      }`}
    >
      {children}
    </button>
  );
}

function ToolbarDivider({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`mx-0.5 h-4 w-px bg-[var(--th-border)] ${className}`} />;
}

interface EditorToolbarProps {
  editor: Editor;
  linkPopoverOpen: boolean;
  onToggleLinkPopover: () => void;
  onCloseLinkPopover: () => void;
}

function EditorToolbar({
  editor,
  linkPopoverOpen,
  onToggleLinkPopover,
  onCloseLinkPopover,
}: EditorToolbarProps) {
  const reducedMotion = useReducedMotion();
  const [moreOpen, setMoreOpen] = useState(false);

  // Isolated subscription to active marks/nodes & undo availability to prevent unnecessary parent churn
  const activeState = useEditorState({
    editor,
    selector: (ctx) => ({
      bold: ctx.editor.isActive('bold'),
      italic: ctx.editor.isActive('italic'),
      underline: ctx.editor.isActive('underline'),
      strike: ctx.editor.isActive('strike'),
      code: ctx.editor.isActive('code'),
      h1: ctx.editor.isActive('heading', { level: 1 }),
      h2: ctx.editor.isActive('heading', { level: 2 }),
      h3: ctx.editor.isActive('heading', { level: 3 }),
      paragraph:
        ctx.editor.isActive('paragraph') &&
        !ctx.editor.isActive('blockquote') &&
        !ctx.editor.isActive('bulletList') &&
        !ctx.editor.isActive('orderedList') &&
        !ctx.editor.isActive('taskList'),
      blockquote: ctx.editor.isActive('blockquote'),
      bulletList: ctx.editor.isActive('bulletList'),
      orderedList: ctx.editor.isActive('orderedList'),
      taskList: ctx.editor.isActive('taskList'),
      link: ctx.editor.isActive('link'),
      canUndo: ctx.editor.can().chain().focus().undo().run(),
      canRedo: ctx.editor.can().chain().focus().redo().run(),
    }),
  });

  // Link popover local state
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [hasExistingLink, setHasExistingLink] = useState(false);
  const [selectionHasText, setSelectionHasText] = useState(false);
  const [linkError, setLinkError] = useState('');
  const urlInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!linkPopoverOpen) return;
    const { from, to, empty } = editor.state.selection;
    const isLinkActive = editor.isActive('link');
    const existingHref = isLinkActive ? String(editor.getAttributes('link').href || '') : '';
    const selectedText = empty ? '' : editor.state.doc.textBetween(from, to, ' ');

    setHasExistingLink(isLinkActive);
    setSelectionHasText(!empty || isLinkActive);
    setLinkUrlInput(existingHref);
    setLinkTextInput(selectedText);
    setLinkError('');

    requestAnimationFrame(() => urlInputRef.current?.focus());
  }, [linkPopoverOpen, editor]);

  function handleSaveLink(e: FormEvent) {
    e.preventDefault();
    const validated = normalizeAndValidateUserUrl(linkUrlInput);
    if (!validated.url) {
      setLinkError(validated.error || 'Please enter a valid URL.');
      return;
    }

    const chain = editor.chain().focus();

    if (hasExistingLink) {
      chain.extendMarkRange('link').setLink({ href: validated.url }).run();
    } else if (!editor.state.selection.empty) {
      chain.setLink({ href: validated.url }).run();
    } else {
      const displayText = linkTextInput.trim() || validated.url;
      chain
        .insertContent({
          type: 'text',
          text: displayText,
          marks: [{ type: 'link', attrs: { href: validated.url } }],
        })
        .run();
    }

    onCloseLinkPopover();
  }

  function handleRemoveLink() {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onCloseLinkPopover();
  }

  return (
    <div className="relative border-b border-[var(--th-border)] bg-[var(--th-surface-soft)]/85 px-2.5 py-2 sm:px-3">
      {/* Primary Toolbar Row */}
      <div className="flex flex-wrap items-center gap-0.5 sm:gap-1">
        {/* Paragraph & Headings (H1, H2, H3, Normal, Blockquote) */}
        <ToolbarButton
          label="Heading 1"
          active={activeState.h1}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 className="h-4 w-4" />
        </ToolbarButton>
        <ToolbarButton
          label="Heading 2"
          active={activeState.h2}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 className="h-4 w-4" />
        </ToolbarButton>
        <span className="hidden sm:inline-flex">
          <ToolbarButton
            label="Heading 3"
            active={activeState.h3}
            onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          >
            <Heading3 className="h-4 w-4" />
          </ToolbarButton>
        </span>
        <span className="hidden sm:inline-flex">
          <ToolbarButton
            label="Normal paragraph"
            active={activeState.paragraph}
            onClick={() => editor.chain().focus().setParagraph().run()}
          >
            <Pilcrow className="h-3.5 w-3.5" />
          </ToolbarButton>
        </span>
        <ToolbarButton
          label="Blockquote"
          active={activeState.blockquote}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quote className="h-3.5 w-3.5" />
        </ToolbarButton>

        <ToolbarDivider />

        {/* Text Formatting */}
        <ToolbarButton
          label="Bold (Ctrl+B)"
          active={activeState.bold}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="h-3.5 w-3.5" />
        </ToolbarButton>
        <ToolbarButton
          label="Italic (Ctrl+I)"
          active={activeState.italic}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="h-3.5 w-3.5" />
        </ToolbarButton>
        <span className="hidden sm:inline-flex">
          <ToolbarButton
            label="Underline (Ctrl+U)"
            active={activeState.underline}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <UnderlineIcon className="h-3.5 w-3.5" />
          </ToolbarButton>
        </span>
        <span className="hidden sm:inline-flex">
          <ToolbarButton
            label="Strikethrough"
            active={activeState.strike}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </ToolbarButton>
        </span>
        <span className="hidden sm:inline-flex">
          <ToolbarButton
            label="Inline code"
            active={activeState.code}
            onClick={() => editor.chain().focus().toggleCode().run()}
          >
            <Code className="h-3.5 w-3.5" />
          </ToolbarButton>
        </span>
        <span className="hidden md:inline-flex">
          <ToolbarButton
            label="Clear formatting"
            onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          >
            <RemoveFormatting className="h-3.5 w-3.5" />
          </ToolbarButton>
        </span>

        <ToolbarDivider />

        {/* Lists */}
        <ToolbarButton
          label="Bulleted list"
          active={activeState.bulletList}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List className="h-4 w-4" />
        </ToolbarButton>
        <span className="hidden sm:inline-flex">
          <ToolbarButton
            label="Numbered list"
            active={activeState.orderedList}
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered className="h-4 w-4" />
          </ToolbarButton>
        </span>
        <ToolbarButton
          label="Checklist"
          active={activeState.taskList}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
        >
          <ListChecks className="h-4 w-4" />
        </ToolbarButton>

        <ToolbarDivider />

        {/* Link, Divider, Undo, Redo */}
        <ToolbarButton
          label="Insert link (Ctrl+K)"
          active={activeState.link || linkPopoverOpen}
          onClick={onToggleLinkPopover}
        >
          <Link2 className="h-4 w-4" />
        </ToolbarButton>
        <span className="hidden sm:inline-flex">
          <ToolbarButton
            label="Horizontal divider"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
          >
            <Minus className="h-4 w-4" />
          </ToolbarButton>
        </span>

        <div className="ml-auto flex items-center gap-0.5">
          {/* Overflow toggle for mobile/compact screens */}
          <span className="inline-flex md:hidden">
            <ToolbarButton
              label="More formatting options"
              active={moreOpen}
              onClick={() => setMoreOpen((p) => !p)}
            >
              <MoreHorizontal className="h-4 w-4" />
            </ToolbarButton>
          </span>

          <ToolbarDivider className="hidden sm:inline-block" />

          <ToolbarButton
            label="Undo (Ctrl+Z)"
            disabled={!activeState.canUndo}
            onClick={() => editor.chain().focus().undo().run()}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </ToolbarButton>
          <ToolbarButton
            label="Redo (Ctrl+Shift+Z)"
            disabled={!activeState.canRedo}
            onClick={() => editor.chain().focus().redo().run()}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </ToolbarButton>
        </div>
      </div>

      {/* Compact Secondary Menu for Small Screens */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={reducedMotion ? REDUCED_FADE_TRANSITION : DROPDOWN_TRANSITION}
            className="overflow-hidden md:hidden"
          >
            <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-[var(--th-border)] pt-2">
              <ToolbarButton
                label="Heading 3"
                active={activeState.h3}
                onClick={() => {
                  editor.chain().focus().toggleHeading({ level: 3 }).run();
                  setMoreOpen(false);
                }}
              >
                <Heading3 className="h-4 w-4" />
              </ToolbarButton>
              <ToolbarButton
                label="Normal paragraph"
                active={activeState.paragraph}
                onClick={() => {
                  editor.chain().focus().setParagraph().run();
                  setMoreOpen(false);
                }}
              >
                <Pilcrow className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Underline"
                active={activeState.underline}
                onClick={() => editor.chain().focus().toggleUnderline().run()}
              >
                <UnderlineIcon className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Strikethrough"
                active={activeState.strike}
                onClick={() => editor.chain().focus().toggleStrike().run()}
              >
                <Strikethrough className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Inline code"
                active={activeState.code}
                onClick={() => editor.chain().focus().toggleCode().run()}
              >
                <Code className="h-3.5 w-3.5" />
              </ToolbarButton>
              <ToolbarButton
                label="Numbered list"
                active={activeState.orderedList}
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
              >
                <ListOrdered className="h-4 w-4" />
              </ToolbarButton>
              <ToolbarButton
                label="Horizontal divider"
                onClick={() => {
                  editor.chain().focus().setHorizontalRule().run();
                  setMoreOpen(false);
                }}
              >
                <Minus className="h-4 w-4" />
              </ToolbarButton>
              <ToolbarButton
                label="Clear formatting"
                onClick={() => {
                  editor.chain().focus().unsetAllMarks().clearNodes().run();
                  setMoreOpen(false);
                }}
              >
                <RemoveFormatting className="h-3.5 w-3.5" />
              </ToolbarButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Link Insertion & Edit Popover (viewport-safe on desktop & mobile) */}
      <AnimatePresence>
        {linkPopoverOpen && (
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            transition={reducedMotion ? REDUCED_FADE_TRANSITION : DROPDOWN_TRANSITION}
            className="mt-2 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] p-3.5 shadow-lg"
            role="dialog"
            aria-label={hasExistingLink ? 'Edit link' : 'Insert link'}
          >
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--th-text-primary)]">
                {hasExistingLink ? 'Edit hyperlink' : 'Insert hyperlink'}
              </span>
              <button
                type="button"
                onClick={onCloseLinkPopover}
                aria-label="Close link dialog"
                className="rounded-md p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form onSubmit={handleSaveLink} className="space-y-2.5">
              {!selectionHasText && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--th-text-secondary)]">
                    Display text
                  </label>
                  <input
                    type="text"
                    value={linkTextInput}
                    onChange={(e) => setLinkTextInput(e.target.value)}
                    placeholder="Neighborhood guidelines"
                    className="h-9 w-full rounded-lg border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-xs text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--th-text-secondary)]">
                  Destination URL
                </label>
                <input
                  ref={urlInputRef}
                  type="text"
                  value={linkUrlInput}
                  onChange={(e) => {
                    setLinkUrlInput(e.target.value);
                    setLinkError('');
                  }}
                  placeholder="https://example.com"
                  className="h-9 w-full rounded-lg border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-xs text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                />
              </div>

              {linkError && <p className="text-xs font-medium text-[var(--th-accent)]">{linkError}</p>}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div>
                  {hasExistingLink && (
                    <button
                      type="button"
                      onClick={handleRemoveLink}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onCloseLinkPopover}
                    className="rounded-lg border border-[var(--th-border)] px-3 py-1.5 text-xs font-medium text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--th-btn-primary-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
                  >
                    {hasExistingLink ? 'Update' : 'Apply Link'}
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const EMPTY_RICH_DOC: RichTextDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

function resolveInitialRichDoc(initialJson?: RichTextDoc | null, legacyText = ''): RichTextDoc {
  if (initialJson) {
    return sanitizeRichTextDoc(initialJson) || EMPTY_RICH_DOC;
  }
  if (legacyText.trim()) {
    return legacyMarkdownToRichDoc(legacyText);
  }
  return EMPTY_RICH_DOC;
}

export function RichTextEditor({
  initialJson,
  initialLegacyText = '',
  loadKey,
  placeholder = 'Write your post... Use the toolbar or Ctrl+B / Ctrl+I / Ctrl+K.',
  maxChars = 10000,
  onChange,
  focusFnRef,
}: RichTextEditorProps) {
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [charCount, setCharCount] = useState(() => {
    if (initialJson) return extractPlainTextFromDoc(initialJson).length;
    return initialLegacyText.trim().length;
  });

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const initialDocument = useMemo(
    () => resolveInitialRichDoc(initialJson, initialLegacyText),
    [loadKey] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          protocols: ['http', 'https'],
          isAllowedUri: (url) => Boolean(sanitizeRichLinkUrl(url)),
        },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      CharacterCount,
      Placeholder.configure({ placeholder }),
      Extension.create({
        name: 'ornateShortcuts',
        addKeyboardShortcuts() {
          return {
            'Mod-k': () => {
              setLinkPopoverOpen(true);
              return true;
            },
          };
        },
      }),
    ],
    [placeholder]
  );

  const editor = useEditor({
    extensions,
    content: initialDocument,
    immediatelyRender: true,
    onUpdate: ({ editor: instance }) => {
      const jsonDoc = sanitizeRichTextDoc(instance.getJSON());
      const plain = extractPlainTextFromDoc(jsonDoc);
      setCharCount(plain.length);
      onChangeRef.current({ doc: jsonDoc, plainText: plain, charCount: plain.length });
    },
  });

  // Wire focus handler for Title "Enter -> jump to body" shortcut
  useEffect(() => {
    if (!focusFnRef) return;
    focusFnRef.current = () => {
      editor?.commands.focus('end');
    };
    return () => {
      focusFnRef.current = null;
    };
  }, [editor, focusFnRef]);

  // Reload content cleanly ONLY when editing another post or loading a draft (identified by loadKey)
  const appliedLoadKeyRef = useRef(loadKey);
  useEffect(() => {
    if (!editor || appliedLoadKeyRef.current === loadKey) return;
    appliedLoadKeyRef.current = loadKey;

    const nextDoc = resolveInitialRichDoc(initialJson, initialLegacyText);
    editor.commands.setContent(nextDoc, { emitUpdate: false });
    const plain = extractPlainTextFromDoc(nextDoc);
    setCharCount(plain.length);
    setLinkPopoverOpen(false);
  }, [editor, loadKey, initialJson, initialLegacyText]);

  if (!editor) {
    return (
      <div className="min-h-[300px] animate-pulse rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)]" />
    );
  }

  return (
    <div className="rn-rich-editor rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] transition focus-within:border-[var(--th-border-strong)]">
      <EditorToolbar
        editor={editor}
        linkPopoverOpen={linkPopoverOpen}
        onToggleLinkPopover={() => setLinkPopoverOpen((p) => !p)}
        onCloseLinkPopover={() => setLinkPopoverOpen(false)}
      />

      <div
        onClick={() => {
          if (!editor.isFocused) editor.commands.focus();
        }}
        className="cursor-text px-4 py-3.5 sm:px-5 sm:py-4"
      >
        <EditorContent editor={editor} />
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--th-border)]/70 px-4 py-2 text-[11px] text-[var(--th-text-muted)]">
        <span className="hidden sm:inline">
          Shortcuts: Ctrl+B Bold · Ctrl+I Italic · Ctrl+U Underline · Ctrl+K Link
        </span>
        <span className="sm:hidden">WYSIWYG rich editor</span>
        <span
          className={`tabular-nums ${
            charCount > maxChars ? 'font-semibold text-[var(--th-accent)]' : ''
          }`}
        >
          {charCount.toLocaleString()} / {maxChars.toLocaleString()}
        </span>
      </div>
    </div>
  );
}
