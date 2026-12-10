import React, { useState, useEffect } from 'react';
import avatarManifest from '../data/avatarManifest.json';

export interface AvatarManifestItem {
  id: string;
  name: string;
  category: string;
  file: string;
}

export const AVATAR_MANIFEST: AvatarManifestItem[] = avatarManifest as AvatarManifestItem[];

export interface InitialsColorOption {
  hex: string;
  label: string;
  textColor: string;
}

export const INITIALS_PALETTE: InitialsColorOption[] = [
  { hex: '#2F3A8F', label: 'Campus Indigo', textColor: '#FFFFFF' },
  { hex: '#E8A33D', label: 'Saffron', textColor: '#1C1B22' },
  { hex: '#2E7D5B', label: 'Forest Sage', textColor: '#FFFFFF' },
  { hex: '#0F766E', label: 'Deep Teal', textColor: '#FFFFFF' },
  { hex: '#6D28D9', label: 'Royal Plum', textColor: '#FFFFFF' },
  { hex: '#C2410C', label: 'Terracotta', textColor: '#FFFFFF' },
  { hex: '#374151', label: 'Slate', textColor: '#FFFFFF' },
  { hex: '#B42318', label: 'Crimson', textColor: '#FFFFFF' },
];

export function getInitialsFromName(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return 'S';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return parts[0].slice(0, 1).toUpperCase();
}

export function getContrastTextForColor(hex?: string | null): string {
  const normalized = (hex || '#2F3A8F').trim().toUpperCase();
  const match = INITIALS_PALETTE.find((c) => c.hex.toUpperCase() === normalized);
  if (match) return match.textColor;
  if (normalized === '#E8A33D' || normalized === '#F2B552') return '#1C1B22';
  return '#FFFFFF';
}

export function resolveAvatarSrc(
  avatarMode?: 'initials' | 'builtin' | 'upload',
  avatarId?: string | null,
  avatarImageData?: string | null
): string | null {
  if (avatarMode === 'upload' && avatarImageData) {
    return avatarImageData;
  }
  if (avatarMode === 'builtin' && avatarId) {
    const entry = AVATAR_MANIFEST.find((item) => item.id === avatarId);
    if (entry) {
      return `/${entry.file.replace(/^\/+/, '')}`;
    }
  }
  return null;
}

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-8 h-8 text-[13px]',
  md: 'w-10 h-10 text-[15px]',
  lg: 'w-16 h-16 text-[22px]',
  xl: 'w-22 h-22 text-[28px]',
};

interface ProfileAvatarProps {
  name?: string | null;
  avatarMode?: 'initials' | 'builtin' | 'upload';
  avatarId?: string | null;
  avatarInitialsColor?: string | null;
  avatarImageData?: string | null;
  size?: AvatarSize;
  className?: string;
  alt?: string;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  name,
  avatarMode = 'initials',
  avatarId,
  avatarInitialsColor = '#2F3A8F',
  avatarImageData,
  size = 'sm',
  className = '',
  alt,
}) => {
  const src = resolveAvatarSrc(avatarMode, avatarId, avatarImageData);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const sizeCls = SIZE_CLASSES[size];
  const bgHex = avatarInitialsColor || '#2F3A8F';
  const fgHex = getContrastTextForColor(bgHex);
  const initials = getInitialsFromName(name);
  const label = alt || `${(name || 'Student').trim()} profile picture`;

  if (src && !imgFailed) {
    return (
      <div
        className={`${sizeCls} rounded-full overflow-hidden shrink-0 border border-[var(--border)] bg-[var(--surface-soft)] select-none ${className}`}
      >
        <img
          src={src}
          alt={label}
          onError={() => setImgFailed(true)}
          className={`w-full h-full object-cover ${
            avatarMode === 'builtin' ? 'scale-[1.06]' : ''
          }`}
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={label}
      style={{ backgroundColor: bgHex, color: fgHex }}
      className={`${sizeCls} rounded-full shrink-0 flex items-center justify-center font-display font-bold select-none border border-black/10 ${className}`}
    >
      {initials}
    </div>
  );
};
