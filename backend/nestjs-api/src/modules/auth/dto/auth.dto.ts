import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class SendEmailOtpDto {
  @ApiProperty({ example: 'user@gmail.com' })
  @IsEmail()
  email: string;
}

export class RegisterDto {
  @ApiProperty({ example: 'user@gmail.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 8, example: 'StrongPass@123' })
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: 'Rohan Patel' })
  @IsString()
  @MinLength(2)
  fullName: string;

  @ApiPropertyOptional({ example: '+91-9800012345' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiProperty({ example: '123456', description: '6-digit verification code sent to genuine email' })
  @IsString()
  emailOtp: string;
}

export class LoginDto {
  @ApiProperty({ example: 'customer@ruchifoodline.demo' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'Customer@1234' })
  @IsString()
  password: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  refreshToken: string;
}

export class CreateAddressDto {
  @ApiProperty({ example: 'Home' })
  @IsString()
  label: string;

  @ApiProperty({ example: 'Ananya Mohanty' })
  @IsString()
  recipient: string;

  @ApiProperty({ example: '+91-9800000005' })
  @IsString()
  phone: string;

  @ApiProperty({ example: 'Plot 42, Saheed Nagar' })
  @IsString()
  line1: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  line2?: string;

  @ApiProperty({ example: 'Bhubaneswar' })
  @IsString()
  city: string;

  @ApiProperty({ example: 'Odisha' })
  @IsString()
  state: string;

  @ApiProperty({ example: '751007' })
  @IsString()
  postalCode: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
