import { Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsEmail, IsIn, IsLatitude, IsLongitude, IsMongoId, IsOptional, IsString, MinLength, ValidateNested } from 'class-validator';
import { FLOW, VEHICLES } from '../core/schemas';

export class RegisterDto {
  @IsString() name: string;
  @IsEmail() email: string;
  @IsString() phone: string;
  @MinLength(8) password: string;
  @IsIn(['customer', 'driver']) role: string;
  @IsOptional() @IsIn(VEHICLES) vehicleType?: string;
  @IsOptional() @IsString() plateNumber?: string;
}
export class LoginDto { @IsEmail() email: string; @IsString() password: string; }
export class PointDto { @IsLatitude() lat: number; @IsLongitude() lng: number; }
export class PlaceDto extends PointDto { @IsString() address: string; }
export class CreateOrderDto {
  @IsIn(VEHICLES) vehicleType: string;
  @IsString() packageDescription: string;
  @IsString() recipientPhone: string;
  @IsDefined() @ValidateNested() @Type(() => PlaceDto) pickup: PlaceDto;
  @IsDefined() @ValidateNested() @Type(() => PlaceDto) dropoff: PlaceDto;
}
export class StatusDto {
  @IsIn(FLOW.slice(1)) status: string;
  @IsOptional() @IsString() deliveryCode?: string;
}
export class TokenDto { @IsString() fcmToken: string; }
export class OnlineDto { @IsBoolean() online: boolean; }
export class AssignDto { @IsMongoId() driverId: string; }
