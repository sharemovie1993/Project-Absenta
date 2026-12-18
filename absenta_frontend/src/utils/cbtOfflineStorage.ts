/**
 * IndexedDB Offline-First Storage Engine for CBT Exam Room
 * Menjamin 3.000 siswa dapat menjawab soal secara instan (<1ms) dan jawaban tersimpan lokal
 * meski koneksi internet/WiFi sekolah mengalami drop sementara.
 */

const DB_NAME = 'absenta_cbt_db';
const DB_VERSION = 2;
const STORE_NAME = 'exam_answers';
const STORE_BUNDLES = 'encrypted_bundles';

export interface EncryptedExamBundleRecord {
  jadwal_id: string;
  bank_soal_id: string;
  nama_sesi: string;
  total_soal: number;
  bundle_hash: string;
  alg: string;
  iv_b64: string;
  payload_b64: string;
  saved_at: number;
}

export interface LocalAnswerRecord {
  id: string; // `${jadwalId}_${siswaId}_${soalId}`
  jadwal_id: string;
  siswa_id: string;
  soal_id: string;
  jawaban_siswa: string;
  is_ragu: boolean;
  timestamp: number;
  durasi_detik?: number;
  revisit_count?: number;
  is_synced: boolean;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB tidak didukung pada browser ini'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event: any) => {
      const db: IDBDatabase = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('jadwal_siswa', ['jadwal_id', 'siswa_id'], { unique: false });
        store.createIndex('is_synced', 'is_synced', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_BUNDLES)) {
        db.createObjectStore(STORE_BUNDLES, { keyPath: 'jadwal_id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const cbtOfflineStorage = {
  /**
   * Menyimpan jawaban ke IndexedDB lokal secara instan (<1ms)
   */
  async saveAnswer(
    jadwalId: string,
    siswaId: string,
    soalId: string,
    jawaban: string,
    isRagu: boolean,
    durasiDetik?: number,
    revisitCount?: number
  ): Promise<void> {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      const record: LocalAnswerRecord = {
        id: `${jadwalId}_${siswaId}_${soalId}`,
        jadwal_id: jadwalId,
        siswa_id: siswaId,
        soal_id: soalId,
        jawaban_siswa: jawaban,
        is_ragu: isRagu,
        timestamp: Date.now(),
        durasi_detik: durasiDetik,
        revisit_count: revisitCount,
        is_synced: false,
      };

      store.put(record);

      return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      // Fallback ke localStorage jika IndexedDB bermasalah
      try {
        const key = `cbt_ans_${jadwalId}_${siswaId}_${soalId}`;
        localStorage.setItem(key, JSON.stringify({ jawaban, isRagu, timestamp: Date.now() }));
      } catch { /* abaikan: penyimpanan opsional */ }
    }
  },

  /**
   * Mengambil semua jawaban yang tersimpan lokal untuk jadwal & siswa tertentu
   */
  async getAllAnswers(jadwalId: string, siswaId: string): Promise<LocalAnswerRecord[]> {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('jadwal_siswa');
      const request = index.getAll(IDBKeyRange.only([jadwalId, siswaId]));

      return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    } catch {
      return [];
    }
  },

  /**
   * Menandai jawaban sebagai tersinkronisasi ke server
   */
  async markAnswersSynced(jadwalId: string, siswaId: string): Promise<void> {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('jadwal_siswa');
      const request = index.openCursor(IDBKeyRange.only([jadwalId, siswaId]));

      request.onsuccess = (event: any) => {
        const cursor: IDBCursorWithValue = event.target.result;
        if (cursor) {
          const updated = { ...cursor.value, is_synced: true };
          cursor.update(updated);
          cursor.continue();
        }
      };
    } catch { /* abaikan: penyimpanan opsional */ }
  },

  /**
   * Membersihkan data sesi ujian setelah ujian berhasil diserahkan
   */
  async clearSession(jadwalId: string, siswaId: string): Promise<void> {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('jadwal_siswa');
      const request = index.openCursor(IDBKeyRange.only([jadwalId, siswaId]));

      request.onsuccess = (event: any) => {
        const cursor: IDBCursorWithValue = event.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
    } catch { /* abaikan: penyimpanan opsional */ }
  },

  /**
   * Cek dukungan Web Crypto API (memerlukan HTTPS / secure context) dan IndexedDB
   */
  isEncryptedPrefetchSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      Boolean(window.indexedDB) &&
      Boolean(window.crypto?.subtle) &&
      window.isSecureContext !== false
    );
  },

  async saveEncryptedBundle(bundle: Omit<EncryptedExamBundleRecord, 'saved_at'>): Promise<boolean> {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_BUNDLES, 'readwrite');
      const store = tx.objectStore(STORE_BUNDLES);
      store.put({ ...bundle, saved_at: Date.now() });
      return new Promise((resolve) => {
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch {
      return false;
    }
  },

  async getEncryptedBundle(jadwalId: string): Promise<EncryptedExamBundleRecord | null> {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_BUNDLES, 'readonly');
      const store = tx.objectStore(STORE_BUNDLES);
      const req = store.get(jadwalId);
      return new Promise((resolve) => {
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  },

  async getAllEncryptedBundleJadwalIds(): Promise<string[]> {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_BUNDLES, 'readonly');
      const store = tx.objectStore(STORE_BUNDLES);
      const req = store.getAllKeys();
      return new Promise((resolve) => {
        req.onsuccess = () => resolve((req.result as string[]) || []);
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  },

  async decryptBundleQuestions(
    bundle: EncryptedExamBundleRecord,
    keyB64: string,
    shuffleOpts?: {
      siswaId?: string;
      shuffleQuestions?: boolean;
      shuffleOptions?: boolean;
    }
  ): Promise<any[] | null> {
    try {
      if (!this.isEncryptedPrefetchSupported()) return null;
      const keyBytes = base64ToUint8Array(keyB64);
      const ivBytes = base64ToUint8Array(bundle.iv_b64);
      const payloadBytes = base64ToUint8Array(bundle.payload_b64);

      const cryptoKey = await window.crypto.subtle.importKey(
        'raw',
        keyBytes.buffer as ArrayBuffer,
        { name: 'AES-GCM' },
        false,
        ['decrypt']
      );
      const decryptedBuf = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: ivBytes.buffer as ArrayBuffer },
        cryptoKey,
        payloadBytes.buffer as ArrayBuffer
      );
      const jsonText = new TextDecoder().decode(decryptedBuf);
      let soalList: any[] = JSON.parse(jsonText);

      const siswaId = shuffleOpts?.siswaId;
      if (siswaId) {
        if (shuffleOpts?.shuffleQuestions !== false && soalList.length > 1) {
          soalList = seededShuffle(soalList, `${siswaId}:${bundle.jadwal_id}:questions`);
        }
        if (shuffleOpts?.shuffleOptions !== false) {
          soalList = soalList.map((s) => {
            const jenis = String(s.jenis_soal || 'PG').toUpperCase();
            if ((jenis === 'PG' || jenis === 'PG_KOMPLEKS') && Array.isArray(s.opsi_jawaban_json) && s.opsi_jawaban_json.length > 1) {
              return { ...s, opsi_jawaban_json: seededShuffle(s.opsi_jawaban_json, `${siswaId}:${s.id}:options`) };
            }
            if (
              jenis === 'MENJODOHKAN' &&
              s.opsi_jawaban_json &&
              typeof s.opsi_jawaban_json === 'object' &&
              !Array.isArray(s.opsi_jawaban_json) &&
              Array.isArray(s.opsi_jawaban_json.pasangan) &&
              s.opsi_jawaban_json.pasangan.length > 1
            ) {
              return {
                ...s,
                opsi_jawaban_json: {
                  ...s.opsi_jawaban_json,
                  pasangan: seededShuffle(s.opsi_jawaban_json.pasangan, `${siswaId}:${s.id}:matching_right`),
                },
              };
            }
            return s;
          });
        }
      }
      return soalList;
    } catch {
      return null;
    }
  },

  /**
   * Silent background pre-fetch bundel terenkripsi untuk daftar jadwal siswa (shared helper)
   */
  async prefetchEncryptedExamBundles(
    exams: Array<{ id: string; status_peserta?: string | null; status?: string | null; status_jadwal?: string | null }>,
    fetchBundleFn: (jadwalId: string) => Promise<Omit<EncryptedExamBundleRecord, 'saved_at'>>,
    shouldCancel?: () => boolean
  ): Promise<Record<string, string>> {
    const hashes: Record<string, string> = {};
    if (!this.isEncryptedPrefetchSupported() || !exams || exams.length === 0) return hashes;

    for (const exam of exams) {
      if (shouldCancel?.()) break;
      const st = exam.status || exam.status_jadwal;
      if (exam.status_peserta === 'FINISHED' || st === 'COMPLETED' || st === 'ARCHIVED') continue;
      try {
        const existing = await this.getEncryptedBundle(exam.id);
        if (existing?.bundle_hash) {
          hashes[exam.id] = existing.bundle_hash;
          continue;
        }
        const bundle = await fetchBundleFn(exam.id);
        if (shouldCancel?.()) break;
        if (bundle?.payload_b64 && bundle?.bundle_hash) {
          const saved = await this.saveEncryptedBundle(bundle);
          if (saved) hashes[exam.id] = bundle.bundle_hash;
        }
      } catch {
        // Abaikan diam-diam jika bank soal belum PUBLISHED atau koneksi lemah
      }
    }
    return hashes;
  },
};

function base64ToUint8Array(b64: string): Uint8Array {
  const binStr = window.atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch: number; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

function mulberry32(a: number): () => number {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(array: T[], seedStr: string): T[] {
  if (!array || array.length <= 1) return array ? [...array] : [];
  const seed = cyrb53(seedStr);
  const rand = mulberry32(seed);
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
