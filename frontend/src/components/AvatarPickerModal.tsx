import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Upload, RotateCcw, Check, Trash2, ZoomIn, Move } from 'lucide-react';
import { Drawer, Button, SegmentedTabs } from './ui';
import {
  AVATAR_MANIFEST,
  INITIALS_PALETTE,
  ProfileAvatar,
} from './ProfileAvatar';

export interface AvatarSelectionPayload {
  avatar_mode: 'initials' | 'builtin' | 'upload';
  avatar_id?: string | null;
  avatar_initials_color: string;
  avatar_image_data?: string | null;
}

interface AvatarPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  currentMode: 'initials' | 'builtin' | 'upload';
  currentAvatarId?: string | null;
  currentInitialsColor?: string | null;
  currentImageData?: string | null;
  onSave: (payload: AvatarSelectionPayload) => Promise<void>;
  onResetToInitials: () => Promise<void>;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

async function validateImageMagicBytes(file: File): Promise<boolean> {
  if (file.size === 0 || file.size > MAX_FILE_BYTES) return false;
  const buf = await file.slice(0, 12).arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  return isPng || isJpeg || isWebp;
}

function renderCroppedSquareDataUrl(
  img: HTMLImageElement,
  zoom: number,
  offsetX: number,
  offsetY: number
): string {
  const outSize = 384;
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const minSide = Math.min(img.naturalWidth, img.naturalHeight);
  const cropSide = minSide / Math.max(1, zoom);
  const maxShiftX = Math.max(0, (img.naturalWidth - cropSide) / 2);
  const maxShiftY = Math.max(0, (img.naturalHeight - cropSide) / 2);
  const sx = (img.naturalWidth - cropSide) / 2 - (offsetX / 100) * maxShiftX;
  const sy = (img.naturalHeight - cropSide) / 2 - (offsetY / 100) * maxShiftY;

  ctx.clearRect(0, 0, outSize, outSize);
  ctx.drawImage(
    img,
    Math.max(0, Math.min(img.naturalWidth - cropSide, sx)),
    Math.max(0, Math.min(img.naturalHeight - cropSide, sy)),
    cropSide,
    cropSide,
    0,
    0,
    outSize,
    outSize
  );

  const webp = canvas.toDataURL('image/webp', 0.88);
  if (webp.startsWith('data:image/webp')) return webp;
  return canvas.toDataURL('image/png');
}

export const AvatarPickerModal: React.FC<AvatarPickerModalProps> = ({
  isOpen,
  onClose,
  studentName,
  currentMode,
  currentAvatarId,
  currentInitialsColor,
  currentImageData,
  onSave,
  onResetToInitials,
}) => {
  const [tab, setTab] = useState<'builtin' | 'upload' | 'initials'>(
    currentMode === 'upload' ? 'upload' : currentMode === 'builtin' ? 'builtin' : 'builtin'
  );
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>(
    currentAvatarId || AVATAR_MANIFEST[0]?.id || 'astronaut'
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [initialsColor, setInitialsColor] = useState<string>(currentInitialsColor || '#2F3A8F');

  // Upload crop state
  const [rawImageUrl, setRawImageUrl] = useState<string | null>(currentImageData || null);
  const [croppedDataUrl, setCroppedDataUrl] = useState<string | null>(currentImageData || null);
  const [zoom, setZoom] = useState<number>(1);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [offsetY, setOffsetY] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(currentMode === 'upload' ? 'upload' : currentMode === 'initials' ? 'initials' : 'builtin');
    setSelectedAvatarId(currentAvatarId || AVATAR_MANIFEST[0]?.id || 'astronaut');
    setInitialsColor(currentInitialsColor || '#2F3A8F');
    setRawImageUrl(currentImageData || null);
    setCroppedDataUrl(currentImageData || null);
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setUploadError(null);
  }, [isOpen, currentMode, currentAvatarId, currentInitialsColor, currentImageData]);

  // Recompute cropped preview whenever rawImageUrl, zoom, or offset changes
  useEffect(() => {
    if (!rawImageUrl || !rawImageUrl.startsWith('data:image/')) return;
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      try {
        const result = renderCroppedSquareDataUrl(img, zoom, offsetX, offsetY);
        if (result) setCroppedDataUrl(result);
      } catch {
        setUploadError('Could not process image in browser.');
      }
    };
    img.onerror = () => {
      setUploadError('Image could not be decoded. Please choose a valid PNG, JPEG, or WebP file.');
    };
    img.src = rawImageUrl;
  }, [rawImageUrl, zoom, offsetX, offsetY]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(AVATAR_MANIFEST.map((a) => a.category)));
    return ['All', ...unique];
  }, []);

  const filteredAvatars = useMemo(() => {
    if (selectedCategory === 'All') return AVATAR_MANIFEST;
    return AVATAR_MANIFEST.filter((a) => a.category === selectedCategory);
  }, [selectedCategory]);

  const selectedAvatarMeta = AVATAR_MANIFEST.find((a) => a.id === selectedAvatarId) || AVATAR_MANIFEST[0];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setUploadError('Image exceeds the 5 MB size limit.');
      return;
    }

    const validMagic = await validateImageMagicBytes(file);
    if (!validMagic) {
      setUploadError('Unsupported or corrupted image file. Please select a valid JPG, PNG, or WebP.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setZoom(1);
        setOffsetX(0);
        setOffsetY(0);
        setRawImageUrl(reader.result);
      }
    };
    reader.onerror = () => setUploadError('Failed to read selected image file.');
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    setUploadError(null);
    try {
      if (tab === 'builtin') {
        await onSave({
          avatar_mode: 'builtin',
          avatar_id: selectedAvatarId,
          avatar_initials_color: initialsColor,
          avatar_image_data: null,
        });
      } else if (tab === 'upload') {
        if (!croppedDataUrl) {
          setUploadError('Please choose and crop a photo first.');
          return;
        }
        await onSave({
          avatar_mode: 'upload',
          avatar_id: null,
          avatar_initials_color: initialsColor,
          avatar_image_data: croppedDataUrl,
        });
      } else {
        await onSave({
          avatar_mode: 'initials',
          avatar_id: null,
          avatar_initials_color: initialsColor,
          avatar_image_data: null,
        });
      }
      onClose();
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to save profile picture.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePhoto = async () => {
    setSaving(true);
    try {
      await onResetToInitials();
      setRawImageUrl(null);
      setCroppedDataUrl(null);
      setTab('initials');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const previewMode: 'initials' | 'builtin' | 'upload' =
    tab === 'builtin' ? 'builtin' : tab === 'upload' && croppedDataUrl ? 'upload' : 'initials';

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Profile picture"
      footer={
        <>
          <Button variant="secondary" size="compact" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            size="compact"
            onClick={handleSave}
            disabled={saving || (tab === 'upload' && !croppedDataUrl)}
          >
            {saving ? 'Saving...' : 'Use This'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Live Preview Header */}
        <div className="flex items-center gap-4 p-4 rounded-[18px] bg-[var(--surface-soft)] border border-[var(--border)]">
          <ProfileAvatar
            name={studentName}
            avatarMode={previewMode}
            avatarId={selectedAvatarId}
            avatarInitialsColor={initialsColor}
            avatarImageData={croppedDataUrl}
            size="lg"
          />
          <div className="min-w-0">
            <p className="text-[16px] font-semibold text-[var(--ink)] truncate">
              {studentName || 'Student'}
            </p>
            <p className="text-[13px] text-[var(--muted)] mt-0.5">
              {tab === 'builtin' && selectedAvatarMeta
                ? `Avatar: ${selectedAvatarMeta.name} · ${selectedAvatarMeta.category}`
                : tab === 'upload'
                ? croppedDataUrl
                  ? 'Custom cropped photo (stored locally)'
                  : 'Select a local JPG, PNG, or WebP photo'
                : 'Customisable initials avatar'}
            </p>
          </div>
        </div>

        <SegmentedTabs
          activeId={tab}
          onChange={setTab}
          ariaLabel="Profile picture modes"
          tabs={[
            { id: 'builtin', label: 'Built-in Avatars' },
            { id: 'upload', label: 'Upload Photo' },
            { id: 'initials', label: 'Initials' },
          ]}
        />

        {/* TAB 1: Built-in Avatars */}
        {tab === 'builtin' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Avatar category filter">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[var(--primary)] text-[var(--primary-ink)]'
                      : 'bg-[var(--surface-soft)] text-[var(--ink-2)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 gap-3">
              {filteredAvatars.map((item) => {
                const isSel = selectedAvatarId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedAvatarId(item.id)}
                    aria-pressed={isSel}
                    aria-label={`${item.name} (${item.category})`}
                    className={`relative p-2 rounded-[16px] border flex flex-col items-center gap-1.5 transition-all ${
                      isSel
                        ? 'border-[var(--primary)] bg-[var(--primary-bg)] ring-2 ring-[var(--primary-tint)]'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <img
                      src={`/${item.file}`}
                      alt={item.name}
                      className="w-12 h-12 rounded-full object-cover scale-[1.05]"
                    />
                    <span className="text-[11px] font-medium text-[var(--ink-2)] truncate w-full text-center">
                      {item.name}
                    </span>
                    {isSel && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[var(--primary)] text-[var(--primary-ink)] flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: Upload Photo */}
        {tab === 'upload' && (
          <div className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              onChange={handleFileChange}
              className="hidden"
              aria-label="Choose profile photo file"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="secondary"
                size="compact"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-4 h-4" />
                <span>{rawImageUrl ? 'Change photo' : 'Choose photo'}</span>
              </Button>
              {(rawImageUrl || currentMode === 'upload') && (
                <Button variant="danger" size="compact" onClick={handleRemovePhoto}>
                  <Trash2 className="w-4 h-4" />
                  <span>Remove photo</span>
                </Button>
              )}
              <span className="text-[12px] text-[var(--muted)]">
                JPG, PNG, or WebP · Max 5 MB · Stored locally
              </span>
            </div>

            {uploadError && (
              <div
                role="alert"
                className="p-3 rounded-[14px] bg-[var(--risk-bg)] text-[var(--risk)] text-[13px] font-medium"
              >
                {uploadError}
              </div>
            )}

            {croppedDataUrl && (
              <div className="p-4 rounded-[18px] bg-[var(--surface-soft)] border border-[var(--border)] space-y-4">
                <div className="flex items-center justify-center">
                  <div className="w-40 h-40 rounded-full overflow-hidden border-2 border-[var(--primary)] bg-[var(--surface)]">
                    <img
                      src={croppedDataUrl}
                      alt="Cropped circular preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                {rawImageUrl && (
                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                        <span className="inline-flex items-center gap-1.5">
                          <ZoomIn className="w-3.5 h-3.5" /> Zoom
                        </span>
                        <span className="tabular-nums">{zoom.toFixed(1)}×</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="3"
                        step="0.1"
                        value={zoom}
                        aria-label="Crop zoom"
                        onChange={(e) => setZoom(parseFloat(e.target.value))}
                        className="w-full accent-[var(--primary)]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                          <span className="inline-flex items-center gap-1">
                            <Move className="w-3 h-3" /> Horizontal
                          </span>
                          <span className="tabular-nums">{offsetX}%</span>
                        </div>
                        <input
                          type="range"
                          min="-100"
                          max="100"
                          step="5"
                          value={offsetX}
                          aria-label="Crop horizontal position"
                          onChange={(e) => setOffsetX(parseInt(e.target.value, 10))}
                          className="w-full accent-[var(--primary)]"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[12px] font-semibold text-[var(--ink-2)] mb-1">
                          <span className="inline-flex items-center gap-1">
                            <Move className="w-3 h-3" /> Vertical
                          </span>
                          <span className="tabular-nums">{offsetY}%</span>
                        </div>
                        <input
                          type="range"
                          min="-100"
                          max="100"
                          step="5"
                          value={offsetY}
                          aria-label="Crop vertical position"
                          onChange={(e) => setOffsetY(parseInt(e.target.value, 10))}
                          className="w-full accent-[var(--primary)]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Initials */}
        {tab === 'initials' && (
          <div className="space-y-4">
            <p className="text-[13px] text-[var(--ink-2)]">
              Pick a background color for your initials badge. Contrast is automatically calibrated.
            </p>
            <div className="grid grid-cols-4 gap-3" role="radiogroup" aria-label="Initials background color">
              {INITIALS_PALETTE.map((opt) => {
                const selected = initialsColor.toUpperCase() === opt.hex.toUpperCase();
                return (
                  <button
                    key={opt.hex}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    onClick={() => setInitialsColor(opt.hex)}
                    className={`p-3 rounded-[16px] border flex flex-col items-center gap-2 transition-all ${
                      selected
                        ? 'border-[var(--primary)] bg-[var(--primary-bg)] ring-2 ring-[var(--primary-tint)]'
                        : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: opt.hex, color: opt.textColor }}
                      className="w-10 h-10 rounded-full flex items-center justify-center font-display font-bold text-[14px]"
                    >
                      {studentName ? studentName.trim()[0]?.toUpperCase() || 'S' : 'S'}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--ink-2)] truncate w-full text-center">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <Button
              variant="secondary"
              size="compact"
              onClick={() => setInitialsColor('#2F3A8F')}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore default initials</span>
            </Button>
          </div>
        )}
      </div>
    </Drawer>
  );
};
