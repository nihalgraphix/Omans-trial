import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { HeroSlide, HeroSlideCtaAction } from '../../types';
import { createBlankHeroSlide, MAX_HERO_SLIDES, reorderHeroSlides } from '../../utils/heroSlides';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';

interface HeroSlideManagerProps {
  slides: HeroSlide[];
  autoplaySeconds: number;
  onChangeSlides: (slides: HeroSlide[]) => void;
  onChangeAutoplaySeconds: (seconds: number) => void;
}

function compressUploadedImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const maxWidth = 960;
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

export function HeroSlideManager({
  slides,
  autoplaySeconds,
  onChangeSlides,
  onChangeAutoplaySeconds,
}: HeroSlideManagerProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);

  const updateSlide = (index: number, patch: Partial<HeroSlide>) => {
    const next = slides.map((slide, idx) => (idx === index ? { ...slide, ...patch } : slide));
    onChangeSlides(next);
  };

  const handleAddSlide = () => {
    if (slides.length >= MAX_HERO_SLIDES) return;
    onChangeSlides([...slides, createBlankHeroSlide(slides.length)]);
  };

  const handleConfirmRemoveSlide = () => {
    if (deleteIndex === null) return;
    onChangeSlides(slides.filter((_, idx) => idx !== deleteIndex));
    setDeleteIndex(null);
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    onChangeSlides(reorderHeroSlides(slides, index, index + direction));
  };

  const handleImageUpload = async (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await compressUploadedImage(file);
      if (dataUrl.length > 88000) {
        setUploadError('Uploaded image is too large. Please choose a smaller photo or use an image URL.');
        return;
      }
      updateSlide(index, { imageUrl: dataUrl });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process uploaded image.');
    }
  };

  const slideToDelete = deleteIndex !== null ? slides[deleteIndex] : null;

  return (
    <div className="space-y-4 pt-5 border-t border-[#E9EBEF] dark:border-[#30333A]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[var(--accent)]" />
            <span>Custom Hero Banner Slides ({slides.length}/{MAX_HERO_SLIDES})</span>
          </h3>
          <p className="text-xs text-[#858B95] mt-0.5">
            Recommended banner resolution: <strong className="text-[#17191C] dark:text-[#F5F5F5]">1600 × 450 px</strong> (or 1920 × 540 px, ~16:5 wide landscape) via image URL, or <strong className="text-[#17191C] dark:text-[#F5F5F5]">960 × 300 px</strong> for direct file uploads (auto-resized to 960 px max width). Leave empty to open directly into the catalog.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {slides.length > 1 && (
            <label className="inline-flex items-center gap-2 text-xs text-[#858B95]">
              <span>Auto-slide</span>
              <select
                aria-label="Hero slider autoplay interval"
                value={autoplaySeconds}
                onChange={(e) => onChangeAutoplaySeconds(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#17191C] dark:text-[#F5F5F5]"
              >
                <option value={0}>Manual only</option>
                <option value={4}>Every 4s</option>
                <option value={6}>Every 6s</option>
                <option value={8}>Every 8s</option>
                <option value={12}>Every 12s</option>
              </select>
            </label>
          )}

          <button
            type="button"
            disabled={slides.length >= MAX_HERO_SLIDES}
            onClick={handleAddSlide}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Slide</span>
          </button>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300"
        >
          {uploadError}
        </div>
      )}

      {slides.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D6DAE2] dark:border-[#3A3E47] bg-[#F7F8FA]/50 dark:bg-[#101114]/40 p-6 text-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center mx-auto text-[#858B95]">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-semibold">No hero slides published</p>
            <p className="text-xs text-[#858B95]">
              Preset slides have been removed. Your storefront opens cleanly into products until you add your own custom banner slide.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddSlide}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Custom Slide</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {slides.map((slide, index) => (
            <div
              key={slide.id}
              className={`rounded-2xl border p-4 space-y-4 transition-colors ${
                slide.active
                  ? 'border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA]/60 dark:bg-[#101114]/60'
                  : 'border-dashed border-[#D6DAE2] dark:border-[#3A3E47] opacity-75'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <span className="font-mono-num text-[#858B95]">Slide {String(index + 1).padStart(2, '0')}</span>
                  <span aria-hidden="true" className="text-[#858B95]">·</span>
                  <span className={slide.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#858B95]'}>
                    {slide.active ? 'Visible on Storefront' : 'Hidden'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => handleMove(index, -1)}
                    aria-label={`Move slide ${index + 1} up`}
                    className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] disabled:opacity-35"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === slides.length - 1}
                    onClick={() => handleMove(index, 1)}
                    aria-label={`Move slide ${index + 1} down`}
                    className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] disabled:opacity-35"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSlide(index, { active: !slide.active })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                  >
                    {slide.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    <span>{slide.active ? 'Visible' : 'Hidden'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteIndex(index)}
                    aria-label={`Delete slide ${index + 1}`}
                    title="Delete slide"
                    className="p-1.5 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] text-[#858B95] hover:text-red-500 hover:border-red-300 dark:hover:border-red-500/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Live Mini Preview */}
                <div className="lg:col-span-5 space-y-2">
                  <div className="relative rounded-xl overflow-hidden aspect-[16/9] bg-[#14171D] border border-[#E9EBEF] dark:border-[#30333A]">
                    {slide.imageUrl ? (
                      <img
                        src={slide.imageUrl}
                        alt={slide.title || `Slide ${index + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#171B24] via-[#1E2433] to-[#0F1218] flex items-center justify-center text-white/40 text-xs">
                        No image selected (clean gradient backdrop)
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-tr from-[#101114]/90 via-[#101114]/50 to-transparent" />
                    <div className="absolute inset-x-3 bottom-3 text-white">
                      <div className="text-[10px] text-white/75 line-clamp-1">{slide.eyebrow || 'Eyebrow text'}</div>
                      <div className="text-xs font-semibold line-clamp-2 mt-0.5">{slide.title || 'Slide headline'}</div>
                    </div>
                  </div>
                  {slide.imageUrl && (
                    <button
                      type="button"
                      onClick={() => updateSlide(index, { imageUrl: '' })}
                      className="inline-flex items-center gap-1 text-[11px] text-[#858B95] hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                      <span>Remove slide image</span>
                    </button>
                  )}
                </div>

                {/* Slide Form Inputs */}
                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#858B95] mb-1">Eyebrow / Sub-label</label>
                    <input
                      value={slide.eyebrow}
                      onChange={(e) => updateSlide(index, { eyebrow: e.target.value })}
                      placeholder="e.g. Seasonal Arrivals · Direct Wholesale Dispatch"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#858B95] mb-1">Headline Title</label>
                    <input
                      value={slide.title}
                      onChange={(e) => updateSlide(index, { title: e.target.value })}
                      placeholder="Enter your custom banner headline..."
                      className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#858B95] mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={slide.description}
                      onChange={(e) => updateSlide(index, { description: e.target.value })}
                      placeholder="Short announcement or wholesale offer shown below the headline..."
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#858B95] mb-1">Button Label (Optional)</label>
                    <input
                      value={slide.ctaLabel || ''}
                      onChange={(e) => updateSlide(index, { ctaLabel: e.target.value })}
                      placeholder="Browse Catalog"
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#858B95] mb-1">Button Action</label>
                    <select
                      value={slide.ctaAction || 'catalog'}
                      onChange={(e) => updateSlide(index, { ctaAction: e.target.value as HeroSlideCtaAction })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                    >
                      <option value="catalog">Scroll to Products</option>
                      <option value="categories">Open Categories</option>
                      <option value="quick-order">Open Quick Order Pad</option>
                      <option value="cart">Open Shopping Cart</option>
                      <option value="sign-in">Open Sign In Portal</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#858B95] mb-1">Slide Image URL or Upload</label>
                    <div className="flex items-center gap-2">
                      <input
                        value={slide.imageUrl.startsWith('data:') ? '' : slide.imageUrl}
                        onChange={(e) => updateSlide(index, { imageUrl: e.target.value })}
                        placeholder={
                          slide.imageUrl.startsWith('data:')
                            ? 'Custom uploaded image saved (paste a URL to replace)'
                            : 'https://example.com/banner.jpg'
                        }
                        className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] cursor-pointer whitespace-nowrap hover:bg-[#F7F8FA] dark:hover:bg-[#22252B]">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleImageUpload(index, e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDeleteModal
        open={deleteIndex !== null}
        title="Delete Hero Slide"
        itemName={slideToDelete?.title || (deleteIndex !== null ? `Slide ${deleteIndex + 1}` : undefined)}
        description="This removes the hero banner slide from your customization draft. Click Save Customization to publish."
        confirmLabel="Delete Slide"
        onCancel={() => setDeleteIndex(null)}
        onConfirm={handleConfirmRemoveSlide}
      />
    </div>
  );
}
