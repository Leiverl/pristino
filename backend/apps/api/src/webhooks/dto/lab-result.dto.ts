import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';

export class LabResultDto {
  @IsString()
  inspectionId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  labMetabisulfite?: number;

  @IsOptional()
  @IsBoolean()
  labWssvResult?: boolean;

  @IsOptional()
  @IsString()
  labReportRef?: string;
}
