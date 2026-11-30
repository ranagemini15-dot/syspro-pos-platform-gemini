import type { CFDOrnamentType } from '../../lib/backofficeApi';

interface Props {
  ornament?: CFDOrnamentType | string;
  accentColor?: string;
}

/**
 * Lightweight ambient seasonal SVG ornaments layered behind Customer Display content.
 * Keeps pointer-events disabled and contrast clean for retail signage readability.
 */
export function CFDTemplateOrnaments({ ornament = 'none', accentColor = '#6366f1' }: Props) {
  if (!ornament || ornament === 'none') return null;

  if (ornament === 'crescent') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-25">
        <svg viewBox="0 0 320 320" className="absolute -top-8 right-10 w-64 h-64" fill="none">
          <path
            d="M196 44C144 52 104 97 104 152C104 212 153 261 213 261C234 261 254 255 270 244C249 267 219 282 185 282C120 282 68 230 68 165C68 106 112 57 169 47C178 45 187 44 196 44Z"
            fill={accentColor}
          />
          <circle cx="242" cy="96" r="6" fill={accentColor} />
          <circle cx="272" cy="138" r="4" fill={accentColor} />
          <circle cx="215" cy="130" r="3" fill={accentColor} />
        </svg>
        <svg viewBox="0 0 240 240" className="absolute bottom-12 left-8 w-44 h-44 opacity-60" fill="none">
          <polygon
            points="120,20 144,90 218,90 158,134 180,206 120,162 60,206 82,134 22,90 96,90"
            stroke={accentColor}
            strokeWidth="3"
          />
        </svg>
      </div>
    );
  }

  if (ornament === 'ketupat') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-25">
        <svg viewBox="0 0 260 260" className="absolute top-6 right-8 w-56 h-56" fill="none">
          <rect
            x="130"
            y="24"
            width="135"
            height="135"
            rx="14"
            transform="rotate(45 130 24)"
            stroke={accentColor}
            strokeWidth="5"
          />
          <line x1="76" y1="88" x2="184" y2="196" stroke={accentColor} strokeWidth="2.5" />
          <line x1="103" y1="61" x2="211" y2="169" stroke={accentColor} strokeWidth="2.5" />
          <line x1="184" y1="88" x2="76" y2="196" stroke={accentColor} strokeWidth="2.5" />
          <line x1="157" y1="61" x2="49" y2="169" stroke={accentColor} strokeWidth="2.5" />
        </svg>
        <svg viewBox="0 0 200 200" className="absolute bottom-16 left-6 w-40 h-40 opacity-60" fill="none">
          <rect
            x="100"
            y="20"
            width="105"
            height="105"
            rx="10"
            transform="rotate(45 100 20)"
            stroke={accentColor}
            strokeWidth="4"
          />
        </svg>
      </div>
    );
  }

  if (ornament === 'flag') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Patriotic Red-White diagonal top-right ribbon */}
        <div className="absolute -top-12 -right-20 w-96 h-12 rotate-[28deg] bg-red-600/45 blur-[1px]" />
        <div className="absolute -top-2 -right-24 w-96 h-10 rotate-[28deg] bg-white/30 blur-[1px]" />
        <div className="absolute bottom-16 -left-24 w-80 h-8 -rotate-[20deg] bg-red-600/35" />
        <div className="absolute bottom-9 -left-24 w-80 h-6 -rotate-[20deg] bg-white/25" />
      </div>
    );
  }

  if (ornament === 'stars') {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-30">
        {[
          { top: '12%', left: '8%', size: 20 },
          { top: '20%', right: '14%', size: 28 },
          { bottom: '22%', left: '18%', size: 16 },
          { bottom: '18%', right: '10%', size: 24 },
          { top: '42%', right: '32%', size: 14 },
        ].map((st, idx) => (
          <svg
            key={idx}
            viewBox="0 0 24 24"
            width={st.size}
            height={st.size}
            style={{ position: 'absolute', top: st.top, left: st.left, right: st.right, bottom: st.bottom }}
            fill={accentColor}
          >
            <path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" />
          </svg>
        ))}
      </div>
    );
  }

  return null;
}
