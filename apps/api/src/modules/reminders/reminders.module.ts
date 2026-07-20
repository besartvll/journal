import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { RemindersController } from "./reminders.controller";
import { RemindersService } from "./reminders.service";
import { ReminderProcessor } from "./reminder.processor";
import { CommunicationsModule } from "../communications/communications.module";

@Module({
  imports: [
    BullModule.registerQueue({ name: "reminders" }),
    CommunicationsModule,
  ],
  controllers: [RemindersController],
  providers: [RemindersService, ReminderProcessor],
  exports: [RemindersService],
})
export class RemindersModule {}
