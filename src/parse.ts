import { parse as parseHtml } from "node-html-parser";
import { CourseId, Dow, isCourseId, Slot, Term, When } from "./akiko";
import { exactlyOne, strictParseFloat, strictParseInt } from "./util";

export function parseCredit(s: string): number | undefined {
  const stripped = s.replace(/\s*単位,?$/, "").replace(/,$/, "").trim();
  return strictParseFloat(stripped);
}

export function parseExpects(s: string): number[] | undefined {
  const stripped = s.replace(/\s*年次,?$/, "").replace(/,$/, "").trim();

  if (stripped.includes("・")) {
    const years = stripped.split("・").map(strictParseInt);
    if (years.some((y) => y === undefined)) return undefined;
    return years as number[];
  }

  if (stripped.includes(" - ")) {
    const [fromStr, toStr] = stripped.split(" - ");
    const from = strictParseInt(fromStr);
    const to = strictParseInt(toStr);
    if (from === undefined || to === undefined) return undefined;
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }

  const year = strictParseInt(stripped);
  if (year === undefined) return undefined;
  return [year];
}

const TERM_TOKENS: [string, Term[]][] = [
  ["春学期秋学期", ["spring", "autumn"]],
  ["夏季休業中", ["summer-break"]],
  ["春季休業中", ["spring-break"]],
  ["春学期", ["spring"]],
  ["秋学期", ["autumn"]],
  ["通年", ["all-year"]],
  ["春ABC", ["spring-a", "spring-b", "spring-c"]],
  ["春AB", ["spring-a", "spring-b"]],
  ["春BC", ["spring-b", "spring-c"]],
  ["春AC", ["spring-a", "spring-c"]],
  ["春A", ["spring-a"]],
  ["春B", ["spring-b"]],
  ["春C", ["spring-c"]],
  ["秋ABC", ["autumn-a", "autumn-b", "autumn-c"]],
  ["秋AB", ["autumn-a", "autumn-b"]],
  ["秋BC", ["autumn-b", "autumn-c"]],
  ["秋AC", ["autumn-a", "autumn-c"]],
  ["秋A", ["autumn-a"]],
  ["秋B", ["autumn-b"]],
  ["秋C", ["autumn-c"]],
];

const DOW_MAP: Record<string, Dow> = {
  月: "mon",
  火: "tue",
  水: "wed",
  木: "thu",
  金: "fri",
  土: "sat",
};
const DOW_CHARS = new Set(Object.keys(DOW_MAP));

function parseTermGroup(s: string): Term[] | undefined {
  const terms: Term[] = [];
  let remaining = s;
  while (remaining.length > 0) {
    let matched = false;
    for (const [token, termList] of TERM_TOKENS) {
      if (remaining.startsWith(token)) {
        terms.push(...termList);
        remaining = remaining.slice(token.length);
        matched = true;
        break;
      }
    }
    if (!matched) return undefined;
  }
  return terms;
}

function parsePeriods(s: string, dow: Dow, whens: When[]): void {
  if (s.includes("-")) {
    const [startStr, endStr] = s.split("-");
    const start = strictParseInt(startStr);
    const end = strictParseInt(endStr);
    if (start !== undefined && end !== undefined) {
      for (let p = start; p <= end; p++) {
        whens.push({ kind: "regular", dow, period: p });
      }
    }
  } else {
    const p = strictParseInt(s);
    if (p !== undefined) {
      whens.push({ kind: "regular", dow, period: p });
    }
  }
}

function parseWhenString(s: string): When[] {
  const whens: When[] = [];
  let currentDow: Dow | undefined;

  for (const token of s.split(",")) {
    const t = token.trim();
    if (t === "応談") { whens.push({ kind: "oudan" }); continue; }
    if (t === "随時") { whens.push({ kind: "zuiji" }); continue; }
    if (t === "集中") { whens.push({ kind: "intensive" }); continue; }
    if (t === "NT")   { whens.push({ kind: "nt" }); continue; }

    if (DOW_CHARS.has(t[0])) {
      currentDow = DOW_MAP[t[0]];
      parsePeriods(t.slice(1), currentDow, whens);
    } else if (currentDow !== undefined) {
      parsePeriods(t, currentDow, whens);
    }
  }

  return whens;
}

export type SyllabusResult =
  | { kind: "not-found" }
  | { kind: "bad"; reason: string }
  | { kind: "ok"; id: CourseId; name: string; credit: number; expects: number[]; slots: Slot[] };

export function parseSyllabus(html: string): SyllabusResult {
  const root = parseHtml(html);

  if (root.querySelectorAll("h1").some((h) => h.textContent.includes("シラバスが見つかりません"))) {
    return { kind: "not-found" };
  }

  const spanText = (selector: string): string | undefined =>
    exactlyOne(root.querySelectorAll(selector))?.textContent.trim();

  const id = spanText("span#course");
  const name = spanText("span#title");
  const credit = spanText("span#credit");
  const expects = spanText("span#grade");
  const slots = spanText("span#timetable");

  const missing = (
    [["span#course", id], ["span#title", name], ["span#credit", credit], ["span#grade", expects], ["span#timetable", slots]] as const
  ).filter(([, v]) => v === undefined).map(([s]) => s);
  if (missing.length > 0) {
    return { kind: "bad", reason: `missing spans: ${missing.join(", ")}` };
  }

  if (!isCourseId(id!)) {
    return { kind: "bad", reason: `span#course "${id}" is not a valid course ID` };
  }

  const parsedCredit = parseCredit(credit!);
  const parsedExpects = parseExpects(expects!);
  const parsedSlots = parseSlots(slots!);

  const parseFailed = (
    [["span#credit", parsedCredit], ["span#grade", parsedExpects], ["span#timetable", parsedSlots]] as const
  ).filter(([, v]) => v === undefined).map(([s]) => s);
  if (parseFailed.length > 0) {
    return { kind: "bad", reason: `parse failed: ${parseFailed.join(", ")}` };
  }

  return { kind: "ok", id: id!, name: name!, credit: parsedCredit!, expects: parsedExpects!, slots: parsedSlots! };
}

export function parseSlots(s: string): Slot[] | undefined {
  const slots: Slot[] = [];

  for (const entry of s.split("; ")) {
    const spaceIdx = entry.indexOf(" ");
    if (spaceIdx < 0) return undefined;

    const terms = parseTermGroup(entry.slice(0, spaceIdx));
    if (terms === undefined) return undefined;

    const whens = parseWhenString(entry.slice(spaceIdx + 1));

    for (const term of terms) {
      for (const when of whens) {
        slots.push({ term, when });
      }
    }
  }

  return slots;
}
