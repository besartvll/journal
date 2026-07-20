import { Save } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "../../../components/app-shell";

export default function SettingsPage() {
  return (
    <AppShell
      title="Journal settings"
      crumb="Administrator"
      requiredPermission={[
        PERMISSIONS.settingsView,
        PERMISSIONS.settingsManage,
      ]}
    >
      <div className="grid gap-5 bg-white p-5 shadow-sm md:grid-cols-2">
        <Field label="Journal name">
          <input defaultValue="Journal of Economy and its Applications" />
        </Field>
        <Field label="Short name">
          <input defaultValue="JEA" />
        </Field>
        <Field label="Review model">
          <select defaultValue="DOUBLE_BLIND">
            <option value="SINGLE_BLIND">Single blind</option>
            <option value="DOUBLE_BLIND">Double blind</option>
            <option value="OPEN_REVIEW">Open review</option>
          </select>
        </Field>
        <Field label="Default review period">
          <input type="number" defaultValue={21} />
        </Field>
        <Field label="Contact email">
          <input defaultValue="editorial-office@example.org" />
        </Field>
        <Field label="Time zone">
          <input defaultValue="Europe/Budapest" />
        </Field>
        <div className="md:col-span-2 flex justify-end">
          <Button>
            <Save size={16} /> Save settings
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
