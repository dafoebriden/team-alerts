import { relative, resolve } from "node:path";

export function githubBlobUrl(params: {
  repository: string;
  ref: string;
  repoPath: string;
  line?: number | null;
  baseUrl?: string;
}): string {
  const repo = params.repository.trim().replace(/^\/+|\/+$/g, "");
  const path = params.repoPath.trim().replace(/^\/+/, "");
  const base = (params.baseUrl ?? "https://github.com").replace(/\/+$/, "");
  let url = `${base}/${repo}/blob/${params.ref}/${path}`;
  if (params.line != null && params.line > 0) {
    url = `${url}#L${params.line}`;
  }
  return url;
}

function parseStackFrameLine(line: string): readonly [string, number] | null {
  const paren = /\(([^()]+):(\d+):\d+\)\s*$/.exec(line);
  if (paren) {
    return [paren[1].trim(), Number.parseInt(paren[2], 10)];
  }
  const fileUrl = /file:\/\/\/([^:]+):(\d+):\d+/.exec(line);
  if (fileUrl) {
    return [`/${fileUrl[1]}`, Number.parseInt(fileUrl[2], 10)];
  }
  const bare = /\s(?:at\s+)?(?:async\s+)?(?:.+?\s+)?(\/[^:]+|[^:\s/][^:]*\.(?:[mc]js|jsx|tsx?)):(\d+):\d+\s*$/.exec(
    line,
  );
  if (bare) {
    return [bare[1].trim(), Number.parseInt(bare[2], 10)];
  }
  return null;
}

export function* iterTracebackFrames(error: Error): Generator<readonly [string, number]> {
  const stack = error.stack;
  if (!stack) {
    return;
  }
  for (const line of stack.split("\n").slice(1)) {
    const parsed = parseStackFrameLine(line.trim());
    if (parsed) {
      yield parsed;
    }
  }
}

export function pickGithubFrame(
  error: Error,
  options: { skipSitePackages: boolean },
): readonly [string, number] | null {
  const frames = [...iterTracebackFrames(error)];
  if (frames.length === 0) {
    return null;
  }
  function isVendor(path: string): boolean {
    const p = path.replace(/\\/g, "/").toLowerCase();
    return (
      p.includes("node_modules") ||
      p.includes("site-packages") ||
      p.includes("dist-packages")
    );
  }
  const candidates = options.skipSitePackages
    ? frames.filter((f) => !isVendor(f[0]))
    : frames;
  const pool = candidates.length > 0 ? candidates : frames;
  return pool[0] ?? null;
}

export function repoRelativePath(filePath: string, sourceRoot: string): string | null {
  try {
    const absFile = resolve(filePath);
    const root = resolve(sourceRoot);
    const rel = relative(root, absFile);
    if (rel.startsWith("..") || rel === "..") {
      return null;
    }
    return rel.split("\\").join("/");
  } catch {
    return null;
  }
}
