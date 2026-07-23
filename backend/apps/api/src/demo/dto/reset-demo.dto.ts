import { Equals } from 'class-validator';

export const DEMO_RESET_CONFIRMATION = 'RESET_PRISTINO_DEMO';

export class ResetDemoDto {
  @Equals(DEMO_RESET_CONFIRMATION)
  confirmation!: string;
}
