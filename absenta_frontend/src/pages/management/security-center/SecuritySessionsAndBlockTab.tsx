import React, { useMemo, useState } from 'react';
import { Ban, Globe, LogOut, Plus, Search, Unlock, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import type { TenantActiveSession, TenantBlockedIp } from '@/api/activityLog.api';
import { blockIpFormSchema, formatDurationRemaining } from './securityCenter.helpers';

interface SecuritySessionsAndBlockTabProps {
  isLoading: boolean;
  blockedIps: TenantBlockedIp[];
  activeSessions: TenantActiveSession[];
  isBlockingIp: boolean;
  isUnblockingIp: boolean;
  isForcingLogout: boolean;
  onBlockIp: (payload: { ipAddress: string; reason?: string; durationHours?: number }) => void;
  onUnblockIp: (ipAddress: string) => void;
  onForceLogout: (userId: string) => void;
}

export const SecuritySessionsAndBlockTab: React.FC<SecuritySessionsAndBlockTabProps> = React.memo(
  ({
    isLoading,
    blockedIps,
    activeSessions,
    isBlockingIp,
    isUnblockingIp,
    isForcingLogout,
    onBlockIp,
    onUnblockIp,
    onForceLogout,
  }) => {
    const [ipInput, setIpInput] = useState('');
    const [ipReason, setIpReason] = useState('');
    const [ipDurationHours, setIpDurationHours] = useState<number>(24);
    const [sessionSearch, setSessionSearch] = useState('');

    const filteredSessions = useMemo(() => {
      const q = sessionSearch.trim().toLowerCase();
      if (!q) return activeSessions;
      return activeSessions.filter(
        (s) =>
          s.fullName.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.roleName.toLowerCase().includes(q) ||
          s.deviceHint.toLowerCase().includes(q)
      );
    }, [activeSessions, sessionSearch]);

    const handleBlockSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const parsed = blockIpFormSchema.safeParse({
        ipAddress: ipInput,
        reason: ipReason || undefined,
        durationHours: ipDurationHours,
      });
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]?.message || 'Input blokir IP tidak valid.');
        return;
      }
      onBlockIp({
        ipAddress: parsed.data.ipAddress,
        reason: parsed.data.reason || undefined,
        durationHours: parsed.data.durationHours,
      });
      setIpInput('');
      setIpReason('');
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Kolom Kiri: Blokir IP Manual */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-500" />
                Blokir IP Manual
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Blokir alamat IP mencurigakan dari akses login dan portal sekolah.
              </p>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30 shrink-0">
              {blockedIps.length} Diblokir
            </span>
          </div>

          <form onSubmit={handleBlockSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              aria-label="Alamat IP yang akan diblokir"
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              placeholder="Contoh: 103.120.45.88"
              className="sm:col-span-5 h-9 px-3 text-xs font-mono rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-red-500"
            />
            <select
              aria-label="Durasi blokir IP"
              value={ipDurationHours}
              onChange={(e) => setIpDurationHours(Number(e.target.value))}
              className="sm:col-span-3 h-9 px-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:border-red-500"
            >
              <option value={1}>1 Jam</option>
              <option value={6}>6 Jam</option>
              <option value={24}>24 Jam</option>
              <option value={168}>7 Hari</option>
            </select>
            <button
              type="submit"
              disabled={isBlockingIp}
              className="sm:col-span-4 h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Blokir IP
            </button>
            <input
              type="text"
              aria-label="Alasan blokir IP"
              value={ipReason}
              onChange={(e) => setIpReason(e.target.value)}
              placeholder="Alasan blokir (opsional, mis. spam login berulang)"
              className="sm:col-span-12 h-9 px-3 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-red-500"
            />
          </form>

          {isLoading ? (
            <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ) : blockedIps.length === 0 ? (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-500 flex items-center gap-2">
              <Globe className="w-4 h-4 text-slate-400 shrink-0" />
              Belum ada IP yang diblokir secara manual.
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {blockedIps?.map((item) => (
                <div
                  key={item.ipAddress}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-2.5 rounded-xl bg-red-50/40 dark:bg-red-500/5 border border-red-200/70 dark:border-red-500/20"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-red-700 dark:text-red-400">
                        {item.ipAddress}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-300">
                        Sisa {formatDurationRemaining(item.remainingMinutes)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                      {item.reason} • oleh {item.blockedByName}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isUnblockingIp}
                    onClick={() => onUnblockIp(item.ipAddress)}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Buka Blokir
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Kolom Kanan: Sesi Aktif & Paksa Logout */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-500" />
                Sesi Aktif &amp; Paksa Logout ({activeSessions.length})
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Hentikan sesi pengguna seketika jika perangkat hilang atau mencurigakan.
              </p>
            </div>
            <div className="relative sm:w-44 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                aria-label="Cari sesi pengguna aktif"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Cari pengguna..."
                className="w-full h-8 pl-8 pr-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="h-32 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ) : filteredSessions.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-500 text-center">
              Tidak ada sesi pengguna aktif yang cocok.
            </div>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {filteredSessions?.map((sess) => (
                <div
                  key={sess.userId}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          sess.isOnlineNow ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                        title={sess.isOnlineNow ? 'Aktif dalam 15 menit terakhir' : 'Sesi tersimpan'}
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {sess.fullName}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                        {sess.roleName}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {sess.email} • {sess.sessionCount} perangkat •{' '}
                      {new Date(sess.lastActivityAt).toLocaleString('id-ID')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isForcingLogout}
                    onClick={() => {
                      if (window.confirm(`Paksa logout semua sesi aktif milik ${sess.fullName}?`)) {
                        onForceLogout(sess.userId);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] font-semibold transition shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Paksa Logout
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);

SecuritySessionsAndBlockTab.displayName = 'SecuritySessionsAndBlockTab';
export default SecuritySessionsAndBlockTab;
