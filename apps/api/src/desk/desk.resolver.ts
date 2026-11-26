import { Args, Mutation, Query, Resolver } from "@nestjs/graphql";
import { GraphQLError } from "graphql";
import { FixRejected } from "@wms/domain";
import { DeskService } from "./desk.service";
import { ApplyFixInput, ExceptionType, FixResultType, OrderDetailType, SummaryType } from "./desk.types";

@Resolver()
export class DeskResolver {
  constructor(private readonly svc: DeskService) {}

  @Query(() => SummaryType)
  summary() {
    return this.svc.desk.summary();
  }

  @Query(() => [ExceptionType])
  exceptions(@Args("cause", { nullable: true }) cause?: string, @Args("status", { nullable: true }) status?: string) {
    return this.svc.desk.exceptions({ cause, status });
  }

  @Query(() => OrderDetailType, { nullable: true })
  order(@Args("id") id: string) {
    const o = this.svc.desk.order(id);
    if (!o) return null;
    return { ...o, candidates: o.diagnosis.candidates, events: o.events.map((e) => ({ at: e.at, type: e.type, data: JSON.stringify(e.data) })) };
  }

  @Mutation(() => FixResultType)
  applyFix(@Args("input") input: ApplyFixInput) {
    try {
      return this.svc.desk.applyFix(input.orderId, input.action, input.confirmedBy);
    } catch (e) {
      if (e instanceof FixRejected) throw new GraphQLError(e.message, { extensions: { code: e.code.toUpperCase() } });
      throw e;
    }
  }
}
