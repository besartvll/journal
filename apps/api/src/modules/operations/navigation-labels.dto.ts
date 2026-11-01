import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";

export const NAVIGATION_LABEL_IDS = [
  "admin-dashboard",
  "admin-journals",
  "admin-users",
  "admin-roles",
  "admin-audit-log",
  "admin-settings",
  "editor-dashboard",
  "editor-submissions",
  "editor-publication",
  "editor-reviewer-applications",
  "handling-editor-dashboard",
  "handling-editor-manuscripts",
  "reviewer-dashboard",
  "reviewer-assignments",
  "dashboard",
  "reviewer-apply",
  "production-dashboard",
  "audit-dashboard",
  "manuscripts",
  "manuscripts-new",
  "editor-review-schedule",
  "editor-communications",
  "editor-journals",
] as const;
export const NAVIGATION_LABELS_KEY = "ui.navigationLabels";

class NavigationLabelDto {
  @IsIn(NAVIGATION_LABEL_IDS)
  id!: string;

  @IsString()
  @MaxLength(80)
  @Matches(/\S/u, { message: "label must not be blank" })
  @Matches(/^\P{Cc}*$/u, {
    message: "label must not contain control characters",
  })
  label!: string;
}

export class NavigationLabelsDto {
  @IsArray()
  @ArrayMaxSize(NAVIGATION_LABEL_IDS.length)
  @ArrayUnique((entry: NavigationLabelDto) => entry?.id)
  @ValidateNested({ each: true })
  @Type(() => NavigationLabelDto)
  labels!: NavigationLabelDto[];
}

export function readNavigationLabels(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const entries = value as Record<string, unknown>;
  const labels: Record<string, string> = {};
  for (const id of NAVIGATION_LABEL_IDS) {
    const label = entries[id];
    if (
      typeof label === "string" &&
      label.trim() &&
      label.length <= 80 &&
      !/\p{Cc}/u.test(label)
    )
      labels[id] = label.trim();
  }
  return labels;
}
