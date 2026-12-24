/** Cover picture of a post in the reader's language: SEO articles store "/blog/{slug}/cover-{lang}.svg". */
export const coverFor = (cover: string | null | undefined, lang: string) => (cover ? cover.replace("{lang}", lang) : null);
