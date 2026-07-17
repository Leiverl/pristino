import { Injectable } from '@nestjs/common';
import { InspectionsService } from '../inspections/inspections.service';
import { LabResultDto } from './dto/lab-result.dto';

@Injectable()
export class WebhooksService {
  constructor(private readonly inspectionsService: InspectionsService) {}

  receiveLabResult(dto: LabResultDto) {
    return this.inspectionsService.applyLabResult(dto.inspectionId, {
      labConfirmed: true,
      labMetabisulfite: dto.labMetabisulfite,
      labWssvResult: dto.labWssvResult,
      labReportRef: dto.labReportRef,
    });
  }
}
