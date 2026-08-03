import { Module } from "@nestjs/common";
import { JelCodesController } from "./jel-codes.controller";
import { JelCodesService } from "./jel-codes.service";

@Module({
  controllers: [JelCodesController],
  providers: [JelCodesService],
})
export class JelCodesModule {}
