import type { Metadata } from "next";
import { CONTACT_EMAIL } from "@/lib/marketing/content";

export const metadata: Metadata = {
  title: "Privacy Policy · IFlow",
  description: "How IFlow by Imaginum handles your data, including Google Calendar and Meet access.",
};

// Static, public page (no session needed). Linked from the Google OAuth consent screen, so keep the URL /privacy.
export const dynamic = "force-static";

const UPDATED = "December 7, 2026";

// NOTE FOR THE BUSINESS: written to match what the product does today. Have it reviewed by a lawyer before launch,
// and update it whenever a new kind of data, provider or Google permission is added.

export default function PrivacyPage() {
  return (
    <div className="max-w-3xl mx-auto px-5 py-16 sm:py-20">
      <p className="text-[13px] text-muted-foreground">Last updated {UPDATED}</p>
      <h1 className="text-display text-[44px] sm:text-[52px] mt-2">Privacy Policy</h1>
      <p className="text-[15px] text-muted-foreground mt-4 leading-relaxed max-w-2xl">
        IFlow is a work management service operated by Imaginum. Companies (&ldquo;customers&rdquo;) create workspaces
        in IFlow and invite their members. This page explains what data IFlow handles, why, and the choices you have.
      </p>

      <div className="mt-12 space-y-10 text-[15px] leading-relaxed">
        <Section title="Who is responsible">
          Each customer controls the content its members put into its workspace and decides who has access. Imaginum
          runs the service and handles that content on the customer&apos;s behalf. For visitors to this website and
          people who contact us, Imaginum is responsible for their data.
        </Section>

        <Section title="Data we store">
          <ul className="list-disc pl-5 space-y-1.5">
            <li>Account details: name, username, email address, role, department and a securely hashed password.</li>
            <li>
              Work you create: boards, tickets, comments, wiki pages, Page Tracker items, test cases, bugs, expenses,
              environment settings, meetings and the images you attach.
            </li>
            <li>Invitations: the email address, role and department of people invited to a workspace.</li>
            <li>
              Activity: when you were last active (to show presence), the history of changes to tickets and pages, and a
              security log of administrative actions such as invitations and role changes.
            </li>
            <li>
              Abuse protection: for a short time we count sign-in and password-reset attempts per account and per
              network address.
            </li>
            <li>Website enquiries: the name, email, company, team size and message you send through our contact form.</li>
          </ul>
        </Section>

        <Section title="Cookies">
          IFlow uses a cookie to keep you signed in, security cookies that protect sign-in forms, and one cookie that
          remembers the project you last opened. We don&apos;t use advertising or analytics cookies.
        </Section>

        <Section title="Google account data">
          <p>
            A workspace administrator can connect one Google account to their workspace so members can schedule Google
            Meet calls from IFlow. With that connection, IFlow requests only:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 mt-3">
            <li>
              <b>The Google account email</b> (<code className="text-[13px]">openid</code>,{" "}
              <code className="text-[13px]">email</code>): to show which account is connected.
            </li>
            <li>
              <b>Calendar events</b> (<code className="text-[13px]">calendar.events</code>): to create, update and cancel
              the meetings scheduled in IFlow, including their Google Meet links, and to read back those same events to
              keep them in sync.
            </li>
            <li>
              <b>The calendar list</b> (<code className="text-[13px]">calendar.calendarlist.readonly</code>): so the
              administrator can choose which calendar meetings are added to.
            </li>
            <li>
              <b>Meet attendance</b> (<code className="text-[13px]">meetings.space.readonly</code>): to show who joined
              calls held on the Meet links of meetings scheduled in IFlow, and when.
            </li>
          </ul>
          <p className="mt-3">
            IFlow does not read, store or change any other events on the calendar. The token Google issues is stored
            encrypted and used only for the actions above. An administrator can disconnect at any time, which revokes
            the token with Google. You can also remove access from your{" "}
            <a className="underline underline-offset-2" href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
              Google account permissions
            </a>
            .
          </p>
          <p className="mt-3">
            IFlow&apos;s use and transfer of information received from Google APIs adheres to the{" "}
            <a
              className="underline underline-offset-2"
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noopener noreferrer"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
        </Section>

        <Section title="How data is used and shared">
          We use data only to provide IFlow to our customers and their members, to keep it secure and to answer
          enquiries. We don&apos;t sell it or use it for advertising. We share it only with the service providers that
          run IFlow for us (hosting, database, email delivery, rate limiting and image storage), and with Google when a
          workspace connects it as described above. A list of the providers we currently use is available on request.
        </Section>

        <Section title="Keeping workspaces separate">
          Each customer&apos;s data is kept separate from every other customer&apos;s, both in the application and by
          rules in the database. Members of one workspace can&apos;t see another workspace&apos;s data.
        </Section>

        <Section title="Retention and deletion">
          Workspace content is kept while the workspace is active. Workspace administrators can deactivate accounts and
          delete content. When a customer closes its workspace, we delete its data on request, as described in our
          Terms of Service. Deleted data can remain in backups until those backups expire. Website enquiries are kept
          as long as we need them to respond and follow up.
        </Section>

        <Section title="Security">
          Passwords are hashed. Sensitive values such as Google tokens and environment secrets are encrypted at rest.
          All traffic is served over HTTPS, and administrative actions are logged.
        </Section>

        <Section title="Your choices">
          You can change your password and email address from your profile. To access, correct or delete other data,
          contact your workspace administrator or write to us.
        </Section>

        <Section title="Changes">
          When this policy changes, we update this page and the date at the top.
        </Section>

        <Section title="Contact">
          Questions about this policy or your data:{" "}
          <a className="underline underline-offset-2 text-foreground" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[18px] font-semibold">{title}</h2>
      <div className="text-muted-foreground mt-3 [&_b]:font-medium [&_b]:text-foreground">{children}</div>
    </section>
  );
}
