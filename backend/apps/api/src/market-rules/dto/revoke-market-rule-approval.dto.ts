import { IsString, MaxLength, MinLength } from 'class-validator';

export class RevokeMarketRuleApprovalDto {
  @IsString()
  @MinLength(20)
  @MaxLength(1000)
  rationale!: string;
}
