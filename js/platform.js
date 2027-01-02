// The same code runs as a website and inside the iOS app. Native features load only in the app.
export const isApp = !!globalThis.Capacitor?.isNativePlatform?.();
export const native = isApp ? await import('../lib/native.js') : null;
