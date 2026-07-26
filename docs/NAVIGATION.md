# Navigation

`apps/web/lib/workspaces.ts` is the centralized route and navigation registry. Each route records:

- route and page title;
- allowed workspaces;
- required permission or any-of permission set;
- navigation group and breadcrumb;
- menu label, icon identifier, display order, and active-match behavior.

The authenticated shell shows an item only when its target route is registered, the active workspace is allowed, and the user has a required effective permission. The same metadata blocks direct client navigation, while NestJS independently protects every API.

Unauthenticated application routes are redirected to `/login` with a safe internal return path. Authenticated users without route access are redirected to `/access-denied`. Unknown or inactive role assignments resolve to `/access-pending`.
