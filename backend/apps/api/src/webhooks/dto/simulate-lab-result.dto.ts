import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class SimulateLabResultDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  metabisulfitePpm?: number;

  @IsOptional()
  @IsBoolean()
  wssvDetected?: boolean;
}
