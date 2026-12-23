import Link from "next/link";
import { LostPage } from "@/components/shared/LostPage";
import { buttonStyles } from "@/components/ui/styles";

export default function NotFound() {
  return (
    <LostPage
      sketch="tangle"
      title="We lost the thread"
      actions={
        <>
          <Link href="/overview" className={buttonStyles("primary", "lg")}>
            Go to Overview
          </Link>
          <Link href="/" className={buttonStyles("secondary", "lg")}>
            IFlow home page
          </Link>
        </>
      }
    >
      This page doesn’t exist. The link may be out of date, or you may not have access to what it points to.
    </LostPage>
  );
}
