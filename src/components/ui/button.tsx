import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-xl text-sm font-semibold tracking-[0.01em] ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 shadow-md hover:shadow-lg active:scale-[0.98] min-h-[48px] touch-manipulation", 
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90 border-3 border-primary/30 hover:border-primary/50 shadow-lg hover:shadow-xl hover:-translate-y-0.5",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90 border-3 border-destructive/30 hover:border-destructive/50 shadow-lg hover:shadow-xl hover:-translate-y-0.5",
        outline:
          "border-3 border-input bg-card hover:bg-accent hover:text-accent-foreground hover:border-accent/50 shadow-md hover:shadow-lg",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 border-3 border-secondary/30 hover:border-secondary/50 shadow-md hover:shadow-lg",
        ghost: "hover:bg-accent hover:text-accent-foreground border-3 border-transparent hover:border-accent/25 shadow-none hover:shadow-sm",
        link: "text-primary underline-offset-4 hover:underline border-3 border-transparent shadow-none hover:shadow-none",
        capture: "bg-capture-accent text-white hover:bg-capture-accent/90 border-3 border-capture-accent/40 shadow-lg hover:shadow-xl hover:-translate-y-0.5",
        review: "bg-review-accent text-white hover:bg-review-accent/90 border-3 border-review-accent/40 shadow-lg hover:shadow-xl hover:-translate-y-0.5",
        analyze: "bg-analyze-accent text-white hover:bg-analyze-accent/90 border-3 border-analyze-accent/40 shadow-lg hover:shadow-xl hover:-translate-y-0.5",
        success: "bg-success text-success-foreground hover:bg-success/90 border-3 border-success/40 shadow-lg hover:shadow-xl hover:-translate-y-0.5",
        warning: "bg-warning text-warning-foreground hover:bg-warning/90 border-3 border-warning/50 shadow-lg hover:shadow-xl hover:-translate-y-0.5", 
      },
      size: {
        default: "h-12 px-6 py-3 font-semibold min-h-[48px]",
        sm: "h-12 rounded-xl px-4 font-medium min-h-[48px]",
        lg: "h-14 rounded-xl px-8 font-semibold text-base min-h-[56px]", 
        icon: "h-12 w-12 min-h-[48px] min-w-[48px]",
        field: "h-14 px-8 font-semibold text-base min-h-[56px] w-full",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link" | "capture" | "review" | "analyze" | "success" | "warning"
  size?: "default" | "sm" | "lg" | "icon" | "field"
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }