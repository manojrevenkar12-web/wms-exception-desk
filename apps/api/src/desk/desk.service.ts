import { Injectable } from "@nestjs/common";
import { loadConfig, LiveDesk, type Config } from "@wms/domain";

/** Holds the live desk: one simulated day frozen at "now". Reset returns it to the start. */
@Injectable()
export class DeskService {
  private readonly cfg: Config = loadConfig();
  private live = new LiveDesk(this.cfg);

  get desk(): LiveDesk {
    return this.live;
  }

  reset(): void {
    this.live = new LiveDesk(this.cfg);
  }
}
