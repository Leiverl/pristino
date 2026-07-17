import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';

export class CreateWorkerHealthRecordDto {
  @IsString()
  workerId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  temperature?: number;

  @IsBoolean()
  hasSymptoms!: boolean;

  @IsOptional()
  @IsString()
  symptoms?: string;

  @IsBoolean()
  hasHandWounds!: boolean;

  @IsOptional()
  @IsString()
  handWoundsDesc?: string;

  @IsBoolean()
  isFitForWork!: boolean;
}
