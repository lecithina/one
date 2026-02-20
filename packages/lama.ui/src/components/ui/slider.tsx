import * as React from "react"
import { useRef } from "react"
import { cn } from "../../lib/utils"

interface SliderProps {
  className?: string
  min?: number
  max?: number
  step?: number
  value?: number[]
  defaultValue?: number[]
  onValueChange?: (value: number[]) => void
  disabled?: boolean
  title?: string
}

const Slider = React.forwardRef<HTMLDivElement, SliderProps>(
  ({ className, min = 0, max = 1, step = 0.01, value, defaultValue, onValueChange, disabled, title }, ref) => {
    const trackRef = useRef<HTMLDivElement>(null)
    const isDragging = useRef(false)
    // Store props in refs so event handlers always have current values
    const propsRef = useRef({ min, max, step, onValueChange })
    propsRef.current = { min, max, step, onValueChange }

    const currentValue = value?.[0] ?? defaultValue?.[0] ?? min

    const handleMouseDown = (e: React.MouseEvent) => {
      if (disabled) return
      e.preventDefault()
      isDragging.current = true

      // Capture track rect at mousedown time - element may be remounted during drag
      const track = trackRef.current
      if (!track) return
      const rect = track.getBoundingClientRect()
      if (rect.width === 0) return

      const update = (clientX: number) => {
        const { min, max, step, onValueChange } = propsRef.current
        const percent = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
        const rawValue = min + percent * (max - min)
        const stepped = Math.round(rawValue / step) * step
        const newValue = Math.max(min, Math.min(max, stepped))
        onValueChange?.([newValue])
      }

      update(e.clientX)

      const handleMouseMove = (e: MouseEvent) => {
        if (!isDragging.current) return
        update(e.clientX)
      }

      const handleMouseUp = () => {
        isDragging.current = false
        document.removeEventListener('mousemove', handleMouseMove)
        document.removeEventListener('mouseup', handleMouseUp)
      }

      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
    }

    const percent = ((currentValue - min) / (max - min)) * 100

    return (
      <div
        ref={ref}
        className={cn("relative h-4 flex items-center cursor-pointer", className)}
        title={title}
        onMouseDown={handleMouseDown}
      >
        {/* Track */}
        <div
          ref={trackRef}
          className="w-full h-1 rounded-full bg-muted"
        >
          {/* Filled portion */}
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${percent}%` }}
          />
        </div>
        {/* Thumb */}
        <div
          className="absolute w-3.5 h-3.5 rounded-full bg-primary border-2 border-background shadow-md cursor-grab active:cursor-grabbing"
          style={{ left: `calc(${percent}% - 7px)` }}
        />
      </div>
    )
  }
)
Slider.displayName = "Slider"

export { Slider }
