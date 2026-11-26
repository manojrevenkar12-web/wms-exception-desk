import { ACTIONS } from "@wms/domain";
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";

export class ApplyFixDto {
  @IsIn(ACTIONS as unknown as string[])
  action: string;

  /** Name of the person who did or approved a fix that is not automatic. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  confirmedBy?: string;
}
