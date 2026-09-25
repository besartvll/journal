import Link from "next/link";

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-stone-50 px-6 py-12">
      <article className="mx-auto max-w-3xl rounded-lg border border-stone-200 bg-white p-8 shadow-sm sm:p-10">
        <div className="mb-8 border-b border-stone-200 pb-6">
          <p className="text-sm font-semibold text-moss">
            Journal of Economy and its Applications (JEA)
          </p>

          <h1 className="mt-2 text-3xl font-semibold text-stone-900">
            Privacy Policy
          </h1>

          <p className="mt-3 text-sm text-stone-500">
            Version 1.0 · Effective 9 September 2026
          </p>
        </div>

        <div className="space-y-7 text-sm leading-7 text-stone-700">
          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              1. Scope
            </h2>
            <p className="mt-2">
              This Privacy Policy explains how personal information is
              processed through the JEA Journal Management System used by
              the Journal of Economy and its Applications and Ilirias
              Research Institute.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              2. Information we process
            </h2>
            <p className="mt-2">
              Depending on a user's role and activity, the system may
              process identity and contact information, institutional and
              academic affiliations, scholarly identifiers, expertise,
              manuscript and authorship information, peer-review and
              editorial records, communications, account-security data,
              and technical records required for system operation.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              3. Purposes of processing
            </h2>
            <p className="mt-2">
              Personal information is processed to create and secure user
              accounts, manage manuscript submissions, administer peer
              review and editorial workflows, support production and
              publication, maintain scholarly and editorial records,
              communicate with users, prevent misuse, and protect the
              integrity of journal operations.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              4. Scholarly identifiers and profiles
            </h2>
            <p className="mt-2">
              Users may provide scholarly identifiers and profile links
              such as ORCID, Scopus Author ID, Web of Science Researcher
              ID, Google Scholar, ResearchGate, Semantic Scholar,
              OpenAlex, SSRN, RePEc, or institutional profile
              information. These data are used for scholarly identity,
              attribution, reviewer administration, and related journal
              functions.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              5. Editorial and peer-review information
            </h2>
            <p className="mt-2">
              Manuscript, reviewer, editorial, decision, revision, and
              related communication records may be retained as part of
              the journal's scholarly publishing record, subject to
              applicable confidentiality requirements and journal
              policies.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              6. Sharing and access
            </h2>
            <p className="mt-2">
              Access to personal information is limited according to
              journal roles and workflow requirements. Information may
              be processed by authorized journal personnel and service
              providers where necessary for hosting, email delivery,
              storage, security, publishing operations, or other
              legitimate system functions.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              7. Data security
            </h2>
            <p className="mt-2">
              Appropriate technical and organizational safeguards are
              used to protect accounts, credentials, submissions,
              editorial records, and other information against
              unauthorized access, alteration, loss, or misuse.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              8. Retention
            </h2>
            <p className="mt-2">
              Personal information is retained for as long as reasonably
              necessary for account administration, scholarly publishing,
              editorial recordkeeping, research-integrity purposes,
              security, dispute resolution, and applicable legal or
              institutional requirements.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              9. User rights
            </h2>
            <p className="mt-2">
              Subject to applicable law and legitimate scholarly
              recordkeeping requirements, users may request access to,
              correction of, or other appropriate action concerning
              their personal information. Some editorial or publication
              records may need to be retained to preserve the integrity
              of the scholarly record.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              10. International users
            </h2>
            <p className="mt-2">
              Because scholarly publishing is international, information
              may be accessed or processed across jurisdictions where
              journal participants or authorized service providers are
              located, subject to applicable safeguards and legal
              requirements.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              11. Changes to this Policy
            </h2>
            <p className="mt-2">
              This Privacy Policy may be updated as the journal system,
              publishing workflow, or applicable requirements evolve.
              Material revisions will be identified by a new version and
              effective date.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              12. Contact
            </h2>
            <p className="mt-2">
              Privacy-related questions may be directed to the Editorial
              Office of the Journal of Economy and its Applications at
              editorial-office@ilirias.com.
            </p>
          </section>
        </div>

        <div className="mt-10 border-t border-stone-200 pt-6">
          <Link className="font-medium text-moss hover:underline" href="/register">
            Return to registration
          </Link>
        </div>
      </article>
    </main>
  );
}
