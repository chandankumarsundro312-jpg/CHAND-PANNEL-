import { useState } from 'react';
import { resolveApiUrl } from '../lib/api.ts';

interface AppLogoProps {
  name: string;
  logoUrl: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: 'w-11 h-11 rounded-xl',
  md: 'w-14 h-14 rounded-2xl',
  lg: 'w-20 h-20 rounded-2xl',
};

export function AppLogo({ name, logoUrl, size = 'md' }: AppLogoProps) {
  const [failed, setFailed] = useState(false);

  if (logoUrl && !failed) {
    const resolvedSrc = logoUrl.startsWith('/api/') ? resolveApiUrl(logoUrl) : logoUrl;
    return (
      <div
        className={`${SIZE_MAP[size]} relative overflow-hidden shrink-0 bg-white/80 border border-slate-200/80 shadow-xs`}
      >
        <img
          src={resolvedSrc}
          alt={`${name} panel icon`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover scale-[1.07]"
        />
      </div>
    );
  }

  // Crisp bespoke geometric emblem fallback for slots without an uploaded logo
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      className={`${SIZE_MAP[size]} relative overflow-hidden shrink-0 flex items-center justify-center bg-gradient-to-br from-indigo-50 via-blue-50 to-violet-100 border border-indigo-200/80 shadow-xs`}
      aria-label={`${name} icon`}
    >
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full opacity-45"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ap-fallback-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <polygon
          points="32,8 54,20 54,44 32,56 10,44 10,20"
          fill="none"
          stroke="url(#ap-fallback-grad)"
          strokeWidth="2.5"
        />
        <polygon
          points="32,16 46,24 46,40 32,48 18,40 18,24"
          fill="url(#ap-fallback-grad)"
          fillOpacity="0.14"
        />
      </svg>
      <span className="relative font-display font-semibold tracking-tight text-indigo-900 text-sm">
        {initials || 'AP'}
      </span>
    </div>
  );
}
