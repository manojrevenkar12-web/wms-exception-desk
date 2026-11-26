import { Controller, Get, NotFoundException } from "@nestjs/common";
import { DESIGNS, FIX, load } from "@wms/domain";

@Controller("results")
export class ResultsController {
  /** Held-out results once they exist, otherwise dev; dev is included for comparison. */
  @Get()
  results() {
    const held = load("heldout");
    const dev = load("dev");
    const main = held ?? dev;
    if (!main) throw new NotFoundException({ code: "no_results", message: "Run `npm run sim -- --split dev` and `npm run report`" });
    return {
      split: main.split,
      meta: { seeds: main.seeds, code_hash: main.code_hash, config_hash: main.config_hash },
      designs: DESIGNS.map(({ name, label, detection, autofix, gate, mode, replen }) => ({ name, label, detection, autofix, gate, mode, replen })),
      summary: main.summary,
      dev: held && dev ? { platform: dev.summary.platform } : null,
      fixes: FIX,
    };
  }
}
