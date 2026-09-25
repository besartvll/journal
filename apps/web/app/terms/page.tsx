import Link from "next/link";

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-stone-50 px-6 py-12">
      <article className="mx-auto max-w-3xl rounded-lg border border-stone-200 bg-white p-8 shadow-sm sm:p-10">
        <div className="mb-8 border-b border-stone-200 pb-6">
          <p className="text-sm font-semibold text-moss">
            Journal of Economy and its Applications (JEA)
          </p>

          <h1 className="mt-2 text-3xl font-semibold text-stone-900">
            Terms of Use
          </h1>

          <p className="mt-3 text-sm text-stone-500">
            Version 1.0 · Effective 9 September 2026
          </p>
        </div>

        <div className="space-y-7 text-sm leading-7 text-stone-700">
          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              1. Purpose and scope
            </h2>
            <p className="mt-2">
              These Terms of Use govern access to and use of the JEA
              Journal Management System operated for the Journal of
              Economy and its Applications and published by Ilirias
              Research Institute.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              2. User accounts
            </h2>
            <p className="mt-2">
              Users must provide accurate information, maintain the
              confidentiality of their account credentials, and promptly
              update information that becomes inaccurate. Accounts are
              personal and should not be shared with other individuals.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              3. Scholarly and editorial use
            </h2>
            <p className="mt-2">
              The system may be used for scholarly publishing activities,
              including manuscript submission, editorial assessment, peer
              review, revision, production, publication administration,
              and related journal communications.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              4. Accuracy and integrity
            </h2>
            <p className="mt-2">
              Users are responsible for the accuracy and integrity of the
              information and materials they submit. Users must not
              impersonate another person, provide misleading authorship
              information, manipulate the editorial process, or use the
              system for fraudulent or unlawful purposes.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              5. Peer-review confidentiality
            </h2>
            <p className="mt-2">
              Editorial and peer-review materials that are designated or
              reasonably understood to be confidential must not be
              disclosed or used outside the purposes of the journal's
              editorial and peer-review process.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              6. Intellectual property
            </h2>
            <p className="mt-2">
              Submission of a manuscript through the system does not, by
              itself, transfer copyright or ownership of the submitted
              work. Publication rights and licensing arrangements are
              governed separately by the journal's applicable publishing
              policies and agreements.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              7. System communications
            </h2>
            <p className="mt-2">
              Users acknowledge that the system may send operational
              communications necessary for account security, manuscript
              processing, peer review, editorial decisions, production,
              and publication.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              8. Acceptable use
            </h2>
            <p className="mt-2">
              Users must not attempt unauthorized access, interfere with
              system operation, upload malicious content, misuse other
              users' information, or circumvent security or access
              controls.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              9. Account restriction
            </h2>
            <p className="mt-2">
              Access may be restricted or suspended where reasonably
              necessary to protect system security, research integrity,
              journal operations, other users, or compliance with
              applicable policies and law.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              10. Changes to these Terms
            </h2>
            <p className="mt-2">
              These Terms may be updated when operational, legal, or
              publishing requirements change. Material revisions will be
              identified by a new version and effective date. Where
              appropriate, users may be required to accept a revised
              version before continuing to use the system.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-stone-900">
              11. Contact
            </h2>
            <p className="mt-2">
              Questions concerning these Terms may be directed to the
              Editorial Office of the Journal of Economy and its
              Applications at editorial-office@ilirias.com.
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
