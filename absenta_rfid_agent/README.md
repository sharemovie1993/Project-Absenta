# Absenta UHF RFID Gate Agent (Electron)

Aplikasi desktop Electron untuk menjembatani **Mesin RFID Reader UHF** (TCP/IP Client, TCP/IP Server, USB Serial / RS232 COM Port, maupun USB Keyboard Wedge / HID) ke backend **Absenta**.

## Fitur Utama
- **Multi-Protokol Reader**: Mendukung koneksi langsung ke UHF Reader via `TCP/IP Client`, `TCP/IP Server`, `USB Serial (COM)`, dan `HID Keyboard Wedge`.
- **Anti-Bounce / Cooldown UHF**: Mencegah duplikasi tap ketika tag/kartu UHF terbaca puluhan kali per detik di area antena.
- **Antrean Offline Otomatis**: Jika internet/server terputus, data tap disimpan di `offline-queue.json` lokal beserta `waktu_tap` asli dan otomatis dikirim ulang saat koneksi pulih.
- **Heartbeat Perangkat**: Mengirim status `ONLINE` berkala ke `/api/attendance/devices/heartbeat`.

## Cara Menjalankan
```bash
cd absenta_rfid_agent
npm install
npm start
```

## Pengaturan di Server Absenta
1. Daftarkan perangkat pada menu **Perangkat Absensi** (`AttendanceDevice`) dengan `device_id` yang sama (mis. `GATE-UHF-01`).
2. **Kosongkan `kelas_id`** jika perangkat dipasang di **Gerbang Sekolah** (akan otomatis mencatat presensi gerbang lintas siswa & guru via `GerbangService`). Isi `kelas_id` hanya jika perangkat khusus dipasang di 1 ruang kelas.
