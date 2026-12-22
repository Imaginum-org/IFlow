import type { Metadata } from "next";
import { HomeSections } from "@/components/site/HomeSections";

export const metadata: Metadata = {
  title: "IFlow: plan the work, track every page to done",
  description:
    "Boards, page-by-page delivery tracking, meetings and a team wiki in one workspace. Built for product and agency teams of 10 to 500.",
};

export default function HomePage() {
  return <HomeSections />;
}
