import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from "bullmq";
import { RemindersService } from "./reminders.service";

@Processor("reminders", { drainDelay: 1 })
export class ReminderProcessor extends WorkerHost {
  constructor(private readonly reminders: RemindersService) {
    super();
  }

  process(job: Job<{ executionId: string }>) {
    return this.reminders.execute(job.data.executionId);
  }
}
