"use client";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "../../../../components/app-shell";
import { IntegrationsSettings } from "../../../../components/integrations-settings";
export default function IntegrationsPage() {
  return (
    <AppShell
      title="Integrations"
      crumb="Administrator"
      requiredPermission={PERMISSIONS.settingsManage}
    >
      <div className="mx-auto max-w-6xl">
        <IntegrationsSettings />
      </div>
    </AppShell>
  );
}
