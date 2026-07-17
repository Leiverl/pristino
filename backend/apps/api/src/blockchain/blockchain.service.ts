import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BlockchainService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async anchorReport(reportId: string) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        blockchainAnchor: true,
      },
    });

    if (!report) {
      throw new NotFoundException('Report not found.');
    }

    if (report.blockchainAnchor) {
      return report.blockchainAnchor;
    }

    const method =
      this.configService.get<string>('BLOCKCHAIN_METHOD') ?? 'POESIG';
    const signedAt = new Date();
    const signedData = JSON.stringify({
      method,
      hash: report.hash,
      signedAt: signedAt.toISOString(),
    });
    const secret =
      this.configService.get<string>('BLOCKCHAIN_PRIVATE_KEY') ??
      this.configService.get<string>('JWT_SECRET') ??
      'pristino-local-poesig';
    const signature = createHmac('sha256', secret)
      .update(signedData)
      .digest('hex');

    const anchor = await this.prisma.blockchainAnchor.create({
      data: {
        contentHash: report.hash,
        method,
        signature,
        signedData,
        anchoredAt: signedAt,
        confirmedAt: signedAt,
      },
    });

    await this.prisma.report.update({
      where: { id: reportId },
      data: {
        blockchainAnchorId: anchor.id,
      },
    });

    return anchor;
  }

  async findAnchor(id: string) {
    const anchor = await this.prisma.blockchainAnchor.findUnique({
      where: { id },
      include: {
        reports: {
          select: {
            id: true,
            lotId: true,
            hash: true,
          },
        },
      },
    });

    if (!anchor) {
      throw new NotFoundException('Anchor not found.');
    }

    return {
      ...anchor,
      isSignatureValid: this.verifyAnchor(anchor.signature, anchor.signedData),
    };
  }

  private verifyAnchor(signature: string | null, signedData: string | null) {
    if (!signature || !signedData) {
      return false;
    }

    const secret =
      this.configService.get<string>('BLOCKCHAIN_PRIVATE_KEY') ??
      this.configService.get<string>('JWT_SECRET') ??
      'pristino-local-poesig';

    const expected = createHmac('sha256', secret)
      .update(signedData)
      .digest('hex');
    return expected === signature;
  }
}
