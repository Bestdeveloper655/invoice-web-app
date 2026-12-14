import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { marked } from "marked";

/**
 * Guides are markdown files in web/content/guides. Adding one adds its page,
 * its place in the index and its sitemap entry.
 *
 * Each starts with `title`, `description` and `updated` between --- lines.
 * The HTML is trusted: these files are part of the site, not user input.
 */
const DIR = path.join(process.cwd(), "content/guides");

export type Guide = {
  slug: string;
  title: string;
  description: string;
  updated: string;
  html: string;
};

async function read(slug: string): Promise<Guide> {
  const source = await readFile(path.join(DIR, `${slug}.md`), "utf8");
  const [, head, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const field = (name: string) => {
    const value = head?.match(new RegExp(`^${name}: *(.+)$`, "m"))?.[1].trim();
    if (!value) throw new Error(`content/guides/${slug}.md has no ${name}`);
    return value;
  };
  return {
    slug,
    title: field("title"),
    description: field("description"),
    updated: field("updated"),
    html: await marked.parse(body),
  };
}

export async function listGuides(): Promise<Guide[]> {
  const files = (await readdir(DIR)).filter((f) => f.endsWith(".md")).sort();
  return Promise.all(files.map((f) => read(f.slice(0, -3))));
}

export async function findGuide(slug: string): Promise<Guide | undefined> {
  return (await listGuides()).find((guide) => guide.slug === slug);
}
