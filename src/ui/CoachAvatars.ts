import type { CoachConfig } from '../data/coaches';

export function renderCoachAvatarSvg(coach: CoachConfig, size = 64): string {
  if (coach.isGalaxy) {
    return `
      <svg class="coach-avatar coach-avatar-galaxy" width="${size}" height="${size}" viewBox="0 0 80 80" aria-hidden="true">
        <defs>
          <radialGradient id="astra-bg" cx="42%" cy="35%" r="70%">
            <stop offset="0%" stop-color="#f472b6" stop-opacity="0.9"/>
            <stop offset="32%" stop-color="#7c3aed" stop-opacity="0.95"/>
            <stop offset="68%" stop-color="#0ea5e9" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="#080416"/>
          </radialGradient>
          <linearGradient id="astra-swirl" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#38bdf8"/>
            <stop offset="50%" stop-color="#e879f9"/>
            <stop offset="100%" stop-color="#a855f7"/>
          </linearGradient>
          <clipPath id="astra-clip"><circle cx="40" cy="40" r="38"/></clipPath>
        </defs>
        <g clip-path="url(#astra-clip)">
          <rect width="80" height="80" fill="#070312"/>
          <circle cx="40" cy="40" r="38" fill="url(#astra-bg)"/>
          <g class="galaxy-spin">
            <ellipse cx="40" cy="40" rx="31" ry="11" fill="none" stroke="url(#astra-swirl)" stroke-width="3.2" opacity="0.82" transform="rotate(-24 40 40)"/>
            <ellipse cx="40" cy="40" rx="22" ry="7" fill="none" stroke="#ffffff" stroke-width="1.3" opacity="0.65" transform="rotate(32 40 40)"/>
            <circle cx="18" cy="22" r="1.4" fill="#fff"/>
            <circle cx="62" cy="19" r="1.2" fill="#c4b5fd"/>
            <circle cx="58" cy="59" r="1.6" fill="#38bdf8"/>
            <circle cx="22" cy="56" r="1.1" fill="#f9a8d4"/>
            <circle cx="49" cy="13" r="0.9" fill="#fff"/>
            <circle cx="12" cy="41" r="1" fill="#bae6fd"/>
            <circle cx="67" cy="42" r="1.3" fill="#fff"/>
          </g>
          <circle cx="40" cy="40" r="9.5" fill="#fff" opacity="0.92"/>
          <circle cx="40" cy="40" r="15" fill="#c084fc" opacity="0.38"/>
        </g>
        <circle cx="40" cy="40" r="37.5" fill="none" stroke="url(#astra-swirl)" stroke-width="2.4"/>
      </svg>
    `;
  }

  const gradId = `cg-${coach.id}`;
  return `
    <svg class="coach-avatar" width="${size}" height="${size}" viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${coach.accentColor}" stop-opacity="0.36"/>
          <stop offset="100%" stop-color="${coach.outfitColor}" stop-opacity="0.95"/>
        </linearGradient>
        <clipPath id="clip-${coach.id}"><circle cx="40" cy="40" r="38"/></clipPath>
      </defs>
      <g clip-path="url(#clip-${coach.id})">
        <rect width="80" height="80" fill="url(#${gradId})"/>
        <ellipse cx="40" cy="76" rx="28" ry="22" fill="${coach.outfitColor}"/>
        <path d="M30 57 L40 67 L50 57" fill="rgba(255,255,255,0.22)"/>
        <rect x="33" y="45" width="14" height="12" rx="6" fill="${coach.skinTone}"/>
        <circle cx="40" cy="34" r="15" fill="${coach.skinTone}"/>
        <path d="M24 33 C24 19, 56 19, 56 33 C52 24, 30 23, 24 33 Z" fill="${coach.hairColor}"/>
        <circle cx="34.5" cy="34.5" r="1.9" fill="#1e1918"/>
        <circle cx="45.5" cy="34.5" r="1.9" fill="#1e1918"/>
        <path d="M35.5 41 Q40 44.5 44.5 41" fill="none" stroke="rgba(40,20,16,0.55)" stroke-width="1.8" stroke-linecap="round"/>
      </g>
      <circle cx="40" cy="40" r="37.5" fill="none" stroke="${coach.accentColor}" stroke-width="2.2" stroke-opacity="0.8"/>
    </svg>
  `;
}

export function renderUserAvatarSvg(size = 44, isFriend = false): string {
  const accent = isFriend ? '#38bdf8' : '#34d399';
  const bg = isFriend ? '#1e3a5f' : '#143f35';
  const glyph = isFriend ? '♟' : '♔';
  return `
    <svg class="coach-avatar" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="30" fill="${bg}" stroke="${accent}" stroke-width="2.5"/>
      <text x="32" y="36" text-anchor="middle" dominant-baseline="middle" font-size="28" fill="#f8fafc">${glyph}</text>
    </svg>
  `;
}
