"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Plus,
  RefreshCw,
  Trash2,
  UserCog,
  X,
} from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "../../../../components/app-shell";
import { useAuth } from "../../../../lib/auth";

type Journal = {
  id: string;
  name: string;
  shortName: string;
  doiCode: string | null;
  issn: string | null;
  eIssn: string | null;
  publisher: string | null;
  website: string | null;
  contactEmail: string;
  editorialOfficeAddress: string | null;
  defaultLanguage: string;
  supportedLanguages: string[];
  reviewModel: string;
  defaultInvitationResponseDays: number;
  defaultReviewDays: number;
  defaultRevisionDays: number;
  reviewReminderDaysBeforeDue: number;
  manuscriptIdFormat: string;
  versionIdFormat: string;
  timeZone: string;
  doiEnabled: boolean;
  doiPrefix: string | null;
  doiSuffixPattern: string;
  crossrefDepositorName: string | null;
  crossrefDepositorEmail: string | null;
  crossrefDepositEnabled: boolean;
  active: boolean;
  volumes: Array<{
    id: string;
    journalId: string;
    number: string;
    year: number;
    createdAt: string;
    issues: Array<{
      id: string;
      volumeId: string;
      number: string;
      title: string | null;
      publishedAt: string | null;
      status: "DRAFT" | "READY_FOR_PUBLICATION" | "SCHEDULED" | "PUBLISHED";
      scheduledAt: string | null;
      createdAt: string;
    }>;
  }>;
};

type JournalVolume = Journal["volumes"][number];
type JournalIssue = JournalVolume["issues"][number];
type StaffAssignment = {
  id: string;
  journalId: string;
  active: boolean;
  primary: boolean;
  user: {
    id: string;
    fullName: string;
    email: string;
    institution: string | null;
    active: boolean;
  };
  role: {
    id: string;
    key: string;
    name: string;
  };
};

type UserRow = {
  id: string;
  fullName: string;
  email: string;
  institution: string | null;
  academicTitle: string | null;
  active: boolean;
};

type TabKey =
  "general" | "editorial" | "publishing" | "volumes" | "doi" | "audit";

const tabs: Array<{ key: TabKey; label: string }> = [
  { key: "general", label: "General Information" },
  { key: "editorial", label: "Editorial Team" },
  { key: "publishing", label: "Publishing Settings" },
  { key: "volumes", label: "Volumes & Issues" },
  { key: "doi", label: "DOI Settings" },
  { key: "audit", label: "Audit History" },
];

function Detail({
  label,
  value,
}: {
  label: string;
  value: string | number | null | undefined;
}) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-stone-900">
        {value === null || value === undefined || value === ""
          ? "Not configured"
          : value}
      </dd>
    </div>
  );
}

export default function JournalAdministrationDetailPage() {
  const params = useParams<{ id: string }>();
  const journalId = params.id;
  const pathname = usePathname();
  const isEditorialRoute = pathname.startsWith("/editor/");
  const journalBasePath = isEditorialRoute
    ? "/editor/journals"
    : "/admin/journals";

  const { authFetch, hasPermission } = useAuth();

  const [journal, setJournal] = useState<Journal | null>(null);
  const [staff, setStaff] = useState<StaffAssignment[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>("general");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [selectorRole, setSelectorRole] = useState<
    | "EDITOR_IN_CHIEF"
    | "MANAGING_EDITOR"
    | "HANDLING_EDITOR"
    | "PRODUCTION_EDITOR"
    | null
  >(null);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editingGeneral, setEditingGeneral] = useState(false);

  const [generalForm, setGeneralForm] = useState({
    name: "",
    shortName: "",
    publisher: "",
    issn: "",
    eIssn: "",
    doiCode: "",
    contactEmail: "",
    website: "",
    editorialOfficeAddress: "",
    defaultLanguage: "",
    supportedLanguages: "",
  });
  const [editingPublishing, setEditingPublishing] = useState(false);

  const [publishingForm, setPublishingForm] = useState({
    reviewModel: "DOUBLE_BLIND",
    defaultInvitationResponseDays: "7",
    defaultReviewDays: "21",
    defaultRevisionDays: "30",
    reviewReminderDaysBeforeDue: "5",
    manuscriptIdFormat: "",
    versionIdFormat: "",
    timeZone: "",
  });

  const [editingDoi, setEditingDoi] = useState(false);

  const [doiForm, setDoiForm] = useState({
    doiEnabled: false,
    doiPrefix: "",
    doiSuffixPattern: "{JOURNAL}.{VOLUME2}.{ISSUE2}.{ARTICLE3}",
    crossrefDepositorName: "",
    crossrefDepositorEmail: "",
    crossrefDepositEnabled: false,
  });

  const [volumeForm, setVolumeForm] = useState({
    number: "",
    year: String(new Date().getFullYear()),
  });
  const [editingVolumeId, setEditingVolumeId] = useState<string | null>(null);
  const [volumeFormOpen, setVolumeFormOpen] = useState(false);

  const [issueForm, setIssueForm] = useState({
    number: "",
    title: "",
  });
  const [issueVolumeId, setIssueVolumeId] = useState<string | null>(null);
  const [editingIssueId, setEditingIssueId] = useState<string | null>(null);
  const [publicationIssueId, setPublicationIssueId] = useState<string | null>(
    null,
  );
  const [publicationVolumeId, setPublicationVolumeId] = useState<string | null>(
    null,
  );
  const [scheduleDateTime, setScheduleDateTime] = useState("");
  const canManageStaff = hasPermission(PERMISSIONS.journalsManageStaff);
  const canUpdateJournal = hasPermission(PERMISSIONS.journalsUpdate);
  const canManageJournalSettings =
    canUpdateJournal || hasPermission(PERMISSIONS.journalsManage);

  const canPublishIssue = hasPermission(PERMISSIONS.issuesPublish);
  const canScheduleIssue = hasPermission(PERMISSIONS.issuesSchedulePublication);

  const loadJournal = useCallback(async () => {
    const response = await authFetch(`/journals/admin/${journalId}`);

    if (!response.ok) {
      throw new Error(await response.text());
    }

    return (await response.json()) as Journal;
  }, [authFetch, journalId]);

  const loadStaff = useCallback(async () => {
    const response = await authFetch(`/journals/admin/${journalId}/staff`);

    if (!response.ok) {
      throw new Error(await response.text());
    }

    return (await response.json()) as StaffAssignment[];
  }, [authFetch, journalId]);

  const loadUsers = useCallback(async () => {
    const response = await authFetch("/users?page=1&pageSize=100");

    if (!response.ok) {
      throw new Error(await response.text());
    }

    const payload = await response.json();

    if (Array.isArray(payload)) {
      return payload as UserRow[];
    }

    if (Array.isArray(payload.items)) {
      return payload.items as UserRow[];
    }

    if (Array.isArray(payload.data)) {
      return payload.data as UserRow[];
    }

    return [] as UserRow[];
  }, [authFetch]);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const journalData = await loadJournal();
      setJournal(journalData);

      if (canManageStaff) {
        const staffData = await loadStaff();
        setStaff(staffData);
      } else {
        setStaff([]);
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load journal administration.",
      );
    } finally {
      setLoading(false);
    }
  }, [canManageStaff, loadJournal, loadStaff]);

  useEffect(() => {
    void loadPage();
  }, [loadPage]);

  function beginGeneralEdit() {
    if (!journal) return;

    setGeneralForm({
      name: journal.name ?? "",
      shortName: journal.shortName ?? "",
      publisher: journal.publisher ?? "",
      issn: journal.issn ?? "",
      eIssn: journal.eIssn ?? "",
      doiCode: journal.doiCode ?? "",
      contactEmail: journal.contactEmail ?? "",
      website: journal.website ?? "",
      editorialOfficeAddress: journal.editorialOfficeAddress ?? "",
      defaultLanguage: journal.defaultLanguage ?? "",
      supportedLanguages: journal.supportedLanguages.join(", "),
    });

    setError(null);
    setSuccess(null);
    setEditingGeneral(true);
  }

  function cancelGeneralEdit() {
    if (working) return;
    setEditingGeneral(false);
  }

  function updateGeneralField(field: keyof typeof generalForm, value: string) {
    setGeneralForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function saveGeneralInformation() {
    if (!journal) return;

    const supportedLanguages = generalForm.supportedLanguages
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);

    if (!generalForm.name.trim()) {
      setError("Journal name is required.");
      return;
    }

    if (!generalForm.shortName.trim()) {
      setError("Acronym is required.");
      return;
    }

    if (!generalForm.contactEmail.trim()) {
      setError("Contact email is required.");
      return;
    }

    if (!generalForm.defaultLanguage.trim()) {
      setError("Default language is required.");
      return;
    }

    if (!supportedLanguages.length) {
      setError("At least one supported language is required.");
      return;
    }

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const payload = {
        name: generalForm.name.trim(),
        shortName: generalForm.shortName.trim(),
        publisher: generalForm.publisher.trim(),
        issn: generalForm.issn.trim(),
        eIssn: generalForm.eIssn.trim(),
        doiCode: generalForm.doiCode.trim().toLowerCase(),
        contactEmail: generalForm.contactEmail.trim(),
        website: generalForm.website.trim(),
        editorialOfficeAddress: generalForm.editorialOfficeAddress.trim(),
        defaultLanguage: generalForm.defaultLanguage.trim(),
        supportedLanguages,
      };

      const response = await authFetch(`/journals/admin/${journal.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const updated = (await response.json()) as Journal;

      setJournal(updated);
      setEditingGeneral(false);
      setSuccess("General information updated successfully.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to update journal information.",
      );
    } finally {
      setWorking(false);
    }
  }
  function beginCreateVolume() {
    setVolumeForm({
      number: "",
      year: String(new Date().getFullYear()),
    });
    setEditingVolumeId(null);
    setVolumeFormOpen(true);
    setError(null);
    setSuccess(null);
  }

  function beginEditVolume(volume: JournalVolume) {
    setVolumeForm({
      number: volume.number,
      year: String(volume.year),
    });
    setEditingVolumeId(volume.id);
    setVolumeFormOpen(true);
    setError(null);
    setSuccess(null);
  }

  function cancelVolumeEdit() {
    if (working) return;

    setVolumeFormOpen(false);
    setEditingVolumeId(null);
    setVolumeForm({
      number: "",
      year: String(new Date().getFullYear()),
    });
  }

  async function saveVolume() {
    if (!journal) return;

    const number = volumeForm.number.trim();
    const year = Number(volumeForm.year);

    if (!number) {
      setError("Volume number is required.");
      return;
    }

    if (!Number.isInteger(year) || year < 1900 || year > 2200) {
      setError("Volume year must be between 1900 and 2200.");
      return;
    }

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const endpoint = editingVolumeId
        ? `/journals/admin/${journal.id}/volumes/${editingVolumeId}`
        : `/journals/admin/${journal.id}/volumes`;

      const response = await authFetch(endpoint, {
        method: editingVolumeId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          number,
          year,
        }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      setJournal(await loadJournal());

      setVolumeFormOpen(false);
      setEditingVolumeId(null);
      setVolumeForm({
        number: "",
        year: String(new Date().getFullYear()),
      });

      setSuccess(
        editingVolumeId
          ? "Volume updated successfully."
          : "Volume created successfully.",
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save volume.",
      );
    } finally {
      setWorking(false);
    }
  }

  function beginCreateIssue(volumeId: string) {
    setIssueVolumeId(volumeId);
    setEditingIssueId(null);
    setIssueForm({
      number: "",
      title: "",
    });
    setError(null);
    setSuccess(null);
  }

  function beginEditIssue(volumeId: string, issue: JournalIssue) {
    setIssueVolumeId(volumeId);
    setEditingIssueId(issue.id);
    setIssueForm({
      number: issue.number,
      title: issue.title ?? "",
    });
    setError(null);
    setSuccess(null);
  }

  function cancelIssueEdit() {
    if (working) return;

    setIssueVolumeId(null);
    setEditingIssueId(null);
    setIssueForm({
      number: "",
      title: "",
    });
  }

  async function saveIssue() {
    if (!journal || !issueVolumeId) return;

    const number = issueForm.number.trim();

    if (!number) {
      setError("Issue number is required.");
      return;
    }

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const endpoint = editingIssueId
        ? `/journals/admin/${journal.id}/volumes/${issueVolumeId}/issues/${editingIssueId}`
        : `/journals/admin/${journal.id}/volumes/${issueVolumeId}/issues`;

      const response = await authFetch(endpoint, {
        method: editingIssueId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          number,
          title: issueForm.title.trim(),
        }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      setJournal(await loadJournal());

      setIssueVolumeId(null);
      setEditingIssueId(null);
      setIssueForm({
        number: "",
        title: "",
      });

      setSuccess(
        editingIssueId
          ? "Issue updated successfully."
          : "Issue created successfully.",
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save issue.",
      );
    } finally {
      setWorking(false);
    }
  }
  async function publishIssue(volumeId: string, issue: JournalIssue) {
    if (!journal || !canPublishIssue) return;

    const confirmed = window.confirm(
      `Publish Issue ${issue.number} now? This will make the issue publicly published.`,
    );

    if (!confirmed) return;

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch(
        `/journals/admin/${journal.id}/volumes/${volumeId}/issues/${issue.id}/publish`,
        { method: "POST" },
      );

      if (!response.ok) {
        throw new Error(await response.text());
      }

      setJournal(await loadJournal());
      setPublicationIssueId(null);
      setPublicationVolumeId(null);
      setScheduleDateTime("");
      setSuccess(`Issue ${issue.number} published successfully.`);
    } catch (publishError) {
      setError(
        publishError instanceof Error
          ? publishError.message
          : "Unable to publish issue.",
      );
    } finally {
      setWorking(false);
    }
  }

  function beginIssueSchedule(volumeId: string, issue: JournalIssue) {
    if (!canScheduleIssue) return;

    setPublicationVolumeId(volumeId);
    setPublicationIssueId(issue.id);
    setError(null);
    setSuccess(null);

    if (issue.scheduledAt) {
      const date = new Date(issue.scheduledAt);
      const offset = date.getTimezoneOffset();
      const localDate = new Date(date.getTime() - offset * 60_000);
      setScheduleDateTime(localDate.toISOString().slice(0, 16));
    } else {
      setScheduleDateTime("");
    }
  }

  function cancelIssueScheduleEdit() {
    if (working) return;
    setPublicationIssueId(null);
    setPublicationVolumeId(null);
    setScheduleDateTime("");
  }

  async function saveIssueSchedule(issue: JournalIssue) {
    if (!journal || !publicationVolumeId || !scheduleDateTime) return;

    const scheduledAt = new Date(scheduleDateTime);

    if (
      Number.isNaN(scheduledAt.getTime()) ||
      scheduledAt.getTime() <= Date.now()
    ) {
      setError("Publication time must be in the future.");
      return;
    }

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const isReschedule = issue.status === "SCHEDULED";
      const endpoint = `/journals/admin/${journal.id}/volumes/${publicationVolumeId}/issues/${issue.id}/${
        isReschedule ? "reschedule" : "schedule"
      }`;

      const response = await authFetch(endpoint, {
        method: isReschedule ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledAt: scheduledAt.toISOString() }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      setJournal(await loadJournal());
      setPublicationIssueId(null);
      setPublicationVolumeId(null);
      setScheduleDateTime("");
      setSuccess(
        isReschedule
          ? `Issue ${issue.number} publication rescheduled successfully.`
          : `Issue ${issue.number} publication scheduled successfully.`,
      );
    } catch (scheduleError) {
      setError(
        scheduleError instanceof Error
          ? scheduleError.message
          : "Unable to schedule issue publication.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function cancelIssueSchedule(volumeId: string, issue: JournalIssue) {
    if (!journal || !canScheduleIssue) return;

    const confirmed = window.confirm(
      `Cancel the scheduled publication for Issue ${issue.number}?`,
    );

    if (!confirmed) return;

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch(
        `/journals/admin/${journal.id}/volumes/${volumeId}/issues/${issue.id}/schedule`,
        { method: "DELETE" },
      );

      if (!response.ok) {
        throw new Error(await response.text());
      }

      setJournal(await loadJournal());
      setPublicationIssueId(null);
      setPublicationVolumeId(null);
      setScheduleDateTime("");
      setSuccess(`Publication schedule cancelled for Issue ${issue.number}.`);
    } catch (cancelError) {
      setError(
        cancelError instanceof Error
          ? cancelError.message
          : "Unable to cancel publication schedule.",
      );
    } finally {
      setWorking(false);
    }
  }

  function beginPublishingEdit() {
    if (!journal) return;

    setPublishingForm({
      reviewModel: journal.reviewModel,
      defaultInvitationResponseDays: String(
        journal.defaultInvitationResponseDays,
      ),
      defaultReviewDays: String(journal.defaultReviewDays),
      defaultRevisionDays: String(journal.defaultRevisionDays),
      reviewReminderDaysBeforeDue: String(
        journal.reviewReminderDaysBeforeDue ?? 5,
      ),
      manuscriptIdFormat: journal.manuscriptIdFormat,
      versionIdFormat: journal.versionIdFormat,
      timeZone: journal.timeZone,
    });

    setError(null);
    setSuccess(null);
    setEditingPublishing(true);
  }

  function cancelPublishingEdit() {
    if (working) return;
    setEditingPublishing(false);
  }

  function updatePublishingField(
    field: keyof typeof publishingForm,
    value: string,
  ) {
    setPublishingForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function savePublishingSettings() {
    if (!journal) return;

    const invitationDays = Number(publishingForm.defaultInvitationResponseDays);

    const reviewDays = Number(publishingForm.defaultReviewDays);

    const revisionDays = Number(publishingForm.defaultRevisionDays);

    const reminderDays = Number(publishingForm.reviewReminderDaysBeforeDue);

    if (
      !Number.isInteger(invitationDays) ||
      invitationDays < 1 ||
      invitationDays > 90
    ) {
      setError("Invitation response days must be between 1 and 90.");
      return;
    }

    if (!Number.isInteger(reviewDays) || reviewDays < 1 || reviewDays > 180) {
      setError("Review days must be between 1 and 180.");
      return;
    }

    if (
      !Number.isInteger(revisionDays) ||
      revisionDays < 1 ||
      revisionDays > 180
    ) {
      setError("Revision days must be between 1 and 180.");
      return;
    }

    if (
      !Number.isInteger(reminderDays) ||
      reminderDays < 1 ||
      reminderDays > 30
    ) {
      setError(
        "Review reminder before deadline must be between 1 and 30 days.",
      );
      return;
    }
    if (!publishingForm.manuscriptIdFormat.trim()) {
      setError("Manuscript ID format is required.");
      return;
    }

    if (!publishingForm.versionIdFormat.trim()) {
      setError("Version ID format is required.");
      return;
    }

    if (!publishingForm.timeZone.trim()) {
      setError("Time zone is required.");
      return;
    }

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const payload = {
        reviewModel: publishingForm.reviewModel,
        defaultInvitationResponseDays: invitationDays,
        defaultReviewDays: reviewDays,
        defaultRevisionDays: revisionDays,
        reviewReminderDaysBeforeDue: reminderDays,
        manuscriptIdFormat: publishingForm.manuscriptIdFormat.trim(),
        versionIdFormat: publishingForm.versionIdFormat.trim(),
        timeZone: publishingForm.timeZone.trim(),
      };

      const response = await authFetch(`/journals/admin/${journal.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const updated = (await response.json()) as Journal;

      setJournal(updated);
      setEditingPublishing(false);

      setSuccess("Publishing settings updated successfully.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to update publishing settings.",
      );
    } finally {
      setWorking(false);
    }
  }
  function beginDoiEdit() {
    if (!journal) return;

    setDoiForm({
      doiEnabled: journal.doiEnabled ?? false,
      doiPrefix: journal.doiPrefix ?? "",
      doiSuffixPattern:
        journal.doiSuffixPattern ?? "{JOURNAL}.{VOLUME2}.{ISSUE2}.{ARTICLE3}",
      crossrefDepositorName: journal.crossrefDepositorName ?? "",
      crossrefDepositorEmail: journal.crossrefDepositorEmail ?? "",
      crossrefDepositEnabled: journal.crossrefDepositEnabled ?? false,
    });

    setError(null);
    setSuccess(null);
    setEditingDoi(true);
  }

  function cancelDoiEdit() {
    if (working) return;
    setEditingDoi(false);
  }

  function updateDoiField(
    field: keyof typeof doiForm,
    value: string | boolean,
  ) {
    setDoiForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function saveDoiSettings() {
    if (!journal) return;

    const doiPrefix = doiForm.doiPrefix.trim();
    const doiSuffixPattern = doiForm.doiSuffixPattern.trim();
    const depositorName = doiForm.crossrefDepositorName.trim();
    const depositorEmail = doiForm.crossrefDepositorEmail.trim();

    if (doiForm.doiEnabled && !doiPrefix) {
      setError("DOI prefix is required when DOI allocation is enabled.");
      return;
    }

    if (doiPrefix && !/^10\.\d{4,9}$/.test(doiPrefix)) {
      setError("DOI prefix must use a valid format such as 10.12345.");
      return;
    }

    if (doiForm.doiEnabled && !doiSuffixPattern) {
      setError(
        "DOI suffix pattern is required when DOI allocation is enabled.",
      );
      return;
    }

    if (doiForm.crossrefDepositEnabled && (!depositorName || !depositorEmail)) {
      setError(
        "Crossref depositor name and email are required when Crossref deposit is enabled.",
      );
      return;
    }

    if (depositorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(depositorEmail)) {
      setError("Crossref depositor email is invalid.");
      return;
    }

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch(`/journals/admin/${journal.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          doiEnabled: doiForm.doiEnabled,
          doiPrefix,
          doiSuffixPattern,
          crossrefDepositorName: depositorName,
          crossrefDepositorEmail: depositorEmail,
          crossrefDepositEnabled: doiForm.crossrefDepositEnabled,
        }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const updated = (await response.json()) as Journal;

      setJournal(updated);
      setEditingDoi(false);

      setSuccess("DOI and Crossref settings updated successfully.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to update DOI settings.",
      );
    } finally {
      setWorking(false);
    }
  }
  const editorInChief = useMemo(
    () =>
      staff.find(
        (assignment) =>
          assignment.active && assignment.role.key === "EDITOR_IN_CHIEF",
      ) ?? null,
    [staff],
  );

  const managingEditor = useMemo(
    () =>
      staff.find(
        (assignment) =>
          assignment.active && assignment.role.key === "MANAGING_EDITOR",
      ) ?? null,
    [staff],
  );

  const handlingEditors = useMemo(
    () =>
      staff.filter(
        (assignment) =>
          assignment.active && assignment.role.key === "HANDLING_EDITOR",
      ),
    [staff],
  );

  const productionEditors = useMemo(
    () =>
      staff.filter(
        (assignment) =>
          assignment.active && assignment.role.key === "PRODUCTION_EDITOR",
      ),
    [staff],
  );

  const selectorLabel =
    selectorRole === "EDITOR_IN_CHIEF"
      ? "Editor-in-Chief"
      : selectorRole === "MANAGING_EDITOR"
        ? "Managing Editor"
        : selectorRole === "HANDLING_EDITOR"
          ? "Handling Editor"
          : selectorRole === "PRODUCTION_EDITOR"
            ? "Production Editor"
            : "Editorial Staff";

  const selectorCurrentAssignment =
    selectorRole === "EDITOR_IN_CHIEF"
      ? editorInChief
      : selectorRole === "MANAGING_EDITOR"
        ? managingEditor
        : null;

  const existingSelectorRoleUserIds = useMemo(
    () =>
      new Set(
        staff
          .filter(
            (assignment) =>
              assignment.active && assignment.role.key === selectorRole,
          )
          .map((assignment) => assignment.user.id),
      ),
    [staff, selectorRole],
  );

  const filteredUsers = useMemo(() => {
    const normalized = search.trim().toLowerCase();

    return users
      .filter((user) => user.active)
      .filter((user) => {
        if (
          (selectorRole === "HANDLING_EDITOR" ||
            selectorRole === "PRODUCTION_EDITOR") &&
          existingSelectorRoleUserIds.has(user.id)
        ) {
          return false;
        }

        if (!normalized) return true;

        return [
          user.fullName,
          user.email,
          user.institution ?? "",
          user.academicTitle ?? "",
        ].some((value) => value.toLowerCase().includes(normalized));
      });
  }, [existingSelectorRoleUserIds, search, selectorRole, users]);

  async function openStaffSelector(
    role:
      | "EDITOR_IN_CHIEF"
      | "MANAGING_EDITOR"
      | "HANDLING_EDITOR"
      | "PRODUCTION_EDITOR",
  ) {
    if (!canManageStaff) return;

    setError(null);
    setSuccess(null);
    setWorking(true);

    try {
      const userRows = await loadUsers();
      setUsers(userRows);
      setSelectorRole(role);

      if (role === "EDITOR_IN_CHIEF") {
        setSelectedUserId(editorInChief?.user.id ?? "");
      } else if (role === "MANAGING_EDITOR") {
        setSelectedUserId(managingEditor?.user.id ?? "");
      } else {
        setSelectedUserId("");
      }

      setSearch("");
      setSelectorOpen(true);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load users.",
      );
    } finally {
      setWorking(false);
    }
  }

  function closeStaffSelector() {
    if (working) return;

    setSelectorOpen(false);
    setSelectorRole(null);
    setSelectedUserId("");
    setSearch("");
  }

  async function saveStaffAssignment() {
    if (!selectedUserId || !selectorRole || !canManageStaff) return;

    const selected = users.find((user) => user.id === selectedUserId);

    if (!selected) {
      setError("Selected user could not be found.");
      return;
    }

    const currentId = selectorCurrentAssignment?.user.id ?? null;
    const exclusive =
      selectorRole === "EDITOR_IN_CHIEF" || selectorRole === "MANAGING_EDITOR";

    if (exclusive && selectedUserId === currentId) {
      closeStaffSelector();
      setSuccess(`${selectorLabel} remains unchanged.`);
      return;
    }

    const confirmed = window.confirm(
      exclusive && selectorCurrentAssignment
        ? `Replace ${selectorCurrentAssignment.user.fullName} with ${selected.fullName} as ${selectorLabel}?`
        : `Assign ${selected.fullName} as ${selectorLabel}?`,
    );

    if (!confirmed) return;

    let endpoint = "";
    let method = "POST";

    if (selectorRole === "EDITOR_IN_CHIEF") {
      endpoint = `/journals/admin/${journalId}/staff/editor-in-chief`;
      method = "PUT";
    } else if (selectorRole === "MANAGING_EDITOR") {
      endpoint = `/journals/admin/${journalId}/staff/managing-editor`;
      method = "PUT";
    } else if (selectorRole === "HANDLING_EDITOR") {
      endpoint = `/journals/admin/${journalId}/staff/handling-editors`;
    } else {
      endpoint = `/journals/admin/${journalId}/staff/production-editors`;
    }

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch(endpoint, {
        method,
        body: JSON.stringify({
          userId: selectedUserId,
        }),
      });

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const refreshedStaff = await loadStaff();
      setStaff(refreshedStaff);

      setSelectorOpen(false);
      setSelectorRole(null);
      setSelectedUserId("");
      setSearch("");

      setSuccess(
        exclusive && selectorCurrentAssignment
          ? `${selectorLabel} changed successfully.`
          : `${selectorLabel} assigned successfully.`,
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : `Unable to assign ${selectorLabel}.`,
      );
    } finally {
      setWorking(false);
    }
  }

  async function removeStaffAssignment(assignment: StaffAssignment) {
    if (!canManageStaff) return;

    const confirmed = window.confirm(
      `Remove ${assignment.user.fullName} from the ${assignment.role.name} role for this journal?`,
    );

    if (!confirmed) return;

    setWorking(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await authFetch(
        `/journals/admin/${journalId}/staff/${assignment.id}`,
        {
          method: "DELETE",
        },
      );

      if (!response.ok) {
        throw new Error(await response.text());
      }

      const refreshedStaff = await loadStaff();
      setStaff(refreshedStaff);

      setSuccess(
        `${assignment.user.fullName} was removed from the ${assignment.role.name} role.`,
      );
    } catch (removeError) {
      setError(
        removeError instanceof Error
          ? removeError.message
          : "Unable to remove editorial staff assignment.",
      );
    } finally {
      setWorking(false);
    }
  }
  if (loading) {
    return (
      <AppShell
        title="Journal"
        crumb={isEditorialRoute ? "Editorial" : "Administration"}
        requiredPermission={[
          PERMISSIONS.journalsUpdate,
          PERMISSIONS.journalsManage,
        ]}
      >
        <div className="text-sm text-stone-600">
          Loading journal administration...
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title={journal?.shortName ?? "Journal"}
      crumb={isEditorialRoute ? "Editorial" : "Administration"}
      requiredPermission={[
        PERMISSIONS.journalsUpdate,
        PERMISSIONS.journalsManage,
      ]}
    >
      <div className="mb-5">
        <Link
          href={journalBasePath}
          className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-950"
        >
          <ArrowLeft size={16} />
          Back to Journals
        </Link>
      </div>

      {error ? (
        <section className="mb-4 border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </section>
      ) : null}

      {success ? (
        <section className="mb-4 border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          {success}
        </section>
      ) : null}

      {journal ? (
        <>
          <section className="mb-5 border border-stone-200 bg-white">
            <div className="flex flex-col gap-4 px-5 py-5 md:flex-row md:items-start md:justify-between">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-xl font-semibold text-stone-950">
                    {journal.name}
                  </h2>

                  <span
                    className={
                      journal.active
                        ? "rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-800"
                        : "rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700"
                    }
                  >
                    {journal.active ? "Active" : "Inactive"}
                  </span>
                </div>

                <p className="mt-1 text-sm text-stone-600">
                  {journal.shortName}
                  {journal.issn ? ` · ISSN ${journal.issn}` : ""}
                  {journal.doiCode ? ` · DOI code ${journal.doiCode}` : ""}
                </p>
              </div>

              <button
                type="button"
                disabled={working}
                onClick={() => void loadPage()}
                className="inline-flex items-center gap-2 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                <RefreshCw size={16} />
                Refresh
              </button>
            </div>

            <div className="border-t border-stone-200 px-5">
              <nav
                className="flex gap-6 overflow-x-auto"
                aria-label="Journal administration sections"
              >
                {tabs.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={
                      activeTab === tab.key
                        ? "whitespace-nowrap border-b-2 border-stone-950 py-3 text-sm font-semibold text-stone-950"
                        : "whitespace-nowrap border-b-2 border-transparent py-3 text-sm font-medium text-stone-500 hover:text-stone-900"
                    }
                  >
                    {tab.label}
                  </button>
                ))}
              </nav>
            </div>
          </section>

          {activeTab === "general" ? (
            <section className="border border-stone-200 bg-white">
              <div className="border-b border-stone-200 px-5 py-4">
                <h3 className="font-semibold text-stone-950">
                  General Information
                </h3>
                <p className="mt-1 text-sm text-stone-600">
                  Institutional identity and core journal configuration.
                </p>

                {canUpdateJournal ? (
                  editingGeneral ? (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={working}
                        onClick={cancelGeneralEdit}
                        className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>

                      <button
                        type="button"
                        disabled={working}
                        onClick={() => void saveGeneralInformation()}
                        className="rounded-md bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                      >
                        {working ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={beginGeneralEdit}
                      className="mt-3 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                    >
                      Edit
                    </button>
                  )
                ) : null}
              </div>

              {editingGeneral ? (
                <div className="grid gap-5 p-5 md:grid-cols-2 xl:grid-cols-3">
                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Journal name
                    </span>
                    <input
                      value={generalForm.name}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("name", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Acronym
                    </span>
                    <input
                      value={generalForm.shortName}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("shortName", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Publisher
                    </span>
                    <input
                      value={generalForm.publisher}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("publisher", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      ISSN
                    </span>
                    <input
                      value={generalForm.issn}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("issn", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      eISSN
                    </span>
                    <input
                      value={generalForm.eIssn}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("eIssn", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      DOI code
                    </span>
                    <input
                      value={generalForm.doiCode}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("doiCode", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Contact email
                    </span>
                    <input
                      type="email"
                      value={generalForm.contactEmail}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("contactEmail", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Website
                    </span>
                    <input
                      value={generalForm.website}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField("website", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Editorial office address
                    </span>
                    <input
                      value={generalForm.editorialOfficeAddress}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField(
                          "editorialOfficeAddress",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Default language
                    </span>
                    <input
                      value={generalForm.defaultLanguage}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField(
                          "defaultLanguage",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2 md:col-span-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Supported languages
                    </span>
                    <input
                      value={generalForm.supportedLanguages}
                      disabled={working}
                      onChange={(event) =>
                        updateGeneralField(
                          "supportedLanguages",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              ) : (
                <dl className="grid gap-x-8 gap-y-6 p-5 md:grid-cols-2 xl:grid-cols-3">
                  <Detail label="Journal name" value={journal.name} />
                  <Detail label="Acronym" value={journal.shortName} />
                  <Detail label="Publisher" value={journal.publisher} />
                  <Detail label="ISSN" value={journal.issn} />
                  <Detail label="eISSN" value={journal.eIssn} />
                  <Detail label="DOI code" value={journal.doiCode} />
                  <Detail label="Contact email" value={journal.contactEmail} />
                  <Detail label="Website" value={journal.website} />
                  <Detail
                    label="Editorial office address"
                    value={journal.editorialOfficeAddress}
                  />
                  <Detail
                    label="Default language"
                    value={journal.defaultLanguage}
                  />
                  <Detail
                    label="Supported languages"
                    value={journal.supportedLanguages.join(", ")}
                  />
                </dl>
              )}
            </section>
          ) : null}

          {activeTab === "editorial" ? (
            <div className="space-y-5">
              <section className="border border-stone-200 bg-white">
                <div className="flex flex-col gap-4 border-b border-stone-200 px-5 py-4 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <UserCog size={18} className="text-stone-600" />
                      <h3 className="font-semibold text-stone-950">
                        Editor-in-Chief
                      </h3>
                    </div>

                    <p className="mt-1 text-sm text-stone-600">
                      The journal-scoped editorial leader with final editorial
                      responsibility.
                    </p>
                  </div>

                  {canManageStaff ? (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void openStaffSelector("EDITOR_IN_CHIEF")}
                      className="rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      {editorInChief
                        ? "Change Editor-in-Chief"
                        : "Assign Editor-in-Chief"}
                    </button>
                  ) : null}
                </div>

                <div className="p-5">
                  {editorInChief ? (
                    <div className="flex items-start gap-4">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-stone-100 text-sm font-semibold text-stone-700">
                        {editorInChief.user.fullName
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part.charAt(0).toUpperCase())
                          .join("")}
                      </div>

                      <div>
                        <p className="font-semibold text-stone-950">
                          {editorInChief.user.fullName}
                        </p>

                        <p className="mt-1 text-sm text-stone-600">
                          {editorInChief.user.email}
                        </p>

                        {editorInChief.user.institution ? (
                          <p className="mt-1 text-sm text-stone-500">
                            {editorInChief.user.institution}
                          </p>
                        ) : null}

                        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-800">
                          <Check size={13} />
                          Active assignment
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-stone-600">
                      No Editor-in-Chief has been assigned to this journal.
                    </p>
                  )}
                </div>
              </section>

              <section className="border border-stone-200 bg-white">
                <div className="flex flex-col gap-4 border-b border-stone-200 px-5 py-4 md:flex-row md:items-start md:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <UserCog size={18} className="text-stone-600" />
                      <h3 className="font-semibold text-stone-950">
                        Managing Editor
                      </h3>
                    </div>

                    <p className="mt-1 text-sm text-stone-600">
                      The journal-scoped user responsible for managing the
                      editorial workflow.
                    </p>
                  </div>

                  {canManageStaff ? (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void openStaffSelector("MANAGING_EDITOR")}
                      className="rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      {managingEditor
                        ? "Change Managing Editor"
                        : "Assign Managing Editor"}
                    </button>
                  ) : null}
                </div>

                <div className="p-5">
                  {managingEditor ? (
                    <div className="flex items-start gap-4">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-stone-100 text-sm font-semibold text-stone-700">
                        {managingEditor.user.fullName
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((part) => part.charAt(0).toUpperCase())
                          .join("")}
                      </div>

                      <div>
                        <p className="font-semibold text-stone-950">
                          {managingEditor.user.fullName}
                        </p>

                        <p className="mt-1 text-sm text-stone-600">
                          {managingEditor.user.email}
                        </p>

                        {managingEditor.user.institution ? (
                          <p className="mt-1 text-sm text-stone-500">
                            {managingEditor.user.institution}
                          </p>
                        ) : null}

                        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-green-100 px-2.5 py-1 text-xs font-medium text-green-800">
                          <Check size={13} />
                          Active assignment
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-stone-600">
                      No Managing Editor has been assigned to this journal.
                    </p>
                  )}
                </div>
              </section>

              <section className="border border-stone-200 bg-white">
                <div className="flex flex-col gap-4 border-b border-stone-200 px-5 py-4 md:flex-row md:items-start md:justify-between">
                  <div>
                    <h3 className="font-semibold text-stone-950">
                      Handling Editors
                    </h3>
                    <p className="mt-1 text-sm text-stone-600">
                      Editors who manage assigned manuscripts and review
                      workflows.
                    </p>
                  </div>

                  {canManageStaff ? (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void openStaffSelector("HANDLING_EDITOR")}
                      className="inline-flex items-center gap-2 rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      <Plus size={15} />
                      Add Handling Editor
                    </button>
                  ) : null}
                </div>

                <div className="divide-y divide-stone-100">
                  {handlingEditors.length ? (
                    handlingEditors.map((assignment) => (
                      <div
                        key={assignment.id}
                        className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-stone-950">
                            {assignment.user.fullName}
                          </p>
                          <p className="mt-1 text-sm text-stone-600">
                            {assignment.user.email}
                          </p>
                          {assignment.user.institution ? (
                            <p className="mt-1 text-xs text-stone-500">
                              {assignment.user.institution}
                            </p>
                          ) : null}
                        </div>

                        {canManageStaff ? (
                          <button
                            type="button"
                            disabled={working}
                            onClick={() =>
                              void removeStaffAssignment(assignment)
                            }
                            className="inline-flex items-center gap-2 self-start rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 md:self-auto"
                          >
                            <Trash2 size={14} />
                            Remove
                          </button>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <div className="px-5 py-5 text-sm text-stone-600">
                      No Handling Editors are currently assigned.
                    </div>
                  )}
                </div>
              </section>

              <section className="border border-stone-200 bg-white">
                <div className="flex flex-col gap-4 border-b border-stone-200 px-5 py-4 md:flex-row md:items-start md:justify-between">
                  <div>
                    <h3 className="font-semibold text-stone-950">
                      Production Editors
                    </h3>
                    <p className="mt-1 text-sm text-stone-600">
                      Editors responsible for production and publication
                      workflow activities.
                    </p>
                  </div>

                  {canManageStaff ? (
                    <button
                      type="button"
                      disabled={working}
                      onClick={() =>
                        void openStaffSelector("PRODUCTION_EDITOR")
                      }
                      className="inline-flex items-center gap-2 rounded-md bg-stone-900 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      <Plus size={15} />
                      Add Production Editor
                    </button>
                  ) : null}
                </div>

                <div className="divide-y divide-stone-100">
                  {productionEditors.length ? (
                    productionEditors.map((assignment) => (
                      <div
                        key={assignment.id}
                        className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between"
                      >
                        <div>
                          <p className="text-sm font-semibold text-stone-950">
                            {assignment.user.fullName}
                          </p>
                          <p className="mt-1 text-sm text-stone-600">
                            {assignment.user.email}
                          </p>
                          {assignment.user.institution ? (
                            <p className="mt-1 text-xs text-stone-500">
                              {assignment.user.institution}
                            </p>
                          ) : null}
                        </div>

                        {canManageStaff ? (
                          <button
                            type="button"
                            disabled={working}
                            onClick={() =>
                              void removeStaffAssignment(assignment)
                            }
                            className="inline-flex items-center gap-2 self-start rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 md:self-auto"
                          >
                            <Trash2 size={14} />
                            Remove
                          </button>
                        ) : null}
                      </div>
                    ))
                  ) : (
                    <div className="px-5 py-5 text-sm text-stone-600">
                      No Production Editors are currently assigned.
                    </div>
                  )}
                </div>
              </section>
            </div>
          ) : null}
          {activeTab === "publishing" ? (
            <section className="border border-stone-200 bg-white">
              <div className="flex flex-col gap-4 border-b border-stone-200 px-5 py-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <h3 className="font-semibold text-stone-950">
                    Publishing Settings
                  </h3>

                  <p className="mt-1 text-sm text-stone-600">
                    Editorial workflow, review timelines and identifier formats.
                  </p>
                </div>

                {canManageJournalSettings ? (
                  editingPublishing ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={working}
                        onClick={cancelPublishingEdit}
                        className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>

                      <button
                        type="button"
                        disabled={working}
                        onClick={() => void savePublishingSettings()}
                        className="rounded-md bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                      >
                        {working ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={beginPublishingEdit}
                      className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                    >
                      Edit
                    </button>
                  )
                ) : null}
              </div>

              {editingPublishing ? (
                <div className="grid gap-5 p-5 md:grid-cols-2 xl:grid-cols-3">
                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Review model
                    </span>

                    <select
                      value={publishingForm.reviewModel}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField("reviewModel", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    >
                      <option value="DOUBLE_BLIND">Double blind</option>
                      <option value="SINGLE_BLIND">Single blind</option>
                      <option value="OPEN_REVIEW">Open review</option>
                    </select>
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Invitation response days
                    </span>

                    <input
                      type="number"
                      min="1"
                      max="90"
                      value={publishingForm.defaultInvitationResponseDays}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField(
                          "defaultInvitationResponseDays",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Review days
                    </span>

                    <input
                      type="number"
                      min="1"
                      max="180"
                      value={publishingForm.defaultReviewDays}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField(
                          "defaultReviewDays",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Revision days
                    </span>

                    <input
                      type="number"
                      min="1"
                      max="180"
                      value={publishingForm.defaultRevisionDays}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField(
                          "defaultRevisionDays",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Review reminder before deadline (days)
                    </span>

                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={publishingForm.reviewReminderDaysBeforeDue}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField(
                          "reviewReminderDaysBeforeDue",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Manuscript ID format
                    </span>

                    <input
                      value={publishingForm.manuscriptIdFormat}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField(
                          "manuscriptIdFormat",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 font-mono text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Version ID format
                    </span>

                    <input
                      value={publishingForm.versionIdFormat}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField(
                          "versionIdFormat",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 font-mono text-sm"
                    />
                  </label>

                  <label className="space-y-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                      Time zone
                    </span>

                    <input
                      value={publishingForm.timeZone}
                      disabled={working}
                      onChange={(event) =>
                        updatePublishingField("timeZone", event.target.value)
                      }
                      className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              ) : (
                <dl className="grid gap-x-8 gap-y-6 p-5 md:grid-cols-2 xl:grid-cols-3">
                  <Detail
                    label="Review model"
                    value={journal.reviewModel.replaceAll("_", " ")}
                  />

                  <Detail
                    label="Invitation response days"
                    value={journal.defaultInvitationResponseDays}
                  />

                  <Detail
                    label="Review days"
                    value={journal.defaultReviewDays}
                  />

                  <Detail
                    label="Revision days"
                    value={journal.defaultRevisionDays}
                  />

                  <Detail
                    label="Review reminder before deadline"
                    value={`${journal.reviewReminderDaysBeforeDue} days`}
                  />
                  <Detail
                    label="Manuscript ID format"
                    value={journal.manuscriptIdFormat}
                  />

                  <Detail
                    label="Version ID format"
                    value={journal.versionIdFormat}
                  />

                  <Detail label="Time zone" value={journal.timeZone} />
                </dl>
              )}
            </section>
          ) : null}

          {activeTab === "volumes" ? (
            <section className="border border-stone-200 bg-white">
              <div className="flex flex-col gap-4 border-b border-stone-200 px-5 py-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <h3 className="font-semibold text-stone-950">
                    Volumes & Issues
                  </h3>
                  <p className="mt-1 text-sm text-stone-600">
                    Manage the journal publication structure used during final
                    publication.
                  </p>
                </div>

                {canManageJournalSettings ? (
                  <button
                    type="button"
                    disabled={working || volumeFormOpen}
                    onClick={beginCreateVolume}
                    className="rounded-md bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                  >
                    Create Volume
                  </button>
                ) : null}
              </div>

              {volumeFormOpen ? (
                <div className="border-b border-stone-200 bg-stone-50 p-5">
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="space-y-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                        Volume number
                      </span>
                      <input
                        value={volumeForm.number}
                        disabled={working}
                        onChange={(event) =>
                          setVolumeForm((current) => ({
                            ...current,
                            number: event.target.value,
                          }))
                        }
                        placeholder="e.g. 10"
                        className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="space-y-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                        Year
                      </span>
                      <input
                        type="number"
                        min="1900"
                        max="2200"
                        value={volumeForm.year}
                        disabled={working}
                        onChange={(event) =>
                          setVolumeForm((current) => ({
                            ...current,
                            year: event.target.value,
                          }))
                        }
                        className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={working}
                      onClick={cancelVolumeEdit}
                      className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      disabled={working}
                      onClick={() => void saveVolume()}
                      className="rounded-md bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      {working
                        ? "Saving..."
                        : editingVolumeId
                          ? "Save Volume"
                          : "Create Volume"}
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="divide-y divide-stone-200">
                {journal.volumes.length ? (
                  journal.volumes.map((volume) => (
                    <div key={volume.id} className="p-5">
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div>
                          <h4 className="font-semibold text-stone-950">
                            Volume {volume.number}
                          </h4>
                          <p className="mt-1 text-sm text-stone-600">
                            {volume.year} · {volume.issues.length} issue
                            {volume.issues.length === 1 ? "" : "s"}
                          </p>
                        </div>

                        {canManageJournalSettings ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={working}
                              onClick={() => beginEditVolume(volume)}
                              className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                            >
                              Edit Volume
                            </button>

                            <button
                              type="button"
                              disabled={working}
                              onClick={() => beginCreateIssue(volume.id)}
                              className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                            >
                              Add Issue
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {issueVolumeId === volume.id ? (
                        <div className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-4">
                          <div className="grid gap-4 md:grid-cols-2">
                            <label className="space-y-2">
                              <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                                Issue number
                              </span>
                              <input
                                value={issueForm.number}
                                disabled={working}
                                onChange={(event) =>
                                  setIssueForm((current) => ({
                                    ...current,
                                    number: event.target.value,
                                  }))
                                }
                                placeholder="e.g. 1"
                                className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
                              />
                            </label>

                            <label className="space-y-2">
                              <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                                Issue title
                              </span>
                              <input
                                value={issueForm.title}
                                disabled={working}
                                onChange={(event) =>
                                  setIssueForm((current) => ({
                                    ...current,
                                    title: event.target.value,
                                  }))
                                }
                                placeholder="Optional"
                                className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
                              />
                            </label>
                          </div>

                          <div className="mt-4 flex items-center gap-2">
                            <button
                              type="button"
                              disabled={working}
                              onClick={cancelIssueEdit}
                              className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                            >
                              Cancel
                            </button>

                            <button
                              type="button"
                              disabled={working}
                              onClick={() => void saveIssue()}
                              className="rounded-md bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                            >
                              {working
                                ? "Saving..."
                                : editingIssueId
                                  ? "Save Issue"
                                  : "Create Issue"}
                            </button>
                          </div>
                        </div>
                      ) : null}

                      <div className="mt-4 overflow-hidden rounded-md border border-stone-200">
                        {volume.issues.length ? (
                          <div className="divide-y divide-stone-200">
                            {volume.issues.map((issue) => (
                              <div key={issue.id} className="px-4 py-3">
                                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-sm font-medium text-stone-900">
                                        Issue {issue.number}
                                        {issue.title ? ` � ${issue.title}` : ""}
                                      </p>

                                      <span
                                        className={
                                          issue.status === "PUBLISHED"
                                            ? "rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800"
                                            : issue.status === "SCHEDULED"
                                              ? "rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-800"
                                              : issue.status ===
                                                  "READY_FOR_PUBLICATION"
                                                ? "rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
                                                : "rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-700"
                                        }
                                      >
                                        {issue.status === "PUBLISHED"
                                          ? "Published"
                                          : issue.status === "SCHEDULED"
                                            ? "Scheduled"
                                            : issue.status ===
                                                "READY_FOR_PUBLICATION"
                                              ? "Ready for publication"
                                              : "Draft"}
                                      </span>
                                    </div>

                                    <p className="mt-1 text-xs text-stone-500">
                                      {issue.status === "PUBLISHED" &&
                                      issue.publishedAt
                                        ? `Published ${new Date(issue.publishedAt).toLocaleString()}`
                                        : issue.status === "SCHEDULED" &&
                                            issue.scheduledAt
                                          ? `Scheduled for ${new Date(issue.scheduledAt).toLocaleString()}`
                                          : "Not yet published"}
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {canManageJournalSettings ? (
                                      <button
                                        type="button"
                                        disabled={working}
                                        onClick={() =>
                                          beginEditIssue(volume.id, issue)
                                        }
                                        className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                                      >
                                        Edit
                                      </button>
                                    ) : null}

                                    {canPublishIssue &&
                                    issue.status !== "PUBLISHED" ? (
                                      <button
                                        type="button"
                                        disabled={working}
                                        onClick={() =>
                                          void publishIssue(volume.id, issue)
                                        }
                                        className="rounded-md bg-stone-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                                      >
                                        Publish now
                                      </button>
                                    ) : null}

                                    {canScheduleIssue &&
                                    issue.status !== "PUBLISHED" ? (
                                      <button
                                        type="button"
                                        disabled={working}
                                        onClick={() =>
                                          beginIssueSchedule(volume.id, issue)
                                        }
                                        className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                                      >
                                        {issue.status === "SCHEDULED"
                                          ? "Reschedule"
                                          : "Schedule publication"}
                                      </button>
                                    ) : null}

                                    {canScheduleIssue &&
                                    issue.status === "SCHEDULED" ? (
                                      <button
                                        type="button"
                                        disabled={working}
                                        onClick={() =>
                                          void cancelIssueSchedule(
                                            volume.id,
                                            issue,
                                          )
                                        }
                                        className="rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                      >
                                        Cancel schedule
                                      </button>
                                    ) : null}
                                  </div>
                                </div>

                                {publicationIssueId === issue.id &&
                                publicationVolumeId === volume.id ? (
                                  <div className="mt-3 rounded-md border border-stone-200 bg-stone-50 p-4">
                                    <div className="flex flex-col gap-3 md:flex-row md:items-end">
                                      <label className="flex-1 space-y-2">
                                        <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                                          Publication date and time
                                        </span>
                                        <input
                                          type="datetime-local"
                                          value={scheduleDateTime}
                                          min={new Date()
                                            .toISOString()
                                            .slice(0, 16)}
                                          disabled={working}
                                          onChange={(event) =>
                                            setScheduleDateTime(
                                              event.target.value,
                                            )
                                          }
                                          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                                        />
                                      </label>

                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={working}
                                          onClick={cancelIssueScheduleEdit}
                                          className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                                        >
                                          Cancel
                                        </button>

                                        <button
                                          type="button"
                                          disabled={
                                            working || !scheduleDateTime
                                          }
                                          onClick={() =>
                                            void saveIssueSchedule(issue)
                                          }
                                          className="rounded-md bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                                        >
                                          {working
                                            ? "Saving..."
                                            : issue.status === "SCHEDULED"
                                              ? "Save new time"
                                              : "Schedule publication"}
                                        </button>
                                      </div>
                                    </div>

                                    <p className="mt-2 text-xs text-stone-500">
                                      Journal time zone: {journal.timeZone}
                                    </p>
                                  </div>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="px-4 py-4 text-sm text-stone-500">
                            No issues have been created for this volume.
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-5 text-sm text-stone-500">
                    No volumes have been created yet.
                  </div>
                )}
              </div>
            </section>
          ) : null}
          {activeTab === "doi" ? (
            <section className="border border-stone-200 bg-white">
              <div className="flex flex-col gap-4 border-b border-stone-200 px-5 py-4 md:flex-row md:items-start md:justify-between">
                <div>
                  <h3 className="font-semibold text-stone-950">DOI Settings</h3>
                  <p className="mt-1 text-sm text-stone-600">
                    Configure DOI allocation and Crossref deposit metadata for
                    this journal.
                  </p>
                </div>

                {canManageJournalSettings ? (
                  editingDoi ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={working}
                        onClick={cancelDoiEdit}
                        className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>

                      <button
                        type="button"
                        disabled={working}
                        onClick={() => void saveDoiSettings()}
                        className="rounded-md bg-stone-950 px-3 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-50"
                      >
                        {working ? "Saving..." : "Save Changes"}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={beginDoiEdit}
                      className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
                    >
                      Edit
                    </button>
                  )
                ) : null}
              </div>

              {editingDoi ? (
                <div className="space-y-6 p-5">
                  <div className="grid gap-5 md:grid-cols-2">
                    <label className="flex items-start gap-3 rounded-md border border-stone-200 p-4">
                      <input
                        type="checkbox"
                        checked={doiForm.doiEnabled}
                        onChange={(event) =>
                          updateDoiField("doiEnabled", event.target.checked)
                        }
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        <span className="block text-sm font-medium text-stone-900">
                          Enable DOI allocation
                        </span>
                        <span className="mt-1 block text-xs text-stone-500">
                          Allows DOI identifiers to be assigned to accepted
                          journal content.
                        </span>
                      </span>
                    </label>

                    <label className="flex items-start gap-3 rounded-md border border-stone-200 p-4">
                      <input
                        type="checkbox"
                        checked={doiForm.crossrefDepositEnabled}
                        onChange={(event) =>
                          updateDoiField(
                            "crossrefDepositEnabled",
                            event.target.checked,
                          )
                        }
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        <span className="block text-sm font-medium text-stone-900">
                          Enable Crossref deposit
                        </span>
                        <span className="mt-1 block text-xs text-stone-500">
                          Enables automatic Crossref metadata deposit once
                          credentials are configured.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="grid gap-5 md:grid-cols-2">
                    <label className="space-y-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                        DOI prefix
                      </span>
                      <input
                        type="text"
                        value={doiForm.doiPrefix}
                        onChange={(event) =>
                          updateDoiField("doiPrefix", event.target.value)
                        }
                        placeholder="10.12345"
                        className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500"
                      />
                      <span className="block text-xs text-stone-500">
                        Use the Crossref prefix assigned to this journal or
                        publisher.
                      </span>
                    </label>

                    <label className="space-y-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                        DOI suffix pattern
                      </span>
                      <input
                        type="text"
                        value={doiForm.doiSuffixPattern}
                        onChange={(event) =>
                          updateDoiField("doiSuffixPattern", event.target.value)
                        }
                        placeholder="{JOURNAL}.{VOLUME2}.{ISSUE2}.{ARTICLE3}"
                        className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500"
                      />
                      <span className="block text-xs text-stone-500">
                        Current supported pattern configuration will be used by
                        the DOI allocator.
                      </span>
                    </label>

                    <label className="space-y-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                        Crossref depositor name
                      </span>
                      <input
                        type="text"
                        value={doiForm.crossrefDepositorName}
                        onChange={(event) =>
                          updateDoiField(
                            "crossrefDepositorName",
                            event.target.value,
                          )
                        }
                        placeholder="Example Publisher or Institution"
                        className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500"
                      />
                    </label>

                    <label className="space-y-2">
                      <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
                        Crossref depositor email
                      </span>
                      <input
                        type="email"
                        value={doiForm.crossrefDepositorEmail}
                        onChange={(event) =>
                          updateDoiField(
                            "crossrefDepositorEmail",
                            event.target.value,
                          )
                        }
                        placeholder="email@example.org"
                        className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="grid gap-6 p-5 md:grid-cols-2 xl:grid-cols-3">
                  <Detail
                    label="DOI allocation"
                    value={journal.doiEnabled ? "Enabled" : "Disabled"}
                  />
                  <Detail label="DOI prefix" value={journal.doiPrefix} />
                  <Detail
                    label="DOI suffix pattern"
                    value={journal.doiSuffixPattern}
                  />
                  <Detail
                    label="Crossref depositor"
                    value={journal.crossrefDepositorName}
                  />
                  <Detail
                    label="Crossref depositor email"
                    value={journal.crossrefDepositorEmail}
                  />
                  <Detail
                    label="Crossref deposit"
                    value={
                      journal.crossrefDepositEnabled ? "Enabled" : "Disabled"
                    }
                  />
                  <Detail label="Crossref credentials" value="Not configured" />
                </div>
              )}
            </section>
          ) : null}

          {activeTab === "audit" ? (
            <section className="border border-stone-200 bg-white p-5">
              <h3 className="font-semibold text-stone-950">Audit History</h3>
              <p className="mt-2 text-sm text-stone-600">
                Journal-specific administration history will be displayed here.
              </p>
            </section>
          ) : null}
        </>
      ) : (
        <section className="border border-stone-200 bg-white p-5 text-sm text-stone-600">
          Journal not found.
        </section>
      )}

      {selectorOpen && selectorRole ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4">
          <section className="flex max-h-[85vh] w-full max-w-2xl flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-stone-200 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-stone-950">
                  {selectorCurrentAssignment
                    ? `Change ${selectorLabel}`
                    : `Assign ${selectorLabel}`}
                </h2>

                <p className="mt-1 text-sm text-stone-600">
                  Select an active system user for {journal?.shortName}.
                </p>
              </div>

              <button
                type="button"
                disabled={working}
                onClick={closeStaffSelector}
                className="rounded-md p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-50"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="border-b border-stone-200 p-5">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name, email, institution..."
                className="w-full rounded-md border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-500"
              />
            </div>

            <div className="flex-1 overflow-y-auto">
              {filteredUsers.length ? (
                <div className="divide-y divide-stone-100">
                  {filteredUsers.map((user) => {
                    const selected = selectedUserId === user.id;
                    const current =
                      selectorCurrentAssignment?.user.id === user.id;

                    return (
                      <label
                        key={user.id}
                        className={
                          selected
                            ? "flex cursor-pointer gap-3 bg-stone-50 px-5 py-4"
                            : "flex cursor-pointer gap-3 px-5 py-4 hover:bg-stone-50"
                        }
                      >
                        <input
                          type="radio"
                          name="editorial-staff-user"
                          value={user.id}
                          checked={selected}
                          onChange={() => setSelectedUserId(user.id)}
                          className="mt-1 h-4 w-4 shrink-0 accent-stone-900"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium text-stone-950">
                              {user.fullName}
                            </p>

                            {current ? (
                              <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
                                Current
                              </span>
                            ) : null}
                          </div>

                          <p className="mt-1 text-sm text-stone-600">
                            {user.email}
                          </p>

                          {user.institution ? (
                            <p className="mt-1 text-xs text-stone-500">
                              {user.institution}
                            </p>
                          ) : null}
                        </div>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="p-5 text-sm text-stone-600">
                  No eligible active users match your search.
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-stone-200 px-5 py-4">
              <button
                type="button"
                disabled={working}
                onClick={closeStaffSelector}
                className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={working || !selectedUserId}
                onClick={() => void saveStaffAssignment()}
                className="rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {working
                  ? "Saving..."
                  : selectorCurrentAssignment
                    ? `Save ${selectorLabel}`
                    : `Assign ${selectorLabel}`}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}
