/**
 * AvatarSelectionDialog - Full-page avatar builder
 *
 * Features:
 * - Full-page layout (no popup dialogs)
 * - LamaAvatarComposer with layered SVG parts
 * - Color overlay via hue slider
 * - Colors persist when de-selecting parts from color targets
 */

import { useState, useRef, useEffect } from 'react'
import { Button } from '../ui/button'
import { Shuffle } from 'lucide-react'
import {
  LamaAvatarComposer,
  generateDefaultAvatarConfig,
  AVATAR_PARTS,
  hexToHue,
  hueToHex,
  type AvatarConfig,
  type AvatarPartKey,
  type LamaAvatarComposerRef,
} from './LamaAvatarComposer'

interface AvatarSelectionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (type: 'custom' | 'upload', data: string | File, config?: AvatarConfig) => void
  currentAvatarUrl?: string
  initialConfig?: AvatarConfig
  fullPage?: boolean  // Accepted but always renders as fullPage
}

export function AvatarSelectionDialog({
  open,
  onOpenChange: _onOpenChange,
  onSelect,
  initialConfig,
}: AvatarSelectionDialogProps) {
  const composerRef = useRef<LamaAvatarComposerRef>(null)
  const sliderRef = useRef<HTMLInputElement>(null)
  const [avatarSize, setAvatarSize] = useState(200)
  const avatarContainerRef = useRef<HTMLDivElement>(null)

  // Merge config with defaults, preserving existing colors
  const mergeWithDefaults = (config?: AvatarConfig): AvatarConfig => {
    if (!config) return generateDefaultAvatarConfig()
    return {
      ...generateDefaultAvatarConfig(),
      ...config,
      colorTargets: config.colorTargets || [],
      overlayColor: config.overlayColor || '#ff6b35',
      featureColors: config.featureColors || {}
    }
  }

  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(() => {
    return mergeWithDefaults(initialConfig)
  })

  // Measure container and set avatar size - larger on desktop
  useEffect(() => {
    const measure = () => {
      const isDesktop = window.innerWidth >= 768
      // Desktop: use a larger fixed size, mobile: responsive to container
      if (isDesktop) {
        setAvatarSize(403)
      } else if (avatarContainerRef.current) {
        const containerWidth = avatarContainerRef.current.offsetWidth
        // Mobile: use more of the available width
        setAvatarSize(Math.max(containerWidth - 20, 259))
      }
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [open])

  // Reset config when opening or initialConfig changes
  useEffect(() => {
    if (open) {
      const newConfig = mergeWithDefaults(initialConfig)
      setAvatarConfig(newConfig)
      const hue = hexToHue(newConfig.overlayColor || '#ff6b35')
      if (sliderRef.current) sliderRef.current.value = String(hue)
    }
  }, [open, initialConfig])

  // Push avatar changes to parent in real-time (controlled mode)
  // This allows the parent's Save button to save the current avatar state
  useEffect(() => {
    if (!open) return
    // Small delay to ensure the SVG has rendered
    const timeout = setTimeout(() => {
      const dataUrl = composerRef.current?.getDataUrl()
      if (dataUrl) {
        onSelect('custom', dataUrl, avatarConfig)
      }
    }, 100)
    return () => clearTimeout(timeout)
  }, [avatarConfig, open, onSelect])

  const handleSliderChange = (hueValue: number) => {
    const hexColor = hueToHex(hueValue)
    const newFeatureColors = { ...avatarConfig.featureColors }

    // Only update colors for parts currently in colorTargets
    avatarConfig.colorTargets?.forEach(key => {
      newFeatureColors[key] = hexColor
    })

    setAvatarConfig({
      ...avatarConfig,
      overlayColor: hexColor,
      featureColors: newFeatureColors
    })
  }

  const handleColorInputChange = (newColor: string) => {
    const newFeatureColors = { ...avatarConfig.featureColors }
    avatarConfig.colorTargets?.forEach(key => {
      newFeatureColors[key] = newColor
    })

    setAvatarConfig({
      ...avatarConfig,
      overlayColor: newColor,
      featureColors: newFeatureColors
    })

    if (newColor.match(/^#[0-9a-fA-F]{6}$/)) {
      const hue = hexToHue(newColor)
      if (sliderRef.current) sliderRef.current.value = String(hue)
    }
  }

  const handleClearColor = () => {
    // Clear colorTargets but keep featureColors (colors persist)
    setAvatarConfig({
      ...avatarConfig,
      overlayColor: '#ff6b35',
      colorTargets: []
      // Note: featureColors NOT cleared - colors persist on parts
    })
    if (sliderRef.current) sliderRef.current.value = String(hexToHue('#ff6b35'))
  }

  const handleTogglePart = (key: AvatarPartKey) => {
    if (key === 'outline') return
    setAvatarConfig({ ...avatarConfig, [key]: !avatarConfig[key] })
  }

  const handleRandomize = () => {
    setAvatarConfig({
      ...avatarConfig, // Preserve color settings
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

  const handleColorTargetToggle = (key: AvatarPartKey, checked: boolean) => {
    const currentColor = avatarConfig.overlayColor || '#ff6b35'
    const currentTargets = avatarConfig.colorTargets || []
    const currentColors = { ...avatarConfig.featureColors }

    if (checked) {
      // Add to targets and apply current color
      currentColors[key] = currentColor
      setAvatarConfig({
        ...avatarConfig,
        featureColors: currentColors,
        colorTargets: [...currentTargets, key],
        overlayColor: currentColor
      })
    } else {
      // Remove from targets but KEEP the color in featureColors
      setAvatarConfig({
        ...avatarConfig,
        colorTargets: currentTargets.filter(t => t !== key),
        overlayColor: currentColor
        // featureColors NOT modified - color persists
      })
    }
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

  if (!open) return null

  return (
    <div className="flex flex-col bg-background">
      {/* Avatar preview - fixed at top */}
      <div className="shrink-0 sm:px-6 px-2 pt-4 pb-4 flex justify-center items-start gap-4">
        <div ref={avatarContainerRef} className="shrink-0">
          <LamaAvatarComposer
            ref={composerRef}
            config={avatarConfig}
            onChange={setAvatarConfig}
            size={avatarSize}
            showControls={false}
          />
        </div>
        {/* Vertical color slider next to avatar */}
        <div className="relative flex flex-col items-center shrink-0" style={{ height: avatarSize, width: 24 }}>
          {/* Gradient background */}
          <div
            className="absolute top-0 left-1/2 -translate-x-1/2 w-3 rounded-full pointer-events-none"
            style={{
              height: avatarSize - 56,
              background: 'linear-gradient(to top, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)'
            }}
          />
          {/* Native vertical slider - centered on gradient */}
          <input
            ref={sliderRef}
            type="range"
            min="0"
            max="360"
            defaultValue={hexToHue(avatarConfig.overlayColor || '#ff6b35')}
            onInput={(e) => handleSliderChange(parseInt(e.currentTarget.value))}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            className="absolute cursor-pointer appearance-none bg-transparent left-1/2 -translate-x-1/2 touch-none"
            style={{
              writingMode: 'vertical-lr',
              direction: 'rtl',
              width: '24px',
              height: avatarSize - 56,
              top: 0,
            }}
          />
          {/* Color swatch + hex input centered below slider */}
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
            <div
              className="w-6 h-6 rounded border-2 border-border shrink-0"
              style={{ backgroundColor: avatarConfig.overlayColor || '#ff6b35' }}
            />
            <input
              type="text"
              value={avatarConfig.overlayColor || '#ff6b35'}
              onChange={(e) => handleColorInputChange(e.target.value)}
              className="h-5 px-0.5 rounded border border-border bg-background text-[9px] text-center font-mono"
              style={{ width: '7ch' }}
              maxLength={7}
              placeholder="#ff6b35"
            />
          </div>
        </div>
      </div>

      {/* Avatar composer controls */}
      <div className="sm:px-6 px-2 border-t">
        <div className="py-4 space-y-3">
          {/* Part Toggles */}
          <div>
            <p className="text-xs text-muted-foreground mb-2">
              Toggle parts on/off. Check the box to apply the slider color.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {(Object.keys(AVATAR_PARTS) as AvatarPartKey[]).map(key => {
                if (key === 'outline') return null
                const isEnabled = avatarConfig[key as keyof AvatarConfig]
                const isColorTarget = avatarConfig.colorTargets?.includes(key) ?? false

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
                        onChange={(e) => handleColorTargetToggle(key, e.target.checked)}
                        className="absolute -top-1.5 -right-1.5 h-4 w-4 cursor-pointer accent-primary"
                        onClick={(e) => e.stopPropagation()}
                      />
                    )}
                  </div>
                )
              })}
              {/* Randomize inline with toggles */}
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRandomize}
                className="text-xs text-muted-foreground"
              >
                <Shuffle className="h-3 w-3 mr-1" />
                Randomize
              </Button>
              {(avatarConfig.colorTargets?.length ?? 0) > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearColor}
                  className="text-xs text-muted-foreground"
                >
                  Clear Color Selection
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}
