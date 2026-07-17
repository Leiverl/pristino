import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, Role } from '@prisma/client';
import {
  createHash,
  sign as signPayload,
  verify as verifySignature,
} from 'crypto';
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

    if (
      requestUser.role !== Role.ADMIN &&
      (!requestUser.companyId || requestUser.companyId !== report.lot.companyId)
    ) {
      throw new ForbiddenException(
        'You cannot anchor reports from another company.',
      );
    }

    if (!report.snapshot || !report.pdfHash) {
      throw new ConflictException(
        'Only reports with an immutable snapshot and PDF hash can be anchored.',
      );
    }

    if (report.supersededAt) {
      throw new ConflictException('Superseded reports cannot be anchored.');
    }

    const contentHash = createHash('sha256')
      .update(`${report.hash}:${report.pdfHash}`)
      .digest('hex');

    if (report.blockchainAnchor) {
      if (report.blockchainAnchor.contentHash !== contentHash) {
        throw new ConflictException(
          'Existing anchor does not match the immutable report content.',
        );
      }
      return report.blockchainAnchor;
    }

    const method = (
      this.configService.get<string>('BLOCKCHAIN_METHOD') ?? 'POESIG'
    ).toUpperCase();

    if (method === 'POLYGON') {
      return this.anchorOnPolygon(report.id, contentHash);
    }

    return this.anchorWithPoeSig(report.id, contentHash);
  }

  private async anchorWithPoeSig(reportId: string, hash: string) {
    const signedAt = new Date();
    const signedData = JSON.stringify({
      method: 'POESIG',
      hash,
      signedAt: signedAt.toISOString(),
    });
    const privateKey = this.configService.get<string>(
      'POESIG_PRIVATE_KEY_BASE64',
    );
    const publicKey = this.configService.get<string>(
      'POESIG_PUBLIC_KEY_BASE64',
    );
    if (!privateKey || !publicKey) {
      throw new ServiceUnavailableException(
        'PoESig Ed25519 keys are not configured.',
      );
    }
    let signature: string;
    try {
      signature = signPayload(
        null,
        Buffer.from(signedData),
        decodeKey(privateKey),
      ).toString('base64');
      if (
        !verifySignature(
          null,
          Buffer.from(signedData),
          decodeKey(publicKey),
          Buffer.from(signature, 'base64'),
        )
      ) {
        throw new Error('PoESig key pair does not match.');
      }
    } catch {
      throw new ServiceUnavailableException('PoESig key pair is invalid.');
    }

    return this.persistAnchor(reportId, {
      contentHash: hash,
      method: 'POESIG',
      signature,
      signedData,
      publicKey,
      anchoredAt: signedAt,
      confirmedAt: signedAt,
    });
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
    return this.persistAnchor(reportId, {
      contentHash: hash,
      method: 'POLYGON',
      txHash: transaction.hash,
      txUrl: `${explorer}/${transaction.hash}`,
      anchoredAt: new Date(),
      confirmedAt: new Date(),
    });
  }

  private async persistAnchor(
    reportId: string,
    data: Prisma.BlockchainAnchorUncheckedCreateInput,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const anchor = await tx.blockchainAnchor.create({ data });
        await tx.report.update({
          where: { id: reportId },
          data: { blockchainAnchorId: anchor.id },
        });
        return anchor;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.blockchainAnchor.findUnique({
          where: { contentHash: data.contentHash },
        });
        if (existing) {
          await this.prisma.report.update({
            where: { id: reportId },
            data: { blockchainAnchorId: existing.id },
          });
          return existing;
        }
      }
      throw error;
    }
  }

  async findAnchor(id: string, requestUser: AuthenticatedUser) {
    const anchor = await this.prisma.blockchainAnchor.findUnique({
      where: { id },
      include: {
        reports: {
          select: {
            id: true,
            lotId: true,
            hash: true,
            lot: { select: { companyId: true } },
          },
        },
      },
    });

    if (!anchor) {
      throw new NotFoundException('Anchor not found.');
    }

    if (
      requestUser.role !== Role.ADMIN &&
      !anchor.reports.some(
        (report) => report.lot.companyId === requestUser.companyId,
      )
    ) {
      throw new ForbiddenException(
        'You cannot access anchors from another company.',
      );
    }

    return {
      ...anchor,
      reports: anchor.reports.map((report) => ({
        id: report.id,
        lotId: report.lotId,
        hash: report.hash,
      })),
      isVerified:
        anchor.method === 'POLYGON'
          ? Boolean(anchor.txHash && anchor.confirmedAt)
          : this.verifyAnchor(
              anchor.signature,
              anchor.signedData,
              anchor.publicKey,
              anchor.contentHash,
            ),
    };
  }

  private verifyAnchor(
    signature: string | null,
    signedData: string | null,
    publicKey: string | null,
    expectedHash: string,
  ) {
    if (!signature || !signedData || !publicKey) {
      return false;
    }

    try {
      const payload = JSON.parse(signedData) as {
        method?: unknown;
        hash?: unknown;
        signedAt?: unknown;
      };
      if (
        payload.method !== 'POESIG' ||
        payload.hash !== expectedHash ||
        typeof payload.signedAt !== 'string' ||
        Number.isNaN(Date.parse(payload.signedAt))
      ) {
        return false;
      }
      return verifySignature(
        null,
        Buffer.from(signedData),
        decodeKey(publicKey),
        Buffer.from(signature, 'base64'),
      );
    } catch {
      return false;
    }
  }
}

function decodeKey(value: string) {
  return Buffer.from(value, 'base64').toString('utf8');
}
