import { BadRequestException, Global, Injectable, Logger, Module } from '@nestjs/common';
import crypto from 'node:crypto';
import dns from 'node:dns';
import nodemailer from 'nodemailer';
import { CacheService } from '../cache/cache.module';

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'trashmail.com',
  'fakeinbox.com',
  'sharklasers.com',
  'getnada.com',
  'dispostable.com',
  'maildrop.cc',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'invalid.com',
  'ruchifoodline.demo',
]);

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(private readonly cache: CacheService) {}

  async assertGenuineEmailDomain(rawEmail: string): Promise<string> {
    const email = rawEmail.trim().toLowerCase();
    const parts = email.split('@');
    if (parts.length !== 2 || !parts[0] || !parts[1] || !parts[1].includes('.')) {
      throw new BadRequestException('Please enter a valid email address.');
    }

    const domain = parts[1];
    if (DISPOSABLE_DOMAINS.has(domain)) {
      throw new BadRequestException(
        `Disposable or demo email domains (${domain}) are not permitted. Please use your genuine email ID.`,
      );
    }

    try {
      const mxRecords = await dns.promises.resolveMx(domain);
      if (!mxRecords || mxRecords.length === 0) {
        throw new BadRequestException(
          `Email domain "${domain}" has no valid mail server (MX record check failed).`,
        );
      }
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(
        `Unable to verify a genuine mail server for "${domain}". Please use a valid real email ID.`,
      );
    }

    return email;
  }

  assertStrongPassword(password: string, email: string) {
    if (!password || password.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters long.');
    }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      throw new BadRequestException(
        'Password must include uppercase, lowercase, a number, and a special character.',
      );
    }
    if (password.toLowerCase() === email.toLowerCase()) {
      throw new BadRequestException('Password cannot be the same as your email address.');
    }
  }

  private hashOtp(email: string, otp: string): string {
    return crypto.createHash('sha256').update(`${email}:${otp}`).digest('hex');
  }

  async sendVerificationOtp(rawEmail: string) {
    const email = await this.assertGenuineEmailDomain(rawEmail);
    const otp = String(crypto.randomInt(100000, 999999));
    await this.cache.set(`email_otp:${email}`, { hash: this.hashOtp(email, otp) }, 600);

    const smtpHost = process.env.SMTP_HOST;
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;

    if (smtpHost && smtpUser && smtpPass) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        auth: { user: smtpUser, pass: smtpPass },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || smtpUser,
        to: email,
        subject: 'Ruchi Foodline Portfolio – Email Verification Code',
        text: `Your verification code is ${otp}. It expires in 10 minutes.`,
      });

      return {
        sent: true,
        deliveryMode: 'SMTP',
        message: `Verification code sent to ${email}.`,
      };
    }

    // Local development / portfolio sandbox mode when SMTP credentials are not provided
    this.logger.log(`[SANDBOX_EMAIL_OTP] ${email} -> ${otp}`);
    return {
      sent: true,
      deliveryMode: 'SANDBOX_PREVIEW',
      message: `Genuine email domain verified via DNS MX. SMTP not configured; use sandbox preview OTP below.`,
      ...(process.env.NODE_ENV !== 'production' ? { sandboxPreviewOtp: otp } : {}),
    };
  }

  async verifyAndConsumeOtp(rawEmail: string, otp: string) {
    const email = await this.assertGenuineEmailDomain(rawEmail);
    if (!otp || !/^\d{6}$/.test(otp.trim())) {
      throw new BadRequestException('A valid 6-digit email verification OTP is required.');
    }
    const key = `email_otp:${email}`;
    const stored = await this.cache.get<{ hash: string }>(key);
    if (!stored || stored.hash !== this.hashOtp(email, otp.trim())) {
      throw new BadRequestException('Invalid or expired email verification OTP.');
    }
    await this.cache.del(key);
  }
}

@Global()
@Module({
  providers: [EmailVerificationService],
  exports: [EmailVerificationService],
})
export class EmailVerificationModule {}
