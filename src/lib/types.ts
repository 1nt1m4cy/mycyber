export interface Stats {
  years: string;
  projects: string;
  writeups: string;
}

export interface Profile {
  name: string;
  handle: string;
  role: string;
  bio: string;
  about: string;
  availability: string;
  available: boolean;
  email: string;
  github: string;
  linkedin: string;
  twitter: string;
  cvUrl: string;
  stats: Stats;
}

export type CertCategory = "offensive" | "appsec" | "defense" | "foundations" | "other";

export interface Cert {
  id: string;
  name: string;
  issuer: string;
  date: string;
  category: CertCategory;
  description: string;
  credentialId: string;
  verifyUrl: string;
  imageUrl: string;
  thumbUrl: string;
  inProgress: boolean;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  tag: string;
  year: string;
  stack: string[];
  link: string;
  body: string;
}

/** What a writeup card shows: an image (cover or first screenshot) or the first commands. */
export type PostPreview = { kind: "image"; src: string } | { kind: "code"; lines: string[] };

export interface Post {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage: string;
  tag: string;
  externalUrl: string;
  date: string;
  /** Derived from content by normalize(); kept so card summaries work without the body. */
  minutes?: number;
  preview?: PostPreview;
}

export interface Content {
  profile: Profile;
  projects: Project[];
  certs: Cert[];
  posts: Post[];
}
