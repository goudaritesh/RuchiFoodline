import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleName } from '@prisma/client';
import { JwtUserPayload, PERMISSIONS_KEY, ROLES_KEY } from '../decorators/auth.decorators';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleName[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles?.length && !requiredPermissions?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as JwtUserPayload | undefined;
    if (!user) {
      throw new ForbiddenException('Missing authenticated user context');
    }

    if (requiredRoles?.length) {
      const userRoles = new Set<RoleName>([user.role, ...(user.roles || [])]);
      const hasRole = requiredRoles.some((r) => userRoles.has(r));
      if (!hasRole) {
        throw new ForbiddenException(`Requires one of roles: ${requiredRoles.join(', ')}`);
      }
    }

    if (requiredPermissions?.length) {
      const userPerms = new Set<string>(user.permissions || []);
      const hasPerms = requiredPermissions.every((p) => userPerms.has(p));
      if (!hasPerms) {
        throw new ForbiddenException('Insufficient permissions');
      }
    }

    return true;
  }
}
