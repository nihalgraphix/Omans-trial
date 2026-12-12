export const MAX_PRODUCT_IMAGE_LENGTH = 320_000; // ~240KB base64 safety cap for compact Firestore product docs
export const MAX_PRODUCT_IMAGE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB raw upload limit before client-side optimization

export interface ProductImageValidationResult {
  valid: boolean;
  normalized: string;
  sourceType: 'none' | 'url' | 'upload';
  error?: string;
}

/**
 * Validates that a product image value is empty, a safe http(s)/relative URL,
 * or a bounded base64 image data URL suitable for Firestore persistence.
 */
export function validateProductImageUrl(raw: string | undefined | null): ProductImageValidationResult {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: '', sourceType: 'none' };
  }

  if (trimmed.length > MAX_PRODUCT_IMAGE_LENGTH) {
    return {
      valid: false,
      normalized: '',
      sourceType: 'none',
      error: 'Product image is too large to save. Please upload a smaller image or paste an image URL.',
    };
  }

  const isHttp = /^https?:\/\/[^\s]+$/i.test(trimmed);
  const isRelativeAsset = /^\/(assets|images)\/[^\s]+$/i.test(trimmed);
  if (isHttp || isRelativeAsset) {
    return { valid: true, normalized: trimmed, sourceType: 'url' };
  }

  const isDataImage = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed);
  if (isDataImage) {
    return { valid: true, normalized: trimmed, sourceType: 'upload' };
  }

  return {
    valid: false,
    normalized: '',
    sourceType: 'none',
    error: 'Please upload a valid image file (JPG, PNG, WebP, GIF) or paste a valid https:// image URL.',
  };
}

/**
 * Computes scaled dimensions that fit inside maxDimension x maxDimension
 * while preserving the original product photo aspect ratio.
 */
export function computeFitDimensions(
  width: number,
  height: number,
  maxDimension = 800
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  const largest = Math.max(width, height);
  if (largest <= maxDimension) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDimension / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Formats a concise human-readable label for the current product image source.
 */
export function formatProductImageBadge(url: string | undefined | null): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return 'No image';
  if (/^data:image\//i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    const base64Len = commaIdx >= 0 ? trimmed.length - commaIdx - 1 : trimmed.length;
    const approxBytes = Math.round((base64Len * 3) / 4);
    const kb = Math.max(1, Math.round(approxBytes / 1024));
    return `Uploaded · ${kb} KB`;
  }
  return 'Image URL';
}

/**
 * Compresses a browser File image preserving aspect ratio so product photos look crisp
 * across catalog cards and modals while fitting cleanly inside Firestore documents.
 */
export function compressProductImageFile(
  file: File,
  maxDimension = 800,
  initialQuality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type || !file.type.startsWith('image/')) {
      reject(new Error('Please select a JPG, PNG, WebP, or GIF image file.'));
      return;
    }
    if (file.size > MAX_PRODUCT_IMAGE_FILE_BYTES) {
      reject(new Error('Image file must be under 15 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode this image. Please try another file.'));
      img.onload = () => {
        const attempts: Array<{ maxDim: number; quality: number }> = [
          { maxDim: maxDimension, quality: initialQuality },
          { maxDim: maxDimension, quality: 0.72 },
          { maxDim: 640, quality: 0.65 },
          { maxDim: 480, quality: 0.55 },
        ];

        for (const attempt of attempts) {
          const { width, height } = computeFitDimensions(img.width, img.height, attempt.maxDim);
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Browser image processor is unavailable.'));
            return;
          }
          // Fill white background so transparent PNG product cutouts stay clean in JPEG
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
          if (dataUrl.length <= MAX_PRODUCT_IMAGE_LENGTH) {
            resolve(dataUrl);
            return;
          }
        }

        reject(
          new Error(
            'Image is still too complex after optimization. Please choose a smaller image or paste an image URL.'
          )
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
