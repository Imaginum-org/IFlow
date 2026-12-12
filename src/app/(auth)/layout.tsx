import "@/styles/site.css";
import { TopLoader } from "@/components/shared/TopLoader";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TopLoader />
      {children}
    </>
  );
}
