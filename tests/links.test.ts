import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { githubBlobUrl, pickGithubFrame, repoRelativePath } from "../src/links.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("links", () => {
  it("githubBlobUrl with line", () => {
    const url = githubBlobUrl({
      repository: "acme/demo",
      ref: "abc123",
      repoPath: "src/app.py",
      line: 42,
    });
    expect(url).toBe("https://github.com/acme/demo/blob/abc123/src/app.py#L42");
  });

  it("githubBlobUrl custom base", () => {
    const url = githubBlobUrl({
      repository: "acme/demo",
      ref: "main",
      repoPath: "README.md",
      baseUrl: "https://git.example.com",
    });
    expect(url).toBe("https://git.example.com/acme/demo/blob/main/README.md");
  });

  it("pickGithubFrame points at this file", () => {
    try {
      throw new Error("boom");
    } catch (exc) {
      expect(exc).toBeInstanceOf(Error);
      const frame = pickGithubFrame(exc as Error, { skipSitePackages: true });
      expect(frame).not.toBeNull();
      const [path, lineno] = frame!;
      expect(path.replace(/\\/g, "/")).toContain("links.test.ts");
      expect(lineno).toBeGreaterThanOrEqual(1);
    }
  });

  it("repoRelativePath", () => {
    const root = __dirname;
    const child = join(root, "links.test.ts");
    const rel = repoRelativePath(child, root);
    expect(rel).toBe("links.test.ts");
  });
});
