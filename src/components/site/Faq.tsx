import Link from "next/link";
import { Plus } from "lucide-react";
import { FAQ } from "@/lib/marketing/content";

const SECURITY_REF = "See the Security page for details.";

/** Links "See the Security page for details." to /security without changing the words. */
function Answer({ text }: { text: string }) {
  const at = text.indexOf(SECURITY_REF);
  if (at === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}See the{" "}
      <Link className="site-link" href="/security">
        Security page
      </Link>{" "}
      for details.{text.slice(at + SECURITY_REF.length)}
    </>
  );
}

/** Native details/summary list (DESIGN §5.12), from FAQ in content.ts. */
export function Faq({ id, title }: { id: string; title: string }) {
  return (
    <div className="site-wrap site-faq">
      <h2 className="site-d2" id={id}>
        {title}
      </h2>
      <div className="site-faq-list">
        {FAQ.map((f) => (
          <details key={f.q}>
            <summary>
              {f.q}
              <span className="site-pm" aria-hidden="true">
                <Plus size={16} />
              </span>
            </summary>
            <p>
              <Answer text={f.a} />
            </p>
          </details>
        ))}
      </div>
    </div>
  );
}
