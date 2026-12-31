import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { handleLandscapeRailWheel } from '../../utils/scrollRail';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Megaphone,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { HeroSlide, HeroSlideCtaAction } from '../../types';
import {
  analyzeBannerImageDimensions,
  BANNER_SPEC,
  createBlankHeroSlide,
  filterCustomHeroSlides,
  MAX_HERO_SLIDES,
  reorderHeroSlides,
  sanitizeHeroSlides,
  type BannerDimensionAnalysis,
} from '../../utils/heroSlides';
import { LIQUID_EASE, LIQUID_GLASS_SPRING, LIQUID_THUMB_SPRING } from '../../utils/liquidMotion';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { AnimatedSelect } from '../ui/AnimatedSelect';

const ANNOUNCEMENT_PRESETS = [
  'Same-day dispatch on orders confirmed before 2 PM.',
  'Fresh wholesale stock available — place bulk orders now.',
  'Holiday hours: Dispatch resumes next working day at 9 AM.',
];

const AUTOPLAY_OPTIONS = [
  { value: 0, label: 'Manual' },
  { value: 4, label: '4s' },
  { value: 6, label: '6s' },
  { value: 8, label: '8s' },
  { value: 12, label: '12s' },
];

function compressBannerImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const maxWidth = BANNER_SPEC.uploadMaxWidth;
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function AccentSwitch({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 ${
        checked ? 'bg-[var(--accent)]' : 'bg-[#E2E5EB] dark:bg-[#353944]'
      }`}
    >
      <span
        className={`inline-block h-[20px] w-[20px] transform rounded-full bg-white shadow-[0_2px_6px_rgba(15,23,42,0.18)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          checked ? 'translate-x-[23px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

export function BannerAndSlidesSettingsPanel({
  onOpenFullCustomization,
}: {
  onOpenFullCustomization?: () => void;
}) {
  const { settings, updateSiteSettings, notifyToast } = useApp();
  const savedSlides = filterCustomHeroSlides(settings.heroSlides);

  const [subTab, setSubTab] = useState<'slides' | 'banner'>('slides');

  // Announcement bar state
  const [bannerEnabled, setBannerEnabled] = useState(Boolean(settings.announcement?.trim()));
  const [bannerDraft, setBannerDraft] = useState(settings.announcement || '');
  const [savingBanner, setSavingBanner] = useState(false);

  // Hero slides state
  const [slidesDraft, setSlidesDraft] = useState<HeroSlide[]>(savedSlides);
  const [autoplayDraft, setAutoplayDraft] = useState<number>(settings.heroAutoplaySeconds ?? 6);
  const [expandedId, setExpandedId] = useState<string | null>(savedSlides[0]?.id ?? null);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);
  const [savingSlides, setSavingSlides] = useState(false);
  const [slideDims, setSlideDims] = useState<Record<string, BannerDimensionAnalysis | null>>({});

  useEffect(() => {
    const incoming = settings.announcement || '';
    setBannerDraft(incoming);
    setBannerEnabled(Boolean(incoming.trim()));
  }, [settings.announcement]);

  useEffect(() => {
    const incoming = filterCustomHeroSlides(settings.heroSlides);
    setSlidesDraft(incoming);
    setAutoplayDraft(settings.heroAutoplaySeconds ?? 6);
    setPreviewIdx((prev) => (prev >= incoming.length ? 0 : prev));
  }, [settings.heroSlides, settings.heroAutoplaySeconds]);

  const slidesDirty =
    JSON.stringify(sanitizeHeroSlides(slidesDraft)) !== JSON.stringify(sanitizeHeroSlides(savedSlides)) ||
    autoplayDraft !== (settings.heroAutoplaySeconds ?? 6);

  const activeSlides = slidesDraft.filter((s) => s.active !== false);
  const previewPool = activeSlides.length > 0 ? activeSlides : slidesDraft;
  const safePreviewIdx = previewPool.length > 0 ? previewIdx % previewPool.length : 0;
  const currentPreview = previewPool[safePreviewIdx] || null;

  const updateSlide = (index: number, patch: Partial<HeroSlide>) => {
    setSlidesDraft((prev) => prev.map((slide, idx) => (idx === index ? { ...slide, ...patch } : slide)));
  };

  const handleAddSlide = () => {
    if (slidesDraft.length >= MAX_HERO_SLIDES) return;
    const nextSlide = createBlankHeroSlide(slidesDraft.length);
    setSlidesDraft((prev) => [...prev, nextSlide]);
    setExpandedId(nextSlide.id);
    setPreviewIdx(slidesDraft.length);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    setSlidesDraft((prev) => reorderHeroSlides(prev, index, index + direction));
  };

  const handleConfirmDelete = () => {
    if (deleteIndex === null) return;
    const removed = slidesDraft[deleteIndex];
    const next = slidesDraft.filter((_, idx) => idx !== deleteIndex);
    setSlidesDraft(next);
    if (removed && expandedId === removed.id) {
      setExpandedId(next[0]?.id ?? null);
    }
    setPreviewIdx(0);
    setDeleteIndex(null);
  };

  const handleImageUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressBannerImage(file);
      if (dataUrl.length > BANNER_SPEC.maxUploadDataUrlLength) {
        setUploadError('Uploaded image is too large. Choose a smaller photo or paste an image URL.');
        return;
      }
      updateSlide(index, { imageUrl: dataUrl });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process uploaded image.');
    }
  };

  const handleSaveSlides = async () => {
    setSavingSlides(true);
    try {
      const cleaned = sanitizeHeroSlides(slidesDraft);
      await updateSiteSettings({
        heroSlides: cleaned,
        heroAutoplaySeconds: autoplayDraft,
      });
      notifyToast('success', 'Banner slides saved.');
    } finally {
      setSavingSlides(false);
    }
  };

  const handleSaveBanner = async () => {
    setSavingBanner(true);
    try {
      const nextValue = bannerEnabled ? bannerDraft.trim() : '';
      await updateSiteSettings({ announcement: nextValue });
      notifyToast('success', nextValue ? 'Announcement bar updated.' : 'Announcement bar hidden.');
    } finally {
      setSavingBanner(false);
    }
  };

  const slideToDelete = deleteIndex !== null ? slidesDraft[deleteIndex] : null;

  return (
    <div className="space-y-5">
      {/* Liquid Segmented Sub-Tab Switcher */}
      <div
        role="tablist"
        aria-label="Banner and slide sections"
        className="flex p-1 rounded-full bg-[#ECEEF2] dark:bg-[#232730]"
      >
        {(
          [
            { id: 'slides', label: 'Hero Slides', count: `${activeSlides.length}/${slidesDraft.length}` },
            { id: 'banner', label: 'Announcement Bar', count: bannerEnabled && bannerDraft.trim() ? 'On' : 'Off' },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`relative flex-1 h-9 rounded-full text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap px-3 ${
                active
                  ? 'text-[var(--accent-foreground)]'
                  : 'text-[#525866] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="banner-slides-subtab-thumb"
                  transition={LIQUID_THUMB_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[var(--accent)] shadow-[0_4px_12px_-3px_var(--accent-ring,rgba(37,99,235,0.4))]"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
              <span
                className={`relative z-10 text-[10.5px] font-mono-num ${
                  active ? 'opacity-85' : 'text-[#8E96A4] dark:text-[#6B7280]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {subTab === 'banner' ? (
          <motion.div
            key="banner-pane"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ ...LIQUID_GLASS_SPRING, opacity: { duration: 0.16, ease: LIQUID_EASE } }}
            className="space-y-4"
          >
            {/* Live Top Bar Preview */}
            <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] overflow-hidden">
              <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-[#F0F1F4] dark:border-white/[0.06]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Megaphone className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#0B0B0D] dark:text-white truncate">
                      Show Announcement Bar
                    </div>
                    <div className="text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                      Displayed across the top of the storefront
                    </div>
                  </div>
                </div>
                <AccentSwitch
                  checked={bannerEnabled}
                  label="Show announcement bar"
                  onClick={() => setBannerEnabled((prev) => !prev)}
                />
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                {/* Simulated storefront bar */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#7A818D] dark:text-[#9CA3AF]">
                    Live preview
                  </div>
                  {bannerEnabled && bannerDraft.trim() ? (
                    <div className="w-full rounded-2xl bg-[var(--accent)] text-[var(--accent-foreground)] px-4 py-2.5 text-[12px] font-medium text-center leading-snug">
                      {bannerDraft.trim()}
                    </div>
                  ) : (
                    <div className="w-full rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] px-4 py-2.5 text-[12px] text-[#8E96A4] text-center">
                      Announcement bar is hidden
                    </div>
                  )}
                </div>

                {/* Editor */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor="settings-announcement-input"
                      className="font-semibold text-[#525866] dark:text-[#9CA3AF]"
                    >
                      Banner message
                    </label>
                    <span className="font-mono-num text-[11px] text-[#8E96A4]">
                      {bannerDraft.length}/160
                    </span>
                  </div>
                  <textarea
                    id="settings-announcement-input"
                    rows={3}
                    maxLength={160}
                    value={bannerDraft}
                    onChange={(e) => {
                      setBannerDraft(e.target.value);
                      if (!bannerEnabled && e.target.value.trim()) {
                        setBannerEnabled(true);
                      }
                    }}
                    placeholder="e.g. Same-day dispatch on orders confirmed before 2 PM."
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F6F8] dark:bg-[#232730] text-[13.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 resize-y"
                  />
                </div>

                {/* Quick Starter Templates */}
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-[#7A818D] dark:text-[#9CA3AF]">
                    Quick fill
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ANNOUNCEMENT_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setBannerDraft(preset);
                          setBannerEnabled(true);
                        }}
                        className="px-3 py-1.5 rounded-full bg-[#F5F6F8] dark:bg-[#232730] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[11.5px] font-medium text-[#374151] dark:text-[#D1D5DB] transition-colors text-left"
                      >
                        {preset.length > 38 ? `${preset.slice(0, 38)}...` : preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {bannerDraft.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setBannerDraft('');
                        setBannerEnabled(false);
                      }}
                      className="text-xs font-semibold text-[#7A818D] hover:text-[#0B0B0D] dark:hover:text-white"
                    >
                      Clear message
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    disabled={savingBanner}
                    onClick={() => void handleSaveBanner()}
                    className="h-10 px-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    {savingBanner ? 'Saving...' : 'Save Banner'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="slides-pane"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ ...LIQUID_GLASS_SPRING, opacity: { duration: 0.16, ease: LIQUID_EASE } }}
            className="space-y-4"
          >
            {/* Storefront Live Carousel Preview Card */}
            <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] overflow-hidden p-3.5 sm:p-4 space-y-3.5">
              <div className="relative w-full rounded-[18px] overflow-hidden aspect-[8/3] bg-[#14171D]">
                {currentPreview?.imageUrl ? (
                  <img
                    src={currentPreview.imageUrl}
                    alt={currentPreview.title || 'Hero slide preview'}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[#161922] via-[#1F2533] to-[#0E1117] flex flex-col items-center justify-center text-white/70 px-4 text-center">
                    <ImageIcon className="w-6 h-6 mb-1.5 opacity-60" />
                    <span className="text-[12px] font-semibold">
                      {slidesDraft.length === 0
                        ? 'No hero slides published'
                        : 'Add an image URL or upload a photo'}
                    </span>
                    <span className="text-[10.5px] font-mono-num text-white/50 mt-0.5">
                      {BANNER_SPEC.aspectRatioLabel} frame · {BANNER_SPEC.recommendedUrlWidth} × {BANNER_SPEC.recommendedUrlHeight} px
                    </span>
                  </div>
                )}

                {currentPreview && (
                  <>
                    <div className="absolute inset-0 bg-gradient-to-tr from-black/85 via-black/40 to-transparent" />
                    <div className="absolute inset-x-4 bottom-3 text-white pr-12">
                      {currentPreview.eyebrow && (
                        <div className="text-[10px] sm:text-[11px] font-medium text-white/80 line-clamp-1">
                          {currentPreview.eyebrow}
                        </div>
                      )}
                      <div className="text-[13px] sm:text-[16px] font-bold leading-tight line-clamp-1 mt-0.5">
                        {currentPreview.title || 'Untitled slide'}
                      </div>
                    </div>
                  </>
                )}

                {previewPool.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous slide preview"
                      onClick={() =>
                        setPreviewIdx((prev) => (prev - 1 + previewPool.length) % previewPool.length)
                      }
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/45 text-white backdrop-blur-sm flex items-center justify-center hover:bg-black/65"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next slide preview"
                      onClick={() => setPreviewIdx((prev) => (prev + 1) % previewPool.length)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/45 text-white backdrop-blur-sm flex items-center justify-center hover:bg-black/65"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <div className="absolute bottom-3 right-3 flex items-center gap-1">
                      {previewPool.map((slide, idx) => (
                        <button
                          key={slide.id}
                          type="button"
                          aria-label={`Preview slide ${idx + 1}`}
                          onClick={() => setPreviewIdx(idx)}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === safePreviewIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Compact Autoplay & Spec Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div
                  data-lenis-prevent
                  onWheel={handleLandscapeRailWheel}
                  className="landscape-scroll-rail flex items-center flex-nowrap max-w-full min-w-0 gap-1 p-1 rounded-full bg-[#F5F6F8] dark:bg-[#232730] overflow-x-auto"
                >
                  {AUTOPLAY_OPTIONS.map((opt) => {
                    const active = autoplayDraft === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAutoplayDraft(opt.value)}
                        className={`snap-start shrink-0 px-3 py-1 rounded-full text-[11.5px] font-semibold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#0B0B0D] dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] font-mono-num text-[#7A818D] dark:text-[#9CA3AF] px-1">
                  {BANNER_SPEC.aspectRatioLabel} · Upload ≤ {BANNER_SPEC.uploadMaxWidth}×{BANNER_SPEC.uploadMaxHeight}px
                </span>
              </div>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="px-4 py-2.5 rounded-2xl bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300"
              >
                {uploadError}
              </div>
            )}

            {/* Collapsible Slide Deck */}
            {slidesDraft.length === 0 ? (
              <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] p-7 text-center space-y-3">
                <span className="w-11 h-11 rounded-[14px] bg-[var(--accent-soft)] text-[var(--accent)] inline-flex items-center justify-center mx-auto">
                  <ImageIcon className="w-5 h-5" />
                </span>
                <div className="space-y-1 max-w-sm mx-auto">
                  <h3 className="text-[15px] font-bold text-[#0B0B0D] dark:text-white">
                    No slides yet
                  </h3>
                  <p className="text-xs text-[#7A818D] dark:text-[#9CA3AF]">
                    Add a custom banner slide to highlight promotions, seasonal products, or dispatch updates.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddSlide}
                  className="h-10 px-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add First Slide</span>
                </button>
              </div>
            ) : (
              <div className="rounded-[24px] bg-white dark:bg-[#191B20] shadow-[0_2px_14px_rgba(15,23,42,0.04)] border border-[#EFF0F3] dark:border-white/[0.06] overflow-hidden divide-y divide-[#F0F1F4] dark:divide-white/[0.06]">
                {slidesDraft.map((slide, index) => {
                  const isOpen = expandedId === slide.id;
                  const dims = slideDims[slide.id];
                  return (
                    <div key={slide.id} className="transition-colors">
                      {/* Summary Header Row */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isOpen}
                        onClick={() => {
                          setExpandedId(isOpen ? null : slide.id);
                          const pIdx = previewPool.findIndex((s) => s.id === slide.id);
                          if (pIdx >= 0) setPreviewIdx(pIdx);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedId(isOpen ? null : slide.id);
                          }
                        }}
                        className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-[#F9FAFB] dark:hover:bg-[#21242B] transition-colors"
                      >
                        <div className="relative w-16 sm:w-20 aspect-[8/3] rounded-[10px] overflow-hidden bg-[#14171D] shrink-0">
                          {slide.imageUrl ? (
                            <img
                              src={slide.imageUrl}
                              alt={slide.title || `Slide ${index + 1}`}
                              referrerPolicy="no-referrer"
                              onLoad={(e) => {
                                const analysis = analyzeBannerImageDimensions(
                                  e.currentTarget.naturalWidth,
                                  e.currentTarget.naturalHeight
                                );
                                setSlideDims((prev) => ({ ...prev, [slide.id]: analysis }));
                              }}
                              onError={() => {
                                setSlideDims((prev) => ({ ...prev, [slide.id]: null }));
                              }}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-white/50">
                              <ImageIcon className="w-4 h-4" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-semibold text-[#0B0B0D] dark:text-white truncate">
                            {slide.title?.trim() || `Slide ${String(index + 1).padStart(2, '0')}`}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-[#7A818D] dark:text-[#9CA3AF]">
                            <span className="font-mono-num">#{index + 1}</span>
                            <span aria-hidden="true">·</span>
                            <span>{slide.active ? 'Visible' : 'Hidden'}</span>
                            {dims && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-num">{dims.ratioLabel}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <AccentSwitch
                            checked={slide.active !== false}
                            label={`Toggle slide ${index + 1} visibility`}
                            onClick={() => updateSlide(index, { active: !slide.active })}
                          />
                          <ChevronDown
                            className={`w-4 h-4 text-[#8E96A4] transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[var(--accent)]' : ''
                            }`}
                          />
                        </div>
                      </div>

                      {/* Collapsible Slide Editor */}
                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.18, ease: LIQUID_EASE }}
                            className="px-4 pb-4 pt-2 bg-[#FAFBFD] dark:bg-[#14161B] space-y-3"
                          >
                            {slide.imageUrl && dims && (
                              <div
                                className={`rounded-2xl px-3 py-2 text-[11px] flex items-start gap-2 ${
                                  dims.status === 'exact' && !dims.isLowRes
                                    ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {dims.status === 'exact' && !dims.isLowRes ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                )}
                                <span className="leading-snug">
                                  <strong className="font-mono-num">
                                    {dims.width} × {dims.height} px
                                  </strong>{' '}
                                  — {dims.message}
                                </span>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div className="sm:col-span-2 space-y-1">
                                <label className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                                  Headline Title
                                </label>
                                <input
                                  value={slide.title}
                                  onChange={(e) => updateSlide(index, { title: e.target.value })}
                                  placeholder="e.g. Summer Beverage Deals"
                                  className="w-full h-10 px-3.5 rounded-2xl bg-white dark:bg-[#1E2128] text-[13px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                                />
                              </div>

                              <div className="sm:col-span-2 space-y-1">
                                <label className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                                  Eyebrow Label
                                </label>
                                <input
                                  value={slide.eyebrow}
                                  onChange={(e) => updateSlide(index, { eyebrow: e.target.value })}
                                  placeholder="e.g. Direct Wholesale Dispatch"
                                  className="w-full h-10 px-3.5 rounded-2xl bg-white dark:bg-[#1E2128] text-[13px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                                />
                              </div>

                              <div className="sm:col-span-2 space-y-1">
                                <label className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                                  Description
                                </label>
                                <textarea
                                  rows={2}
                                  value={slide.description}
                                  onChange={(e) => updateSlide(index, { description: e.target.value })}
                                  placeholder="Short offer or dispatch detail..."
                                  className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1E2128] text-[13px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25 resize-y"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                                  Button Label
                                </label>
                                <input
                                  value={slide.ctaLabel || ''}
                                  onChange={(e) => updateSlide(index, { ctaLabel: e.target.value })}
                                  placeholder="Browse Catalog"
                                  className="w-full h-10 px-3.5 rounded-2xl bg-white dark:bg-[#1E2128] text-[13px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                                  Button Action
                                </label>
                                <AnimatedSelect
                                  value={slide.ctaAction || 'catalog'}
                                  onChange={(e) =>
                                    updateSlide(index, { ctaAction: e.target.value as HeroSlideCtaAction })
                                  }
                                  className="w-full h-10 px-3.5 rounded-2xl bg-white dark:bg-[#1E2128] text-[13px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                                >
                                  <option value="catalog">Scroll to Products</option>
                                  <option value="categories">Open Categories</option>
                                  <option value="cart">Open Shopping Cart</option>
                                  <option value="sign-in">Open Sign In Portal</option>
                                </AnimatedSelect>
                              </div>

                              <div className="sm:col-span-2 space-y-1">
                                <label className="text-[11px] font-semibold text-[#525866] dark:text-[#9CA3AF]">
                                  Slide Image
                                </label>
                                <div className="flex items-center gap-2">
                                  <input
                                    value={slide.imageUrl.startsWith('data:') ? '' : slide.imageUrl}
                                    onChange={(e) => updateSlide(index, { imageUrl: e.target.value })}
                                    placeholder={
                                      slide.imageUrl.startsWith('data:')
                                        ? 'Uploaded image saved — paste URL to replace'
                                        : `https://example.com/banner-${BANNER_SPEC.recommendedUrlWidth}x${BANNER_SPEC.recommendedUrlHeight}.jpg`
                                    }
                                    className="flex-1 h-10 px-3.5 rounded-2xl bg-white dark:bg-[#1E2128] text-[12.5px] text-[#0B0B0D] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/25"
                                  />
                                  <label className="h-10 px-3.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 whitespace-nowrap">
                                    <Upload className="w-3.5 h-3.5" />
                                    <span>Upload</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={(e) => void handleImageUpload(index, e)}
                                      className="hidden"
                                    />
                                  </label>
                                  {slide.imageUrl && (
                                    <button
                                      type="button"
                                      aria-label="Remove slide image"
                                      onClick={() => {
                                        setSlideDims((prev) => ({ ...prev, [slide.id]: null }));
                                        updateSlide(index, { imageUrl: '' });
                                      }}
                                      className="w-10 h-10 rounded-full bg-white dark:bg-[#1E2128] text-[#7A818D] hover:text-red-500 flex items-center justify-center shrink-0"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Slide Actions Row */}
                            <div className="flex items-center justify-between pt-1">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  aria-label={`Move slide ${index + 1} up`}
                                  onClick={() => handleMove(index, -1)}
                                  className="h-8 px-2.5 rounded-full bg-white dark:bg-[#1E2128] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] inline-flex items-center gap-1 disabled:opacity-35"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                  <span>Up</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={index === slidesDraft.length - 1}
                                  aria-label={`Move slide ${index + 1} down`}
                                  onClick={() => handleMove(index, 1)}
                                  className="h-8 px-2.5 rounded-full bg-white dark:bg-[#1E2128] text-xs font-medium text-[#374151] dark:text-[#D1D5DB] inline-flex items-center gap-1 disabled:opacity-35"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                  <span>Down</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => setDeleteIndex(index)}
                                className="h-8 px-3 rounded-full bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-100 dark:hover:bg-red-500/25"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
              <button
                type="button"
                disabled={slidesDraft.length >= MAX_HERO_SLIDES}
                onClick={handleAddSlide}
                className="h-10 px-4 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40"
              >
                <Plus className="w-4 h-4" />
                <span>Add Slide ({slidesDraft.length}/{MAX_HERO_SLIDES})</span>
              </button>

              <button
                type="button"
                disabled={savingSlides || !slidesDirty}
                onClick={() => void handleSaveSlides()}
                className="h-10 px-5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-90 disabled:opacity-45"
              >
                {savingSlides ? 'Saving...' : slidesDirty ? 'Save Slides' : 'Saved'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {onOpenFullCustomization && (
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={onOpenFullCustomization}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7A818D] dark:text-[#9CA3AF] hover:text-[var(--accent)] transition-colors"
          >
            <span>Logo, homepage text & depot address in Customization</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <ConfirmDeleteModal
        open={deleteIndex !== null}
        title="Delete Hero Slide"
        itemName={
          slideToDelete?.title || (deleteIndex !== null ? `Slide ${deleteIndex + 1}` : undefined)
        }
        description="This removes the slide from your draft. Save Slides to apply changes."
        confirmLabel="Delete Slide"
        onCancel={() => setDeleteIndex(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
