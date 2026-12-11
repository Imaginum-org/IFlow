import Link from "next/link";
import { buttonStyles } from "@/components/ui/styles";

/** 404 inside the website: keeps the site header and footer, points back into the site. */
export default function MarketingNotFound() {
  return (
    <section className="max-w-6xl mx-auto px-5 pt-24 pb-28">
      <p className="text-base text-muted-foreground">404</p>
      <h1 className="text-display text-[44px] sm:text-[56px] mt-2 max-w-2xl">That page isn’t on our site.</h1>
      <p className="text-lg leading-relaxed text-muted-foreground mt-4 max-w-xl">
        The link may be old or mistyped. Here is where most people are headed.
      </p>
      <nav aria-label="Suggested pages" className="mt-10 flex flex-wrap gap-2">
        <Link href="/" className={buttonStyles("primary", "lg")}>
          Home
        </Link>
        <Link href="/features" className={buttonStyles("secondary", "lg")}>
          Features
        </Link>
        <Link href="/pricing" className={buttonStyles("secondary", "lg")}>
          Pricing
        </Link>
        <Link href="/login" className={buttonStyles("ghost", "lg")}>
          Sign in
        </Link>
      </nav>
    </section>
  );
}
