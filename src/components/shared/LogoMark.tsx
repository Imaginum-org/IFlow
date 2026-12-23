/**
 * The IFlow mark (the folded ribbon of /logo-large.png) as an SVG in the current text colour, for
 * the petrol frame and dark slabs where the violet logo file would disappear.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 176 366" className={className} aria-hidden="true" focusable="false" fill="currentColor">
      <path d="M22 5h134q17 0 17 17v60q0 9-8 13l-84 40-28 18q-6 4-1 8L12 129q-7-4-7-12V22Q5 5 22 5Z" />
      <path d="M81 135q-30 8-31 24 0 10 10 15l60 45 42-20q9-4 5-11z" opacity=".55" />
      <path d="M173 188v160q0 17-17 17H22q-17 0-17-17v-66q0-9 8-13l108-50 42-20q9-4 10-11Z" />
    </svg>
  );
}
