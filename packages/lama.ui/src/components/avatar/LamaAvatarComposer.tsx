/**
 * LamaAvatarComposer - Customizable lama avatar builder
 *
 * Allows users to compose custom avatars from layered SVG parts:
 * - Base: outline (always visible)
 * - Fur: fell (fur pattern/color)
 * - Eyes: augen (eye style)
 * - Ears: ohren (ear style)
 * - Accessories: hut (hat), punk (mohawk), krawatte (tie)
 * - Body: hufen (hooves), schwanz (tail)
 */

import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react'
import { Button } from '../ui/button'
import { Shuffle } from 'lucide-react'

// Export color conversion utilities
export const hueToHex = (hue: number): string => {
  const h = hue / 60
  const c = 1
  const x = c * (1 - Math.abs(h % 2 - 1))
  let r = 0, g = 0, b = 0

  if (h >= 0 && h < 1) { r = c; g = x; b = 0 }
  else if (h >= 1 && h < 2) { r = x; g = c; b = 0 }
  else if (h >= 2 && h < 3) { r = 0; g = c; b = x }
  else if (h >= 3 && h < 4) { r = 0; g = x; b = c }
  else if (h >= 4 && h < 5) { r = x; g = 0; b = c }
  else if (h >= 5 && h < 6) { r = c; g = 0; b = x }

  const toHex = (val: number) => Math.round(val * 255).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export const hexToHue = (hex: string): number => {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min

  if (delta === 0) return 0

  let hue = 0
  if (max === r) hue = ((g - b) / delta) % 6
  else if (max === g) hue = (b - r) / delta + 2
  else hue = (r - g) / delta + 4

  hue = Math.round(hue * 60)
  if (hue < 0) hue += 360

  return hue
}

// Avatar part layers (order matters for rendering)
export const AVATAR_PARTS = {
  outline: '/avatar/outline.svg',      // Base layer (always on)
  fell: '/avatar/fell.svg',            // Fur layer
  hufen: '/avatar/hufen.svg',          // Hooves
  schwanz: '/avatar/schwanz.svg',      // Tail
  ohren: '/avatar/ohren.svg',          // Ears
  augen: '/avatar/augen.svg',          // Eyes
  krawatte: '/avatar/krawatte.svg',    // Tie (accessory)
  hut: '/avatar/hut.svg',              // Hat (accessory)
  punk: '/avatar/punk.svg',            // Punk mohawk (accessory)
} as const

export type AvatarPartKey = keyof typeof AVATAR_PARTS

export interface AvatarConfig {
  fell: boolean
  hufen: boolean
  schwanz: boolean
  ohren: boolean
  augen: boolean
  krawatte: boolean
  hut: boolean
  punk: boolean
  // Color system: each feature stores its own color, colorTargets controls which follow the slider
  featureColors?: Partial<Record<AvatarPartKey, string>> // Actual color of each feature
  colorTargets?: AvatarPartKey[]  // Features that update when slider moves
  overlayColor?: string // Current slider value
}

interface LamaAvatarComposerProps {
  config: AvatarConfig
  onChange: (config: AvatarConfig) => void
  onExport?: (dataUrl: string) => void
  size?: number
  showControls?: boolean
  className?: string
}

// Ref interface for external access to canvas
export interface LamaAvatarComposerRef {
  getDataUrl: () => string | null
}

export const LamaAvatarComposer = forwardRef<LamaAvatarComposerRef, LamaAvatarComposerProps>(function LamaAvatarComposer({
  config,
  onChange,
  onExport: _onExport,
  size = 200,
  showControls = true,
  className = ''
}, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [_loading, _setLoading] = useState(false)
  const [loadedImages, setLoadedImages] = useState<Map<AvatarPartKey, HTMLImageElement>>(new Map())

  // Expose getDataUrl via ref
  useImperativeHandle(ref, () => ({
    getDataUrl: () => {
      if (!canvasRef.current) return null
      return canvasRef.current.toDataURL('image/png')
    }
  }))

  // Preload all SVG images
  useEffect(() => {
    const loadImages = async () => {
      const imageMap = new Map<AvatarPartKey, HTMLImageElement>()

      for (const [key, path] of Object.entries(AVATAR_PARTS)) {
        const img = new Image()
        img.crossOrigin = 'anonymous'

        await new Promise<void>((resolve, reject) => {
          img.onload = () => {
            imageMap.set(key as AvatarPartKey, img)
            resolve()
          }
          img.onerror = reject
          img.src = path
        }).catch(err => {
          console.warn(`[LamaAvatarComposer] Failed to load ${key}:`, err)
        })
      }

      setLoadedImages(imageMap)
    }

    loadImages()
  }, [])

  // Render avatar on canvas when config changes
  useEffect(() => {
    if (!canvasRef.current || loadedImages.size === 0) return

    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Clear canvas
    ctx.clearRect(0, 0, size, size)

    // Render layers in order
    const layersToRender: AvatarPartKey[] = ['outline'] // Always render base

    // Add enabled parts
    if (config.fell) layersToRender.push('fell')
    if (config.hufen) layersToRender.push('hufen')
    if (config.schwanz) layersToRender.push('schwanz')
    if (config.ohren) layersToRender.push('ohren')
    if (config.augen) layersToRender.push('augen')
    if (config.krawatte) layersToRender.push('krawatte')
    if (config.hut) layersToRender.push('hut')
    if (config.punk) layersToRender.push('punk')

    // Draw each layer with feature's stored color (if any)
    layersToRender.forEach((key) => {
      const img = loadedImages.get(key)
      if (img) {
        const featureColor = config.featureColors?.[key]

        if (featureColor) {
          // Apply this feature's stored color
          const tempCanvas = document.createElement('canvas')
          tempCanvas.width = size
          tempCanvas.height = size
          const tempCtx = tempCanvas.getContext('2d')

          if (tempCtx) {
            tempCtx.drawImage(img, 0, 0, size, size)
            tempCtx.globalCompositeOperation = 'source-atop'
            tempCtx.fillStyle = featureColor
            tempCtx.fillRect(0, 0, size, size)
            ctx.drawImage(tempCanvas, 0, 0, size, size)
          }
        } else {
          // No color stored, draw original SVG
          ctx.drawImage(img, 0, 0, size, size)
        }
      }
    })
  }, [config, loadedImages, size])

  const handleTogglePart = (key: AvatarPartKey) => {
    if (key === 'outline') return // Can't disable base layer
    onChange({ ...config, [key]: !config[key] })
  }

  const handleRandomize = () => {
    // Preserve color settings when randomizing parts
    onChange({
      ...config, // Keep colorTargets and overlayColor
      fell: Math.random() > 0.3,
      hufen: Math.random() > 0.5,
      schwanz: Math.random() > 0.5,
      ohren: Math.random() > 0.3,
      augen: Math.random() > 0.2,
      krawatte: Math.random() > 0.7,
      hut: Math.random() > 0.7,
      punk: Math.random() > 0.8,
    })
  }

  const partLabels: Record<AvatarPartKey, string> = {
    outline: 'Base',
    fell: 'Fur',
    hufen: 'Hooves',
    schwanz: 'Tail',
    ohren: 'Ears',
    augen: 'Eyes',
    krawatte: 'Tie',
    hut: 'Hat',
    punk: 'Mohawk',
  }

  return (
    <div className={`flex flex-col items-center gap-4 ${className}`}>
      {/* Avatar Preview */}
      <div style={{ width: size, height: size }}>
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          style={{
            width: size,
            height: size,
            background: 'transparent'
          }}
        />
      </div>

      {showControls && (
        <>
          {/* Part Toggles - flow naturally */}
          <div className="w-full">
            <div className="text-xs text-muted-foreground mb-2">Avatar Parts</div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(AVATAR_PARTS) as AvatarPartKey[]).map(key => {
                if (key === 'outline') return null // Skip base layer

                const isEnabled = config[key]
                const isColorTarget = config.colorTargets?.includes(key) ?? false

                return (
                  <div key={key} className="relative">
                    <Button
                      variant={isEnabled ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => handleTogglePart(key)}
                      className="flex items-center justify-center px-3 h-8"
                    >
                      {partLabels[key]}
                    </Button>
                    {isEnabled && (
                      <input
                        type="checkbox"
                        checked={isColorTarget}
                        onChange={(e) => {
                          const currentColor = config.overlayColor || '#ff6b35'
                          const currentTargets = config.colorTargets || []
                          const currentColors = config.featureColors || {}

                          if (e.target.checked) {
                            onChange({
                              ...config,
                              featureColors: { ...currentColors, [key]: currentColor },
                              colorTargets: [...currentTargets, key],
                              overlayColor: currentColor
                            })
                          } else {
                            onChange({
                              ...config,
                              colorTargets: currentTargets.filter(t => t !== key),
                              overlayColor: currentColor
                            })
                          }
                        }}
                        className="absolute -top-1 -right-1 h-3 w-3 cursor-pointer"
                        onClick={(e) => e.stopPropagation()}
                        style={{ accentColor: 'hsl(var(--primary))' }}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* Randomize */}
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRandomize}
            className="text-xs text-muted-foreground"
          >
            <Shuffle className="h-3 w-3 mr-1" />
            Randomize
          </Button>
        </>
      )}
    </div>
  )
})

/**
 * Generate a default/random avatar config
 */
export function generateDefaultAvatarConfig(): AvatarConfig {
  return {
    fell: true,
    hufen: true,
    schwanz: true,
    ohren: true,
    augen: true,
    krawatte: false,
    hut: false,
    punk: false,
    overlayColor: '#ff6b35',
    colorTargets: [],
    featureColors: {},
  }
}

/**
 * Generate a random avatar config
 */
export function generateRandomAvatarConfig(): AvatarConfig {
  return {
    fell: Math.random() > 0.2,
    hufen: Math.random() > 0.4,
    schwanz: Math.random() > 0.4,
    ohren: Math.random() > 0.2,
    augen: Math.random() > 0.1,
    krawatte: Math.random() > 0.7,
    hut: Math.random() > 0.7,
    punk: Math.random() > 0.8,
    overlayColor: '#ff6b35',
    colorTargets: [],
    featureColors: {},
  }
}
