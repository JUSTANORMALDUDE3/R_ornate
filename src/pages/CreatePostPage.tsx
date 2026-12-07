import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ExternalLink,
  FileText,
  Film,
  ImagePlus,
  Link2,
  Plus,
  Save,
  Tag,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useNavigate, useParams } from 'react-router-dom';
import { getButtonTapProps, getDropdownVariants } from '../animations';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { DraftsModal } from '../components/composer/DraftsModal';
import { RichTextEditor } from '../components/composer/RichTextEditor';
import { useForumMeta } from '../hooks/useForumMeta';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/apiClient';
import { forumRepository } from '../services/repository';
import type { MediaAttachment, Post, RichTextDoc } from '../types/forum';
import {
  extractPlainTextFromDoc,
  hasMeaningfulRichContent,
  normalizeRichDocBeforeSave,
} from '../utils/richText';

const MAX_TITLE = 180;
const MAX_CONTENT = 10000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;

interface VideoAttachmentState {
  id?: string;
  name: string;
  url: string;
  isLocalOnly: boolean;
}

export function CreatePostPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);

  const { categories, refreshMeta } = useForumMeta();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const reducedMotion = useReducedMotion();
  const tapProps = getButtonTapProps(reducedMotion);
  const dropdownVariants = getDropdownVariants(reducedMotion);

  const [activePostId, setActivePostId] = useState<string | undefined>(id);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [contentJson, setContentJson] = useState<RichTextDoc | null>(null);
  const [editorLoadKey, setEditorLoadKey] = useState<string>(() => (id ? `edit:${id}` : 'new'));
  const [initialEditorJson, setInitialEditorJson] = useState<RichTextDoc | null>(null);
  const [initialEditorLegacyText, setInitialEditorLegacyText] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [imageUrl, setImageUrl] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  // Local baseline snapshot for unsaved-changes check
  const [initialSnapshot, setInitialSnapshot] = useState('');

  // UI state
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [titleFocused, setTitleFocused] = useState(false);
  const [tagEditorOpen, setTagEditorOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [tagError, setTagError] = useState('');

  const [linkEditorOpen, setLinkEditorOpen] = useState(false);
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState('');

  const [videoAttachment, setVideoAttachment] = useState<VideoAttachmentState | null>(null);
  const [uploadedMedia, setUploadedMedia] = useState<MediaAttachment[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const [draftsOpen, setDraftsOpen] = useState(false);
  const [drafts, setDrafts] = useState<Post[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);

  const [loadingPost, setLoadingPost] = useState(isEditing);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<(() => void) | null>(null);

  const categoryMenuRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editorFocusRef = useRef<(() => void) | null>(null);
  const tagInputRef = useRef<HTMLInputElement>(null);

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        title: title.trim(),
        content: content.trim(),
        contentJson: normalizeRichDocBeforeSave(contentJson),
        categoryId,
        tags,
        imageUrl: imageUrl.trim(),
        linkUrl: linkUrl.trim(),
        mediaIds: uploadedMedia.map((m) => m.id),
      }),
    [title, content, contentJson, categoryId, tags, imageUrl, linkUrl, uploadedMedia]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (loadingPost) return false;
    if (!initialSnapshot) {
      return Boolean(
        title.trim() ||
          content.trim() ||
          hasMeaningfulRichContent(contentJson, content) ||
          tags.length > 0 ||
          imageUrl.trim() ||
          linkUrl.trim() ||
          uploadedMedia.length > 0
      );
    }
    return currentSnapshot !== initialSnapshot;
  }, [loadingPost, initialSnapshot, currentSnapshot, title, content, contentJson, tags, imageUrl, linkUrl, uploadedMedia.length]);

  const loadDrafts = useCallback(async () => {
    setDraftsLoading(true);
    try {
      const items = await forumRepository.getPosts({ filter: 'drafts', sort: 'latest' });
      setDrafts(items);
    } catch {
      // ignore transient error
    } finally {
      setDraftsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDrafts();
  }, [loadDrafts]);

  useEffect(() => {
    setActivePostId(id);
  }, [id]);

  // Load post when editing
  useEffect(() => {
    if (!id) {
      setInitialEditorJson(null);
      setInitialEditorLegacyText('');
      setEditorLoadKey('new');
      setInitialSnapshot(
        JSON.stringify({
          title: '',
          content: '',
          contentJson: null,
          categoryId: '',
          tags: [],
          imageUrl: '',
          linkUrl: '',
          mediaIds: [],
        })
      );
      return;
    }

    let active = true;
    setLoadingPost(true);
    forumRepository
      .getPost(id)
      .then((post) => {
        if (!active) return;
        const postMedia = post.media || [];
        const existingVideo = postMedia.find((m) => m.mediaKind === 'video');
        setTitle(post.title);
        setContent(post.content);
        setContentJson(post.contentJson ?? null);
        setInitialEditorJson(post.contentJson ?? null);
        setInitialEditorLegacyText(post.content);
        setEditorLoadKey(`edit:${post.id}`);
        setCategoryId(post.category.id);
        setTags(post.tags);
        setImageUrl(post.imageUrl || '');
        setLinkUrl(post.linkUrl || '');
        setUploadedMedia(postMedia);
        setVideoAttachment(
          existingVideo
            ? { id: existingVideo.id, name: existingVideo.fileName, url: existingVideo.url, isLocalOnly: false }
            : null
        );
        setInitialSnapshot(
          JSON.stringify({
            title: post.title.trim(),
            content: post.content.trim(),
            contentJson: normalizeRichDocBeforeSave(post.contentJson ?? null),
            categoryId: post.category.id,
            tags: post.tags,
            imageUrl: (post.imageUrl || '').trim(),
            linkUrl: (post.linkUrl || '').trim(),
            mediaIds: postMedia.map((m) => m.id),
          })
        );
      })
      .catch((err) => {
        if (!active) return;
        setFormError((err as Error).message || 'Could not load post for editing.');
      })
      .finally(() => {
        if (active) setLoadingPost(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  // Close category dropdown on outside click
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (categoryMenuRef.current && !categoryMenuRef.current.contains(e.target as Node)) {
        setCategoryMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Auto-resize title textarea smoothly
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  // Revoke object URL on cleanup if local-only fallback preview was used
  useEffect(() => {
    return () => {
      if (videoAttachment?.isLocalOnly) {
        URL.revokeObjectURL(videoAttachment.url);
      }
    };
  }, [videoAttachment]);

  const selectedCategory = categories.find((c) => c.id === categoryId) || null;
  const canPublish = Boolean(categoryId && title.trim().length >= 3 && !uploadingImage && !submitting);

  function attemptLeave(action: () => void) {
    if (hasUnsavedChanges) {
      setPendingLeaveAction(() => action);
      setConfirmDiscardOpen(true);
    } else {
      action();
    }
  }

  function handleAddTag() {
    const cleaned = tagInput.trim().toLowerCase().replace(/^#/, '');
    if (!cleaned) return;
    if (cleaned.length > 24) {
      setTagError('Tags must be 24 characters or fewer.');
      return;
    }
    if (tags.length >= 5) {
      setTagError('Up to 5 tags allowed.');
      return;
    }
    if (tags.includes(cleaned)) {
      setTagError('Tag already added.');
      return;
    }
    setTags([...tags, cleaned]);
    setTagInput('');
    setTagError('');
  }

  async function handleMediaUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFormError('');

    if (file.type.startsWith('video/')) {
      if (file.size > MAX_VIDEO_BYTES) {
        setFormError('Video size must be 25 MB or smaller.');
        return;
      }

      if (forumRepository.uploadMedia) {
        setUploadingImage(true);
        setUploadProgress(0);
        try {
          const media = await forumRepository.uploadMedia(file, (pct) => setUploadProgress(pct));
          if (videoAttachment?.isLocalOnly) {
            URL.revokeObjectURL(videoAttachment.url);
          }
          setVideoAttachment({ id: media.id, name: media.fileName, url: media.url, isLocalOnly: false });
          setUploadedMedia((prev) => [...prev.filter((m) => m.mediaKind !== 'video'), media]);
          showToast('Video uploaded to R/ornate Drive storage.', 'success');
        } catch (err) {
          setFormError((err as Error).message || 'Could not upload video.');
        } finally {
          setUploadingImage(false);
          setUploadProgress(null);
        }
        return;
      }

      if (videoAttachment?.isLocalOnly) {
        URL.revokeObjectURL(videoAttachment.url);
      }
      setVideoAttachment({
        name: file.name,
        url: URL.createObjectURL(file),
        isLocalOnly: true,
      });
      showToast('Video loaded for local preview only.', 'info');
      return;
    }

    if (!file.type.startsWith('image/')) {
      setFormError('Please select a PNG, JPEG, WEBP, GIF image or an MP4/WebM/MOV video.');
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setFormError('Image size must be 4 MB or smaller.');
      return;
    }

    setUploadingImage(true);
    setUploadProgress(0);

    if (forumRepository.uploadMedia) {
      try {
        const media = await forumRepository.uploadMedia(file, (pct) => setUploadProgress(pct));
        setImageUrl(media.url);
        setUploadedMedia((prev) => [...prev.filter((m) => m.mediaKind !== 'image'), media]);
        showToast('Image uploaded.', 'success');
      } catch (err) {
        setFormError((err as Error).message || 'Could not upload image.');
      } finally {
        setUploadingImage(false);
        setUploadProgress(null);
      }
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await forumRepository.uploadImage(String(reader.result));
        setImageUrl(res.url);
        showToast('Image attached.', 'success');
      } catch (err) {
        setFormError((err as Error).message || 'Could not upload image.');
      } finally {
        setUploadingImage(false);
        setUploadProgress(null);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleSaveLink() {
    const trimmed = linkInput.trim();
    if (!trimmed) {
      setLinkError('Enter a URL.');
      return;
    }
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      setLinkError('Link must start with http:// or https://');
      return;
    }
    if (trimmed.length > 500) {
      setLinkError('Link URL is too long.');
      return;
    }
    setLinkUrl(trimmed);
    setLinkInput('');
    setLinkError('');
    setLinkEditorOpen(false);
  }

  async function submitPost(isDraft: boolean) {
    setFormError('');

    const trimmedTitle = title.trim();
    const cleanDoc = normalizeRichDocBeforeSave(contentJson);
    const plainText = cleanDoc ? extractPlainTextFromDoc(cleanDoc) : content.trim();
    const hasAttachment = Boolean(imageUrl.trim() || videoAttachment || linkUrl.trim());

    if (!categoryId) {
      setFormError('Please choose a category before posting.');
      return;
    }
    if (trimmedTitle.length < 3) {
      setFormError('Title must be at least 3 characters.');
      return;
    }
    if (plainText.length > MAX_CONTENT) {
      setFormError(`Body text must be ${MAX_CONTENT} characters or fewer.`);
      return;
    }
    if (!isDraft && !hasMeaningfulRichContent(cleanDoc, plainText) && !hasAttachment) {
      setFormError('Please write some post content or attach an image, video, or link before publishing.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: trimmedTitle,
        content: plainText,
        contentFormat: cleanDoc ? ('rich_json' as const) : ('plain' as const),
        contentJson: cleanDoc,
        categoryId,
        tags,
        imageUrl: imageUrl.trim() ? imageUrl.trim() : null,
        linkUrl: linkUrl.trim() ? linkUrl.trim() : null,
        mediaAttachmentIds: uploadedMedia.map((m) => m.id),
        isDraft,
      };

      const saved = activePostId
        ? await forumRepository.updatePost(activePostId, payload)
        : await forumRepository.createPost(payload);

      await refreshMeta();

      if (isDraft) {
        setActivePostId(saved.id);
        setInitialSnapshot(currentSnapshot);
        await loadDrafts();
        showToast('Draft saved.', 'success');
      } else {
        showToast(activePostId ? 'Post updated.' : 'Post published!', 'success');
        navigate(`/post/${saved.id}`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setFormError(Object.values(err.fieldErrors)[0] || err.message);
      } else {
        setFormError((err as Error).message || 'Could not save post.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitPost(false);
  }

  function loadDraftIntoComposer(draft: Post) {
    const draftMedia = draft.media || [];
    const draftVideo = draftMedia.find((m) => m.mediaKind === 'video');
    setActivePostId(draft.id);
    setTitle(draft.title);
    setContent(draft.content);
    setContentJson(draft.contentJson ?? null);
    setInitialEditorJson(draft.contentJson ?? null);
    setInitialEditorLegacyText(draft.content);
    setEditorLoadKey(`draft:${draft.id}:${Date.now()}`);
    setCategoryId(draft.category.id);
    setTags(draft.tags);
    setImageUrl(draft.imageUrl || '');
    setLinkUrl(draft.linkUrl || '');
    setUploadedMedia(draftMedia);
    setVideoAttachment(
      draftVideo
        ? { id: draftVideo.id, name: draftVideo.fileName, url: draftVideo.url, isLocalOnly: false }
        : null
    );
    setInitialSnapshot(
      JSON.stringify({
        title: draft.title.trim(),
        content: draft.content.trim(),
        contentJson: normalizeRichDocBeforeSave(draft.contentJson ?? null),
        categoryId: draft.category.id,
        tags: draft.tags,
        imageUrl: (draft.imageUrl || '').trim(),
        linkUrl: (draft.linkUrl || '').trim(),
        mediaIds: draftMedia.map((m) => m.id),
      })
    );
    setDraftsOpen(false);
    setFormError('');
  }

  return (
    <>
      <div className="mx-auto max-w-[900px] px-1 sm:px-2 pb-16">
        {/* Understated Top Header */}
        <div className="flex items-center justify-between pb-6">
          <button
            type="button"
            onClick={() => attemptLeave(() => navigate('/'))}
            className="inline-flex items-center gap-2 text-sm text-[var(--th-text-secondary)] transition hover:text-[var(--th-text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to feed</span>
          </button>

          <motion.button
            type="button"
            onClick={() => {
              void loadDrafts();
              setDraftsOpen(true);
            }}
            {...tapProps}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface-hover)]"
          >
            <FileText className="h-3.5 w-3.5 text-[var(--th-text-secondary)]" />
            <span>Drafts</span>
            {drafts.length > 0 && (
              <span className="rounded-full bg-[var(--th-selected-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--th-selected-text)]">
                {drafts.length}
              </span>
            )}
          </motion.button>
        </div>

        {loadingPost ? (
          <div className="space-y-5">
            <div className="h-9 w-44 animate-pulse rounded-full bg-[var(--th-surface)]" />
            <div className="h-12 w-3/4 animate-pulse rounded-xl bg-[var(--th-surface)]" />
            <div className="h-28 animate-pulse rounded-2xl bg-[var(--th-surface)]" />
            <div className="h-56 animate-pulse rounded-2xl bg-[var(--th-surface)]" />
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="space-y-5" noValidate>
            {/* Compact Pill Category Selector */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative" ref={categoryMenuRef}>
                <button
                  type="button"
                  onClick={() => setCategoryMenuOpen((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={categoryMenuOpen}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                    selectedCategory
                      ? 'border-[var(--th-border)] bg-[var(--th-surface)] text-[var(--th-text-primary)] hover:border-[var(--th-border-strong)]'
                      : 'border-[var(--th-border-strong)] bg-[var(--th-surface-elevated)] text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]'
                  }`}
                >
                  <span>{selectedCategory ? selectedCategory.name : 'Choose a category'}</span>
                  <ChevronDown className="h-4 w-4 opacity-75" />
                </button>

                <AnimatePresence>
                  {categoryMenuOpen && (
                    <motion.div
                      role="listbox"
                      variants={dropdownVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="absolute left-0 mt-2 w-64 origin-top-left overflow-hidden rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-elevated)] py-1.5 shadow-lg z-30"
                    >
                      {categories.map((cat) => {
                        const active = cat.id === categoryId;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              setCategoryId(cat.id);
                              setCategoryMenuOpen(false);
                            }}
                            className={`flex w-full flex-col px-4 py-2 text-left transition ${
                              active
                                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                                : 'text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]'
                            }`}
                          >
                            <span className="text-sm font-medium">{cat.name}</span>
                            {cat.description && (
                              <span
                                className={`line-clamp-1 text-[11px] ${
                                  active ? 'text-[var(--th-selected-text)]/80' : 'text-[var(--th-text-secondary)]'
                                }`}
                              >
                                {cat.description}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {activePostId && (
                <span className="text-xs text-[var(--th-text-secondary)]">
                  Editing {isEditing ? 'post' : 'draft'}
                </span>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--th-danger-border)] bg-[var(--th-danger-bg)] px-4 py-2.5 text-sm font-medium text-[var(--th-text-primary)]"
              >
                {formError}
              </div>
            )}

            {/* Document-Style Title Input */}
            <div className="border-b border-[var(--th-border)] pb-3">
              <textarea
                ref={titleRef}
                rows={1}
                maxLength={MAX_TITLE}
                value={title}
                onFocus={() => setTitleFocused(true)}
                onBlur={() => setTitleFocused(false)}
                onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    editorFocusRef.current?.();
                  }
                }}
                placeholder="Title"
                aria-label="Post title"
                className="w-full resize-none overflow-hidden bg-transparent font-[var(--font-display)] text-2xl sm:text-[28px] font-semibold leading-tight text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:outline-none"
              />
              <div className="mt-1 flex justify-end h-4">
                {(titleFocused || title.length >= 140) && (
                  <span
                    className={`text-[11px] tabular-nums transition ${
                      title.length >= MAX_TITLE ? 'text-[var(--th-accent)] font-semibold' : 'text-[var(--th-text-secondary)]'
                    }`}
                  >
                    {title.length}/{MAX_TITLE}
                  </span>
                )}
              </div>
            </div>

            {/* Unobtrusive Tags Section */}
            <div className="flex flex-wrap items-center gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-2.5 py-1 text-xs text-[var(--th-text-primary)]"
                >
                  <span>#{tag}</span>
                  <button
                    type="button"
                    onClick={() => setTags(tags.filter((t) => t !== tag))}
                    className="rounded-full p-0.5 text-[var(--th-text-secondary)] hover:text-[var(--th-danger-btn)]"
                    aria-label={`Remove tag ${tag}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}

              {tagEditorOpen ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1">
                  <input
                    ref={tagInputRef}
                    type="text"
                    value={tagInput}
                    maxLength={24}
                    onChange={(e) => {
                      setTagInput(e.target.value);
                      setTagError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        handleAddTag();
                      } else if (e.key === 'Escape') {
                        setTagEditorOpen(false);
                        setTagError('');
                      }
                    }}
                    placeholder="Add tag..."
                    className="w-28 bg-transparent text-xs text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="text-xs font-semibold text-[var(--th-accent)] hover:text-[var(--th-accent-hover)]"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTagEditorOpen(false);
                      setTagError('');
                    }}
                    className="text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                    aria-label="Close tag input"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                tags.length < 5 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTagEditorOpen(true);
                      requestAnimationFrame(() => tagInputRef.current?.focus());
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface-soft)] px-3 py-1 text-xs font-medium text-[var(--th-text-secondary)] transition hover:border-[var(--th-accent)] hover:text-[var(--th-text-primary)]"
                  >
                    <Tag className="h-3 w-3" />
                    <span>Add tags</span>
                  </button>
                )
              )}

              {tagError && <span className="text-xs font-medium text-[var(--th-danger-btn)]">{tagError}</span>}
            </div>

            {/* Horizontal Media & Links Attachment Area */}
            <div className="rounded-2xl border border-dashed border-[var(--th-border-strong)]/60 bg-[var(--th-surface-soft)] p-4 sm:p-5 transition">
              {!imageUrl && !videoAttachment && !linkUrl && !linkEditorOpen ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-sm text-[var(--th-text-secondary)]">
                    Add media or links (optional · images ≤ 4 MB, videos ≤ 25 MB)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface-hover)]">
                      <ImagePlus className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                      <span>
                        {uploadingImage
                          ? `Uploading${uploadProgress !== null ? ` (${uploadProgress}%)` : '...'}`
                          : 'Add Images or Video'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,video/ogg"
                        onChange={handleMediaUpload}
                        className="hidden"
                        disabled={uploadingImage}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setLinkEditorOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface-hover)]"
                    >
                      <Link2 className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                      <span>Add Link</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Action pills remain accessible if user wants to add the other type */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--th-text-secondary)]">Attachments</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {(!imageUrl || !videoAttachment) && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1 text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]">
                          <Plus className="h-3 w-3" />
                          <span>
                            {uploadingImage
                              ? `Uploading${uploadProgress !== null ? ` (${uploadProgress}%)` : '...'}`
                              : !imageUrl && !videoAttachment
                                ? 'Add Images or Video'
                                : imageUrl
                                  ? 'Add Video'
                                  : 'Add Image'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,video/ogg"
                            onChange={handleMediaUpload}
                            className="hidden"
                            disabled={uploadingImage}
                          />
                        </label>
                      )}
                      {!linkUrl && !linkEditorOpen && (
                        <button
                          type="button"
                          onClick={() => setLinkEditorOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1 text-xs text-[var(--th-text-primary)] hover:bg-[var(--th-surface-hover)]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Add Link</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Link Input */}
                  {linkEditorOpen && (
                    <div className="space-y-1.5">
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="url"
                          value={linkInput}
                          onChange={(e) => {
                            setLinkInput(e.target.value);
                            setLinkError('');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveLink();
                            }
                          }}
                          placeholder="https://example.com/article"
                          className="h-9 flex-1 rounded-xl border border-[var(--th-border)] bg-[var(--th-input-bg)] px-3 text-sm text-[var(--th-text-primary)] placeholder:text-[var(--th-text-muted)] focus:border-[var(--th-accent)] focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={handleSaveLink}
                            className="h-9 rounded-full bg-[var(--th-btn-primary-bg)] px-4 text-xs font-semibold text-[var(--th-btn-primary-text)] hover:bg-[var(--th-btn-primary-hover)]"
                          >
                            Attach
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLinkEditorOpen(false);
                              setLinkError('');
                            }}
                            className="h-9 rounded-full border border-[var(--th-border)] px-3 text-xs text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                      {linkError && <p className="text-xs font-medium text-[var(--th-danger-btn)]">{linkError}</p>}
                    </div>
                  )}

                  {/* Image Preview */}
                  {imageUrl && (
                    <div className="relative overflow-hidden rounded-xl border border-[var(--th-border)] bg-[var(--th-bg)]">
                      <img
                        src={imageUrl}
                        alt="Attached preview"
                        className="max-h-80 w-full object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const removed = uploadedMedia.find((m) => m.mediaKind === 'image');
                          setImageUrl('');
                          setUploadedMedia((prev) => prev.filter((m) => m.mediaKind !== 'image'));
                          if (removed && !activePostId) {
                            void forumRepository.deleteMedia?.(removed.id).catch(() => undefined);
                          }
                        }}
                        className="absolute top-2.5 right-2.5 rounded-full bg-[var(--th-bg)]/85 p-1.5 text-[var(--th-text-primary)] hover:bg-[var(--th-bg)]"
                        aria-label="Remove image"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {/* Video Attachment Preview */}
                  {videoAttachment && (
                    <div className="relative overflow-hidden rounded-xl border border-[var(--th-border)] bg-[var(--th-bg)]">
                      <video
                        src={videoAttachment.url}
                        controls
                        preload="metadata"
                        className="max-h-80 w-full"
                      />
                      <div className="flex items-center justify-between border-t border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-2 text-xs text-[var(--th-text-secondary)]">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Film className="h-3.5 w-3.5 text-[var(--th-accent)]" />
                          {videoAttachment.name}
                          {videoAttachment.isLocalOnly ? ' · Local preview only' : ' · Stored in R/ornate Drive'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (videoAttachment.isLocalOnly) {
                              URL.revokeObjectURL(videoAttachment.url);
                            } else if (videoAttachment.id && !activePostId) {
                              void forumRepository.deleteMedia?.(videoAttachment.id).catch(() => undefined);
                            }
                            setVideoAttachment(null);
                            setUploadedMedia((prev) => prev.filter((m) => m.mediaKind !== 'video'));
                          }}
                          className="ml-2 shrink-0 text-[var(--th-text-secondary)] hover:text-[var(--th-danger-btn)]"
                          aria-label="Remove video"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Attached Link Preview */}
                  {linkUrl && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface)] px-3.5 py-2.5">
                      <a
                        href={linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 items-center gap-2.5 text-sm text-[var(--th-text-primary)] hover:text-[var(--th-accent)]"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0 text-[var(--th-accent)]" />
                        <span className="truncate">{linkUrl}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setLinkUrl('')}
                        className="shrink-0 rounded-full p-1 text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-hover)] hover:text-[var(--th-danger-btn)]"
                        aria-label="Remove link"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modern WYSIWYG Rich-Text Body Editor */}
            <div className="pt-1">
              <RichTextEditor
                loadKey={editorLoadKey}
                initialJson={initialEditorJson}
                initialLegacyText={initialEditorLegacyText}
                maxChars={MAX_CONTENT}
                focusFnRef={editorFocusRef}
                onChange={({ doc, plainText }) => {
                  setContentJson(doc);
                  setContent(plainText);
                }}
              />
            </div>

            {/* Bottom Right-Aligned Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4">
              <motion.button
                type="button"
                onClick={() => attemptLeave(() => navigate(-1))}
                disabled={submitting}
                {...getButtonTapProps(reducedMotion, submitting)}
                className="rounded-full px-4 py-2 text-sm font-medium text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface)]"
              >
                Cancel
              </motion.button>

              <motion.button
                type="button"
                onClick={() => void submitPost(true)}
                disabled={submitting || !categoryId || title.trim().length < 3}
                {...getButtonTapProps(reducedMotion, submitting || !categoryId || title.trim().length < 3)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-4 py-2 text-sm font-medium text-[var(--th-text-primary)] transition hover:bg-[var(--th-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Draft</span>
              </motion.button>

              <motion.button
                type="submit"
                disabled={!canPublish}
                {...getButtonTapProps(reducedMotion, !canPublish)}
                className="rounded-full bg-[var(--th-btn-primary-bg)] px-6 py-2 text-sm font-semibold text-[var(--th-btn-primary-text)] transition hover:bg-[var(--th-btn-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting ? 'Posting...' : isEditing ? 'Save Changes' : 'Post'}
              </motion.button>
            </div>
          </form>
        )}
      </div>

      <DraftsModal
        open={draftsOpen}
        drafts={drafts}
        loading={draftsLoading}
        onClose={() => setDraftsOpen(false)}
        onSelectDraft={loadDraftIntoComposer}
        onDraftPublished={(publishedId) => {
          setDrafts((prev) => prev.filter((d) => d.id !== publishedId));
          setDraftsOpen(false);
          void refreshMeta();
          navigate(`/post/${publishedId}`);
        }}
        onDraftDeleted={(deletedId) => {
          setDrafts((prev) => prev.filter((d) => d.id !== deletedId));
          if (activePostId === deletedId) {
            setActivePostId(undefined);
          }
        }}
      />

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Discard unsaved changes?"
        description="You have unsaved edits in your post. Leaving now will discard them unless you save a draft first."
        confirmLabel="Discard Changes"
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          pendingLeaveAction?.();
        }}
        onCancel={() => {
          setConfirmDiscardOpen(false);
          setPendingLeaveAction(null);
        }}
      />
    </>
  );
}
