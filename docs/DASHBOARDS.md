# Dashboards

Dashboard data is served by `GET /api/dashboard/me`.

The endpoint uses effective permissions to scope:

- Manuscript counters and visible manuscript rows.
- Assigned review due/overdue counters.
- Notification counters.
- User counters only when the viewer has `users.view`.
- Audit activity only when the viewer has `audit.view`; otherwise activity is limited to the current user.

The web dashboard component is `apps/web/components/dashboard-view.tsx`. Role dashboard routes reuse it so every default post-login redirect resolves to a protected, real-data page.
