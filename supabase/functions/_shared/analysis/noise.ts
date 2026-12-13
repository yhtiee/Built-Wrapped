// Path and author rules for changes that never count as "real" work.

const LOCKFILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "bun.lock",
  "cargo.lock",
  "poetry.lock",
  "pipfile.lock",
  "uv.lock",
  "gemfile.lock",
  "composer.lock",
  "go.sum",
  "podfile.lock",
  "pubspec.lock",
  "packages.lock.json",
  "flake.lock",
  "mix.lock",
]);

const NOISE_DIRS = [
  "node_modules/",
  "vendor/",
  "dist/",
  "build/",
  "out/",
  ".next/",
  ".nuxt/",
  ".svelte-kit/",
  "coverage/",
  "__generated__/",
  "generated/",
  "__snapshots__/",
  ".yarn/",
  "pods/",
  "third_party/",
];

const NOISE_SUFFIXES = [
  ".min.js",
  ".min.css",
  ".map",
  ".snap",
  ".pb.go",
  "_pb2.py",
  "_pb2_grpc.py",
  ".g.dart",
  ".freezed.dart",
  ".generated.ts",
  ".lock",
  // binaries & media
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".avif",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".mp4", ".mov", ".webm", ".mp3", ".wav",
  ".pdf", ".zip", ".gz", ".tar", ".jar", ".exe", ".dll", ".so", ".dylib",
];

export function isNoisePath(path: string): boolean {
  const p = path.toLowerCase().replace(/\\/g, "/");
  const base = p.split("/").pop() ?? p;
  if (LOCKFILES.has(base)) return true;
  if (NOISE_SUFFIXES.some((s) => base.endsWith(s))) return true;
  const withSlash = "/" + p;
  return NOISE_DIRS.some((d) => withSlash.includes("/" + d));
}

const DOC_EXT = [".md", ".mdx", ".txt", ".rst", ".adoc"];
export function isDocPath(path: string): boolean {
  const p = path.toLowerCase();
  return DOC_EXT.some((e) => p.endsWith(e)) || p.startsWith("docs/") || p.includes("/docs/");
}

export function isTestPath(path: string): boolean {
  const p = path.toLowerCase();
  return (
    /(^|\/)(__tests__|tests?|spec|e2e|cypress|playwright)\//.test(p) ||
    /\.(test|spec)\.[a-z0-9]+$/.test(p) ||
    /_test\.(go|py|rb|exs?)$/.test(p) ||
    /(^|\/)test_[^/]+\.py$/.test(p)
  );
}

export function isCiOrConfigPath(path: string): boolean {
  const p = path.toLowerCase();
  const base = p.split("/").pop() ?? p;
  return (
    p.startsWith(".github/") ||
    p.startsWith(".circleci/") ||
    p.startsWith(".husky/") ||
    p.startsWith(".vscode/") ||
    p.startsWith(".devcontainer/") ||
    base === ".gitlab-ci.yml" ||
    /^\.(eslint|prettier|stylelint|editorconfig|gitignore|gitattributes|npmrc|nvmrc|dockerignore|babelrc)/.test(base) ||
    /^(eslint|prettier|stylelint)\.config\./.test(base) ||
    base === "renovate.json" ||
    base === "dependabot.yml" ||
    base === "codeowners" ||
    base === "license" ||
    base === "license.md" ||
    base === ".env.example"
  );
}

const BOT_LOGINS = new Set(["dependabot", "renovate", "github-actions", "snyk-bot", "greenkeeper", "imgbot", "allcontributors"]);

export function isBotLogin(login: string | null | undefined): boolean {
  if (!login) return false;
  const l = login.toLowerCase();
  return l.endsWith("[bot]") || BOT_LOGINS.has(l) || l.endsWith("-bot");
}
