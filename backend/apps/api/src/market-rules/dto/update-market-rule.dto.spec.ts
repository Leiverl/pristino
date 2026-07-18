import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateMarketRuleDto } from './update-market-rule.dto';

describe('UpdateMarketRuleDto', () => {
  it('does not expose regulatory approval through the normal update DTO', async () => {
    const dto = plainToInstance(UpdateMarketRuleDto, {
      regulatoryVersion: 'TEST-1',
      sourceUrl: 'https://regulator.example/rule',
      effectiveAt: '2026-01-01T00:00:00.000Z',
      approvalStatus: 'APPROVED',
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ property: 'approvalStatus' }),
      ]),
    );
  });
});
