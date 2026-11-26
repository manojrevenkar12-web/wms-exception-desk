import { Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Query } from "@nestjs/common";
import { DeskService } from "./desk.service";
import { ApplyFixDto } from "./dto";
import { toHttp } from "./errors";

@Controller()
export class DeskController {
  constructor(private readonly svc: DeskService) {}

  @Get("desk/summary")
  summary() {
    return this.svc.desk.summary();
  }

  @Get("exceptions")
  exceptions(@Query("cause") cause?: string, @Query("status") status?: string) {
    return { now: this.svc.desk.clock, items: this.svc.desk.exceptions({ cause, status }) };
  }

  @Get("orders/:id")
  order(@Param("id") id: string) {
    const o = this.svc.desk.order(id);
    if (!o) throw new NotFoundException({ code: "unknown_order", message: `No stuck order ${id}` });
    return o;
  }

  @Post("orders/:id/fix")
  @HttpCode(200)
  fix(@Param("id") id: string, @Body() body: ApplyFixDto) {
    try {
      return this.svc.desk.applyFix(id, body.action, body.confirmedBy);
    } catch (e) {
      toHttp(e);
    }
  }

  @Post("desk/reset")
  @HttpCode(204)
  reset() {
    this.svc.reset();
  }
}
