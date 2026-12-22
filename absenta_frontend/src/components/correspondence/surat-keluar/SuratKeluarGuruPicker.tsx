import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { UserCheck } from 'lucide-react';
import { getGuruList } from '@/api/academic/guru.api';
import { SearchableSelect } from '@/components/ui/SearchableSelect';
import { Button } from '@/components/ui/Button';
import type { Guru } from '@/types/academic';

export function applyGuruVariablesToHtml(html: string, guru: Guru): string {
  const g = guru as unknown as Record<string, unknown>;
  const nama = String(g.nama_guru || g.nama || '').trim();
  const nik = String(g.nik || '').trim() || '-';
  const nip = String(g.nip || '').trim() || '-';
  const jabatan = String(g.jabatan || g.jenis_ptk || 'Guru / Pegawai').trim();
  const noHp = String(g.no_hp || g.telepon || '').trim() || '-';
  const email = String(g.email || '').trim() || '-';
  const pangkat = String(g.pangkat_golongan || '').trim() || '-';
  const alamat = String(g.alamat || '').trim() || '-';

  return (html || '')
    // Standard {{...}} variables
    .replace(/\{\{\s*(nama_guru|nama_penerima_kuasa|nama_pegawai)\s*\}\}/gi, nama)
    .replace(/\{\{\s*(nik_guru|nik_penerima_kuasa|nik)\s*\}\}/gi, nik)
    .replace(/\{\{\s*(nip_guru|nip_penerima_kuasa|nip_pegawai)\s*\}\}/gi, nip)
    .replace(/\{\{\s*(jabatan_guru|jabatan_penerima_kuasa|jabatan_pegawai)\s*\}\}/gi, jabatan)
    .replace(/\{\{\s*(no_hp_guru|hp_guru|no_hp_penerima_kuasa)\s*\}\}/gi, noHp)
    .replace(/\{\{\s*(email_guru|email_penerima_kuasa)\s*\}\}/gi, email)
    .replace(/\{\{\s*(pangkat_guru|pangkat_golongan)\s*\}\}/gi, pangkat)
    .replace(/\{\{\s*(alamat_guru|alamat_penerima_kuasa)\s*\}\}/gi, alamat)
    // Bracketed placeholders from built-in Surat Kuasa & Surat Tugas templates
    .replace(/\[Isi Nama Penerima Kuasa Sesuai KTP\]/gi, nama)
    .replace(/\[Isi Nama Pengelola Sesuai KTP\]/gi, nama)
    .replace(/\[Isi Nama Penerima Kuasa\]/gi, nama)
    .replace(/\[Isi 16 Digit NIK\]/gi, nik)
    .replace(/\[Isi NIK\]/gi, nik)
    .replace(/\[Staf IT \/ Operator \/ Guru Pengelola Web Sekolah\]/gi, jabatan)
    .replace(/\[Operator IT \/ Guru Pengelola Web Sekolah\]/gi, jabatan)
    .replace(/\[Isi Nomor HP Aktif\]/gi, noHp)
    .replace(/\[Isi Email Aktif\]/gi, email)
    .replace(/\[Isi Email Resmi\]/gi, email)
    .replace(/\[Nama Pegawai \/ Guru\]/gi, nama)
    .replace(/\[Isi NIP\]/gi, nip);
}

interface SuratKeluarGuruPickerProps {
  selectedGuru: Guru | null;
  onSelectGuru: (guru: Guru) => void;
  onClearGuru: () => void;
}

export const SuratKeluarGuruPicker: React.FC<SuratKeluarGuruPickerProps> = ({
  selectedGuru,
  onSelectGuru,
  onClearGuru,
}) => {
  const { data: guruRes, isLoading } = useQuery({
    queryKey: ['surat-keluar-guru-picker-list'],
    queryFn: () => getGuruList(1, 300),
    staleTime: 5 * 60_000,
  });

  const guruList: Guru[] = guruRes?.data || [];

  if (selectedGuru) {
    const g = selectedGuru as unknown as Record<string, unknown>;
    return (
      <div className="flex items-center justify-between p-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900 rounded-xl">
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-800 dark:text-white truncate flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">{String(g.nama_guru || '-')}</span>
          </div>
          <div className="text-[10px] text-slate-500 truncate mt-0.5">
            {String(g.jabatan || g.jenis_ptk || 'Guru/Pegawai')}
            {g.nik ? ` • NIK: ${String(g.nik)}` : g.nip ? ` • NIP: ${String(g.nip)}` : ''}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onClearGuru}
          className="text-xs font-bold text-rose-500 hover:bg-rose-50 shrink-0"
        >
          Batal
        </Button>
      </div>
    );
  }

  return (
    <SearchableSelect
      id="pick_guru_penerima_kuasa"
      aria-label="Pilih Guru atau Pegawai Penerima Kuasa"
      value=""
      onValueChange={(guruId) => {
        const found = guruList.find((item) => item.id === guruId);
        if (found) onSelectGuru(found);
      }}
      options={guruList.map((item) => {
        const g = item as unknown as Record<string, unknown>;
        const role = String(g.jabatan || g.jenis_ptk || '').trim();
        return {
          value: item.id,
          label: role ? `${item.nama_guru} — ${role}` : item.nama_guru,
        };
      })}
      placeholder={isLoading ? 'Memuat daftar guru/pegawai...' : 'Pilih guru/pegawai penerima kuasa...'}
    />
  );
};
