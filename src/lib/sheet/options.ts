export const kinds = [
  "Category",
  "Section",
  "Statistic",
  "Variable",
  "Feature",
] as const;
export type Kind = (typeof kinds)[number];
export const states = [
  "ALWAYS ENABLED",
  "ALWAYS DISABLED",
  "ENABLED",
  "DISABLED",
] as const;
export const icons = [
  "Activity",
  "Axe",
  "Backpack",
  "Book",
  "Bone",
  "Brain",
  "Castle",
  "Coins",
  "Compass",
  "Crown",
  "Dices",
  "Eye",
  "Feather",
  "Flame",
  "Gem",
  "Heart",
  "Key",
  "Leaf",
  "Moon",
  "Scroll",
  "Shield",
  "Skull",
  "Sparkles",
  "Star",
  "Sun",
  "Sword",
  "Target",
  "User",
  "Wand",
  "Zap",
] as const;
export const colours: Record<string, string> = {
  White: "#ffffff",
  Black: "#000000",
  Grey: "#8993a3",
  "Light Grey": "#bcc5d1",
  "Dark Grey": "#454953",
  "Pale Grey": "#e1e5eb",
};
for (const [name, hue] of Object.entries({
  Red: 0,
  Orange: 27,
  Yellow: 52,
  Lime: 80,
  Green: 132,
  Teal: 165,
  Cyan: 186,
  Blue: 215,
  Indigo: 240,
  Purple: 275,
  Magenta: 305,
  Pink: 332,
  Brown: 23,
})) {
  for (const [prefix, l] of Object.entries({
    "": 54,
    "Light ": 72,
    "Dark ": 30,
    "Pale ": 88,
  })) {
    colours[prefix + name] =
      "hsl(" + hue + " " + (name === "Brown" ? 40 : 78) + "% " + l + "%)";
  }
}
export const maximum = 100;
export function clamp(value: number, max: number) {
  return Math.min(max, Math.max(0, value));
}
export function identifier(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/^(?=\d)/, "_");
}
