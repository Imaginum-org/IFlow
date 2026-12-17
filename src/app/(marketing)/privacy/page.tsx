import type { Metadata } from "next";
import { LegalLayout, type LegalSection } from "@/components/site/LegalLayout";
import { CONTACT_EMAIL } from "@/lib/marketing/content";

export const metadata: Metadata = {
  title: "Privacy Policy · IFlow",
  description: "How IFlow by Imaginum handles your data, including Google Calendar and Meet access.",
};

// Static, public page (no session needed). Linked from the Google OAuth consent screen, so keep the URL /privacy.
export const dynamic = "force-static";

const UPDATED = "December 14, 2026";

// NOTE FOR THE BUSINESS: written to match what the product does today. Have it reviewed by a lawyer before launch,
// and update it whenever a new kind of data, provider or Google permission is added.

const SECTIONS: LegalSection[] = [
  {
    title: "Who is responsible",
    body: (
      <p>
        Each customer controls the content its members put into its workspace and decides who has access. Imaginum runs
        the service and handles that content on the customer’s behalf. For visitors to this website and people who
        contact us, Imaginum is responsible for their data.
      </p>
    ),
  },
  {
    title: "Data we store",
    body: (
      <ul className="site-legal-list">
        <li>Account details: name, username, email address, role, department and a securely hashed password.</li>
        <li>
          Work you create: boards, tickets, comments, wiki pages, Page Tracker items, test cases, bugs, expenses,
          environment settings, meetings, the images and files you attach, the time you log on issues, and issues you
          import from Jira or Trello files (with a note of where each came from).
        </li>
        <li>Invitations: the email address, role and department of people invited to a workspace.</li>
        <li>
          Activity: when you were last active (to show presence), the history of changes to tickets and pages, and a
          security log of administrative actions such as invitations and role changes.
        </li>
        <li>
          Abuse protection: for a short time we count sign-in and password-reset attempts per account and per network
          address.
        </li>
        <li>Website enquiries: the name, email, company, team size and message you send through our contact form.</li>
      </ul>
    ),
  },
  {
    title: "Cookies",
    body: (
      <p>
        IFlow uses a cookie to keep you signed in, security cookies that protect sign-in forms, and one cookie that
        remembers the project you last opened. We don’t use advertising or analytics cookies.
      </p>
    ),
  },
  {
    title: "Google account data",
    body: (
      <>
        <p>
          A workspace administrator can connect one Google account to their workspace so members can schedule Google Meet
          calls from IFlow. With that connection, IFlow requests only:
        </p>
        <ul className="site-legal-list">
          <li>
            <b>The Google account email</b> (<code>openid</code>, <code>email</code>): to show which account is
            connected.
          </li>
          <li>
            <b>Calendar events</b> (<code>calendar.events</code>): to create, update and cancel the meetings scheduled in
            IFlow, including their Google Meet links, to read back those same events to keep them in sync, and to see which
            times on the calendar are already taken (see below).
          </li>
          <li>
            <b>The calendar list</b> (<code>calendar.calendarlist.readonly</code>): so the administrator can choose which
            calendar meetings are added to.
          </li>
          <li>
            <b>Meet attendance</b> (<code>meetings.space.readonly</code>): to show who joined calls held on the Meet links
            of meetings scheduled in IFlow, and when.
          </li>
        </ul>
        <p>
          IFlow also reads the other events on the selected calendar for the next 30 days, only to show their times as
          “Busy” in Meetings, so the team can see when the calendar is taken. Their titles, descriptions, attendees and
          links are discarded as soon as they are read: they are never stored or shown to anyone. IFlow never changes or
          deletes events it did not create. The token Google issues is stored encrypted and used only for the actions
          above. An administrator can disconnect at any time, which revokes the
          token with Google. You can also remove access from your{" "}
          <a className="site-link" href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
            Google account permissions
          </a>
          .
        </p>
        <p>
          IFlow’s use and transfer of information received from Google APIs adheres to the{" "}
          <a
            className="site-link"
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </>
    ),
  },
  {
    title: "GitHub data",
    body: (
      <>
        <p>
          A workspace administrator can install the IFlow GitHub App on their GitHub account or organization and choose
          which repositories it can see. The app asks GitHub for read-only access to pull requests, repository contents
          (to see branches and commits) and metadata. IFlow doesn’t read, copy or store your code.
        </p>
        <ul className="site-legal-list">
          <li>
            <b>The connection:</b> the GitHub account or organization name and the installation number GitHub assigns.
          </li>
          <li>
            <b>Work that mentions an issue key</b> (such as DEV-42): for pull requests, the repository, number, title,
            state, author’s GitHub username and link; for branches, the name; for commits, the commit id, the first
            line of the message, the author’s name or username, the time and the link. Work that mentions no issue key
            isn’t stored.
          </li>
          <li>
            <b>Commit author emails</b> are compared with members’ confirmed email addresses when a commit arrives, so a
            command such as “DEV-42 #done” runs as that member. They aren’t stored.
          </li>
        </ul>
        <p>
          While installing, GitHub asks the administrator to sign in once so IFlow can confirm they manage the
          installation; that sign-in isn’t kept. An administrator can disconnect GitHub in Admin, or uninstall the app
          on GitHub, and IFlow then deletes what it stored from GitHub.
        </p>
      </>
    ),
  },
  {
    title: "How data is used and shared",
    body: (
      <p>
        We use data only to provide IFlow to our customers and their members, to keep it secure and to answer enquiries.
        We don’t sell it or use it for advertising. We share it only with the service providers that run IFlow for
        us (hosting, database, email delivery, rate limiting and image storage), and with Google or GitHub when a
        workspace connects them as described above. A list of the providers we currently use is available on request.
      </p>
    ),
  },
  {
    title: "Keeping workspaces separate",
    body: (
      <p>
        Each customer’s data is kept separate from every other customer’s, both in the application and by rules
        in the database. Members of one workspace can’t see another workspace’s data.
      </p>
    ),
  },
  {
    title: "Retention and deletion",
    body: (
      <p>
        Workspace content is kept while the workspace is active. Workspace administrators can deactivate accounts and
        delete content. When a customer closes its workspace, we delete its data on request, as described in our Terms of
        Service: the workspace is closed straight away, so nobody can sign in, and its data is deleted for good 30 days
        later unless the customer asks us to keep it in the meantime. Deleted data can remain in backups until those
        backups expire. Website enquiries are kept as long as we
        need them to respond and follow up.
      </p>
    ),
  },
  {
    title: "Security",
    body: (
      <p>
        Passwords are hashed. Sensitive values such as Google tokens and environment secrets are encrypted at rest. All
        traffic is served over HTTPS, and administrative actions are logged.
      </p>
    ),
  },
  {
    title: "Your choices",
    body: (
      <p>
        You can change your password and email address from your profile. To access, correct or delete other data,
        contact your workspace administrator or write to us.
      </p>
    ),
  },
  {
    title: "Changes",
    body: <p>When this policy changes, we update this page and the date at the top.</p>,
  },
  {
    title: "Contact",
    body: (
      <p>
        Questions about this policy or your data:{" "}
        <a className="site-link" href={`mailto:${CONTACT_EMAIL}`}>
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      updated={UPDATED}
      intro={
        <>
          IFlow is a work management service operated by Imaginum. Companies (&ldquo;customers&rdquo;) create workspaces
          in IFlow and invite their members. This page explains what data IFlow handles, why, and the choices you have.
        </>
      }
      sections={SECTIONS}
    />
  );
}
