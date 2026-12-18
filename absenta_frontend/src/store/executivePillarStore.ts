import { create } from 'zustand';

export type ExecutivePillar = 'ringkasan' | 'analitik' | 'kbm' | 'kesiswaan' | 'ketarunaan' | 'ekologi' | 'bk' | 'sarpras' | 'hubin' | 'tu' | 'ppid' | 'kotak_saran' | 'pkks' | 'pleno' | 'aturan_absensi';

interface ExecutivePillarState {
  currentPillar: ExecutivePillar;
  setPillar: (pillar: ExecutivePillar) => void;
}

export const useExecutivePillarStore = create<ExecutivePillarState>((set) => ({
  currentPillar: 'ringkasan',
  setPillar: (pillar) => set({ currentPillar: pillar }),
}));

