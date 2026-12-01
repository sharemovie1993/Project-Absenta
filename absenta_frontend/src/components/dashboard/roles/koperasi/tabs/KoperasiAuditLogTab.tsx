import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  History,
  ShieldCheck,
  Search,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Filter,
  Clock,
  User,
} from 'lucide-react';
import api from '@/lib/axiosInstance';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

interface CoopAuditLogItem {
  id: string;
  created_at: string;
  action: string;
  entity: string;
  entity_id: string | null;
  actor_id: string | null;
  actor_name: string;
  actor_email: string | null;
  actor_positions: string[];
  via_delegation: boolean;
  module_label: string;
  action_label: string;
  method: string;
  path: string;
  status_code: number;
  payload: Record<string, any> | null;
}

interface CoopAuditLogResponse {
  items: CoopAuditLogItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
    delegated_total: number;
  };
}

const MODULE_OPTIONS = [
  { value: 'ALL', label: 'Semua Modul' },
  { value: 'COOP_LOANS', label: 'Pinjaman' },
  { value: 'COOP_SAVINGS', label: 'Simpanan' },
  { value: 'COOP_MEMBERS', label: 'Keanggotaan' },
  { value: 'COOP_TOKO', label: 'Toko & POS' },
  { value: 'COOP_SHU', label: 'SHU' },
  { value: 'COOP_ASSETS', label: 'Aset' },
  { value: 'COOP_EXPENSES', label: 'Biaya & Kas' },
  { value: 'COOP_SUPPLIERS', label: 'Pemasok' },
  { value: 'COOP_VOUCHERS', label: 'Voucher' },
  { value: 'COOP_RAT', label: 'RAT' },
  { value: 'COOP_DELEGATION', label: 'Delegasi Ketua' },
  { value: 'COOP_SETTINGS', label: 'Pengaturan' },
];

function formatDateTimeId(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const KoperasiAuditLogTab: React.FC = React.memo(() => {
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState('ALL');
  const [delegatedOnly, setDelegatedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data: res, isLoading, isFetching, refetch } = useQuery<{
    success: boolean;
    data: CoopAuditLogResponse;
  }>({
    queryKey: ['cooperative-audit-logs', page, entity, delegatedOnly, search],
    queryFn: async () => {
      const r = await api.get('/cooperative/audit-logs', {
        params: {
          page,
          limit: 25,
          entity: entity !== 'ALL' ? entity : undefined,
          delegated_only: delegatedOnly ? 'true' : undefined,
          search: search.trim() || undefined,
        },
      });
      return r.data;
    },
    staleTime: 30 * 1000,
  });

  const logs = res?.data?.items || [];
  const meta = res?.data?.meta;

  return (
    <div className="space-y-4">
      {/* Header & Ringkasan */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-600" />
              Log Aktivitas &amp; Audit Mutasi Koperasi
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Seluruh perubahan data di Koperasi tercatat otomatis, termasuk penandaan khusus untuk aksi yang dilakukan via Mandat Delegasi Ketua.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
              Total: {meta?.total ?? 0}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800 text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Via Delegasi: {meta?.delegated_total ?? 0}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
              className="h-8 px-2.5 rounded-xl"
              title="Segarkan log"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            </Button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama aktor, aksi, atau endpoint..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={entity}
              onChange={(e) => {
                setEntity(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {MODULE_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setDelegatedOnly((v) => !v);
              setPage(1);
            }}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer',
              delegatedOnly
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
            )}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Hanya Aksi Delegasi
          </button>
        </div>
      </div>

      {/* Tabel Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-2xs overflow-hidden">
        {isLoading ? (
          <div className="p-8 space-y-2.5 animate-pulse">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            Belum ada catatan mutasi koperasi pada filter ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.map((log) => {
              const isExpanded = expandedId === log.id;
              return (
                <div key={log.id} className="p-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-bold text-xs text-slate-800 dark:text-slate-100">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          {log.actor_name}
                        </span>
                        {log.actor_positions.length > 0 && (
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                            {log.actor_positions.join(', ')}
                          </span>
                        )}
                        {log.via_delegation && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-100 dark:bg-indigo-950/70 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700 dark:text-indigo-300">
                            <ShieldCheck className="w-3 h-3" />
                            VIA DELEGASI KETUA
                          </span>
                        )}
                        <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          {log.module_label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 font-mono text-[10px] font-black',
                            log.method === 'DELETE'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                              : log.method === 'POST'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
                          )}
                        >
                          {log.method}
                        </span>
                        <span className="font-semibold">{log.action_label}</span>
                        <span className="font-mono text-[11px] text-slate-400 truncate max-w-md">
                          {log.path}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                        <Clock className="w-3 h-3" />
                        {formatDateTimeId(log.created_at)}
                      </span>
                      {log.payload && (
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : log.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          Detail
                          {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && log.payload && (
                    <pre className="mt-2.5 rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] font-mono overflow-x-auto max-h-56">
                      {JSON.stringify(log.payload, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {meta && meta.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-500">
              Halaman <strong>{meta.page}</strong> dari <strong>{meta.total_pages}</strong>
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= meta.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

KoperasiAuditLogTab.displayName = 'KoperasiAuditLogTab';
