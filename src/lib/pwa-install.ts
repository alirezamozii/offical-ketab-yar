'use client';

/**
 * Shared PWA install helper.
 *
 * Browsers fire `beforeinstallprompt` very early (often before any component
 * mounts). Capturing it once at module scope lets any UI — the offline
 * download button, settings, install banner — trigger the native install
 * prompt later, without each component racing for the single event.
 *
 * Note: a browser tab cannot programmatically launch an installed PWA, so
 * "installed" is only reliable while actually running inside the standalone
 * app. We deliberately do not persist an "installed" flag in localStorage:
 * a stale flag would show an "open app" button even when the app is gone.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

declare global {
  interface Window {
    __bookziBip?: BeforeInstallPromptEvent | null;
  }
}

export const PWA_INSTALL_STATE_EVENT = 'bookzi:pwa-install-state';
const INSTALLED_STORAGE_KEY = 'bz:pwa:installed';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
let captureBound = false;

function readPersistedInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(INSTALLED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writePersistedInstalled(value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
    else localStorage.removeItem(INSTALLED_STORAGE_KEY);
  } catch {
    // ignore quota / private mode
  }
}

function emitInstallStateChange(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(PWA_INSTALL_STATE_EVENT));
  } catch {
    // ignore
  }
}

export function isPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    // Cover every installed window mode. `display_override` in our manifest
    // prefers `window-controls-overlay` on desktop PWAs, where matching only
    // `standalone` / `minimal-ui` returns false inside the installed app.
    const modes = ['standalone', 'minimal-ui', 'window-controls-overlay', 'fullscreen'];
    for (const mode of modes) {
      try {
        if (window.matchMedia(`(display-mode: ${mode})`).matches) return true;
      } catch {
        // ignore
      }
    }
  }
  // iOS Safari standalone flag
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  // Android TWA / WebAPK referrer fallback
  try {
    if (typeof document !== 'undefined' && document.referrer.startsWith('android-app://')) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function initPwaInstallCapture(): void {
  if (typeof window === 'undefined' || captureBound) return;
  captureBound = true;
  if (isPwaStandalone()) installedThisSession = true;

  // Adopt any `beforeinstallprompt` captured by the early <head> script
  // before this JS bundle finished executing.
  if (!deferredPrompt && window.__bookziBip) {
    deferredPrompt = window.__bookziBip;
    installedThisSession = false;
    writePersistedInstalled(false);
    emitInstallStateChange();
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's mini-infobar suppressed — we decide when to prompt.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    window.__bookziBip = deferredPrompt;
    // A fresh prompt means the browser considers the app installable right
    // now (e.g. user uninstalled it), so clear any persisted installed flag.
    installedThisSession = false;
    writePersistedInstalled(false);
    emitInstallStateChange();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    window.__bookziBip = null;
    installedThisSession = true;
    writePersistedInstalled(true);
    emitInstallStateChange();
  });
}

export function isPwaInstalledThisSession(): boolean {
  return installedThisSession || readPersistedInstalled();
}

/**
 * Show the native install prompt if the browser made one available.
 * Returns the user's choice, or `unavailable` when the browser has no prompt
 * (e.g. already installed, iOS Safari, or the event never fired).
 */
export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const evt = deferredPrompt ?? (typeof window !== 'undefined' ? window.__bookziBip ?? null : null);
  if (!evt || isPwaStandalone() || installedThisSession) return 'unavailable';
  try {
    await evt.prompt();
    const choice = await evt.userChoice;
    if (deferredPrompt === evt) deferredPrompt = null;
    if (typeof window !== 'undefined' && window.__bookziBip === evt) window.__bookziBip = null;
    if (choice?.outcome === 'accepted') {
      installedThisSession = true;
      writePersistedInstalled(true);
      emitInstallStateChange();
      return 'accepted';
    }
    emitInstallStateChange();
    return 'dismissed';
  } catch {
    if (deferredPrompt === evt) deferredPrompt = null;
    if (typeof window !== 'undefined' && window.__bookziBip === evt) window.__bookziBip = null;
    emitInstallStateChange();
    return 'unavailable';
  }
}

// Capture the event as early as this module is loaded on the client.
if (typeof window !== 'undefined') initPwaInstallCapture();
