# Navigation

Navigation metadata lives in `apps/web/components/app-shell.tsx`.

Each item defines:

- Label
- Route
- Icon
- Required permission or permission alternatives
- Group/order metadata
- Active route matching

`AppShell` filters the sidebar from the authenticated user's effective permissions. It also prevents protected page children from rendering until the session and required permission are known.
