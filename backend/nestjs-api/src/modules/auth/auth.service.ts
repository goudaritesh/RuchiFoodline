import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { RoleName } from '@prisma/client';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { AuditService } from '../../common/audit/audit.module';
import { JwtUserPayload } from '../../common/decorators/auth.decorators';
import { EmailVerificationService } from '../../common/email/email-verification.module';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CreateAddressDto, LoginDto, RegisterDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly audit: AuditService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  private async buildUserAuthPayload(userId: string): Promise<{
    user: any;
    jwtPayload: JwtUserPayload;
  }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
        distributorProfile: {
          select: { id: true, approvalStatus: true, companyName: true },
        },
      },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive or missing');
    }

    const roles = user.userRoles.map((ur) => ur.role.name);
    if (!roles.includes(user.primaryRole)) roles.push(user.primaryRole);

    const permissions: string[] = Array.from(
      new Set<string>(
        user.userRoles.flatMap((ur: any) =>
          ur.role.rolePermissions.map((rp: any) => String(rp.permission.code)),
        ),
      ),
    );

    const jwtPayload: JwtUserPayload = {
      sub: user.id,
      email: user.email,
      role: user.primaryRole,
      roles,
      permissions,
    };

    const { passwordHash: _ph, ...safeUser } = user;
    return { user: { ...safeUser, roles, permissions }, jwtPayload };
  }

  private async issueTokens(jwtPayload: JwtUserPayload) {
    const accessToken = await this.jwtService.signAsync(jwtPayload, {
      secret: process.env.JWT_ACCESS_SECRET || 'change-me-dev-access-secret-min-32-chars',
      expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    });

    const refreshToken = await this.jwtService.signAsync(
      { sub: jwtPayload.sub, type: 'refresh', jti: crypto.randomUUID() },
      {
        secret: process.env.JWT_REFRESH_SECRET || 'change-me-dev-refresh-secret-min-32-chars',
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
      },
    );

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId: jwtPayload.sub,
        tokenHash: this.hashToken(refreshToken),
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  }

  async sendVerificationOtp(email: string) {
    const existing = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }
    return this.emailVerification.sendVerificationOtp(email);
  }

  async register(dto: RegisterDto) {
    const cleanEmail = await this.emailVerification.assertGenuineEmailDomain(dto.email);
    this.emailVerification.assertStrongPassword(dto.password, cleanEmail);
    await this.emailVerification.verifyAndConsumeOtp(cleanEmail, dto.emailOtp);

    const existing = await this.prisma.user.findUnique({
      where: { email: cleanEmail },
    });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const customerRole = await this.prisma.role.upsert({
      where: { name: RoleName.CUSTOMER },
      update: {},
      create: { name: RoleName.CUSTOMER, description: 'Retail e-commerce shopper' },
    });

    const user = await this.prisma.user.create({
      data: {
        email: cleanEmail,
        passwordHash,
        fullName: dto.fullName,
        phone: dto.phone,
        primaryRole: RoleName.CUSTOMER,
        userRoles: { create: { roleId: customerRole.id } },
      },
    });

    const { user: safeUser, jwtPayload } = await this.buildUserAuthPayload(user.id);
    const tokens = await this.issueTokens(jwtPayload);

    await this.audit.log({
      userId: user.id,
      action: 'AUTH_REGISTER',
      entityType: 'User',
      entityId: user.id,
    });

    return { user: safeUser, ...tokens };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const { user: safeUser, jwtPayload } = await this.buildUserAuthPayload(user.id);
    const tokens = await this.issueTokens(jwtPayload);

    await this.audit.log({
      userId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'User',
      entityId: user.id,
    });

    return { user: safeUser, ...tokens };
  }

  async refresh(refreshToken: string) {
    let decoded: { sub: string; type?: string };
    try {
      decoded = await this.jwtService.verifyAsync(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET || 'change-me-dev-refresh-secret-min-32-chars',
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired or been revoked');
    }

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const { user, jwtPayload } = await this.buildUserAuthPayload(decoded.sub);
    const tokens = await this.issueTokens(jwtPayload);
    return { user, ...tokens };
  }

  async logout(refreshToken?: string, userId?: string) {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: this.hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else if (userId) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { loggedOut: true };
  }

  async getProfile(userId: string) {
    const { user } = await this.buildUserAuthPayload(userId);
    return user;
  }

  async listAddresses(userId: string) {
    return this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createAddress(userId: string, dto: CreateAddressDto) {
    if (dto.isDefault) {
      await this.prisma.address.updateMany({
        where: { userId },
        data: { isDefault: false },
      });
    }
    return this.prisma.address.create({
      data: { ...dto, userId },
    });
  }

  async deleteAddress(userId: string, addressId: string) {
    const addr = await this.prisma.address.findUnique({ where: { id: addressId } });
    if (!addr) throw new NotFoundException('Address not found');
    if (addr.userId !== userId) throw new ForbiddenException('Cannot delete another user address');
    await this.prisma.address.delete({ where: { id: addressId } });
    return { deleted: true };
  }

  async listUsersForAdmin(role?: RoleName) {
    return this.prisma.user.findMany({
      where: role ? { primaryRole: role } : undefined,
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        primaryRole: true,
        isActive: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateUserRole(adminId: string, userId: string, newRole: RoleName, isActive?: boolean) {
    const role = await this.prisma.role.upsert({
      where: { name: newRole },
      update: {},
      create: { name: newRole },
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId } });
      await tx.userRole.create({ data: { userId, roleId: role.id } });
      return tx.user.update({
        where: { id: userId },
        data: {
          primaryRole: newRole,
          ...(typeof isActive === 'boolean' ? { isActive } : {}),
        },
        select: { id: true, email: true, fullName: true, primaryRole: true, isActive: true },
      });
    });

    await this.audit.log({
      userId: adminId,
      action: 'ADMIN_UPDATE_USER_ROLE',
      entityType: 'User',
      entityId: userId,
      details: { newRole, isActive },
    });

    return updated;
  }
}
