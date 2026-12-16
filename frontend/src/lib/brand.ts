/** Single source of truth for product identity, links, and developer credits. */
export const BRAND = {
  name: "SIQE Studio",
  shortName: "SIQE",
  tagline: "Self-hosted AI for your images. Your GPU, your files, your models.",
  version: "0.1.0",
  apiVersion: "API v1",
  license: "MIT",
  privacyLine: "Runs on this machine. No account, no telemetry.",
  links: {
    repo: "https://github.com/AmerAlreyahi/super-image-quality-enhancer",
    releases: "https://github.com/AmerAlreyahi/super-image-quality-enhancer/releases",
    license: "https://github.com/AmerAlreyahi/super-image-quality-enhancer/blob/main/LICENSE",
    credits: "https://github.com/AmerAlreyahi/super-image-quality-enhancer#heritage-and-credits",
    issues: "https://github.com/AmerAlreyahi/super-image-quality-enhancer/issues",
  },
  developer: {
    name: "Amer Alreyahi",
    role: "Solution Architect",
    portfolio: "https://amer-alreyahi.vercel.app",
    github: "https://github.com/AmerAlreyahi",
  },
} as const;
