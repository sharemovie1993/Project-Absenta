import { shortenPosition } from './StrukturConfig';
import { getFlagLabel, getAssignmentFlagsForPosition } from '@/config/assignmentFlags';
import type { GroupedStruktur, TopologyNodeData } from './types';

const cleanDetails = (details: string | null): string => {
  if (!details) return '';
  return details.replace(/NIP[:.]?\s?\d+/gi, '').replace(/•\s*$/, '').trim();
};

export interface TransformManagementOptions {
  /**
   * Jika true, slot formasi sub-bidang resmi yang belum diisi akan dirender sebagai slot kosong interaktif.
   * Digunakan khusus untuk sub-tab Dashboard Role agar Waka/Koordinator dapat langsung klik "+ Klik Isi Slot".
   * Jika false (default), halaman pusat (StrukturOrganisasiPage) hanya merender personil yang aktif tanpa slot kosong.
   */
  includeEmptySlots?: boolean;
  /**
   * Jika true, sub-bidang di bawah Waka/Leader akan dirender secara HORIZONTAL menyamping.
   * Digunakan untuk sub-tab Dashboard Role (Kurikulum, Kesiswaan, Hubin, dll).
   */
  horizontalSubSlots?: boolean;
  /**
   * Jika true (mode publik/read-only), slot sub-bidang yang belum diisi tidak akan dirender sebagai kotak kosong.
   */
  hideEmptySubSlots?: boolean;
}

/**
 * JALUR VVIP PIMPINAN & MANAJEMEN (ISOLASI TOTAL)
 * Mendukung 2 Perilaku UI:
 * 1. Pusat (Struktur Organisasi Makro): Tampilan bersih tanpa slot kosong, tetap horizontal & vertikal sesuai desain asli.
 * 2. Dashboard Sub-Tab: Formasi lengkap sub-bidang dengan slot kosong vertikal.
 */
export const transformManagementToTree = (
  roleCodes: string[],
  data: GroupedStruktur,
  jurusans: Record<string, string>,
  options: TransformManagementOptions = {}
): TopologyNodeData | null => {
  if (!data) return null;

  const children: TopologyNodeData[] = [];

  roleCodes.forEach(kode => {
    const nodes = data[kode];
    if (nodes && nodes.length > 0) {
      nodes.forEach((n: any) => {
        const area = n.nama.replace(/WAKIL KEPALA SEKOLAH BIDANG|WAKIL KEPALA SEKOLAH|WAKA|& STAF|& STAFF/gi, '').trim();
        const uniqueId = `mgmt-group-${kode}-${n.id}`;
        const isKoordinatorTu = kode === 'TU_KEPALA';

        const flags = getAssignmentFlagsForPosition(kode);
        const members = [...(n.members || [])].sort((a: any, b: any) => {
          if (a.is_leader && !b.is_leader) return -1;
          if (!a.is_leader && b.is_leader) return 1;
          return new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
        });

        const memberSlots: TopologyNodeData[] = [];

        if (flags.length > 0) {
          // ── FORMATION SLOTTING BERBASIS REGULASI PENDIDIKAN NASIONAL ──
          const leaderFlagDef = flags.find(f => f.isLeader);
          const subFlags = flags.filter(f => !f.isLeader);

          // 1. Identifikasi Leader (Waka / Ka.) secara ketat — dilarang mempromosikan staf ke slot Waka
          const nonLeaderFlagSet = new Set(subFlags.map((sf) => sf.flag));
          let leaderMember = leaderFlagDef
            ? members.find((m: any) => m.assignment_flag === leaderFlagDef.flag)
            : undefined;
          if (!leaderMember) {
            leaderMember = members.find(
              (m: any) =>
                m.is_leader === true &&
                (!m.assignment_flag || !nonLeaderFlagSet.has(m.assignment_flag))
            );
          }

          const defaultLeaderTitle = leaderFlagDef?.label || (isKoordinatorTu ? 'Koordinator TU' : `WAKA ${area}`);

          let leaderNode: TopologyNodeData;
          if (leaderMember) {
            const rawLabel = leaderMember.custom_title || (leaderMember.assignment_flag ? getFlagLabel(kode, leaderMember.assignment_flag) : defaultLeaderTitle);
            leaderNode = {
              id: `boss-${kode}-${n.id}-${leaderMember.id}`,
              label: shortenPosition(rawLabel),
              subLabel: leaderMember.name,
              type: 'STRUCT' as any,
              data: {
                roleCode: kode,
                realMemberId: leaderMember.id,
                realStrukturId: n.id,
                foto: leaderMember.foto || null,
                details: leaderMember.details || null,
                unit_id: n.unit_id,
                isLeader: true,
                assignmentFlag: leaderMember.assignment_flag || leaderFlagDef?.flag,
                customTitle: leaderMember.custom_title,
                isSlot: true,
                forceVertical: options.horizontalSubSlots ? false : true,
              },
              children: []
            };
          } else {
            // Slot Kosong Leader jika belum ada pimpinan
            leaderNode = {
              id: `slot-empty-leader-${kode}-${n.id}`,
              label: shortenPosition(defaultLeaderTitle),
              subLabel: 'Belum Diisi',
              type: 'STRUCT' as any,
              data: {
                roleCode: kode,
                realStrukturId: n.id,
                unit_id: n.unit_id,
                isLeader: true,
                assignmentFlag: leaderFlagDef?.flag,
                customTitle: defaultLeaderTitle,
                isUnassigned: true,
                isSlot: true,
                forceVertical: options.horizontalSubSlots ? false : true,
              },
              children: []
            };
          }

          // 2. Petakan SELURUH personil anggota secara dinamis (tanpa slot kosong statis & tanpa menyembunyikan anggota)
          const remainingMembers = members.filter((m: any) => m.id !== leaderMember?.id);
          const subFlagOrder = new Map<string, number>(subFlags.map((sf, idx) => [sf.flag, idx]));
          const defaultSubLabel = subFlags.length === 1 ? subFlags[0].label : `STAF ${area}`;

          const sortedRemaining = [...remainingMembers].sort((a: any, b: any) => {
            const oa = a.assignment_flag && subFlagOrder.has(a.assignment_flag) ? subFlagOrder.get(a.assignment_flag)! : 999;
            const ob = b.assignment_flag && subFlagOrder.has(b.assignment_flag) ? subFlagOrder.get(b.assignment_flag)! : 999;
            if (oa !== ob) return oa - ob;
            return new Date(a.updated_at || 0).getTime() - new Date(b.updated_at || 0).getTime();
          });

          const subSlots: TopologyNodeData[] = sortedRemaining.map((member: any) => {
            const flagLabel = member.assignment_flag ? getFlagLabel(kode, member.assignment_flag) : null;
            const rawLabel = member.custom_title || flagLabel || defaultSubLabel;
            return {
              id: `staff-${kode}-${n.id}-${member.id}`,
              label: shortenPosition(rawLabel),
              subLabel: member.name,
              type: 'STRUCT' as any,
              data: {
                roleCode: kode,
                realMemberId: member.id,
                realStrukturId: n.id,
                foto: member.foto || null,
                details: member.details || null,
                unit_id: n.unit_id,
                isLeader: false,
                assignmentFlag: member.assignment_flag || (subFlags.length === 1 ? subFlags[0].flag : undefined),
                customTitle: member.custom_title,
              },
            };
          });

          if (options.horizontalSubSlots) {
            // ── PERILAKU SUB-TAB DASHBOARD: Sub-bidang menjulur secara HORIZONTAL di bawah Leader ──
            leaderNode.children = subSlots;

            children.push({
              id: uniqueId,
              label: isKoordinatorTu ? 'BIDANG TU' : `BIDANG ${area.replace(/& STAF/gi, '').trim()}`, 
              subLabel: '',
              type: 'CATEGORY' as any,
              data: { 
                roleCode: kode, 
                realStrukturId: n.id, 
                unit_id: n.unit_id, 
                forceVertical: true // Banner terhubung vertikal ke Leader
              },
              children: [leaderNode]
            });
          } else {
            // ── PERILAKU PUSAT: Seluruh slot (Leader + Sub-bidang kosong & terisi) vertikal di bawah Divisi ──
            memberSlots.push(leaderNode, ...subSlots);

            children.push({
              id: uniqueId,
              label: isKoordinatorTu ? 'BIDANG TU' : `BIDANG ${area.replace(/& STAF/gi, '').trim()}`, 
              subLabel: '',
              type: 'CATEGORY' as any,
              data: { roleCode: kode, realStrukturId: n.id, unit_id: n.unit_id, forceVertical: true },
              children: memberSlots
            });
          }

        } else {
          // Fallback jalur non-flags — slot pimpinan tetap terpisah dari staf (tidak ada auto-promosi idx === 0)
          const isBendaharaBos = kode === 'BENDAHARA_BOS';
          const isBendaharaBopd = kode === 'BENDAHARA_BOPD';
          const defaultNonFlagLeader = isKoordinatorTu
            ? 'Koordinator TU'
            : isBendaharaBos
              ? 'Bendahara BOS'
              : isBendaharaBopd
                ? 'Bendahara BOPD'
                : `WAKA ${area}`;
          const defaultNonFlagStaff = isKoordinatorTu
            ? 'Staf TU'
            : isBendaharaBos
              ? 'Operator BOS'
              : isBendaharaBopd
                ? 'Operator BOPD'
                : `STAF ${area}`;

          const hasExplicitLeader = members.some((m: any) => m.is_leader === true);
          if (!hasExplicitLeader) {
            memberSlots.push({
              id: `slot-empty-leader-${kode}-${n.id}`,
              label: shortenPosition(defaultNonFlagLeader),
              subLabel: 'Belum Ditugaskan',
              type: 'STRUCT' as any,
              data: {
                roleCode: kode,
                realStrukturId: n.id,
                unit_id: n.unit_id,
                isLeader: true,
                isUnassigned: true,
                isSlot: true,
              }
            });
          }
          // Pastikan Leader (Bendahara/Waka) selalu di paling atas, diikuti Anggota/Operator di bawahnya
          const orderedMembers = [...members].sort((a: any, b: any) => {
            const aBoss = a.is_leader === true ? 0 : 1;
            const bBoss = b.is_leader === true ? 0 : 1;
            return aBoss - bBoss;
          });
          orderedMembers.forEach((m: any) => {
            const isBoss = m.is_leader === true;
            const rawLabel = m.custom_title || (isBoss ? defaultNonFlagLeader : defaultNonFlagStaff);
            memberSlots.push({
              id: isBoss ? `boss-${kode}-${n.id}-${m.id}` : `staff-${kode}-${n.id}-${m.id}`,
              label: shortenPosition(rawLabel),
              subLabel: m.name,
              type: 'STRUCT' as any,
              data: {
                roleCode: kode,
                realMemberId: m.id,
                realStrukturId: n.id,
                foto: m.foto || null,
                details: m.details || null,
                unit_id: n.unit_id,
                isLeader: isBoss,
                assignmentFlag: m.assignment_flag,
                customTitle: m.custom_title,
              }
            });
          });
        }

        if (flags.length === 0) {
          const categoryLabel = isKoordinatorTu
            ? 'BIDANG TU'
            : kode === 'BENDAHARA_BOS'
              ? 'DANA BOS'
              : kode === 'BENDAHARA_BOPD'
                ? 'DANA BOPD'
                : `BIDANG ${area.replace(/& STAF/gi, '').trim()}`;
          children.push({
            id: uniqueId,
            label: categoryLabel,
            subLabel: '',
            type: 'CATEGORY' as any,
            data: { roleCode: kode, realStrukturId: n.id, unit_id: n.unit_id, forceVertical: true },
            children: memberSlots
          });
        }
      });
    }
  });

  if (children.length === 0) return null;

  return {
    id: 'management-root',
    label: 'PIMPINAN & MANAJEMEN',
    type: 'GROUP' as any,
    children
  };
};

export const transformDataToTree = (
  groupCodes: string[], 
  data: GroupedStruktur, 
  jurusans: Record<string, string>,
  tingkatList?: number[]
): TopologyNodeData | null => {
  if (!data) return null;
  let allRoots: TopologyNodeData[] = [];

  groupCodes.forEach(kode => {
    if (!data[kode]) return;
    const nodes = data[kode];

    // Kelompok yang butuh grouping per Tingkat & Vertikal
    const isAcademicOrService = ['KAPROG', 'KABENG', 'TOOLMAN', 'WALIKELAS', 'PETUGAS_KELAS', 'BPBK', 'BKK', 'GERBANG', 'PETUGAS_ABSENSI', 'PEMBINA_ESKUL'].includes(kode);

    if (isAcademicOrService) {
      if (['WALIKELAS', 'PETUGAS_KELAS', 'PETUGAS_ABSENSI'].includes(kode)) {
        // Logika Grouping per Tingkat (10, 11, 12)
        let levels = Array.from(new Set(nodes.map((n: any) => n.tingkat)))
          .filter(t => t !== null && t !== undefined)
          .sort((a: any, b: any) => Number(a) - Number(b));

        if (tingkatList && tingkatList.length > 0) {
          levels = levels.filter(t => tingkatList.includes(Number(t)));
        }

        const levelNodes = levels.map(tingkat => {
          const nodesInLevel = nodes.filter((n: any) => n.tingkat === tingkat);
          return {
            id: `level-${kode}-${tingkat}`,
            label: `TINGKAT ${tingkat}`,
            type: 'CATEGORY' as any,
            data: { roleCode: kode, tingkat, forceVertical: true },
            children: nodesInLevel.map((n: any) => {
               const sortedMembers = [...(n.members || [])].sort((a: any, b: any) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
               const headMember = sortedMembers[0];
               return {
                 id: `node-${kode}-${n.id}-${n.kelas_id || 'no-class'}`,
                 label: shortenPosition(n.kelas_name || n.nama),
                 subLabel: headMember ? headMember.name : 'Belum diisi',
                 type: 'STRUCT' as any,
                 data: { roleCode: kode, isUnassigned: !headMember, realMemberId: headMember?.id, realStrukturId: n.id, kelas_id: n.kelas_id, tingkat, foto: headMember?.foto || null, details: headMember?.details || null },
                 children: sortedMembers.slice(1).map((m: any) => ({
                   id: `member-${kode}-${n.id}-${m.id}`,
                   label: m.name,
                   subLabel: cleanDetails(m.details),
                   type: 'MEMBER' as any,
                   data: { roleCode: kode, realMemberId: m.id, realStrukturId: n.id, kelas_id: n.kelas_id, tingkat, foto: m.foto || null }
                 }))
               };
            })
          };
        });

        allRoots.push({
          id: `group-header-${kode}`,
          label: kode.replace('_', ' '),
          type: 'GROUP' as any,
          children: levelNodes
        });
      } else {
        // Logika Kaprog/Kabeng / Pembina Eskul (Horizontal Positions with Vertical Staff)
        const instanceNodes = nodes.map((n: any) => {
          const sortedMembers = [...(n.members || [])].sort((a: any, b: any) => {
            if (a.is_leader && !b.is_leader) return -1;
            if (!a.is_leader && b.is_leader) return 1;
            return new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
          });
          const headMember = sortedMembers[0];
          
          const isEskul = kode === 'PEMBINA_ESKUL';
          const eskulLabel = isEskul ? n.eskul_name : null;
          const unitLabel = (n.unit_id ? jurusans[n.unit_id] : null) || n.unit_kode || '';
          const headFlagLabel = headMember?.assignment_flag ? getFlagLabel(kode, headMember.assignment_flag) : null;
          const headRoleTitle = headMember?.custom_title || headFlagLabel;

          const baseDisplayLabel = isEskul
            ? `${n.nama} ${eskulLabel || ''}`
            : (unitLabel ? `${n.nama} ${unitLabel}` : n.nama);
          const displayLabel = isEskul && headRoleTitle
            ? `${baseDisplayLabel} • ${headRoleTitle}`
            : baseDisplayLabel;

          return {
            id: `node-${kode}-${n.id}-${isEskul ? (n.jenis_kegiatan_id || 'no-eskul') : (n.unit_id || 'no-unit')}`,
            label: shortenPosition(displayLabel),
            subLabel: headMember ? headMember.name : 'Belum diisi',
            type: 'STRUCT' as any,
            data: {
              roleCode: kode,
              realMemberId: headMember?.id,
              realStrukturId: n.id,
              foto: headMember?.foto || null,
              details: headMember?.details || null,
              unit_id: n.unit_id,
              jenis_kegiatan_id: n.jenis_kegiatan_id,
              eskulName: n.eskul_name,
              isLeader: Boolean(headMember?.is_leader),
              assignmentFlag: headMember?.assignment_flag,
              customTitle: headMember?.custom_title,
              forceVertical: true,
              isCoordinator: true,
              isUnassigned: !headMember,
            },
            children: [
              ...[...(n.members || [])]
                .filter((m: any) => m.id !== headMember?.id)
                .sort((a: any, b: any) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime())
                .map((m: any) => {
                  const isBPBK = kode === 'BPBK';
                  const isGerbang = kode === 'GERBANG';
                  const isStruct = isBPBK || isGerbang || isEskul;
                  const flagLabel = m.assignment_flag ? getFlagLabel(kode, m.assignment_flag) : null;
                  const staffLabel = m.custom_title
                    || flagLabel
                    || (isBPBK ? 'GURU BK / KONSELOR' : isGerbang ? 'PETUGAS GERBANG' : isEskul ? 'PEMBINA PENDAMPING' : m.name);
                  return {
                    id: isStruct ? `staff-${kode}-${n.id}-${m.id}` : `member-${kode}-${n.id}-${m.id}`,
                    label: staffLabel,
                    subLabel: isStruct ? m.name : cleanDetails(m.details),
                    type: (isStruct ? 'STRUCT' : 'MEMBER') as any,
                    data: {
                      roleCode: kode,
                      realMemberId: m.id,
                      realStrukturId: n.id,
                      foto: m.foto || null,
                      details: m.details || null,
                      unit_id: n.unit_id,
                      jenis_kegiatan_id: n.jenis_kegiatan_id,
                      eskulName: n.eskul_name,
                      isLeader: Boolean(m.is_leader),
                      assignmentFlag: m.assignment_flag,
                      customTitle: m.custom_title,
                    }
                  };
                }),
            ]
          };
        });

        allRoots.push({
          id: `role-header-${kode}`,
          label: kode.replace('_', ' '),
          type: 'GROUP' as any,
          data: {
            ...(kode === 'PEMBINA_ESKUL' ? { roleCode: kode } : {}),
            forceVertical: true
          },
          children: instanceNodes
        });
      }
    } else {
      // Jalur fallback untuk role lain (termasuk TU sub-codes)
      nodes.forEach(node => {
        const sortedMembers = [...(node.members || [])].sort((a: any, b: any) => {
          if (a.is_leader && !b.is_leader) return -1;
          if (!a.is_leader && b.is_leader) return 1;
          return new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
        });
        const headMember = sortedMembers[0];
        
        const isTuStaffCode = String(kode).startsWith('TU_') && kode !== 'TU_KEPALA';
        let displayLabel = node.nama;
        if (kode.includes('KOPERASI')) {
          displayLabel = displayLabel.replace(/\s*KOPERASI/gi, '').trim();
        }
        const headFlagLabel = headMember?.assignment_flag ? getFlagLabel(kode, headMember.assignment_flag) : null;
        const resolvedHeadLabel = isTuStaffCode && (headMember?.custom_title || headFlagLabel)
          ? (headMember.custom_title || headFlagLabel)
          : displayLabel;

        allRoots.push({
          id: `node-${kode}-${node.id}`,
          label: shortenPosition(resolvedHeadLabel),
          subLabel: headMember ? headMember.name : 'Belum diisi',
          type: 'STRUCT' as any,
          data: { 
            roleCode: kode, 
            realStrukturId: node.id, 
            realMemberId: headMember?.id, 
            foto: headMember?.foto || null,
            details: headMember?.details || null,
            isUnassigned: !headMember, 
            isLeader: Boolean(headMember?.is_leader),
            assignmentFlag: headMember?.assignment_flag,
            customTitle: headMember?.custom_title,
            forceVertical: String(kode).startsWith('TU_') ? true : undefined 
          },
          children: [
            ...sortedMembers.slice(1).map((m: any) => {
              const memberFlagLabel = m.assignment_flag ? getFlagLabel(kode, m.assignment_flag) : null;
              const memberLabel = m.custom_title || memberFlagLabel || displayLabel;
              return {
                id: `member-${kode}-${node.id}-${m.id}`,
                label: shortenPosition(memberLabel),
                subLabel: m.name,
                type: 'MEMBER' as any,
                data: { 
                  roleCode: kode, 
                  realMemberId: m.id, 
                  realStrukturId: node.id,
                  foto: m.foto || null,
                  isLeader: Boolean(m.is_leader),
                  assignmentFlag: m.assignment_flag,
                  customTitle: m.custom_title,
                  details: cleanDetails(m.details)
                }
              };
            }),
            ...(isTuStaffCode && headMember
              ? [
                  {
                    id: `add-new-${kode}-${node.id}`,
                    label: '+ Tambah Anggota',
                    subLabel: `Tambah ${shortenPosition(displayLabel)}`,
                    type: 'ACTION' as any,
                    actionType: 'MEMBER_ADD' as any,
                    parentStrukturId: node.id,
                    data: {
                      roleCode: kode,
                      realStrukturId: node.id,
                    },
                  },
                ]
              : []),
          ]
        });
      });
    }
  });

  if (allRoots.length === 0) return null;
  if (allRoots.length === 1) return allRoots[0];

  const isKoperasi = groupCodes.some(c => String(c).includes('KOPERASI'));
  const isTataUsaha = groupCodes.some(c => String(c).startsWith('TU_'));
  return {
    id: `root-group-${groupCodes.join('-')}`,
    label: isTataUsaha ? 'LINGKUNGAN TATA USAHA' : isKoperasi ? 'STRUKTUR ORGANISASI KOPERASI' : 'STRUKTUR ORGANISASI',
    type: 'GROUP' as any,
    children: allRoots
  };
};

/**
 * JALUR KHUSUS TAB TATA USAHA (TU TAB)
 */
export const transformTuTabToTree = (
  data: GroupedStruktur,
  jurusans: Record<string, string>,
  tingkatList?: number[]
): TopologyNodeData | null => {
  if (!data) return null;

  // 1. Dapatkan node Koordinator TU
  const tuKepalaNodes = data['TU_KEPALA'] || [];
  const tuKepalaNode = tuKepalaNodes[0];

  if (!tuKepalaNode) {
    // Fallback jika database belum di-seed dengan TU_KEPALA
    return transformDataToTree(['TU_PERSURATAN', 'TU_KEUANGAN', 'TU_KEPEGAWAIAN', 'TU_SARPRAS', 'TU_KESISWAAN', 'TU_PERPUSTAKAAN', 'TU_KURIKULUM', 'TU_HUMAS', 'TU_IT', 'TU_LAYANAN_KHUSUS'], data, jurusans, tingkatList);
  }

  const sortedMembers = [...(tuKepalaNode.members || [])].sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());
  const headMember = sortedMembers[0];

  // 2. Buat node Koordinator TU sebagai root
  const rootNode: TopologyNodeData = {
    id: `node-TU_KEPALA-${tuKepalaNode.id}`,
    label: 'Koordinator TU',
    subLabel: headMember ? headMember.name : 'Belum diisi',
    type: 'STRUCT' as any,
    data: { 
      roleCode: 'TU_KEPALA', 
      realStrukturId: tuKepalaNode.id, 
      realMemberId: headMember?.id, 
      foto: headMember?.foto || null,
      isUnassigned: !headMember 
    },
    children: []
  };

  // 3. Dapatkan 4 slot staf TU
  const staffGroup = transformDataToTree(['TU_PERSURATAN', 'TU_KEUANGAN', 'TU_KEPEGAWAIAN', 'TU_SARPRAS', 'TU_KESISWAAN', 'TU_PERPUSTAKAAN', 'TU_KURIKULUM', 'TU_HUMAS', 'TU_IT', 'TU_LAYANAN_KHUSUS'], data, jurusans, tingkatList);
  if (staffGroup && staffGroup.children) {
    rootNode.children = staffGroup.children;
  }

  return rootNode;
};

/**
 * JALUR KHUSUS TAB KETARUNAAN (HIERARKI TERSTRUKTUR DI BAWAH KESISWAAN)
 */
export const transformKetarunaanTabToTree = (
  data: GroupedStruktur,
  jurusans: Record<string, string>,
  tingkatList?: number[]
): TopologyNodeData | null => {
  if (!data) return null;

  // 1. Puncak Hierarki: Kepala Sekolah
  const kepsekNodes = data['KEPALA_SEKOLAH'] || [];
  const kepsekNode = kepsekNodes[0];
  const kepsekSortedMembers = [...(kepsekNode?.members || [])].sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());
  const kepsekHead = kepsekSortedMembers[0];

  // 2. Penanggung Jawab: Waka Kesiswaan
  const kesiswaanNodes = data['KESISWAAN'] || [];
  const kesiswaanNode = kesiswaanNodes[0];
  const kesiswaanSortedMembers = [...(kesiswaanNode?.members || [])].sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());
  const kesiswaanHead = kesiswaanSortedMembers[0];

  // 3. Koordinator Utama: Ketua Pembina Taruna & Anggota Pembina Ketarunaan (SSOT)
  const tarunaNodes = data['KETUA_PEMBINA_TARUNA'] || [];
  const tarunaNode = tarunaNodes[0];
  const pembinaNodes = data['PEMBINA_TARUNA'] || [];
  const pembinaNode = pembinaNodes[0];

  const combinedRawMembers = [
    ...(tarunaNode?.members || []).map((m: any) => ({
      ...m,
      sourceStrukturId: tarunaNode?.id,
      sourceRoleCode: 'KETUA_PEMBINA_TARUNA',
    })),
    ...(pembinaNode?.members || []).map((m: any) => ({
      ...m,
      sourceStrukturId: pembinaNode?.id,
      sourceRoleCode: 'PEMBINA_TARUNA',
    })),
  ];

  // Deduplikasi berdasarkan userId (prioritaskan is_leader / KETUA_PEMBINA_TARUNA)
  const dedupTarunaMap = new Map<string, any>();
  for (const m of combinedRawMembers) {
    const key = String(m.userId || m.id);
    const existing = dedupTarunaMap.get(key);
    if (!existing) {
      dedupTarunaMap.set(key, m);
    } else if (
      (m.is_leader && !existing.is_leader) ||
      (m.sourceRoleCode === 'KETUA_PEMBINA_TARUNA' && existing.sourceRoleCode !== 'KETUA_PEMBINA_TARUNA')
    ) {
      dedupTarunaMap.set(key, m);
    }
  }

  const tarunaSortedMembers = Array.from(dedupTarunaMap.values()).sort((a, b) => {
    const aLeader = Boolean(a.is_leader) || a.assignment_flag === 'KETUA' || a.sourceRoleCode === 'KETUA_PEMBINA_TARUNA';
    const bLeader = Boolean(b.is_leader) || b.assignment_flag === 'KETUA' || b.sourceRoleCode === 'KETUA_PEMBINA_TARUNA';
    if (aLeader && !bLeader) return -1;
    if (!aLeader && bLeader) return 1;
    return new Date(a.updated_at || 0).getTime() - new Date(b.updated_at || 0).getTime();
  });

  const tarunaHead =
    tarunaSortedMembers.find((m: any) => m.is_leader || m.assignment_flag === 'KETUA') ||
    tarunaSortedMembers.find((m: any) => m.sourceRoleCode === 'KETUA_PEMBINA_TARUNA') ||
    undefined;

  const tarunaRoleLabelMap: Record<string, string> = {
    KETUA: 'Ketua Pembina Taruna',
    WAKIL_KETUA: 'Wakil Ketua / Operasional',
    SEKRETARIS: 'Sekretaris & Administrasi',
    BENDAHARA: 'Bendahara & Logistik',
    KORLAP: 'Pelatih PBB & Korlap',
    SEKSI_DISIPLIN: 'Kedisiplinan & Tatib',
    PENGUJI_FISIK: 'Penguji Kesamaptaan',
    PEMBINA_POS: 'Pembina Posko',
  };

  // Susun Node Ketua Pembina Taruna
  const tarunaTreeNode: TopologyNodeData = {
    id: tarunaNode ? `node-KETUA_PEMBINA_TARUNA-${tarunaNode.id}` : 'virtual-taruna-ketua',
    label: 'Ketua Pembina Taruna',
    subLabel: tarunaHead ? tarunaHead.name : 'Belum diisi',
    type: 'STRUCT' as any,
    data: {
      roleCode: 'KETUA_PEMBINA_TARUNA',
      realStrukturId: tarunaNode?.id,
      realMemberId: tarunaHead?.id,
      foto: tarunaHead?.foto || null,
      isLeader: true,
      assignmentFlag: tarunaHead?.assignment_flag || 'KETUA',
      customTitle: tarunaHead?.custom_title || 'Ketua Pembina Taruna',
      isUnassigned: !tarunaHead,
      forceVertical: true,
    },
    children: [],
  };

  // Tambahkan seluruh anggota panitia/pembina ketarunaan sebagai children dinamis
  const subTarunaMembers = tarunaSortedMembers.filter((m: any) => m.id !== tarunaHead?.id);
  if (subTarunaMembers.length > 0) {
    tarunaTreeNode.children = subTarunaMembers.map((m: any, idx: number) => ({
      id: `member-taruna-${m.id}`,
      label: m.custom_title || (m.assignment_flag ? tarunaRoleLabelMap[m.assignment_flag] : null) || `Pembina Taruna ${idx + 1}`,
      subLabel: m.name,
      type: 'MEMBER' as any,
      data: {
        roleCode: m.sourceRoleCode || 'PEMBINA_TARUNA',
        realMemberId: m.id,
        realStrukturId: m.sourceStrukturId || pembinaNode?.id || tarunaNode?.id,
        foto: m.foto || null,
        assignmentFlag: m.assignment_flag,
        customTitle: m.custom_title,
        details: cleanDetails(m.details),
      },
    }));
  }

  // 4. Mitra Kesiswaan: Pembina OSIS (dari PEMBINA_ESKUL yang memiliki unit OSIS)
  const eskulNodes = data['PEMBINA_ESKUL'] || [];
  const osisNode = eskulNodes.find((n: any) =>
    (n.eskul_name && n.eskul_name.toUpperCase().includes('OSIS')) ||
    (n.nama && n.nama.toUpperCase().includes('OSIS'))
  );
  const osisSortedMembers = [...(osisNode?.members || [])].sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime());
  const osisHead = osisSortedMembers[0];

  // Node Waka Kesiswaan yang menaungi Ketua Pembina Taruna & Pembina OSIS
  const kesiswaanTreeNode: TopologyNodeData = {
    id: kesiswaanNode ? `node-KESISWAAN-${kesiswaanNode.id}` : 'virtual-kesiswaan-root',
    label: 'Waka Kesiswaan',
    subLabel: kesiswaanHead ? kesiswaanHead.name : 'Belum diisi',
    type: 'STRUCT' as any,
    data: {
      roleCode: 'KESISWAAN',
      realStrukturId: kesiswaanNode?.id,
      realMemberId: kesiswaanHead?.id,
      foto: kesiswaanHead?.foto || null,
      isUnassigned: !kesiswaanHead
    },
    children: [tarunaTreeNode]
  };

  // Jika ada slot OSIS, letakkan berdampingan dengan Ketua Pembina Taruna di bawah Kesiswaan
  if (osisNode) {
    kesiswaanTreeNode.children!.push({
      id: `node-PEMBINA_OSIS-${osisNode.id}`,
      label: 'Pembina OSIS',
      subLabel: osisHead ? osisHead.name : 'Belum diisi',
      type: 'STRUCT' as any,
      data: {
        roleCode: 'PEMBINA_ESKUL',
        realStrukturId: osisNode.id,
        realMemberId: osisHead?.id,
        foto: osisHead?.foto || null,
        jenis_kegiatan_id: osisNode.jenis_kegiatan_id,
        isUnassigned: !osisHead
      }
    });
  }

  // Jika ada Kepala Sekolah, jadikan Kepala Sekolah sebagai Root puncak
  if (kepsekNode) {
    return {
      id: `node-KEPALA_SEKOLAH-${kepsekNode.id}`,
      label: 'Kepala Sekolah',
      subLabel: kepsekHead ? kepsekHead.name : 'Belum diisi',
      type: 'STRUCT' as any,
      data: {
        roleCode: 'KEPALA_SEKOLAH',
        realStrukturId: kepsekNode.id,
        realMemberId: kepsekHead?.id,
        foto: kepsekHead?.foto || null,
        isUnassigned: !kepsekHead
      },
      children: [kesiswaanTreeNode]
    };
  }

  // Fallback: Waka Kesiswaan sebagai Root
  return kesiswaanTreeNode;
};
