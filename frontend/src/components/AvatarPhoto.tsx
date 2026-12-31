import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { api } from '../api';

interface AvatarProps {
  name: string;
  src?: string | null;
  leadId?: string;
  onChange?: (url: string) => void;
  className?: string;
}

export function AvatarPhoto({ name, src, leadId, onChange, className = 'h-10 w-10 text-xs' }: AvatarProps) {
  const [image, setImage] = useState(src);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const retried = useRef(false);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'NS';

  useEffect(() => {
    setImage(src);
    retried.current = false;
    setError('');
  }, [src, leadId]);

  async function refresh() {
    if (retried.current || (!onChange && leadId)) {
      setImage(null);
      return;
    }
    retried.current = true;
    const previous = image;
    try {
      const url = leadId ? (await api.leadDetail(leadId)).lead.customerPhotoUrl : (await api.me()).avatarUrl;
      setImage(current => current === previous && url !== previous ? url : current === previous ? null : current);
    } catch {
      setImage(current => current === previous ? null : current);
    }
  }

  async function upload(photo: File) {
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || !photo.size || photo.size > 6 * 1024 * 1024) {
      setError('Pilih JPEG, PNG, atau WebP maksimal 6 MB.');
      return;
    }
    setBusy(true);
    try {
      const result = await api.uploadAvatar(photo, leadId);
      onChange?.(result.avatarUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Foto gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#E9DFF4] bg-[#F4EFFB] font-bold text-[#5B2C91] ${className}`}>
        {image ? <img src={image} alt={name} onError={refresh} className="h-full w-full object-cover" /> : initials}
      </span>
      {onChange && (
        <div>
          <input hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp"
            aria-label={leadId ? 'Pilih foto nasabah' : 'Pilih foto profil'}
            onChange={e => {
              const photo = e.target.files?.[0];
              e.target.value = '';
              if (photo) void upload(photo);
            }} />
          <button type="button" disabled={busy} onClick={() => input.current?.click()}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#DDD6FE] bg-white px-2.5 text-[11px] font-semibold text-[#5B2C91] hover:bg-[#FAF8FD] disabled:opacity-60">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
            {busy ? 'Menyimpan...' : image ? 'Ganti foto' : 'Tambah foto'}
          </button>
          {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}
