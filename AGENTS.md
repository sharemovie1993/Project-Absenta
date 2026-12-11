---
description: Aturan kerja wajib di seluruh repositori Project Absenta (audit SSOT anti-parsial dan protokol staging)
---

# Aturan Kerja Proyek Absenta

Aturan ini berlaku untuk seluruh direktori di bawah `Project Absenta` (`absenta_backend`, `absenta_frontend`, `absenta_android_new`, dan modul lainnya).

## 1. Audit Jalur Paralel & Penyatuan SSOT (Anti-Parsial)

Karena codebase Absenta tumbuh organik, satu aturan bisnis yang sama sering memiliki jalur paralel di beberapa modul atau query SQL mentah. Setiap perubahan yang menyentuh **aturan bisnis, kalkulasi/agregasi data (presensi, nilai, rekap, poin, dll.), otorisasi/RBAC, atau perilaku lintas modul** **WAJIB** mengikuti langkah berikut:

1. **Audit Menyeluruh Sebelum Edit**: Telusuri seluruh repositori (service backend, query SQL mentah/`$queryRaw`, dan komponen frontend) untuk menemukan semua tempat yang menghitung atau memproses aturan tersebut — jangan berhenti hanya di file atau layar yang dilaporkan pengguna.
2. **Pusatkan ke Single Source of Truth (SSOT)**: Satukan logika ke satu engine/helper domain (misalnya `AttendanceRuleEngine`) dan arahkan semua pemanggil ke sana. Untuk query SQL agregasi yang tidak dapat memanggil fungsi domain TypeScript, selaraskan rumusnya agar identik.
3. **Dilarang Menambal Secara Parsial**: Pastikan tidak ada modul lain (rekap, dashboard, analitik holistik, kesiswaan, portal orang tua, dll.) yang masih memakai aturan lama sebelum menyelesaikan tugas.

## 2. Verifikasi & Deployment (Tanpa Build Lokal)

- **Dilarang menjalankan build produksi di komputer lokal.** Deployment dilakukan pengguna melalui server staging/cluster deployer.
- Cukup verifikasi perubahan dengan typecheck (`npx tsc --noEmit`) atau syntax check (`esbuild`), lalu `commit` hanya file yang relevan dan `push` ke `origin/main`.
- **Protokol Deployment & Akses VPS**:
  - Setiap tugas yang berkaitan dengan deployment, sinkronisasi server, staging, produksi, atau VPS **WAJIB membaca skill `absenta-deployment-protocol` terlebih dahulu** sebelum menjalankan perintah apa pun.
  - Daftar server dan kredensial VPS tersimpan di `CredentialVPS.md` (di root repo). Hanya baca `CredentialVPS.md` saat benar-benar diperlukan untuk tugas deploy, dan **jangan pernah** menyalin atau meng-commit isi kredensial/secret ke git maupun menampilkannya di respons.

## 3. Referensi Aturan Spesifik Lainnya

- **Hardening Tools & Audit Registry**: Lihat [.agents/AGENTS.md](file:///D:/BarayaProject/Project%20Absenta/.agents/AGENTS.md).
- **Alignment Android & Batas Domain BPBK vs Kesiswaan**: Lihat [project_rules.md](file:///D:/BarayaProject/Project%20Absenta/project_rules.md).
