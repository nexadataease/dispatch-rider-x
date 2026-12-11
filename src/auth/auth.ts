import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from '../core/schemas';

export const Roles = (...roles: string[]) => SetMetadata('roles', roles);
export const Me = createParamDecorator((_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private reflector: Reflector, @InjectModel(User.name) private users: Model<User>) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    let payload: { sub: string };
    try { payload = this.jwt.verify(req.headers.authorization?.split(' ')[1]); }
    catch { throw new UnauthorizedException(); }
    const user = await this.users.findById(payload.sub);
    if (!user || user.blocked) throw new UnauthorizedException();
    const roles = this.reflector.getAllAndOverride<string[]>('roles', [ctx.getHandler(), ctx.getClass()]);
    if (roles && !roles.includes(user.role)) throw new ForbiddenException();
    if (user.role === 'driver' && roles?.includes('driver') && !user.approved) throw new ForbiddenException('Awaiting admin approval');
    req.user = user;
    return true;
  }
}
