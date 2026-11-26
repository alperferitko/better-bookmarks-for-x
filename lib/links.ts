/** The project's public source code. */
export const REPO_URL = 'https://github.com/alperferitko/better-bookmarks-for-x';

/**
 * A short form for ideas and problems, on GitHub. The version and the
 * browser's language are filled in, so a report says what it is about;
 * nothing else from the extension goes with it.
 */
export function feedbackUrl(version: string, language: string): string {
  const query = new URLSearchParams({ template: 'feedback.yml', version, language });
  return `${REPO_URL}/issues/new?${query}`;
}
