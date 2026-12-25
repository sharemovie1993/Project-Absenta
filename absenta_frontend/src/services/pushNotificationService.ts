import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import axiosInstance from '@/lib/axiosInstance';
import toast from 'react-hot-toast';

const STORAGE_KEY_FCM_TOKEN = 'absenta_fcm_device_token';

let initializedForUserId: string | null = null;
let listenersAttached = false;

/**
 * Inisialisasi Push Notification (FCM) khusus untuk aplikasi Android/iOS Capacitor.
 * Aman di web browser (langsung skip tanpa error).
 */
export async function initMobilePushNotifications(userId?: string | null): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (!userId) return;
  if (initializedForUserId === userId) return;

  try {
    // 1. Cek & minta izin notifikasi (wajib di Android 13+ / API 33+)
    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }
    if (permStatus.receive !== 'granted') {
      console.warn('[Push] Izin notifikasi tidak diberikan oleh pengguna.');
      return;
    }

    // 2. Pastikan channel Android default tersedia
    if (Capacitor.getPlatform() === 'android') {
      try {
        await PushNotifications.createChannel({
          id: 'absenta_default',
          name: 'Notifikasi Absenta',
          description: 'Notifikasi presensi, akademik, dan keamanan akun Absenta',
          importance: 5,
          visibility: 1,
          vibration: true,
        });
      } catch {}
    }

    // 3. Pasang listener sekali saja
    if (!listenersAttached) {
      listenersAttached = true;

      await PushNotifications.addListener('registration', async (tokenData) => {
        const fcmToken = String(tokenData?.value || '').trim();
        if (!fcmToken) return;
        try {
          localStorage.setItem(STORAGE_KEY_FCM_TOKEN, fcmToken);
          await axiosInstance.post('/notifications/fcm/register', {
            token: fcmToken,
            platform: Capacitor.getPlatform(),
            deviceName: navigator.userAgent?.slice(0, 80) || 'Android App',
          });
          console.log('[Push] FCM token terdaftar ke server Absenta.');
        } catch (err) {
          console.warn('[Push] Gagal mendaftarkan FCM token ke backend:', err);
        }
      });

      await PushNotifications.addListener('registrationError', (err) => {
        console.warn('[Push] Registrasi FCM gagal:', err);
      });

      // Notifikasi masuk saat aplikasi sedang terbuka (foreground)
      await PushNotifications.addListener('pushNotificationReceived', (notification) => {
        const title = notification.title || 'Notifikasi Absenta';
        const body = notification.body || '';
        toast(`${title}${body ? ` — ${body}` : ''}`, { icon: '🔔', duration: 5000 });
      });

      // Pengguna mengetuk notifikasi di status bar
      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const url = action?.notification?.data?.url;
        if (typeof url === 'string' && url.startsWith('/')) {
          window.location.href = url;
        }
      });
    }

    // 4. Daftarkan perangkat ke Firebase Cloud Messaging
    await PushNotifications.register();
    initializedForUserId = userId;
  } catch (err) {
    console.warn('[Push] Gagal inisialisasi PushNotifications:', err);
  }
}

export async function unregisterMobilePushNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const token = localStorage.getItem(STORAGE_KEY_FCM_TOKEN);
    if (token) {
      await axiosInstance.post('/notifications/fcm/unregister', { token }).catch(() => {});
      localStorage.removeItem(STORAGE_KEY_FCM_TOKEN);
    }
  } catch {}
  initializedForUserId = null;
}
