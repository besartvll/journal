import { Body, Controller, Get, Post, Req, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Public } from "../../common/public.decorator";
import { AuthService } from "./auth.service";
import {
  ForgotPasswordDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
} from "./dto";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("register")
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.auth.register(dto);
    this.setRefreshCookie(res, session.refreshToken);
    return this.publicSession(session);
  }

  @Public()
  @Post("login")
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.auth.login(dto);
    this.setRefreshCookie(res, session.refreshToken);
    return this.publicSession(session);
  }

  @Public()
  @Post("refresh")
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken ?? this.readCookie(req, "jms_refresh");
    const session = await this.auth.refresh(token);
    this.setRefreshCookie(res, session.refreshToken);
    return this.publicSession(session);
  }

  @Post("logout")
  async logout(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken ?? this.readCookie(req, "jms_refresh");
    const result = await this.auth.logout(token);
    this.clearRefreshCookie(res);
    return result;
  }

  @Get("me")
  me(@CurrentUser() user: RequestUser) {
    return this.auth.me(user.sub);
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

  private setRefreshCookie(res: Response, refreshToken: string) {
    res.cookie("jms_refresh", refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/auth",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }

  private clearRefreshCookie(res: Response) {
    res.clearCookie("jms_refresh", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/auth",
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
}
