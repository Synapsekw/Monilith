"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker, type DayPickerProps } from "react-day-picker";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export type CalendarProps = DayPickerProps;

/**
 * Pulse calendar — a shadcn-style wrapper over react-day-picker (v10), themed
 * with semantic Pulse tokens (monochrome chrome + the single brand accent) so
 * it renders identical, polished DOM in every browser. This replaces the native
 * `<input type="date">` picker, which Safari renders with no calendar indicator
 * and an unstylable OS dropdown.
 *
 * Layout is supplied entirely through `classNames` (Tailwind utilities) rather
 * than react-day-picker's stylesheet, so there is no default-blue accent to
 * override and nothing to import globally.
 */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  fixedWeeks = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      // Render a constant 6 week-rows per month so the calendar height never
      // changes between months — otherwise paging through months (4/5/6-week
      // spans) makes the popover jump up and down.
      fixedWeeks={fixedWeeks}
      className={cn("p-1", className)}
      classNames={{
        months: "relative flex flex-col gap-4",
        month: "flex w-full flex-col gap-4",
        month_caption: "flex h-8 items-center justify-center px-8 pointer-coarse:h-11 pointer-coarse:px-11",
        caption_label: "text-sm font-medium text-foreground",
        nav: "absolute inset-x-0 top-0 flex h-8 items-center justify-between pointer-coarse:h-11",
        button_previous: cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "size-7 text-muted-foreground hover:text-foreground",
        ),
        button_next: cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "size-7 text-muted-foreground hover:text-foreground",
        ),
        month_grid: "w-full border-collapse",
        weekdays: "flex",
        weekday:
          "w-9 text-xs font-normal text-muted-foreground pointer-coarse:w-11 pointer-coarse:max-w-[calc((100vw-3rem)/7)]",
        week: "mt-1 flex w-full",
        day: "relative size-9 p-0 text-center text-sm pointer-coarse:size-11 pointer-coarse:max-w-[calc((100vw-3rem)/7)]",
        day_button: cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "size-9 rounded-md p-0 font-normal aria-selected:opacity-100 pointer-coarse:size-full",
        ),
        selected:
          "[&>button]:bg-primary [&>button]:text-primary-foreground [&>button]:hover:bg-primary [&>button]:hover:text-primary-foreground",
        today: "[&>button]:bg-accent [&>button]:text-accent-foreground",
        outside: "text-muted-foreground/50",
        disabled: "text-muted-foreground opacity-50",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: chevronClassName }) => {
          const Icon = orientation === "left" ? ChevronLeft : ChevronRight;
          return <Icon className={cn("size-4", chevronClassName)} />;
        },
      }}
      {...props}
    />
  );
}

export { Calendar };
