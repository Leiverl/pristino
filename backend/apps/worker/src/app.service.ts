import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getOverview() {
    return {
      service: 'pristino-worker',
      phase: 'setup',
      status: 'idle',
    };
  }

  getHealth() {
    return {
      service: 'pristino-worker',
      status: 'healthy',
    };
  }
}
