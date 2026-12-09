export interface BkInstrumenDimensi {
  kode: string;
  label: string;
  deskripsi?: string;
  rekomendasi?: string;
}

export interface BkInstrumenOption {
  value: string;
  label: string;
  dimensi?: string;
  skor?: number;
}

export type BkQuestionType = 'SINGLE_CHOICE' | 'YES_NO' | 'LIKERT_4' | 'LIKERT_5';

export interface BkInstrumenQuestion {
  id: string;
  nomor: number;
  teks: string;
  tipe: BkQuestionType;
  dimensi?: string;
  options?: BkInstrumenOption[];
}

export interface BkInstrumenPresetDef {
  kode: string;
  nama: string;
  singkatan: string;
  deskripsi: string;
  tipe_scoring: 'DOMINANT_CATEGORY' | 'CHECKLIST_BURDEN' | 'LIKERT_SUM';
  kategori_config: BkInstrumenDimensi[];
  questions_json: BkInstrumenQuestion[];
}

export const BK_ASESMEN_DEFAULT_PRESETS: BkInstrumenPresetDef[] = [
  {
    kode: 'VAK',
    nama: 'Angket Gaya Belajar (V-A-K)',
    singkatan: 'V-A-K',
    deskripsi:
      'Mengidentifikasi kecenderungan modalitas belajar dominan siswa (Visual, Auditori, atau Kinestetik) sebagai acuan pembelajaran berdiferensiasi dan bimbingan belajar.',
    tipe_scoring: 'DOMINANT_CATEGORY',
    kategori_config: [
      {
        kode: 'VISUAL',
        label: 'Visual',
        deskripsi: 'Belajar paling optimal melalui penglihatan: diagram, peta konsep, warna, ilustrasi, dan catatan terstruktur.',
        rekomendasi: 'Gunakan mind-map, highlighter warna, video animasi, dan ringkasan visual saat belajar mandiri.',
      },
      {
        kode: 'AUDITORI',
        label: 'Auditori',
        deskripsi: 'Belajar paling optimal melalui pendengaran: penjelasan lisan, diskusi kelompok, podcast edukasi, dan membaca bersuara.',
        rekomendasi: 'Aktif berdiskusi, rekam rangkuman materi, atau jelaskan ulang konsep kepada teman sebaya.',
      },
      {
        kode: 'KINESTETIK',
        label: 'Kinestetik',
        deskripsi: 'Belajar paling optimal melalui praktik langsung, eksperimen, simulasi, dan aktivitas gerak.',
        rekomendasi: 'Lakukan praktik langsung/simulasi, buat catatan sambil bergerak ringan, dan terapkan jeda istirahat singkat secara berkala.',
      },
    ],
    questions_json: [
      {
        id: 'vak_1',
        nomor: 1,
        teks: 'Ketika mempelajari materi baru di kelas, cara yang paling membuat saya cepat paham adalah...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Melihat diagram, gambar, slide presentasi, atau tulisan guru di papan tulis', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Mendengarkan penjelasan guru atau berdiskusi dengan teman', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Langsung mencoba praktik, memegangnya, atau membuat simulasi sendiri', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_2',
        nomor: 2,
        teks: 'Saat mengingat kembali nomor telepon atau kata sandi baru, saya biasanya...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Membayangkan bentuk angka atau tulisannya di dalam pikiran', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Mengucapkannya berulang-ulang dengan suara pelan', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Menuliskannya di kertas atau mengetiknya langsung berulang kali', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_3',
        nomor: 3,
        teks: 'Ketika merakit perangkat baru atau mengikuti resep/petunjuk kerja, saya cenderung...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Melihat gambar skema dan ilustrasi langkah kerjanya', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Meminta seseorang membacakan atau menjelaskan langkahnya', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Langsung mencoba merangkainya sambil menebak alur kerjanya', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_4',
        nomor: 4,
        teks: 'Ketika menunggu antrean yang cukup lama, saya sering mengisi waktu dengan...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Mengamati sekitar, membaca poster, atau memperhatikan tampilan visual', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Mengobrol dengan orang di sebelah atau mendengarkan musik/podcast', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Berjalan mondar-mandir, mengetuk jari, atau menggerakkan kaki', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_5',
        nomor: 5,
        teks: 'Dalam membuat catatan pelajaran, gaya catatan saya biasanya...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Rapi dengan stabilo berwarna, bagan panah, dan kotak sorotan', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Sederhana saja karena saya lebih mengandalkan ingatan penjelasan guru', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Banyak coretan singkat atau contoh langkah kerja praktis', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_6',
        nomor: 6,
        teks: 'Saat menjelaskan arah jalan ke suatu tempat kepada teman, saya lebih suka...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Menggambarkan denah atau menunjukkannya di peta digital', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Menjelaskan patokan jalan secara lisan tahap demi tahap', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Menggunakan gerakan tangan atau langsung mengantarnya sebagian jalan', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_7',
        nomor: 7,
        teks: 'Konsentrasi belajar saya paling mudah terganggu jika kondisi sekitar...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Berantakan, pencahayaan redup, atau terlalu banyak objek bergerak di depan mata', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Berisik, ada suara obrolan keras, atau suara televisi/musik mengganggu', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Harus duduk diam terlalu lama di ruang sempit yang gerah', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_8',
        nomor: 8,
        teks: 'Ketika membaca buku cerita atau novel, bagian yang paling berkesan bagi saya adalah...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Penggambaran latar tempat, pakaian tokoh, dan suasana visualnya', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Dialog antartokoh seolah-olah terdengar jelas di telinga saya', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Adegan aksi, ketegangan emosi, dan gerakan tokohnya', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_9',
        nomor: 9,
        teks: 'Saat mempersiapkan diri menghadapi ujian praktik atau ulangan harian, saya biasa belajar dengan cara...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Membaca ulang ringkasan catatan, grafik, dan kartu hafalan visual', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Membaca materi keras-keras atau belajar bersama sambil tanya jawab lisan', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Mengerjakan latihan soal praktik atau membuat simulasi nyata', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_10',
        nomor: 10,
        teks: 'Di waktu luang, aktivitas hiburan yang paling sering saya pilih adalah...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Menonton film/video visual, menggambar, desain, atau fotografi', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Mendengarkan lagu, bernyanyi, atau mendengarkan cerita audio', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Berolahraga, merakit sesuatu, berkebun, atau aktivitas fisik luar ruang', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_11',
        nomor: 11,
        teks: 'Ketika bertemu orang baru setelah sekian lama, hal yang paling mudah saya ingat tentang dirinya adalah...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Wajah, penampilan, dan ciri fisiknya meskipun kadang lupa namanya', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Namanya atau ciri khas suara dan hal yang pernah ia ucapkan', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Kejadian atau aktivitas yang pernah kami lakukan bersama', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_12',
        nomor: 12,
        teks: 'Ketika berbicara dengan teman, tempo dan gaya bahasa tubuh saya cenderung...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Berbicara cukup cepat sambil membayangkan gambaran topik yang dibahas', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Berbicara dengan intonasi berirama dan suka memilih kata yang terdengar pas', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Banyak menggerakkan tangan atau gestur tubuh saat bercerita', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_13',
        nomor: 13,
        teks: 'Jika guru memberikan tugas proyek kelompok, peran yang paling saya sukai adalah...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Membuat desain poster, slide presentasi, atau merapikan tampilan laporan', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Menjadi juru bicara/presenter yang menjelaskan hasil ke audiens', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Menyiapkan alat, merakit produk fisik, atau mengerjakan uji coba lapangan', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_14',
        nomor: 14,
        teks: 'Ketika merasa bingung memahami sebuah istilah asing, saya akan langsung mengerti jika...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Melihat ilustrasi visual atau contoh penggunaannya dalam bentuk bagan', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Mendengar seseorang memberikan analogi lisan yang sederhana', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Melihat demonstrasi nyata atau mempraktikkannya langsung', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
      {
        id: 'vak_15',
        nomor: 15,
        teks: 'Posisi belajar yang paling membuat saya betah dan fokus saat di rumah adalah...',
        tipe: 'SINGLE_CHOICE',
        options: [
          { value: 'A', label: 'Di meja belajar yang rapi, terang, dan tertata bersih', dimensi: 'VISUAL', skor: 1 },
          { value: 'B', label: 'Sambil membaca bersuara pelan atau memutar instrumental lembut', dimensi: 'AUDITORI', skor: 1 },
          { value: 'C', label: 'Bebas berpindah tempat, kadang duduk di lantai atau diselingi peregangan', dimensi: 'KINESTETIK', skor: 1 },
        ],
      },
    ],
  },
  {
    kode: 'AKPD',
    nama: 'AKPD (Angket Kebutuhan Peserta Didik)',
    singkatan: 'AKPD',
    deskripsi:
      'Memetakan prioritas kebutuhan layanan Bimbingan dan Konseling pada 4 bidang utama (Pribadi, Sosial, Belajar, dan Karir) untuk menyusun program BK yang tepat sasaran.',
    tipe_scoring: 'DOMINANT_CATEGORY',
    kategori_config: [
      {
        kode: 'PRIBADI',
        label: 'Bidang Pribadi',
        deskripsi: 'Kebutuhan pengelolaan emosi, kepercayaan diri, ibadah, dan kesadaran diri siswa.',
        rekomendasi: 'Jadwalkan bimbingan klasikal/konseling pengembangan kepercayaan diri & regulasi emosi.',
      },
      {
        kode: 'SOSIAL',
        label: 'Bidang Sosial',
        deskripsi: 'Kebutuhan keterampilan berkomunikasi, adaptasi teman sebaya, dan etika pergaulan sehat.',
        rekomendasi: 'Fasilitasi bimbingan kelompok komunikasi asertif, anti-perundungan, dan kerja sama tim.',
      },
      {
        kode: 'BELAJAR',
        label: 'Bidang Belajar',
        deskripsi: 'Kebutuhan strategi belajar efektif, manajemen waktu, persiapan ujian, dan motivasi belajar.',
        rekomendasi: 'Berikan layanan penguasaan konten teknik belajar, manajemen waktu, dan klinik akademik.',
      },
      {
        kode: 'KARIR',
        label: 'Bidang Karir',
        deskripsi: 'Kebutuhan perencanaan masa depan, pilihan jurusan/studi lanjut, dunia kerja, dan wirausaha.',
        rekomendasi: 'Berikan layanan informasi karir, pemetaan bakat-minat, serta konseling perencanaan pasca-lulus.',
      },
    ],
    questions_json: [
      { id: 'akpd_1', nomor: 1, teks: 'Saya sering merasa kurang percaya diri ketika tampil di depan kelas atau orang banyak.', tipe: 'YES_NO', dimensi: 'PRIBADI' },
      { id: 'akpd_2', nomor: 2, teks: 'Saya kadang kesulitan mengendalikan emosi marah, cemas, atau kecewa saat menghadapi masalah.', tipe: 'YES_NO', dimensi: 'PRIBADI' },
      { id: 'akpd_3', nomor: 3, teks: 'Saya merasa belum sepenuhnya memahami kelebihan dan kekurangan diri saya sendiri.', tipe: 'YES_NO', dimensi: 'PRIBADI' },
      { id: 'akpd_4', nomor: 4, teks: 'Saya terkadang merasa malas atau menunda-nunda kewajiban ibadah dan hidup disiplin.', tipe: 'YES_NO', dimensi: 'PRIBADI' },
      { id: 'akpd_5', nomor: 5, teks: 'Saya memendam masalah pribadi karena merasa tidak tahu harus bercerita kepada siapa.', tipe: 'YES_NO', dimensi: 'PRIBADI' },

      { id: 'akpd_6', nomor: 6, teks: 'Saya merasa canggung atau sulit memulai pembicaraan saat berada di lingkungan teman baru.', tipe: 'YES_NO', dimensi: 'SOSIAL' },
      { id: 'akpd_7', nomor: 7, teks: 'Saya terkadang bingung cara menolak ajakan teman yang kurang baik tanpa menyakiti perasaannya.', tipe: 'YES_NO', dimensi: 'SOSIAL' },
      { id: 'akpd_8', nomor: 8, teks: 'Saya pernah merasa dikucilkan atau kurang nyaman dengan dinamika pertemanan di kelas.', tipe: 'YES_NO', dimensi: 'SOSIAL' },
      { id: 'akpd_9', nomor: 9, teks: 'Saya ingin lebih memahami etika bermedia sosial dan komunikasi yang sehat dengan orang tua maupun guru.', tipe: 'YES_NO', dimensi: 'SOSIAL' },
      { id: 'akpd_10', nomor: 10, teks: 'Saya kesulitan bekerja sama secara kompak ketika mendapat tugas kelompok di kelas.', tipe: 'YES_NO', dimensi: 'SOSIAL' },

      { id: 'akpd_11', nomor: 11, teks: 'Saya belum menemukan cara belajar mandiri yang efektif sehingga cepat lupa materi pelajaran.', tipe: 'YES_NO', dimensi: 'BELAJAR' },
      { id: 'akpd_12', nomor: 12, teks: 'Saya sering menunda mengerjakan tugas hingga mendekati tenggat waktu (prokrastinasi).', tipe: 'YES_NO', dimensi: 'BELAJAR' },
      { id: 'akpd_13', nomor: 13, teks: 'Saya kesulitan membagi waktu antara belajar, bermain gawai, dan aktivitas ekstrakurikuler.', tipe: 'YES_NO', dimensi: 'BELAJAR' },
      { id: 'akpd_14', nomor: 14, teks: 'Saya merasa cemas atau gugup berlebihan setiap kali akan menghadapi ulangan atau ujian.', tipe: 'YES_NO', dimensi: 'BELAJAR' },
      { id: 'akpd_15', nomor: 15, teks: 'Saya merasa sulit berkonsentrasi pada mata pelajaran tertentu karena belum melihat manfaatnya.', tipe: 'YES_NO', dimensi: 'BELAJAR' },

      { id: 'akpd_16', nomor: 16, teks: 'Saya masih bingung menentukan rencana studi lanjut (kuliah) atau jalur pekerjaan setelah lulus sekolah.', tipe: 'YES_NO', dimensi: 'KARIR' },
      { id: 'akpd_17', nomor: 17, teks: 'Saya belum mengetahui jenis profesi atau bidang industri yang paling sesuai dengan bakat dan minat saya.', tipe: 'YES_NO', dimensi: 'KARIR' },
      { id: 'akpd_18', nomor: 18, teks: 'Saya membutuhkan informasi beasiswa, jalur masuk perguruan tinggi, atau lowongan kerja/magang DUDI.', tipe: 'YES_NO', dimensi: 'KARIR' },
      { id: 'akpd_19', nomor: 19, teks: 'Saya ingin belajar cara menyusun portofolio, CV, dan kesiapan menghadapi wawancara kerja/PKL.', tipe: 'YES_NO', dimensi: 'KARIR' },
      { id: 'akpd_20', nomor: 20, teks: 'Pilihan rencana karir saya belum sepenuhnya selaras dengan harapan orang tua sehingga butuh arahan.', tipe: 'YES_NO', dimensi: 'KARIR' },
    ],
  },
  {
    kode: 'RIASEC',
    nama: 'Kuesioner Minat Karir (RIASEC)',
    singkatan: 'RIASEC',
    deskripsi:
      'Instrumen pemetaan minat karir berbasis teori John Holland (Realistic, Investigative, Artistic, Social, Enterprising, Conventional) untuk menentukan kode 3-huruf minat karir siswa.',
    tipe_scoring: 'DOMINANT_CATEGORY',
    kategori_config: [
      {
        kode: 'R',
        label: 'Realistic (Praktis/Teknis)',
        deskripsi: 'Menyukai aktivitas teknis, mesin, otomotif, elektronik, bengkel, alat kerja, dan kegiatan lapangan.',
        rekomendasi: 'Arahkan pada bidang teknik, otomotif, rekayasa perangkat keras, konstruksi, atau agribisnis.',
      },
      {
        kode: 'I',
        label: 'Investigative (Analitis/Sains)',
        deskripsi: 'Menyukai riset, analisis data, eksperimen, pemecahan masalah logis, dan pemrograman/sains.',
        rekomendasi: 'Arahkan pada bidang sains, riset, informatika, kesehatan/medis, atau rekayasa analisis.',
      },
      {
        kode: 'A',
        label: 'Artistic (Kreatif/Desain)',
        deskripsi: 'Menyukai ekspresi kreatif, desain visual, fotografi, musik, penulisan konten, dan seni rupa.',
        rekomendasi: 'Arahkan pada bidang DKV, multimedia, arsitektur, seni pertunjukan, atau industri kreatif digital.',
      },
      {
        kode: 'S',
        label: 'Social (Sosial/Pelayanan)',
        deskripsi: 'Menyukai kegiatan membantu, mengajar, membimbing, bekerja sama dengan banyak orang, dan konseling.',
        rekomendasi: 'Arahkan pada bidang pendidikan, psikologi, keperawatan, layanan publik, atau SDM.',
      },
      {
        kode: 'E',
        label: 'Enterprising (Kepemimpinan/Bisnis)',
        deskripsi: 'Menyukai memimpin tim, negosiasi, pemasaran, presentasi persuasif, dan berwirausaha.',
        rekomendasi: 'Arahkan pada bidang kewirausahaan, manajemen bisnis, pemasaran digital, atau manajemen proyek.',
      },
      {
        kode: 'C',
        label: 'Conventional (Terstruktur/Administrasi)',
        deskripsi: 'Menyukai keteraturan, pengelolaan data, akuntansi, arsip digital, pembukuan, dan SOP yang jelas.',
        rekomendasi: 'Arahkan pada bidang akuntansi, administrasi perkantoran, perbankan, audit, atau manajemen data.',
      },
    ],
    questions_json: [
      { id: 'ria_1', nomor: 1, teks: 'Saya senang membongkar, merawat, atau memperbaiki peralatan elektronik, mesin, atau kendaraan.', tipe: 'LIKERT_4', dimensi: 'R' },
      { id: 'ria_2', nomor: 2, teks: 'Saya lebih menyukai pekerjaan lapangan atau bengkel kerja dibandingkan duduk terus di depan meja administrasi.', tipe: 'LIKERT_4', dimensi: 'R' },
      { id: 'ria_3', nomor: 3, teks: 'Saya tertarik mengoperasikan perangkat teknis, jaringan, atau mesin produksi secara langsung.', tipe: 'LIKERT_4', dimensi: 'R' },

      { id: 'ria_4', nomor: 4, teks: 'Saya menikmati proses menganalisis teka-teki logika, rumus, atau mencari akar penyebab suatu masalah.', tipe: 'LIKERT_4', dimensi: 'I' },
      { id: 'ria_5', nomor: 5, teks: 'Saya senang membaca atau menonton konten seputar penemuan ilmiah, teknologi baru, atau eksperimen laboratorium.', tipe: 'LIKERT_4', dimensi: 'I' },
      { id: 'ria_6', nomor: 6, teks: 'Saya suka menguji hipotesis atau mengevaluasi data untuk memastikan kebenaran suatu fakta.', tipe: 'LIKERT_4', dimensi: 'I' },

      { id: 'ria_7', nomor: 7, teks: 'Saya gemar membuat karya kreatif seperti desain poster, video editing, fotografi, atau menggambar.', tipe: 'LIKERT_4', dimensi: 'A' },
      { id: 'ria_8', nomor: 8, teks: 'Saya merasa lebih bersemangat jika diberi kebebasan berimajinasi tanpa aturan bentuk yang terlalu kaku.', tipe: 'LIKERT_4', dimensi: 'A' },
      { id: 'ria_9', nomor: 9, teks: 'Saya memiliki ketertarikan pada musik, seni peran, tata busana, atau penulisan cerita kreatif.', tipe: 'LIKERT_4', dimensi: 'A' },

      { id: 'ria_10', nomor: 10, teks: 'Saya merasa bahagia ketika dapat membantu teman memahami pelajaran atau mendengarkan keluh kesahnya.', tipe: 'LIKERT_4', dimensi: 'S' },
      { id: 'ria_11', nomor: 11, teks: 'Saya senang terlibat dalam kegiatan sosial, relawan sekolah, PMR, atau bakti masyarakat.', tipe: 'LIKERT_4', dimensi: 'S' },
      { id: 'ria_12', nomor: 12, teks: 'Saya tertarik bekerja di lingkungan yang berfokus pada layanan pendidikan, kesehatan, atau pembinaan manusia.', tipe: 'LIKERT_4', dimensi: 'S' },

      { id: 'ria_13', nomor: 13, teks: 'Saya percaya diri menjadi ketua panitia, koordinator tim, atau pembicara yang meyakinkan orang lain.', tipe: 'LIKERT_4', dimensi: 'E' },
      { id: 'ria_14', nomor: 14, teks: 'Saya tertarik mencoba peluang bisnis, berjualan produk, atau mempromosikan ide usaha baru.', tipe: 'LIKERT_4', dimensi: 'E' },
      { id: 'ria_15', nomor: 15, teks: 'Saya tertantang oleh target pencapaian, negosiasi, dan manajemen proyek tim.', tipe: 'LIKERT_4', dimensi: 'E' },

      { id: 'ria_16', nomor: 16, teks: 'Saya teliti dalam mencatat data angka, membuat tabel spreadsheet, dan menyusun arsip secara rapi.', tipe: 'LIKERT_4', dimensi: 'C' },
      { id: 'ria_17', nomor: 17, teks: 'Saya nyaman bekerja mengikuti prosedur/SOP yang jelas dan jadwal yang terstruktur.', tipe: 'LIKERT_4', dimensi: 'C' },
      { id: 'ria_18', nomor: 18, teks: 'Saya tertarik mengelola pembukuan keuangan, administrasi surat-menyurat, atau tata kelola basis data.', tipe: 'LIKERT_4', dimensi: 'C' },
    ],
  },
  {
    kode: 'DCM',
    nama: 'DCM (Daftar Cek Masalah)',
    singkatan: 'DCM',
    deskripsi:
      'Instrumen identifikasi dini untuk mengukur beban dan peta sebaran masalah siswa pada aspek Pribadi, Keluarga, Sosial, Belajar, dan Masa Depan.',
    tipe_scoring: 'CHECKLIST_BURDEN',
    kategori_config: [
      { kode: 'PRIBADI', label: 'Kesehatan & Pribadi' },
      { kode: 'KELUARGA', label: 'Kehidupan Keluarga' },
      { kode: 'SOSIAL', label: 'Hubungan Sosial' },
      { kode: 'BELAJAR', label: 'Aktivitas Belajar' },
      { kode: 'MASA_DEPAN', label: 'Masa Depan & Ekonomi' },
    ],
    questions_json: [
      { id: 'dcm_1', nomor: 1, teks: 'Sering merasa lelah fisik, kurang tidur, atau pusing saat mengikuti pelajaran di sekolah.', tipe: 'YES_NO', dimensi: 'PRIBADI' },
      { id: 'dcm_2', nomor: 2, teks: 'Sering merasa cemas, sedih tanpa alasan jelas, atau kehilangan semangat beraktivitas.', tipe: 'YES_NO', dimensi: 'PRIBADI' },
      { id: 'dcm_3', nomor: 3, teks: 'Merasa rendah diri dengan kondisi fisik atau kemampuan pribadi dibandingkan teman sebaya.', tipe: 'YES_NO', dimensi: 'PRIBADI' },
      { id: 'dcm_4', nomor: 4, teks: 'Sulit menghentikan kebiasaan buruk yang mengganggu produktivitas harian.', tipe: 'YES_NO', dimensi: 'PRIBADI' },

      { id: 'dcm_5', nomor: 5, teks: 'Komunikasi dengan orang tua di rumah kurang harmonis atau sering terjadi salah paham.', tipe: 'YES_NO', dimensi: 'KELUARGA' },
      { id: 'dcm_6', nomor: 6, teks: 'Suasana rumah terasa kurang mendukung atau terlalu bising saat saya perlu belajar.', tipe: 'YES_NO', dimensi: 'KELUARGA' },
      { id: 'dcm_7', nomor: 7, teks: 'Merasa tertekan oleh tuntutan atau konflik internal yang terjadi di dalam keluarga.', tipe: 'YES_NO', dimensi: 'KELUARGA' },
      { id: 'dcm_8', nomor: 8, teks: 'Tanggung jawab pekerjaan rumah tangga menyita waktu istirahat dan belajar saya.', tipe: 'YES_NO', dimensi: 'KELUARGA' },

      { id: 'dcm_9', nomor: 9, teks: 'Merasa kesulitan memiliki teman dekat yang bisa dipercaya di sekolah.', tipe: 'YES_NO', dimensi: 'SOSIAL' },
      { id: 'dcm_10', nomor: 10, teks: 'Pernah mengalami ejekan, intimidasi, atau perlakuan kurang menyenangkan dari teman.', tipe: 'YES_NO', dimensi: 'SOSIAL' },
      { id: 'dcm_11', nomor: 11, teks: 'Sering terbawa pengaruh lingkungan pergaulan yang kurang baik meski hati kecil menolaknya.', tipe: 'YES_NO', dimensi: 'SOSIAL' },
      { id: 'dcm_12', nomor: 12, teks: 'Merasa canggung berinteraksi atau menyampaikan pendapat kepada guru di kelas.', tipe: 'YES_NO', dimensi: 'SOSIAL' },

      { id: 'dcm_13', nomor: 13, teks: 'Nilai pada beberapa mata pelajaran mengalami penurunan dan sulit mengejar ketertinggalan.', tipe: 'YES_NO', dimensi: 'BELAJAR' },
      { id: 'dcm_14', nomor: 14, teks: 'Sulit memahami materi yang dijelaskan guru meskipun sudah mencoba memperhatikan.', tipe: 'YES_NO', dimensi: 'BELAJAR' },
      { id: 'dcm_15', nomor: 15, teks: 'Kecanduan gawai/game online sehingga jam belajar dan tidur berkurang drastis.', tipe: 'YES_NO', dimensi: 'BELAJAR' },
      { id: 'dcm_16', nomor: 16, teks: 'Kurang memiliki fasilitas penunjang belajar (buku, kuota, atau perangkat) yang memadai.', tipe: 'YES_NO', dimensi: 'BELAJAR' },

      { id: 'dcm_17', nomor: 17, teks: 'Merasa khawatir dengan kondisi ekonomi keluarga terkait kelangsungan biaya pendidikan.', tipe: 'YES_NO', dimensi: 'MASA_DEPAN' },
      { id: 'dcm_18', nomor: 18, teks: 'Tidak memiliki gambaran jelas akan bekerja atau melanjutkan ke mana setelah lulus nanti.', tipe: 'YES_NO', dimensi: 'MASA_DEPAN' },
      { id: 'dcm_19', nomor: 19, teks: 'Merasa jurusan atau bidang studi yang dijalani saat ini tidak sesuai minat pribadi.', tipe: 'YES_NO', dimensi: 'MASA_DEPAN' },
      { id: 'dcm_20', nomor: 20, teks: 'Memiliki keinginan bekerja sambil sekolah karena kebutuhan mendesak sehingga waktu terbagi.', tipe: 'YES_NO', dimensi: 'MASA_DEPAN' },
    ],
  },
  {
    kode: 'PEMINATAN_LANJUTAN',
    nama: 'Angket Peminatan Melanjutkan (Kuliah / Kerja / Wirausaha)',
    singkatan: 'BMW / Peminatan',
    deskripsi:
      'Instrumen pemetaan rencana pasca-kelulusan siswa (Kuliah/PTN, Sekolah Kedinasan, Bekerja di Industri, atau Wirausaha) untuk mendukung seleksi SNBP Eligible dan konseling karir BK.',
    tipe_scoring: 'DOMINANT_CATEGORY',
    kategori_config: [
      {
        kode: 'KULIAH',
        label: 'Melanjutkan Kuliah (PTN / PTS)',
        deskripsi: 'Siswa memiliki motivasi kuat untuk melanjutkan pendidikan ke Perguruan Tinggi melalui jalur SNBP, SNBT, atau Mandiri.',
        rekomendasi: 'Prioritaskan pendampingan pemilihan PTN/Prodi yang selaras dengan nilai rapor dan profil RIASEC.',
      },
      {
        kode: 'KEDINASAN',
        label: 'Sekolah Kedinasan / Abdi Negara',
        deskripsi: 'Siswa berminat melanjutkan ke perguruan tinggi kedinasan, TNI/Polri, atau jalur ikatan dinas.',
        rekomendasi: 'Konfirmasi apakah tetap mengikuti SNBP atau fokus persiapan tes kedinasan; siapkan pembinaan fisik dan akademik.',
      },
      {
        kode: 'BEKERJA',
        label: 'Langsung Bekerja (DUDI)',
        deskripsi: 'Siswa berencana langsung memasuki dunia usaha/industri setelah lulus sekolah.',
        rekomendasi: 'Apabila masuk kuota Eligible SNBP, segera lakukan konseling konfirmasi minat atau pengunduran diri agar kuota dapat dialihkan.',
      },
      {
        kode: 'WIRAUSAHA',
        label: 'Wirausaha Mandiri',
        deskripsi: 'Siswa berencana merintis atau mengembangkan usaha mandiri setelah lulus sekolah.',
        rekomendasi: 'Arahkan ke program inkubasi kewirausahaan/BKK serta konfirmasi kesediaan mengikuti SNBP bila masuk kuota.',
      },
    ],
    questions_json: [
      { id: 'pmn_1', nomor: 1, teks: 'Saya menargetkan untuk langsung kuliah di Perguruan Tinggi (PTN/PTS) setelah lulus.', tipe: 'LIKERT_4', dimensi: 'KULIAH' },
      { id: 'pmn_2', nomor: 2, teks: 'Orang tua/keluarga mendukung penuh biaya dan rencana saya untuk melanjutkan kuliah.', tipe: 'LIKERT_4', dimensi: 'KULIAH' },
      { id: 'pmn_3', nomor: 3, teks: 'Saya bersedia mengikuti seleksi SNBP/SNBT dan menjaga konsistensi nilai rapor serta portofolio.', tipe: 'LIKERT_4', dimensi: 'KULIAH' },

      { id: 'pmn_4', nomor: 4, teks: 'Saya tertarik mendaftar ke Sekolah Kedinasan (STAN, IPDN, STIS, Poltek, atau TNI/Polri) setelah lulus.', tipe: 'LIKERT_4', dimensi: 'KEDINASAN' },
      { id: 'pmn_5', nomor: 5, teks: 'Saya rutin mempersiapkan diri untuk tes seleksi kedinasan (SKD, kesamaptaan, atau psikotes).', tipe: 'LIKERT_4', dimensi: 'KEDINASAN' },
      { id: 'pmn_6', nomor: 6, teks: 'Karier dengan ikatan dinas atau pengabdian negara merupakan pilihan utama saya dibanding kuliah reguler.', tipe: 'LIKERT_4', dimensi: 'KEDINASAN' },

      { id: 'pmn_7', nomor: 7, teks: 'Saya berencana langsung bekerja di perusahaan/industri segera setelah lulus sekolah.', tipe: 'LIKERT_4', dimensi: 'BEKERJA' },
      { id: 'pmn_8', nomor: 8, teks: 'Saya lebih memprioritaskan memperoleh penghasilan sendiri melalui kerja dibanding kuliah penuh waktu.', tipe: 'LIKERT_4', dimensi: 'BEKERJA' },
      { id: 'pmn_9', nomor: 9, teks: 'Pengalaman praktik/kompetensi keahlian saya sudah siap digunakan untuk melamar kerja melalui BKK/DUDI.', tipe: 'LIKERT_4', dimensi: 'BEKERJA' },

      { id: 'pmn_10', nomor: 10, teks: 'Saya memiliki rencana konkret untuk membuka atau melanjutkan usaha/bisnis sendiri setelah lulus.', tipe: 'LIKERT_4', dimensi: 'WIRAUSAHA' },
      { id: 'pmn_11', nomor: 11, teks: 'Saya lebih tertarik membangun usaha mandiri atau proyek kreatif daripada bekerja sebagai karyawan.', tipe: 'LIKERT_4', dimensi: 'WIRAUSAHA' },
      { id: 'pmn_12', nomor: 12, teks: 'Saya sudah memiliki gambaran produk/jasa dan modal/jaringan awal untuk berwirausaha.', tipe: 'LIKERT_4', dimensi: 'WIRAUSAHA' },
    ],
  },
];
