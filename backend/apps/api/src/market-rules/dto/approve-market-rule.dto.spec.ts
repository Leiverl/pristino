import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  ApproveMarketRuleDto,
  REGULATORY_APPROVAL_ATTESTATION,
} from './approve-market-rule.dto';

describe('ApproveMarketRuleDto', () => {
  it('requires explicit attestation, sources and a meaningful rationale', async () => {
    const dto = plainToInstance(ApproveMarketRuleDto, {
      sourceUrls: ['https://www.fda.gov/food/rule'],
      rationale: 'Authoritative source and operational scope were reviewed.',
      attestation: REGULATORY_APPROVAL_ATTESTATION,
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects a casual approval payload', async () => {
    const dto = plainToInstance(ApproveMarketRuleDto, {
      sourceUrls: ['not-a-url'],
      rationale: 'ok',
      attestation: true,
    });

    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });
});
