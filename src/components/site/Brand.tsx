import Image from "next/image";
import Link from "next/link";

/** The IFlow mark + wordmark, linking home. The image is 178×368, shown 24px tall. */
export function SiteBrand({ priority }: { priority?: boolean }) {
  return (
    <Link href="/" className="site-brand" aria-label="IFlow home">
      <Image src="/logo-large.png" alt="" width={12} height={24} priority={priority} />
      <span>IFlow</span>
    </Link>
  );
}

/** The 16px mark used in the title bar of product miniatures. */
export function FrameLogo() {
  return <Image src="/logo-large.png" alt="" width={8} height={16} />;
}
