/**
 * The product clips on the website: real recordings of IFlow with a fictional company, made with
 * scripts/site-videos (see its README). Silent, 1280 × 914, in public/site/videos.
 */
export type VideoId = "board" | "tracker" | "meeting" | "wiki";

export const VIDEO_SIZE = { width: 1280, height: 914 };

/** What happens in each clip, for people who can't see it. */
export const VIDEOS: Record<VideoId, string> = {
  board: "Recording of a board: the Checkout payment step card is dragged from In Progress to In Review, then opened, and a comment mentions Meera.",
  tracker: "Recording of the Page Tracker: a lead opens the Checkout page, reads the development submission and approves it, and the page’s development stage turns to done.",
  meeting: "Recording of Meetings: the week’s calls are listed, then the attendance for Weekly planning opens, showing who joined, for how long, and who missed it.",
  wiki: "Recording of the wiki: two people edit How we release at the same time, each with their own named cursor.",
};

export const videoSrc = (id: VideoId) => `/site/videos/${id}.mp4`;
export const posterSrc = (id: VideoId) => `/site/videos/${id}.jpg`;
