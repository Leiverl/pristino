import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { createHmac } from 'crypto';
import { JsonRpcProvider, Wallet } from 'ethers';
import type { AuthenticatedUser } from '../common/types/authenticated-request.type';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BlockchainService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async anchorReport(reportId: string, requestUser: AuthenticatedUser) {
    const report = await this.prisma.report.findUnique({
      where: { id: reportId },
      include: {
        blockchainAnchor: true,
        lot: true,
      },
    });

    if (!report) {
      throw new NotFoundException('Report not found.');
    }

    if (report.blockchainAnchor) {
      return report.blockchainAnchor;
    }

    if (
      requestUser.role !== Role.ADMIN &&
      (!requestUser.companyId || requestUser.companyId !== report.lot.companyId)
    ) {
      throw new ForbiddenException(
        'You cannot anchor reports from another company.',
      );
    }

    const method = (
      this.configService.get<string>('BLOCKCHAIN_METHOD') ?? 'POESIG'
    ).toUpperCase();

    if (method === 'POLYGON') {
      return this.anchorOnPolygon(report.id, report.hash);
    }

    return this.anchorWithPoeSig(report.id, report.hash);
  }

  private async anchorWithPoeSig(reportId: string, hash: string) {
    const signedAt = new Date();
    const signedData = JSON.stringify({
      method: 'POESIG',
      hash,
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
        contentHash: hash,
        method: 'POESIG',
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

  private async anchorOnPolygon(reportId: string, hash: string) {
    const rpcUrl = this.configService.get<string>('POLYGON_RPC_URL');
    const privateKey = this.configService.get<string>('POLYGON_PRIVATE_KEY');

    if (!rpcUrl || !privateKey) {
      throw new ServiceUnavailableException(
        'Polygon RPC and wallet are not configured.',
      );
    }

    const provider = new JsonRpcProvider(rpcUrl);
    const wallet = new Wallet(privateKey, provider);
    const transaction = await wallet.sendTransaction({
      to: wallet.address,
      value: 0,
      data: `0x${hash}`,
    });
    const receipt = await transaction.wait(1);

    if (!receipt) {
      throw new ServiceUnavailableException(
        'Polygon transaction was not confirmed.',
      );
    }

    const explorer =
      this.configService.get<string>('POLYGON_EXPLORER_URL') ??
      'https://polygonscan.com/tx';
    const anchor = await this.prisma.blockchainAnchor.create({
      data: {
        contentHash: hash,
        method: 'POLYGON',
        txHash: transaction.hash,
        txUrl: `${explorer}/${transaction.hash}`,
        anchoredAt: new Date(),
        confirmedAt: new Date(),
      },
    });

    await this.prisma.report.update({
      where: { id: reportId },
      data: { blockchainAnchorId: anchor.id },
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
      isVerified:
        anchor.method === 'POLYGON'
          ? Boolean(anchor.txHash && anchor.confirmedAt)
          : this.verifyAnchor(anchor.signature, anchor.signedData),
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
