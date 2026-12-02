/** `16.23.1` -> `16.23`. */
export function patchFolderOf(version: string): string {
  const [major, minor] = version.split('.');
  return minor === undefined ? version : `${major}.${minor}`;
}
