import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsString,
  IsUrl,
  MaxLength,
  MinLength,
} from 'class-validator';

export const REGULATORY_APPROVAL_ATTESTATION =
  'I_CONFIRM_AUTHORITATIVE_REGULATORY_REVIEW';

export class ApproveMarketRuleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @IsUrl({ require_protocol: true }, { each: true })
  sourceUrls!: string[];

  @IsString()
  @MinLength(20)
  @MaxLength(1000)
  rationale!: string;

  @Equals(REGULATORY_APPROVAL_ATTESTATION)
  attestation!: string;
}
