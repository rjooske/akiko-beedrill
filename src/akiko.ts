import { assert, unreachable } from "./util";

declare const nominalIdentifier: unique symbol;
type Nominal<T, Identifier> = T & { [nominalIdentifier]: Identifier };

export type CellId = Nominal<string, "CellId">;
export type ColumnId = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h";

export function isCellId(s: string): s is CellId {
  return /^[a-h]\d+$/.test(s);
}

export function cellIdToColumnId(id: CellId): ColumnId {
  const col = id[0];
  assert(isColumnId(col));
  return col;
}

export function cellIdToRow(id: CellId): number {
  return parseInt(id.substring(1));
}

export function isColumnId(s: string): s is ColumnId {
  return (
    s === "a" ||
    s === "b" ||
    s === "c" ||
    s === "d" ||
    s === "e" ||
    s === "f" ||
    s === "g" ||
    s === "h"
  );
}

export function columnIdIsCompulsory(id: ColumnId): boolean {
  return id === "a" || id === "c" || id === "e" || id === "g";
}

export function columnIdIsElective(id: ColumnId): boolean {
  return !columnIdIsCompulsory(id);
}

export type CourseId = Nominal<string, "CourseId">;

export function isCourseId(s: string): s is CourseId {
  return /^[A-Z0-9]{7}$/.test(s);
}

export function courseIdCompare(a: CourseId, b: CourseId): number {
  if (a < b) {
    return -1;
  } else if (a > b) {
    return 1;
  } else {
    return 0;
  }
}

export type FakeCourseId = Nominal<number, "FakeCourseId">;

export function isFakeCourseId(n: number): n is FakeCourseId {
  return Number.isSafeInteger(n);
}

function djb2(s: string): number {
  let hash = 5381;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) + hash + s.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function fakeCourseIdFromContent(
  name: string,
  credit: number | undefined,
  takenYear: number,
): FakeCourseId {
  const id = djb2(`${name}|${credit}|${takenYear}`);
  assert(isFakeCourseId(id));
  return id;
}

export function fakeCourseIdCompare(a: FakeCourseId, b: FakeCourseId): number {
  return a - b;
}

export type Grade = "wip" | "a+" | "a" | "b" | "c" | "d" | "pass" | "fail";

export function isGrade(s: string): s is Grade {
  return (
    s === "wip" ||
    s === "a+" ||
    s === "a" ||
    s === "b" ||
    s === "c" ||
    s === "d" ||
    s === "pass" ||
    s === "fail"
  );
}

export function gradeIsPass(g: Grade): boolean {
  return g === "a+" || g === "a" || g === "b" || g === "c" || g === "pass";
}

export type Term =
  | "spring-a"
  | "spring-b"
  | "spring-c"
  | "autumn-a"
  | "autumn-b"
  | "autumn-c"
  | "spring"
  | "autumn"
  | "spring-break"
  | "summer-break"
  | "all-year";

export function termToString(t: Term): string {
  switch (t) {
    case "spring-a":
      return "春A";
    case "spring-b":
      return "春B";
    case "spring-c":
      return "春C";
    case "autumn-a":
      return "秋A";
    case "autumn-b":
      return "秋B";
    case "autumn-c":
      return "秋C";
    case "spring":
      return "春学期";
    case "autumn":
      return "秋学期";
    case "spring-break":
      return "春季休業中";
    case "summer-break":
      return "夏季休業中";
    case "all-year":
      return "通年";
    default:
      unreachable(t);
  }
}

export type Dow = "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

export function dowToString(d: Dow): string {
  switch (d) {
    case "mon":
      return "月";
    case "tue":
      return "火";
    case "wed":
      return "水";
    case "thu":
      return "木";
    case "fri":
      return "金";
    case "sat":
      return "土";
    default:
      unreachable(d);
  }
}

export type When =
  | { kind: "regular"; dow: Dow; period: number }
  | { kind: "intensive" }
  | { kind: "zuiji" }
  | { kind: "oudan" }
  | { kind: "nt" };

export function whenToString(w: When): string {
  switch (w.kind) {
    case "regular":
      return dowToString(w.dow) + w.period;
    case "intensive":
      return "集中";
    case "zuiji":
      return "随時";
    case "oudan":
      return "応談";
    case "nt":
      return "NT";
    default:
      unreachable(w);
  }
}

export type Slot = { term: Term; when: When };


export function slotToString(s: Slot): string {
  return termToString(s.term) + " " + whenToString(s.when);
}
