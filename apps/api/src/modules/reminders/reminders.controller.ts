import { Controller, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { RemindersService } from "./reminders.service";

@ApiBearerAuth()
@ApiTags("reminders")
@Controller("reminders")
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  @Post("run-due")
  @Permissions(PERMISSIONS.settingsManage, PERMISSIONS.communicationsSend)
  runDue() {
    return this.reminders.scheduleDueReminders();
  }
}
