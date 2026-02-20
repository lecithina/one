/**
 * ImageEditor - Edit uploaded images with pan, zoom, and rotation
 *
 * Features:
 * - Pan (move image)
 * - Zoom (scale image)
 * - Rotate (turn image)
 * - All controlled via sliders
 * - Export as data URL
 */

import { useState, useRef, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog'
import { Button } from '../ui/button'
import { Slider as _Slider } from '../ui/slider'
import { RotateCw, Move, ZoomIn } from 'lucide-react'

interface ImageEditorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  imageUrl: string
  onSave: (editedImageDataUrl: string) => void
  fullPage?: boolean
}

interface Transform {
  zoom: number      // 0.5 to 3.0
  panX: number      // -100 to 100
  panY: number      // -100 to 100
  rotation: number  // 0 to 360 degrees
}

export function ImageEditor({
  open,
  onOpenChange,
  imageUrl,
  onSave,
  fullPage = false
}: ImageEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [transform, setTransform] = useState<Transform>({
    zoom: 1,
    panX: 0,
    panY: 0,
    rotation: 0
  })
  const [imageLoaded, setImageLoaded] = useState(false)
  const imageRef = useRef<HTMLImageElement | null>(null)

  // Load image when dialog opens
  useEffect(() => {
    if (open && imageUrl) {
      const img = new Image()
      img.onload = () => {
        imageRef.current = img
        setImageLoaded(true)
        renderCanvas()
      }
      img.src = imageUrl
    } else {
      setImageLoaded(false)
      imageRef.current = null
    }
  }, [open, imageUrl])

  // Re-render canvas when transform changes
  useEffect(() => {
    if (imageLoaded) {
      renderCanvas()
    }
  }, [transform, imageLoaded])

  const renderCanvas = () => {
    const canvas = canvasRef.current
    const img = imageRef.current
    if (!canvas || !img) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Set canvas size
    const size = 400
    canvas.width = size
    canvas.height = size

    // Clear canvas with transparent background
    ctx.clearRect(0, 0, size, size)

    // Save context state
    ctx.save()

    // Move to center
    ctx.translate(size / 2, size / 2)

    // Apply rotation
    ctx.rotate((transform.rotation * Math.PI) / 180)

    // Apply pan
    ctx.translate(transform.panX, transform.panY)

    // Apply zoom
    const scale = transform.zoom
    ctx.scale(scale, scale)

    // Draw image centered
    const imgWidth = img.width
    const imgHeight = img.height
    const aspectRatio = imgWidth / imgHeight

    let drawWidth = size * 0.8
    let drawHeight = size * 0.8

    if (aspectRatio > 1) {
      drawHeight = drawWidth / aspectRatio
    } else {
      drawWidth = drawHeight * aspectRatio
    }

    ctx.drawImage(img, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight)

    // Restore context state
    ctx.restore()
  }

  const handleSave = () => {
    const canvas = canvasRef.current
    if (!canvas) return

    // Export canvas as data URL
    const dataUrl = canvas.toDataURL('image/png')
    onSave(dataUrl)
    onOpenChange(false)
  }

  const handleReset = () => {
    setTransform({
      zoom: 1,
      panX: 0,
      panY: 0,
      rotation: 0
    })
  }

  // Compact slider component
  const CompactSlider = ({
    icon: Icon,
    label,
    value,
    displayValue,
    min,
    max,
    step,
    onChange
  }: {
    icon: typeof ZoomIn
    label: string
    value: number
    displayValue: string
    min: number
    max: number
    step: number
    onChange: (value: number) => void
  }) => (
    <div className="flex items-center gap-3">
      <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="text-xs text-muted-foreground w-12 shrink-0">{label}</span>
      <input
        type="range"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        min={min}
        max={max}
        step={step}
        className="flex-1 h-1 bg-muted rounded-full appearance-none cursor-pointer accent-primary"
      />
      <span className="text-xs text-muted-foreground w-10 text-right shrink-0">{displayValue}</span>
    </div>
  )

  // Controls content - shared between modes
  const controlsContent = (
    <div className="space-y-3">
      <CompactSlider
        icon={ZoomIn}
        label="Zoom"
        value={transform.zoom}
        displayValue={`${transform.zoom.toFixed(1)}x`}
        min={0.5}
        max={3}
        step={0.1}
        onChange={(v) => setTransform(prev => ({ ...prev, zoom: v }))}
      />
      <CompactSlider
        icon={Move}
        label="Pan X"
        value={transform.panX}
        displayValue={`${transform.panX.toFixed(0)}`}
        min={-100}
        max={100}
        step={1}
        onChange={(v) => setTransform(prev => ({ ...prev, panX: v }))}
      />
      <CompactSlider
        icon={Move}
        label="Pan Y"
        value={transform.panY}
        displayValue={`${transform.panY.toFixed(0)}`}
        min={-100}
        max={100}
        step={1}
        onChange={(v) => setTransform(prev => ({ ...prev, panY: v }))}
      />
      <CompactSlider
        icon={RotateCw}
        label="Rotate"
        value={transform.rotation}
        displayValue={`${transform.rotation.toFixed(0)}°`}
        min={0}
        max={360}
        step={1}
        onChange={(v) => setTransform(prev => ({ ...prev, rotation: v }))}
      />
    </div>
  )

  // Footer buttons - shared between modes
  const footerContent = (
    <div className={fullPage ? "flex justify-center gap-3" : "flex justify-end gap-3"}>
      <Button variant="ghost" size="sm" onClick={handleReset}>
        Reset
      </Button>
      <Button variant="outline" onClick={() => onOpenChange(false)}>
        Cancel
      </Button>
      <Button onClick={handleSave} disabled={!imageLoaded}>
        Apply
      </Button>
    </div>
  )

  // Full page layout
  if (fullPage) {
    if (!open) return null

    return (
      <div className="flex flex-col h-full bg-background">
        {/* Fixed header with canvas */}
        <div className="shrink-0 p-4 flex justify-center">
          <canvas
            ref={canvasRef}
            className="rounded-lg shadow-sm"
            style={{ maxWidth: '100%', maxHeight: '50vh' }}
          />
        </div>

        {/* Scrollable controls */}
        <div className="flex-1 overflow-y-auto px-6 py-2">
          <div className="max-w-md mx-auto">
            {controlsContent}
          </div>
        </div>

        {/* Fixed footer */}
        <div className="shrink-0 p-4 border-t bg-background">
          <div className="max-w-md mx-auto">
            {footerContent}
          </div>
        </div>
      </div>
    )
  }

  // Dialog layout
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Edit Image</DialogTitle>
          <DialogDescription>
            Adjust your image with pan, zoom, and rotation
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Canvas Preview */}
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              className="rounded-lg shadow-sm"
              style={{ maxWidth: '100%', maxHeight: '300px' }}
            />
          </div>

          {controlsContent}
        </div>

        <DialogFooter>
          {footerContent}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
