// Keeping the app and its notes on the device: the offline worker and persistent storage.
// Both need a secure page (https or localhost); over plain http they're skipped.

export interface StorageStatus {
  secure: boolean;
  persisted: boolean;
  offline: boolean;
  used: number | null;
}

import { inAndroidApp, inWindowsApp } from './native';

export async function setUpStorage(): Promise<void> {
  if (inAndroidApp()) return; // the app keeps its pages and notes itself
  if (!window.isSecureContext) return;
  // Ask the browser not to clear notes when space is short.
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* not offered here */
  }
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    try {
      // A new version takes over in the background; reload once so it's used straight away
      // (notes are saved before the page goes).
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloaded) return;
        reloaded = true;
        location.reload();
      });
      await navigator.serviceWorker.register('./sw.js');
    } catch {
      /* the app still works, just not offline */
    }
  }
}

export async function storageStatus(): Promise<StorageStatus> {
  const secure = window.isSecureContext;
  let persisted = false;
  let used: number | null = null;
  try {
    persisted = secure && !!(await navigator.storage?.persisted?.());
    used = (await navigator.storage?.estimate?.())?.usage ?? null;
  } catch {
    /* unknown */
  }
  // In the Android app the pages are inside the app and its storage is its own: both always.
  if (inAndroidApp()) return { secure, persisted: true, offline: true, used };
  const offline = secure && 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;
  // The Windows app keeps its notes in its own folder, which clearing Edge never touches.
  return { secure, persisted: persisted || inWindowsApp(), offline, used };
}
