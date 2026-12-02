import { pathToFileURL } from 'node:url';

/** True when the module with `importMetaUrl` is the script node was started with. */
export function isMainModule(importMetaUrl: string, argv1: string | undefined): boolean {
  return argv1 !== undefined && importMetaUrl === pathToFileURL(argv1).href;
}
