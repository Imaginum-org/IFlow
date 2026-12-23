import Link from "next/link";
import { LogoMark } from "@/components/shared/LogoMark";

/** The IFlow mark + wordmark, linking home, in the colour of the surface it sits on. */
export function SiteBrand() {
  return (
    <Link href="/" className="site-brand" aria-label="IFlow home">
      <LogoMark />
      <span>IFlow</span>
    </Link>
  );
}

/** The 16px mark used in the title bar of product miniatures. */
export function FrameLogo() {
  return <LogoMark className="site-frame-logo" />;
}
