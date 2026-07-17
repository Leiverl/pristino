import { InspectionStatus, ResultSource } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsNumber,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateInspectionDto {
  @IsOptional()
  @IsUUID()
  clientRequestId?: string;

  @IsString()
  lotId!: string;

  @IsString()
  photoId!: string;

  @IsOptional()
  @IsEnum(InspectionStatus)
  status?: InspectionStatus;

  @IsOptional()
  @IsEnum(ResultSource)
  source?: ResultSource;

  @IsOptional()
  @IsBoolean()
  wssvDetected?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1)
  wssvConfidence?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  wssvLesionCount?: number;

  @IsOptional()
  @IsString()
  wssvModelVersion?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  metabisulfiteEstimated?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  metabisulfiteMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  metabisulfiteMax?: number;

  @IsOptional()
  @IsString()
  metabisulfiteModelVersion?: string;
}
