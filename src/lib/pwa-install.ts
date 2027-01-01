'use client';

/**
 * Shared PWA install helper.
 *
 * Browsers fire `beforeinstallprompt` very early (often before any component
 * mounts). Capturing it once at module scope lets any UI — the offline
 * download button, settings, install banner — trigger the native install
 * prompt later, without each component racing for the single event.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

const PWA_INSTALLED_KEY = 'bz:pwa-installed:v1';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
let captureBound = false;

function readInstalledFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PWA_INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberInstalled(): void {
  installedThisSession = true;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PWA_INSTALLED_KEY, '1');
  } catch {
    // ignore
  }
}

export function isPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    try {
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
      if (window.matchMedia('(display-mode: minimal-ui)').matches) return true;
    } catch {
      // ignore
    }
  }
  // iOS Safari standalone flag
  if ((window.navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
  return false;
}

export function initPwaInstallCapture(): void {
  if (typeof window === 'undefined' || captureBound) return;
  captureBound = true;
  if (isPwaStandalone()) rememberInstalled();

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's mini-infobar suppressed — we decide when to prompt.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    rememberInstalled();
  });
}

export function canPromptPwaInstall(): boolean {
  // Do not gate on the persisted flag: if the user uninstalled the app the
  // browser fires a fresh `beforeinstallprompt`, and we should allow it.
  return Boolean(deferredPrompt) && !isPwaStandalone() && !installedThisSession;
}

export function isPwaInstalled(): boolean {
  return installedThisSession || readInstalledFlag() || isPwaStandalone();
}

/**
 * Show the native install prompt if the browser made one available.
 * Returns the user's choice, or `unavailable` when the browser has no prompt
 * (e.g. already installed, iOS Safari, or the event never fired).
 */
export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const evt = deferredPrompt;
  if (!evt || isPwaStandalone() || installedThisSession) return 'unavailable';
  try {
    await evt.prompt();
    const choice = await evt.userChoice;
    deferredPrompt = null;
    if (choice?.outcome === 'accepted') {
      rememberInstalled();
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'unavailable';
  }
}

// Capture the event as early as this module is loaded on the client.
if (typeof window !== 'undefined') initPwaInstallCapture();
