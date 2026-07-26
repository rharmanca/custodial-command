import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const cardVariants = cva(
  // Base — shared by all tiers
  "relative overflow-hidden rounded-2xl bg-card text-card-foreground transition-all duration-200", 
  {
    variants: {
      variant: {
        // Tier 1: Elevated — hero cards, Quick Capture CTA, featured stats
        elevated: [
          "border-2 border-border/80 shadow-xl bg-gradient-to-br from-card to-background",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:shadow-2xl",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-1",
        ],
        // Tier 2: Standard — regular data cards (default; backward-compatible)
        default: [
          "border-2 border-border/70 shadow-md bg-card",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:shadow-lg",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5",
        ],
        // Tier 3: Compact — list items, dense data, inline panels
        compact: [
          "border border-border/60 shadow-none bg-card/95",
        ],
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {}

const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(cardVariants({ variant }), className)}
      {...props}
    />
  )
)
Card.displayName = "Card"

const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex flex-col space-y-1.5 p-6 bg-gradient-to-r from-primary/10 via-background to-accent/10 border-b border-border/50", className)}
    {...props}
  />
))
CardHeader.displayName = "CardHeader"

const CardTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn(
      "text-2xl font-bold leading-tight tracking-tight text-foreground", 
      className
    )}
    {...props}
  />
))
CardTitle.displayName = "CardTitle"

const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
CardDescription.displayName = "CardDescription"

const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn("p-6 pt-0", className)} {...props} />
))
CardContent.displayName = "CardContent"

const CardFooter = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn("flex items-center p-6 pt-0", className)}
    {...props}
  />
))
CardFooter.displayName = "CardFooter"

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent, cardVariants }
