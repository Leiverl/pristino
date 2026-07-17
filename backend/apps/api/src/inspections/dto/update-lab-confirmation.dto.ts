import { Type } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsNumber } from 'class-validator';

export class UpdateLabConfirmationDto {
  @IsOptional()
  @IsBoolean()
  labConfirmed?: boolean;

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
