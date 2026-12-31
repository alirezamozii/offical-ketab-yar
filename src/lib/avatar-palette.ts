/**
 * Curated, high-contrast user avatar styles with 3D tonal depth (radial top-left
 * specular highlight + rich multi-stop diagonal gradient). Every entry guarantees
 * crisp white initials in both dark and light mode.
 */
export interface AvatarStyle {
  id: string
  light: string
  dark: string
}

const HIGHLIGHT = 'radial-gradient(circle at 28% 22%, rgba(255,255,255,0.28) 0%, transparent 56%)'

function depthGrad(lightStart: string, lightMid: string, lightEnd: string, darkStart: string, darkMid: string, darkEnd: string, id: string): AvatarStyle {
  return {
    id,
    light: `${HIGHLIGHT}, linear-gradient(145deg, ${lightStart} 0%, ${lightMid} 52%, ${lightEnd} 100%)`,
    dark: `${HIGHLIGHT}, linear-gradient(145deg, ${darkStart} 0%, ${darkMid} 52%, ${darkEnd} 100%)`,
  }
}

export const AVATAR_PALETTE: AvatarStyle[] = [
  depthGrad('#fbbf24', '#d97706', '#92400e', '#f59e0b', '#b45309', '#5c2d0c', 'grad-gold'),
  depthGrad('#fb7185', '#e11d48', '#9f1239', '#f43f5e', '#be123c', '#6b0f2b', 'grad-rose'),
  depthGrad('#34d399', '#059669', '#065f46', '#10b981', '#047857', '#064e3b', 'grad-emerald'),
  depthGrad('#38bdf8', '#0284c7', '#075985', '#0ea5e9', '#0369a1', '#0c4a6e', 'grad-ocean'),
  depthGrad('#a78bfa', '#7c3aed', '#4c1d95', '#8b5cf6', '#6d28d9', '#3b0764', 'grad-violet'),
  depthGrad('#2dd4bf', '#0d9488', '#115e59', '#14b8a6', '#0f766e', '#134e4a', 'grad-teal'),
  depthGrad('#fb923c', '#ea580c', '#9a3412', '#f97316', '#c2410c', '#6c2710', 'grad-sunset'),
  depthGrad('#f87171', '#dc2626', '#7f1d1d', '#ef4444', '#b91c1c', '#5c1414', 'grad-crimson'),
  depthGrad('#f472b6', '#db2777', '#831843', '#ec4899', '#be185d', '#621436', 'grad-berry'),
  depthGrad('#60a5fa', '#2563eb', '#1e3a8a', '#3b82f6', '#1d4ed8', '#172554', 'grad-cobalt'),
  depthGrad('#4ade80', '#16a34a', '#14532d', '#22c55e', '#15803d', '#0d3b1e', 'grad-forest'),
  depthGrad('#e879f9', '#c026d3', '#701a75', '#d946ef', '#a21caf', '#4a044e', 'grad-plum'),
  depthGrad('#facc15', '#ca8a04', '#713f12', '#eab308', '#a16207', '#54300c', 'grad-amber'),
  depthGrad('#22d3ee', '#0891b2', '#164e63', '#06b6d4', '#0e7490', '#0c3a4c', 'grad-aurora'),
  depthGrad('#fdba74', '#c2410c', '#7c2d12', '#ea580c', '#9a3412', '#521b0c', 'grad-copper'),
  depthGrad('#fb7185', '#9333ea', '#581c87', '#e11d48', '#7e22ce', '#3b0764', 'grad-amber-rose'),
  depthGrad('#60a5fa', '#7c3aed', '#4338ca', '#3b82f6', '#6d28d9', '#312e81', 'grad-sky-violet'),
  depthGrad('#2dd4bf', '#2563eb', '#1e40af', '#14b8a6', '#1d4ed8', '#172554', 'grad-mint-ocean'),
  depthGrad('#a3e635', '#15803d', '#14532d', '#65a30d', '#166534', '#0a3319', 'solid-emerald'),
  depthGrad('#93c5fd', '#1d4ed8', '#1e3a8a', '#3b82f6', '#1e40af', '#172554', 'solid-cobalt'),
  depthGrad('#c4b5fd', '#6d28d9', '#4c1d95', '#8b5cf6', '#5b21b6', '#2e1065', 'solid-violet'),
  depthGrad('#fda4af', '#e11d48', '#881337', '#f43f5e', '#be123c', '#5c0c24', 'solid-rose'),
  depthGrad('#fcd34d', '#d97706', '#78350f', '#f59e0b', '#b45309', '#52240a', 'solid-amber'),
  depthGrad('#5eead4', '#0f766e', '#134e4a', '#14b8a6', '#115e59', '#0b3633', 'solid-teal'),
]

const PALETTE_MAP = new Map<string, AvatarStyle>(AVATAR_PALETTE.map((p) => [p.id, p]))

function hashKey(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Pick a random avatar style ID from the palette (used once at user creation). */
export function pickRandomAvatarColor(): string {
  const idx = Math.floor(Math.random() * AVATAR_PALETTE.length)
  return AVATAR_PALETTE[idx].id
}

/** Pick a deterministic avatar style ID from a stable user/guest key. */
export function pickDeterministicAvatarColor(key: string): string {
  const clean = key.trim() || 'bookzi-user'
  return AVATAR_PALETTE[hashKey(clean) % AVATAR_PALETTE.length].id
}

/**
 * Resolve any stored `avatarColor` or fall back deterministically using `fallbackKey`.
 * Defaults to dark-optimized rich tonal depth when theme isn't explicitly light.
 */
export function resolveAvatarBackground(
  avatarColor?: string | null,
  fallbackKey = 'bookzi-user',
  theme: 'light' | 'dark' = 'dark',
): string {
  if (avatarColor) {
    const trimmed = avatarColor.trim()
    const mapped = PALETTE_MAP.get(trimmed)
    if (mapped) return theme === 'light' ? mapped.light : mapped.dark
    if (/^(#|rgb\(|rgba\(|linear-gradient\(|radial-gradient\()/i.test(trimmed)) return trimmed
  }
  const id = pickDeterministicAvatarColor(fallbackKey)
  const entry = PALETTE_MAP.get(id) ?? AVATAR_PALETTE[0]
  return theme === 'light' ? entry.light : entry.dark
}
