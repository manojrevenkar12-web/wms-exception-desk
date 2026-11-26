import { Controller, Get } from "@nestjs/common";
import { DeskService } from "../desk/desk.service";

@Controller("health")
export class HealthController {
  constructor(private readonly svc: DeskService) {}

  @Get()
  health() {
    return { status: "ok", deskClock: this.svc.desk.clock };
  }
}
