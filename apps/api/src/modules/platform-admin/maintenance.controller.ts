import { Body, Controller, Get, Header, Put, UseGuards } from "@nestjs/common";
import {
  Equals,
  IsBoolean,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Public } from "../../common/public.decorator";
import { SystemAdministratorGuard } from "./platform-admin.guards";
import {
  MAINTENANCE_KEY,
  PlatformPolicyService,
} from "./platform-policy.service";
import { PlatformHealthService } from "./platform-health.service";

export class MaintenanceDto {
  @IsBoolean() enabled!: boolean;
  @IsString() @MinLength(1) @MaxLength(500) @Matches(/\S/u) message!: string;
  @Equals(true) confirm!: boolean;
}

@Controller("maintenance")
export class MaintenanceStatusController {
  constructor(private readonly policy: PlatformPolicyService) {}
  @Get("status")
  @Public()
  @Header("Cache-Control", "no-store")
  status() {
    return this.policy.maintenance();
  }
}

@Controller("settings/system/maintenance")
@UseGuards(SystemAdministratorGuard)
export class MaintenanceController {
  constructor(
    private readonly policy: PlatformPolicyService,
    private readonly health: PlatformHealthService,
  ) {}
  @Get()
  status() {
    return this.policy.maintenance();
  }
  @Get("services")
  services() {
    return this.health.collect();
  }
  @Put()
  update(@Body() dto: MaintenanceDto, @CurrentUser() user: RequestUser) {
    return this.policy.save(
      MAINTENANCE_KEY,
      { enabled: dto.enabled, message: dto.message.trim() },
      user.sub,
      "maintenance.updated",
    );
  }
}
