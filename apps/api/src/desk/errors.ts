import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { FixRejected } from "@wms/domain";

/** Maps the domain's refusal to the HTTP status a client can act on. */
export function toHttp(e: unknown): never {
  if (e instanceof FixRejected) {
    const body = { code: e.code, message: e.message };
    if (e.code === "unknown_order") throw new NotFoundException(body);
    if (e.code === "unknown_action") throw new BadRequestException(body);
    if (e.code === "not_stuck") throw new ConflictException(body);
    throw new ForbiddenException(body); // needs_person, blocked_by_hold
  }
  throw e;
}
