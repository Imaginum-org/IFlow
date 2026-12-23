/**
 * A petrol field with faint chalk dots (white text, white focus rings). Callers wrap it in
 * their own <section> so they control the landmark and its label.
 */
export function Slab({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={`site-slab site-on-petrol${className ? ` ${className}` : ""}`}>{children}</div>;
}
