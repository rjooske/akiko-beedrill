import { describe, expect, it } from "vitest";
import { parseCredit, parseExpects, parseSyllabus, parseSlots } from "./parse";

describe("parseCredit", () => {
  it("parses float with 単位 suffix", () => {
    expect(parseCredit("2.0 単位,")).toBe(2);
  });

  it("parses bare float", () => {
    expect(parseCredit("1.0")).toBe(1);
  });

  it("parses fractional credit", () => {
    expect(parseCredit("0.5 単位,")).toBe(0.5);
  });

  it("parses large credit", () => {
    expect(parseCredit("22.0 単位,")).toBe(22);
  });

  it("returns undefined for non-numeric input", () => {
    expect(parseCredit("invalid")).toBeUndefined();
  });
});

describe("parseExpects", () => {
  it("parses single year with 年次 suffix", () => {
    expect(parseExpects("1 年次,")).toEqual([1]);
  });

  it("parses single year without suffix", () => {
    expect(parseExpects("3")).toEqual([3]);
  });

  it("parses range with 年次 suffix", () => {
    expect(parseExpects("1 - 3 年次,")).toEqual([1, 2, 3]);
  });

  it("parses range without 年次 suffix", () => {
    expect(parseExpects("2 - 4")).toEqual([2, 3, 4]);
  });

  it("parses dot-separated pair", () => {
    expect(parseExpects("1・2 年次,")).toEqual([1, 2]);
  });

  it("parses dot-separated triple", () => {
    expect(parseExpects("1・2・4 年次,")).toEqual([1, 2, 4]);
  });

  it("returns undefined for non-numeric input", () => {
    expect(parseExpects("invalid")).toBeUndefined();
  });
});

describe("parseSlots", () => {
  it("parses a single regular slot", () => {
    expect(parseSlots("春A 月1")).toEqual([
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 1 } },
    ]);
  });

  it("parses multiple periods on the same day", () => {
    expect(parseSlots("春A 月1,2")).toEqual([
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 1 } },
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 2 } },
    ]);
  });

  it("parses a period range", () => {
    expect(parseSlots("春A 月4-6")).toEqual([
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 4 } },
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 5 } },
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 6 } },
    ]);
  });

  it("parses multiple days", () => {
    expect(parseSlots("春AB 月1,火2")).toEqual([
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 1 } },
      { term: "spring-a", when: { kind: "regular", dow: "tue", period: 2 } },
      { term: "spring-b", when: { kind: "regular", dow: "mon", period: 1 } },
      { term: "spring-b", when: { kind: "regular", dow: "tue", period: 2 } },
    ]);
  });

  it("expands compound terms", () => {
    expect(parseSlots("春ABC秋AB 随時")).toEqual([
      { term: "spring-a", when: { kind: "zuiji" } },
      { term: "spring-b", when: { kind: "zuiji" } },
      { term: "spring-c", when: { kind: "zuiji" } },
      { term: "autumn-a", when: { kind: "zuiji" } },
      { term: "autumn-b", when: { kind: "zuiji" } },
    ]);
  });

  it("parses semicolon-separated entries", () => {
    expect(parseSlots("春A 月1; 秋A 火2")).toEqual([
      { term: "spring-a", when: { kind: "regular", dow: "mon", period: 1 } },
      { term: "autumn-a", when: { kind: "regular", dow: "tue", period: 2 } },
    ]);
  });

  it("parses intensive", () => {
    expect(parseSlots("春ABC 集中")).toEqual([
      { term: "spring-a", when: { kind: "intensive" } },
      { term: "spring-b", when: { kind: "intensive" } },
      { term: "spring-c", when: { kind: "intensive" } },
    ]);
  });

  it("parses oudan", () => {
    expect(parseSlots("通年 応談")).toEqual([
      { term: "all-year", when: { kind: "oudan" } },
    ]);
  });

  it("parses mixed periods and keyword", () => {
    expect(parseSlots("春A 木5,6,集中")).toEqual([
      { term: "spring-a", when: { kind: "regular", dow: "thu", period: 5 } },
      { term: "spring-a", when: { kind: "regular", dow: "thu", period: 6 } },
      { term: "spring-a", when: { kind: "intensive" } },
    ]);
  });

  it("parses break terms", () => {
    expect(parseSlots("夏季休業中 集中; 春季休業中 随時")).toEqual([
      { term: "summer-break", when: { kind: "intensive" } },
      { term: "spring-break", when: { kind: "zuiji" } },
    ]);
  });

  it("parses combined spring+autumn term token", () => {
    expect(parseSlots("春学期秋学期 応談")).toEqual([
      { term: "spring", when: { kind: "oudan" } },
      { term: "autumn", when: { kind: "oudan" } },
    ]);
  });

  it("returns undefined for unrecognized term", () => {
    expect(parseSlots("謎期 月1")).toBeUndefined();
  });
});

function syllabus(fields: Partial<Record<"course" | "title" | "credit" | "grade" | "timetable", string>>): string {
  const all = { course: "AB12345", title: "Test Course", credit: "2.0 単位,", grade: "1 年次,", timetable: "春A 月1", ...fields };
  return Object.entries(all).map(([id, text]) => `<span id="${id}">${text}</span>`).join("\n");
}

describe("parseSyllabus", () => {
  it("returns not-found when h1 contains シラバスが見つかりません", () => {
    expect(parseSyllabus("<h1>シラバスが見つかりません</h1>")).toEqual({ kind: "not-found" });
  });

  it("returns bad when spans are missing", () => {
    expect(parseSyllabus("<html></html>").kind).toBe("bad");
  });

  it("returns bad when span#course is not a valid course ID", () => {
    expect(parseSyllabus(syllabus({ course: "not-an-id" })).kind).toBe("bad");
  });

  it("returns bad when credit cannot be parsed", () => {
    expect(parseSyllabus(syllabus({ credit: "bad credit" })).kind).toBe("bad");
  });

  it("returns bad when grade cannot be parsed", () => {
    expect(parseSyllabus(syllabus({ grade: "bad grade" })).kind).toBe("bad");
  });

  it("returns bad when timetable cannot be parsed", () => {
    expect(parseSyllabus(syllabus({ timetable: "謎期 月1" })).kind).toBe("bad");
  });

  it("returns bad when a span appears more than once", () => {
    const html = syllabus({}) + '<span id="course">AB12345</span>';
    expect(parseSyllabus(html).kind).toBe("bad");
  });

  it("returns ok for a valid syllabus", () => {
    expect(parseSyllabus(syllabus({}))).toEqual({
      kind: "ok",
      id: "AB12345",
      name: "Test Course",
      credit: 2,
      expects: [1],
      slots: [{ term: "spring-a", when: { kind: "regular", dow: "mon", period: 1 } }],
    });
  });

  it("returns ok with range expects", () => {
    const result = parseSyllabus(syllabus({ grade: "1 - 3 年次," }));
    expect(result).toMatchObject({ kind: "ok", expects: [1, 2, 3] });
  });

  it("returns ok with multiple slots", () => {
    const result = parseSyllabus(syllabus({ timetable: "春A 月1; 秋A 火2" }));
    expect(result).toMatchObject({
      kind: "ok",
      slots: [
        { term: "spring-a", when: { kind: "regular", dow: "mon", period: 1 } },
        { term: "autumn-a", when: { kind: "regular", dow: "tue", period: 2 } },
      ],
    });
  });
});
