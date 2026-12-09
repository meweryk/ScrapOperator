import { Capacitor } from '@capacitor/core';

/** true внутри Android-приложения (Capacitor), false в браузере / PWA. */
export const isNative = Capacitor.isNativePlatform();
