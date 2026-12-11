# Absenta Hardening Tools Development Rules

When you are instructed to register, define, or add a new hardening pillar or standard check in this project, you MUST perform all of the following steps to ensure end-to-end integration:

1. **Static Analysis Script**: Define the check logic in [audit-pages.cjs](file:///d:/BarayaProject/Project%20Absenta/absenta_frontend/scripts/audit-pages.cjs). Append the check to `jsonResults` and push a detailed error/warning message into the `issues` array if it fails.
2. **Dev Audit Server**: Sync the exact same check logic in [dev-audit-server.cjs](file:///d:/BarayaProject/Project%20Absenta/absenta_frontend/scripts/dev-audit-server.cjs) (under the real-time code analysis blocks, issues pushing, and returned JSON payload) so that the live "Preview Instruksi" and copyable prompt are correct.
3. **Hardening Registry**: Register the evaluation metadata block under `getHardeningConfig` in [hardeningRegistry.ts](file:///d:/BarayaProject/Project%20Absenta/absenta_frontend/src/config/hardeningRegistry.ts) using the new JSON key.
4. **Regenerate Reports**: Run `node ./scripts/audit-pages.cjs` inside the `absenta_frontend` directory to update [hardeningAuditReport.json](file:///d:/BarayaProject/Project%20Absenta/absenta_frontend/src/config/hardeningAuditReport.json).
5. **Verify Compilation**: Execute `npx tsc --noEmit` inside the `absenta_frontend` directory to verify there are no TypeScript errors quickly, then commit and push.

Refer to the developer guide at [hardening_tools_guide.md](file:///d:/BarayaProject/Project%20Absenta/docs/hardening_tools_guide.md) for full architecture context and guidelines.

---

# Audit Jalur Paralel & Penyatuan SSOT (Anti-Parsial)

Karena codebase Absenta tumbuh organik, satu aturan bisnis yang sama sering memiliki jalur paralel di beberapa modul atau query SQL. Oleh karena itu, setiap perubahan yang menyentuh **aturan bisnis, kalkulasi/agregasi data (presensi, nilai, rekap, poin, dll.), otorisasi/RBAC, atau perilaku lintas modul** **WAJIB** mengikuti langkah berikut:

1. **Audit Menyeluruh Sebelum Edit**: Cari di seluruh repositori (service backend, query SQL mentah/`$queryRaw`, dan komponen frontend) semua tempat yang menghitung atau memproses aturan tersebut—jangan berhenti hanya di file atau halaman yang dilaporkan pengguna.
2. **Pusatkan ke Single Source of Truth (SSOT)**: Satukan logika ke satu engine/helper domain (mis. `AttendanceRuleEngine`) dan arahkan semua pemanggil ke sana. Untuk query SQL agregasi yang tidak dapat memanggil fungsi domain, selaraskan rumusnya agar identik.
3. **Dilarang Menambal Secara Parsial**: Sebelum selesai, pastikan tidak ada modul lain (rekap, dashboard, analitik holistik, kesiswaan, portal orang tua, dll.) yang masih memakai aturan lama.
4. **Tanpa Build Lokal**: Jangan menjalankan build produksi di komputer lokal; verifikasi cukup dengan `tsc --noEmit` / syntax check, lalu commit & push untuk di-deploy melalui server staging.
