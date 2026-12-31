import React from 'react';
import { Check } from 'lucide-react';
export function FollowUpProgress({ done, total, date }: { done?: number; total: number; date?: string }) {
  const label = `${done || 0} dari ${total} lead sudah di-follow-up pada ${date || 'hari ini'}. Satu lead dihitung sekali; penutupan sistem tidak dihitung.`;
  return <span title={label} aria-label={label} className="inline-flex items-center gap-0.5 whitespace-nowrap text-[10.5px] font-bold tabular-nums cursor-help"><Check className="h-3 w-3" aria-hidden="true" />{done || 0}/{total}</span>;
}
