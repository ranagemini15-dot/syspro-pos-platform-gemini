import { useEffect, useState } from 'react';
import { useBrandingStore } from '../../store/brandingStore';

interface TenantBrandLogoProps {
  src?: string;
  alt?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<TenantBrandLogoProps['size']>, string> = {
  sm: 'h-8 w-8 rounded-xl',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-11 w-11 rounded-2xl',
  xl: 'h-16 w-16 rounded-2xl',
};

export function TenantBrandLogo({ src, alt, size = 'sm', className = '' }: TenantBrandLogoProps) {
  const { branding } = useBrandingStore();
  const targetSrc = (src ?? branding.logo_url)?.trim() || '/syaamil-group-logo.svg';
  const [imgSrc, setImgSrc] = useState(targetSrc);

  useEffect(() => {
    setImgSrc(targetSrc);
  }, [targetSrc]);

  return (
    <div
      className={`${SIZE_MAP[size]} overflow-hidden bg-white/10 ring-1 ring-white/15 flex items-center justify-center shrink-0 shadow-sm ${className}`}
    >
      <img
        src={imgSrc}
        alt={alt || branding.app_title || 'Logo Tenant'}
        onError={() => {
          if (imgSrc !== '/syaamil-group-logo.svg') {
            setImgSrc('/syaamil-group-logo.svg');
          }
        }}
        className="h-full w-full object-contain"
      />
    </div>
  );
}
