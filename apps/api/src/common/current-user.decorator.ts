import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export type RequestUser = {
  sub: string;
  email: string;
  permissions: string[];
  roles: string[];
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestUser | undefined => {
    return context.switchToHttp().getRequest().user;
  },
);
