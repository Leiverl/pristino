import { LotStatus, ShrimpSpecies } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateLotDto {
  @IsString()
  @MinLength(3)
  batchCode!: string;

  @IsString()
  companyId!: string;

  @IsOptional()
  @IsEnum(ShrimpSpecies)
  species?: ShrimpSpecies;

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  weightKg!: number;

  @IsOptional()
  @IsString()
  originFarm?: string;

  @IsOptional()
  @IsDateString()
  harvestDate?: string;

  @IsOptional()
  @IsString()
  containerId?: string;

  @IsOptional()
  @IsString()
  destinationPort?: string;

  @IsOptional()
  @IsEnum(LotStatus)
  status?: LotStatus;

  @IsOptional()
  @IsString()
  notes?: string;
}
