import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateWorkerHealthRecordDto } from './create-worker-health-record.dto';

describe('CreateWorkerHealthRecordDto', () => {
  it('trims string fields before validation', async () => {
    const dto = plainToInstance(CreateWorkerHealthRecordDto, {
      ...validRecord(),
      workerId: ' worker-1 ',
      hasSymptoms: true,
      symptoms: ' nausea ',
      isFitForWork: false,
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.workerId).toBe('worker-1');
    expect(dto.symptoms).toBe('nausea');
  });

  it.each([
    [{ hasSymptoms: true, symptoms: '   ' }, 'symptoms'],
    [{ hasHandWounds: true, handWoundsDesc: '   ' }, 'handWoundsDesc'],
  ])('rejects a blank required description', async (changes, property) => {
    const dto = plainToInstance(CreateWorkerHealthRecordDto, {
      ...validRecord(),
      ...changes,
    });

    const errors = await validate(dto);

    expect(errors.map((error) => error.property)).toContain(property);
  });

  it.each([
    { hasSymptoms: true, symptoms: 'fever' },
    { hasHandWounds: true, handWoundsDesc: 'cut' },
  ])(
    'rejects fit-for-work when a health finding is present',
    async (changes) => {
      const dto = plainToInstance(CreateWorkerHealthRecordDto, {
        ...validRecord(),
        ...changes,
        isFitForWork: true,
      });

      const errors = await validate(dto);

      expect(errors.map((error) => error.property)).toContain('isFitForWork');
    },
  );
});

function validRecord() {
  return {
    workerId: 'worker-1',
    hasSymptoms: false,
    hasHandWounds: false,
    isFitForWork: true,
  };
}
