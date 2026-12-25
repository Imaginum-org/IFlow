import { helpIndex } from "@/lib/help/content";

/** Everything in IFlow's docs as one small file, for the search box. Made once, when the website is built. */
export const dynamic = "force-static";
export const GET = () => Response.json(helpIndex());
