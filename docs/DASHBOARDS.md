# Dashboards

## Endpoints

| Endpoint                             | Permission                  | Scope                                     |
| ------------------------------------ | --------------------------- | ----------------------------------------- |
| `GET /api/dashboard/admin`           | `dashboard.admin`           | System                                    |
| `GET /api/dashboard/editorial`       | `dashboard.editorial`       | Journal                                   |
| `GET /api/dashboard/handling-editor` | `dashboard.handling_editor` | Editor assignment                         |
| `GET /api/dashboard/reviewer`        | `dashboard.reviewer`        | Reviewer assignment                       |
| `GET /api/dashboard/author`          | `dashboard.author`          | Author ownership                          |
| `GET /api/dashboard/production`      | `dashboard.production`      | Journal and production stage              |
| `GET /api/dashboard/audit`           | `dashboard.audit`           | Read-only journal history                 |
| `GET /api/dashboard/me`              | Any dashboard permission    | Dispatches by validated session workspace |

All counts and record lists use Prisma and PostgreSQL. No random values, static counts, or mock records are used. The response contains typed metric metadata, recent scoped records, and optional breakdown data. The frontend provides loading, empty, error, and populated states.
