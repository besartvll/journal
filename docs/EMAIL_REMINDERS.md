# Email And Reminders

Current implementation:

- `CommunicationLog`, `EmailTemplate`, `EmailQueue`, `ReminderRule`, and `ReminderExecution` models exist.
- `CommunicationsService.logSystemEmail` records queued communication.
- `RemindersService.scheduleDueReminders` creates deduplicated review reminder executions.
- BullMQ is configured with Redis in `AppModule`.

Remaining implementation work:

- SMTP sender worker that updates `EmailQueue` and `CommunicationLog` delivery status.
- Invitation-response reminders and editor alerts.
- Revision reminders.
- Time-zone aware scheduling per journal.
- Failed-job surfacing to editors.
- Email template variable validation, preview, and test-send endpoints.
