import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class LabResultDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  inspectionId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  labMetabisulfite?: number;

  @IsOptional()
  @IsBoolean()
  labWssvResult?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  labReportRef?: string;
}
