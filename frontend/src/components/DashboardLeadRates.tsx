import React, { useEffect, useRef, useState } from 'react';
import { Info, TrendingUp, CheckCircle2 } from 'lucide-react';
import { DashboardSummary } from '../api';

export function DashboardLeadRates({ summary, loading }: { summary: DashboardSummary | null; loading: boolean }) {
  const rootRef=useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<string>();
  useEffect(() => { const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(undefined); }; const outside=(e:MouseEvent)=>{if(rootRef.current && !rootRef.current.contains(e.target as Node))setOpen(undefined);}; document.addEventListener('keydown', close); document.addEventListener('mousedown',outside);return () => {document.removeEventListener('keydown', close);document.removeEventListener('mousedown',outside);}; }, []);
  const items = [
    {
      key: 'followUpRate', name: 'Follow-up Rate', stat: summary?.leadRates?.followUpRate, Icon: CheckCircle2,
      formula: '(Pending + Closed Won + Closed Lost) / semua lead yang belum kedaluwarsa × 100%. Closed by System hanya masuk penyebut jika masih berlaku.',
    },
    {
      key: 'successRate', name: 'Success Rate', stat: summary?.leadRates?.successRate, Icon: TrendingUp,
      formula: 'Closed Won / semua lead × 100%. Termasuk lead yang sudah kedaluwarsa dalam penyebut.',
    },
  ];
  const format = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
  return (
    <div ref={rootRef} className="grid grid-cols-2 gap-2.5 lg:gap-3">
      {items.map(({ key, name, stat, Icon, formula }) => {
        const target = summary?.targets?.find(t => t.metricKey === key)?.targetValue;
        const count = key === 'followUpRate' ? (stat?.pending ?? 0) + (stat?.closed ?? 0) : stat?.won ?? 0;
        return (
          <section key={key} className="relative flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11.5px] font-medium text-[#6B7280]">
              <span className="inline-flex items-center gap-1.5"><Icon className="hidden h-3.5 w-3.5 text-[#5B2C91] sm:block" />{name}</span>
              {target != null && <span className="text-[11px] text-[#6B7280]">Target {format.format(target)}%</span>}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
              <strong className="text-[22px] font-bold leading-none text-[#5B2C91]">
                {loading ? '...' : stat?.percent == null ? '\u2014' : format.format(stat.percent) + '%'}
              </strong>
              <button type="button" aria-expanded={open === key} aria-label={`Info ${name}`}
                onClick={() => setOpen(current => current === key ? undefined : key)}
                className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-2 py-1 text-[10.5px] text-[#6B7280]">
                {stat && !loading && <span>{count}/{stat.total} lead</span>}
                <Info className="h-3.5 w-3.5" />
              </button>
            </div>
            {open === key && (
              <div role="tooltip" className={`absolute top-full z-40 mt-1 w-64 max-w-[calc(100vw-32px)] rounded-lg border bg-white p-3 text-[11.5px] leading-relaxed shadow-lg ${key === 'successRate' ? 'right-0' : 'left-0'}`}>
                <p className="font-semibold">{name}</p>
                <p className="mt-1">{formula}</p>
                <p className="mt-2 text-gray-500">Status per akhir {summary?.leadRates?.date || 'tanggal filter'}.</p>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
