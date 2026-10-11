import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  Query,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { CookieOptions, Request, Response } from "express";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Public } from "../../common/public.decorator";
import { AuthService } from "./auth.service";
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResendVerificationDto,
  ResetPasswordDto,
  SwitchWorkspaceDto,
  VerifyEmailDto,
} from "./dto";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("register")
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Post("verify-email")
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto.token);
  }

  @Public()
  @Post("resend-verification")
  resendVerification(@Body() dto: ResendVerificationDto) {
    return this.auth.resendVerification(dto.email);
  }

  @Public()
  @Post("login")
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.auth.login(dto);
    this.setRefreshCookie(res, session.refreshToken, Boolean(dto.rememberMe));
    return this.publicSession(session);
  }

  @Get("orcid/connect")
  connectOrcid(@CurrentUser() user: RequestUser) {
    return this.auth.createOrcidAuthorizationUrl(user.sub);
  }

  @Public()
  @Get("orcid/callback")
  async orcidCallback(
    @Query("code") code: string | undefined,
    @Query("state") state: string | undefined,
    @Query("error") error: string | undefined,
    @Query("error_description") errorDescription: string | undefined,
    @Res() res: Response,
  ) {
    const result = await this.auth.completeOrcidConnection({
      code,
      state,
      error,
      errorDescription,
    });

    return res.redirect(result.redirectUrl);
  }
  @Public()
  @Post("refresh")
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken ?? this.readCookie(req, this.cookieName());
    try {
      const session = await this.auth.refresh(token);
      this.setRefreshCookie(res, session.refreshToken, session.rememberMe);
      return this.publicSession(session);
    } catch (error) {
      this.clearRefreshCookie(res);
      throw error;
    }
  }

  @Public()
  @Post("logout")
  async logout(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken ?? this.readCookie(req, this.cookieName());
    const result = await this.auth.logout(token);
    this.clearRefreshCookie(res);
    return result;
  }

  @Get("me")
  me(@CurrentUser() user: RequestUser) {
    return this.auth.me(user.sub, user.activeRoleKey, user.activeJournalId);
  }

  @Post("workspace")
  @HttpCode(200)
  switchWorkspace(
    @Body() dto: SwitchWorkspaceDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.auth.switchWorkspace(user, dto.roleKey, dto.journalId);
  }

  @Post("logout-all")
  async logoutAll(
    @CurrentUser() user: RequestUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.logoutAll(user.sub);
    this.clearRefreshCookie(res);
    return result;
  }

  @Post("change-password")
  @HttpCode(200)
  changePassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.auth.changePassword(user.sub, dto);
  }
  @Public()
  @Post("forgot-password")
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Public()
  @Post("reset-password")
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  private publicSession(session: Awaited<ReturnType<AuthService["login"]>>) {
    return {
      accessToken: session.accessToken,
      user: session.user,
      expiresIn: session.expiresIn,
      redirectTo: session.redirectTo,
    };
  }

  private setRefreshCookie(
    res: Response,
    refreshToken: string,
    rememberMe: boolean,
  ) {
    const secure = this.cookieSecure();
    const sameSite = this.cookieSameSite(secure);

    res.cookie(this.cookieName(), refreshToken, {
      ...this.cookieScope(),
      httpOnly: true,
      sameSite,
      secure,
      ...(rememberMe ? { maxAge: this.refreshCookieMaxAgeMs() } : {}),
    });
  }

  private clearRefreshCookie(res: Response) {
    const secure = this.cookieSecure();

    res.clearCookie(this.cookieName(), {
      ...this.cookieScope(),
      httpOnly: true,
      sameSite: this.cookieSameSite(secure),
      secure,
    });
  }

  private readCookie(req: Request, name: string) {
    const cookies = req.headers.cookie ?? "";

    const match = cookies
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith(`${name}=`));

    return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
  }

  private cookieName() {
    return process.env.REFRESH_COOKIE_NAME ?? "jms_refresh";
  }

  private cookieScope(): Pick<CookieOptions, "domain" | "path"> {
    return {
      ...(process.env.COOKIE_DOMAIN
        ? { domain: process.env.COOKIE_DOMAIN }
        : {}),
      path: process.env.COOKIE_PATH ?? "/",
    };
  }

  private cookieSecure() {
    if (process.env.COOKIE_SECURE) {
      return process.env.COOKIE_SECURE === "true";
    }

    return process.env.NODE_ENV === "production";
  }

  private cookieSameSite(secure: boolean) {
    const configured = process.env.COOKIE_SAME_SITE ?? "lax";

    if (configured === "none" && !secure) return "lax";

    return configured as "lax" | "strict" | "none";
  }

  private refreshCookieMaxAgeMs() {
    if (process.env.JWT_REFRESH_COOKIE_MAX_AGE_DAYS) {
      const days = Number(process.env.JWT_REFRESH_COOKIE_MAX_AGE_DAYS);
      return days * 24 * 60 * 60 * 1000;
    }

    return (
      durationMs(
        process.env.JWT_REFRESH_EXPIRES_IN ??
          process.env.JWT_REFRESH_TTL ??
          "7d",
      ) ?? 7 * 24 * 60 * 60 * 1000
    );
  }
}

function durationMs(value: string) {
  const match = value.trim().match(/^(\d+)([smhd])$/);

  if (!match) return undefined;

  const amount = Number(match[1]);
  const unit = match[2];

  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return amount * multipliers[unit as keyof typeof multipliers];
}
