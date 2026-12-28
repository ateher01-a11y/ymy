/** Fonts for share pictures (next/og): Google Fonts serves TTF to server requests; the font is cut to the characters used. */
export const OG_FONT: Record<string, string> = { zh: "Noto Sans SC", ar: "Noto Sans Arabic" };

export async function ogFont(family: string, text: string, weight = 700) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&text=${encodeURIComponent(text)}`)).text();
    const url = /src: url\((.+?)\) format\('(opentype|truetype)'\)/.exec(css)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}
