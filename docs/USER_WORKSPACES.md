# User Workspaces

Default role redirects:

| Role                   | Route                        |
| ---------------------- | ---------------------------- |
| System Administrator   | `/admin/dashboard`           |
| Editor-in-Chief        | `/editor/dashboard`          |
| Managing Editor        | `/editor/dashboard`          |
| Handling Editor        | `/handling-editor/dashboard` |
| Section Editor         | `/section-editor/dashboard`  |
| Editorial Board Member | `/editorial-board/dashboard` |
| Reviewer               | `/reviewer/dashboard`        |
| Author                 | `/author/dashboard`          |
| Production Editor      | `/production/dashboard`      |
| Read-only Auditor      | `/audit/dashboard`           |

Multi-role users keep one authenticated session. The role switcher in the shell lets the user change the active role label only to roles they actually possess; effective permissions remain the union supplied by the backend.
