import { InspectionStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
  IsNumber,
} from 'class-validator';

export class CreateInspectionDto {
  @IsString()
  lotId!: string;

  @IsString()
  photoId!: string;

  @IsOptional()
  @IsEnum(InspectionStatus)
  status?: InspectionStatus;

  @IsOptional()
  @IsBoolean()
  wssvDetected?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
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
  metabisulfiteEstimated?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  metabisulfiteMin?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  metabisulfiteMax?: number;

  @IsOptional()
  @IsString()
  metabisulfiteModelVersion?: string;
}
