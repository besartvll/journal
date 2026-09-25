import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export type RequestUser = {
  sub: string;
  email: string;
  sessionId: string;
  permissions: string[];
  roleKeys: string[];
  activeRoleKey: string | null;
  activeJournalId?: string | null;
  journalIds: string[];
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestUser | undefined => {
    return context.switchToHttp().getRequest().user;
  },
);
