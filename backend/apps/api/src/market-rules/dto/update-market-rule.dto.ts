import { Market } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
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
}
