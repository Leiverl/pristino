import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { hash, compare } from 'bcryptjs';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { stripPasswordHash } from '../users/user-response.util';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { TokenDto } from './dto/token.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto, bootstrapSecret?: string) {
    const expectedBootstrapSecret =
      this.configService.get<string>('BOOTSTRAP_SECRET');
    if (
      !expectedBootstrapSecret ||
      !bootstrapSecret ||
      !safeEqual(bootstrapSecret, expectedBootstrapSecret)
    ) {
      throw new ForbiddenException('Bootstrap registration is not available.');
    }

    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('Email already in use.');
    }

    const userCount = await this.prisma.user.count();
    const requestedRole = dto.role ?? Role.ADMIN;

    if (userCount > 0) {
      throw new ForbiddenException(
        'Public registration is closed. Ask an admin to create the account.',
      );
    }

    if (requestedRole !== Role.ADMIN) {
      throw new ForbiddenException('The bootstrap account must be an admin.');
    }

    if (dto.companyId) {
      const company = await this.prisma.company.findUnique({
        where: { id: dto.companyId },
      });
      if (!company) {
        throw new ConflictException('Company does not exist.');
      }
    }

    const passwordHash = await hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash,
        name: dto.name,
        role: requestedRole,
        phone: dto.phone,
        companyId: dto.companyId,
      },
      include: {
        company: true,
      },
    });

    return this.createAuthResponse(user);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
      include: { company: true },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    const isPasswordValid = await compare(dto.password, user.passwordHash);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.createAuthResponse(user);
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { company: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    return stripPasswordHash(user);
  }

  async refresh(dto: TokenDto) {
    let payload: { sub: string; sid: string };

    try {
      payload = await this.jwtService.verifyAsync(dto.refreshToken, {
        secret:
          this.configService.get<string>('JWT_REFRESH_SECRET') ??
          'pristino-dev-refresh-secret',
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token.');
    }

    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.sid },
      include: { user: { include: { company: true } } },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      session.refreshTokenHash !== this.hashToken(dto.refreshToken) ||
      !session.user.isActive
    ) {
      throw new UnauthorizedException('Refresh session is no longer valid.');
    }

    const consumed = await this.prisma.authSession.updateMany({
      where: {
        id: session.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });
    if (consumed.count !== 1) {
      throw new UnauthorizedException('Refresh session is no longer valid.');
    }

    return this.createAuthResponse(session.user);
  }

  async logout(dto: TokenDto) {
    try {
      const payload = await this.jwtService.verifyAsync<{ sid: string }>(
        dto.refreshToken,
        {
          secret:
            this.configService.get<string>('JWT_REFRESH_SECRET') ??
            'pristino-dev-refresh-secret',
          ignoreExpiration: true,
        },
      );

      await this.prisma.authSession.updateMany({
        where: { id: payload.sid, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } catch {
      // Logout is intentionally idempotent.
    }

    return { success: true };
  }

  private async createAuthResponse(user: {
    id: string;
    email: string;
    name: string;
    role: Role;
    companyId: string | null;
    passwordHash: string;
    [key: string]: unknown;
  }) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      companyId: user.companyId,
      name: user.name,
    };

    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: `pending-${randomUUID()}`,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    const accessToken = await this.jwtService.signAsync(
      { ...payload, sid: session.id },
      {
        secret:
          this.configService.get<string>('JWT_SECRET') ?? 'pristino-dev-secret',
        expiresIn: '15m',
      },
    );
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, sid: session.id },
      {
        secret:
          this.configService.get<string>('JWT_REFRESH_SECRET') ??
          'pristino-dev-refresh-secret',
        expiresIn: '30d',
      },
    );

    await this.prisma.authSession.update({
      where: { id: session.id },
      data: { refreshTokenHash: this.hashToken(refreshToken) },
    });

    return {
      accessToken,
      refreshToken,
      user: stripPasswordHash(user),
    };
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}

function safeEqual(value: string, expected: string) {
  const valueBuffer = Buffer.from(value);
  const expectedBuffer = Buffer.from(expected);
  return (
    valueBuffer.length === expectedBuffer.length &&
    timingSafeEqual(valueBuffer, expectedBuffer)
  );
}
