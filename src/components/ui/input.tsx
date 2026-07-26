import * as React from "react"
import { cn } from "@/lib/utils"

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-12 min-h-[48px] w-full rounded-xl border border-input bg-background px-4 py-3 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground sm:text-sm", 
          // Base transition for all states
          "transition-all duration-200 ease-out",
          // Default state with retro propaganda theme
          "border-2 border-[hsl(var(--border))] bg-[hsl(var(--app-surface-raised))] text-[hsl(var(--card-foreground))] shadow-sm", 
          // Focus states with enhanced visual feedback
          "focus:outline-none focus:ring-0 focus:border-[hsl(var(--field-focus))] focus:shadow-[0_0_0_4px_hsl(var(--field-focus)_/_0.2)] focus:bg-[hsl(var(--background))]", 
          // Hover states
          "hover:border-[hsl(var(--field-focus)_/_0.8)] hover:shadow-[0_0_0_2px_hsl(var(--field-focus)_/_0.1)]", 
          // Disabled states
          "disabled:cursor-not-allowed disabled:opacity-50",
          // Hardware acceleration for 60fps performance
          "transform-gpu will-change-auto",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }