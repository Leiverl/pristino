import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateLabConfirmationDto {
  @IsOptional()
  @IsBoolean()
  labConfirmed?: boolean;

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
  @MaxLength(200)
  labReportRef?: string;
}
