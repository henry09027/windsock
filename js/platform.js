// The same code runs as a website and inside the iOS app. Native features load only in the app.
export const SITE = 'https://henry09027.github.io/windsock/';
export const isApp = !!globalThis.Capacitor?.isNativePlatform?.();
export const native = isApp ? await import('../lib/native.js') : null;
