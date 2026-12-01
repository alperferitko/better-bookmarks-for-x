export type Media = {
  type: 'photo' | 'video' | 'gif';
  previewUrl: string;
  videoUrl?: string;
  /** A sharper copy (up to 1080p) for full screen, when X has one. */
  videoUrlHd?: string;
  width: number;
  height: number;
  durationMs?: number;
};

export type Author = { id: string; name: string; handle: string; avatarUrl: string };

export type Tweet = {
  id: string;
  url: string;
  author: Author;
  text: string;
  createdAt: number;
  media: Media[];
  /** One level only: a quoted tweet's own quote is dropped. */
  quoted?: Tweet;
  conversationId: string;
  /** The public counts X shows under a post, as they were when it was captured. */
  stats?: TweetStats;
  /** X itself marks this post as sensitive (adult) content. */
  sensitive?: boolean;
  /** The translation X itself attached, when the post is in another language. */
  translation?: { text: string; from: string; to: string };
  /**
   * Read by the fallback reader from a response whose shape was not fully
   * known (X renamed something): what is here is right, but parts may be
   * missing. A later capture in a known shape completes it.
   */
  partial?: true;
};

export type TweetStats = {
  replies: number;
  reposts: number;
  likes: number;
  bookmarks: number;
  views: number | null;
  /** The signed-in user liked or reposted this post, as X last reported it. */
  liked?: boolean;
  reposted?: boolean;
};

/** Who put a bookmark in its category. `manual` placements are never changed automatically. */
export type CategorySource = 'manual' | 'ai' | null;
export type TagStatus = 'pending' | 'done' | 'error' | 'skipped';

export type Bookmark = Tweet & {
  /** Follow-up tweets by the same author, when they were seen. */
  thread: Tweet[];
  savedAt: number;
  /** The categories this bookmark is filed under. Empty means uncategorized. */
  categoryIds: string[];
  categorySource: CategorySource;
  /** All tags, lower-case. */
  tags: string[];
  /** The subset of `tags` the user chose themselves. */
  manualTags: string[];
  pinned: boolean;
  /** Position inside a category view; smaller is higher up. */
  order: number;
  tagStatus: TagStatus;
  /** The bookmark was removed on X. The archived copy is kept. */
  removedOnX: boolean;
  /** Only the id is known so far; the content arrives with a later capture. */
  incomplete: boolean;
};

export type Category = {
  id: string;
  name: string;
  order: number;
  createdAt: number;
  /** When a post was last filed here from the small window shown after bookmarking. */
  usedAt?: number;
  xFolderId?: string;
  /** An emoji, or a small picture as a data URL. */
  icon?: string;
};

export type XFolder = { id: string; name: string };

export type TableName = 'bookmarks' | 'categories';

/** How many columns the bookmark view uses. One column reads like X's own list. */
export type Columns = 1 | 2 | 3;

/** What the x.com side reports to the background, already parsed. */
export type CaptureEvent =
  | { kind: 'bookmarks'; tweets: Tweet[]; folderId?: string }
  | { kind: 'created'; tweetId: string; tweet: Tweet | null; folderId?: string }
  | { kind: 'deleted'; tweetId: string }
  | { kind: 'folders'; folders: XFolder[] }
  | { kind: 'thread'; tweetId: string; thread: Tweet[] }
  | { kind: 'assign'; tweetId: string; categoryId: string }
  | { kind: 'health'; operation: string; ok: boolean; status: number };
