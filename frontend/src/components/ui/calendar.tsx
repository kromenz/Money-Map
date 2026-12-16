"use client"

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { DayPicker, type DayPickerProps } from "react-day-picker"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const NAV_BUTTON = cn(
  buttonVariants({ variant: "ghost", size: "icon" }),
  "size-9 aria-disabled:pointer-events-none aria-disabled:opacity-40"
)

/**
 * O DayPicker com as cores da app. Nao se importa o style.css dele: as classes
 * daqui substituem-no todo, e assim segue o tema claro e o escuro.
 */
function Calendar({ className, ...props }: DayPickerProps) {
  return (
    <DayPicker
      weekStartsOn={1}
      className={cn("w-fit", className)}
      classNames={{
        months: "relative",
        month: "flex flex-col gap-2",
        month_caption: "flex h-9 items-center justify-center",
        caption_label: "text-sm font-medium",
        nav: "absolute inset-x-0 top-0 flex items-center justify-between",
        button_previous: NAV_BUTTON,
        button_next: NAV_BUTTON,
        month_grid: "border-collapse",
        weekday: "size-9 text-xs font-normal text-muted-foreground",
        day: "group/day p-0 text-center text-sm",
        // Na celula e nao no botao: quando hoje e tambem o dia escolhido, a cor
        // do botao ganha. No botao as duas empatavam e o numero desaparecia.
        today: "font-bold text-primary",
        day_button: cn(
          "flex size-9 cursor-pointer items-center justify-center rounded-md tabular-nums outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
          "group-data-[selected=true]/day:bg-primary group-data-[selected=true]/day:text-primary-foreground"
        ),
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === "left" ? <ChevronLeftIcon /> : <ChevronRightIcon />,
      }}
      {...props}
    />
  )
}

export { Calendar }
