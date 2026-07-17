import { Market } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Min,
} from 'class-validator';

export class UpdateMarketRuleDto {
  @IsOptional()
  @IsEnum(Market)
  market?: Market;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxMetabisulfitePpm?: number | null;

  @IsOptional()
  @IsBoolean()
  wssvRequired?: boolean;

  @IsOptional()
  @IsString()
  wssvTolerance?: string | null;

  @IsOptional()
  @IsString()
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  regulatoryVersion?: string;

  @IsOptional()
  @IsUrl()
  sourceUrl?: string | null;

  @IsOptional()
  @IsDateString()
  effectiveAt?: string | null;
}
