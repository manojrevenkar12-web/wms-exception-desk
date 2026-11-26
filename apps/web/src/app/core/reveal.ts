import { Directive, ElementRef, inject, input, type AfterViewInit } from "@angular/core";
import { animate } from "motion";
import { motion as m } from "./tokens";

/** Page-load reveal for the first few key elements: fade and rise by a few pixels, staggered. */
@Directive({ selector: "[wmsReveal]" })
export class Reveal implements AfterViewInit {
  readonly wmsReveal = input<number | string>(0);
  private readonly el = inject(ElementRef<HTMLElement>);

  ngAfterViewInit(): void {
    if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const i = Number(this.wmsReveal() || 0);
    animate(this.el.nativeElement, { opacity: [0, 1], transform: [`translateY(${m.travel}px)`, "translateY(0px)"] }, { duration: m.standard, ease: m.easeOut, delay: Math.min(i * m.stagger, m.staggerCap) });
  }
}
