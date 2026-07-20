# Entity Relationship Diagram

```mermaid
erDiagram
  Journal ||--o{ ArticleType : owns
  Journal ||--o{ Manuscript : receives
  Journal ||--o{ EmailTemplate : configures
  Journal ||--o{ ReminderRule : configures
  User ||--o{ UserRole : has
  Role ||--o{ UserRole : assigned
  Role ||--o{ RolePermission : grants
  Permission ||--o{ RolePermission : included
  User ||--o| Author : profile
  Author ||--o{ ManuscriptAuthor : contributes
  Manuscript ||--o{ ManuscriptAuthor : has
  Manuscript ||--o{ ManuscriptVersion : versions
  Manuscript ||--o{ ManuscriptFile : files
  Manuscript ||--o{ ReviewerAssignment : review_assignments
  Reviewer ||--o{ ReviewerAssignment : receives
  ReviewerAssignment ||--o{ ReviewReport : produces
  ReviewReport ||--o{ ReviewAnswer : contains
  Manuscript ||--o{ EditorialDecision : decisions
  Manuscript ||--o{ RevisionRequest : revisions
  Manuscript ||--o{ CommunicationLog : communications
  Manuscript ||--o{ ManuscriptStatusHistory : history
  Manuscript ||--o| ProductionRecord : production
  Manuscript ||--o| PublishedArticle : publication
  ReminderRule ||--o{ ReminderExecution : schedules
  ReviewerAssignment ||--o{ ReminderExecution : reminders
  User ||--o{ AuditLog : causes
```
