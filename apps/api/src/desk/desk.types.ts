import { Field, Float, InputType, Int, ObjectType } from "@nestjs/graphql";
import { IsOptional, IsString, MaxLength } from "class-validator";

@ObjectType("Exception")
export class ExceptionType {
  @Field() orderId: string;
  @Field() carrier: string;
  @Field() cutoff: string;
  @Field(() => Int) minutesToCutoff: number;
  @Field() stuckSince: string;
  @Field(() => Int) minutesStuck: number;
  @Field() stage: string;
  @Field() status: string;
  @Field(() => String, { nullable: true }) cause: string | null;
  @Field(() => Float) confidence: number;
  @Field(() => String, { nullable: true }) suggestedAction: string | null;
  @Field() automatic: boolean;
  @Field() owner: string;
  @Field() makesCutoffIfFixedNow: boolean;
  @Field(() => [String]) evidence: string[];
}

@ObjectType("LogEvent")
export class LogEventType {
  @Field() at: string;
  @Field() type: string;
  @Field({ description: "Event payload as JSON" }) data: string;
}

@ObjectType("OrderDetail")
export class OrderDetailType extends ExceptionType {
  @Field(() => [LogEventType]) events: LogEventType[];
  @Field(() => [String]) candidates: string[];
  @Field(() => String, { nullable: true }) fixLabel: string | null;
}

@ObjectType("FixResult")
export class FixResultType {
  @Field() orderId: string;
  @Field() action: string;
  @Field() effective: boolean;
  @Field() status: string;
  @Field(() => String, { nullable: true }) readyAt: string | null;
  @Field() makesCutoff: boolean;
  @Field() message: string;
}

@ObjectType("DeskSummary")
export class SummaryType {
  @Field() now: string;
  @Field(() => Int) stuck: number;
  @Field(() => Int) moving: number;
  @Field(() => Int) waitingForPerson: number;
  @Field(() => Int) atRisk: number;
  @Field(() => Int) automaticReady: number;
}

@InputType()
export class ApplyFixInput {
  @Field() @IsString() orderId: string;
  @Field() @IsString() action: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(80) confirmedBy?: string;
}
