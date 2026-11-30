import { useEffect, useState } from 'react';

export const DEFAULT_PRODUCT_IMAGE = '/default-product.svg';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export function resolveProductImageUrl(imageUrl?: string | null): string {
  const trimmed = (imageUrl ?? '').trim();
  if (!trimmed) return DEFAULT_PRODUCT_IMAGE;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (trimmed.startsWith('/uploads/') && API_BASE) {
    return `${API_BASE}${trimmed}`;
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

interface ProductImageProps {
  src?: string | null;
  alt: string;
  className?: string;
}

export function ProductImage({ src, alt, className = 'w-12 h-12 rounded-lg object-cover' }: ProductImageProps) {
  const [resolved, setResolved] = useState(() => resolveProductImageUrl(src));

  useEffect(() => {
    setResolved(resolveProductImageUrl(src));
  }, [src]);

  return (
    <img
      src={resolved}
      alt={alt}
      loading="lazy"
      onError={() => {
        if (resolved !== DEFAULT_PRODUCT_IMAGE) {
          setResolved(DEFAULT_PRODUCT_IMAGE);
        }
      }}
      className={`bg-slate-100 dark:bg-slate-800 ${className}`}
    />
  );
}
