import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import { compressChatImageFile } from '../../utils/chatUtils';
import { MAX_MULTI_IMAGES_PER_SEND } from '../../utils/chatActions';

export interface BroadcastImageItem {
  id: string;
  name: string;
  url: string;
}

export function BroadcastImagesPicker({
  images,
  onChange,
  onError,
  disabled = false,
}: {
  images: BroadcastImageItem[];
  onChange: React.Dispatch<React.SetStateAction<BroadcastImageItem[]>>;
  onError?: (msg: string) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [compressing, setCompressing] = useState(false);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const remainingSlots = MAX_MULTI_IMAGES_PER_SEND - images.length;
    if (remainingSlots <= 0) {
      onError?.(`You can attach up to ${MAX_MULTI_IMAGES_PER_SEND} images per broadcast.`);
      return;
    }

    const toProcess = fileList
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, remainingSlots);
    if (toProcess.length === 0) {
      onError?.('Please select valid image files (JPG, PNG, or WebP).');
      return;
    }
    if (fileList.length > remainingSlots) {
      onError?.(`Only the first ${remainingSlots} image${remainingSlots === 1 ? '' : 's'} could be added (max ${MAX_MULTI_IMAGES_PER_SEND}).`);
    }

    setCompressing(true);
    try {
      const added: BroadcastImageItem[] = [];
      for (const file of toProcess) {
        try {
          const url = await compressChatImageFile(file);
          added.push({
            id: `bimg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            url,
          });
        } catch {
          onError?.(`Could not compress "${file.name}". Try a smaller image.`);
        }
      }
      if (added.length > 0) {
        onChange((prev) => [...prev, ...added].slice(0, MAX_MULTI_IMAGES_PER_SEND));
      }
    } finally {
      setCompressing(false);
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleFilesSelected(e)}
        className="hidden"
      />

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#858B95]">
          Images ({images.length}/{MAX_MULTI_IMAGES_PER_SEND})
        </span>
        <div className="flex items-center gap-2">
          {images.length > 0 && (
            <button
              type="button"
              disabled={disabled || compressing}
              onClick={() => onChange([])}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#858B95] hover:text-red-500 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear all</span>
            </button>
          )}
          <button
            type="button"
            disabled={disabled || compressing || images.length >= MAX_MULTI_IMAGES_PER_SEND}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] text-xs font-medium text-[#17191C] dark:text-[#F5F6F8] hover:border-[var(--accent)] disabled:opacity-45 transition-colors"
          >
            {compressing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-[var(--accent)]" />
            )}
            <span>{compressing ? 'Optimizing...' : 'Add Images'}</span>
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {images.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1.5 pt-0.5 landscape-scroll-rail">
              {images.map((img, idx) => (
                <motion.div
                  key={img.id}
                  layout
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.75 }}
                  className="relative w-16 h-16 rounded-xl overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] shrink-0 group"
                >
                  <img
                    src={img.url}
                    alt={img.name}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/60 text-white text-[9px] font-mono-num">
                    {idx + 1}
                  </span>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange((prev) => prev.filter((item) => item.id !== img.id))}
                    aria-label={`Remove ${img.name}`}
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
