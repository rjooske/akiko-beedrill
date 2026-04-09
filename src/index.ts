import { cli, command } from "cleye";
import * as fs from "fs/promises";
import * as path from "path";
import { parse } from "node-html-parser";
import { chromium } from "playwright";
import * as XLSX from "xlsx";
import { CourseId, isCourseId } from "./akiko";
import { parseSyllabus } from "./parse";
import type { SyllabusResult } from "./parse";
import { exactlyOne } from "./util";

async function runFetchSyllabi(opts: {
  input: string;
  year: number;
  outputDir: string;
  latest: boolean;
}) {
  const { input, year, outputDir, latest } = opts;

  const content = await fs.readFile(input, "utf-8");
  const courseIds = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  await fs.mkdir(outputDir, { recursive: true });

  for (const id of courseIds) {
    if (!isCourseId(id)) {
      console.warn(`Skipping invalid course ID: ${id}`);
      continue;
    }

    const url = `https://kdb.tsukuba.ac.jp/syllabi/${year}/${id}/jpn/${latest ? "0/" : ""}`;
    console.log(`Fetching ${url}`);

    const response = await fetch(url);
    if (!response.ok) {
      console.error(
        `Failed to fetch ${id}: ${response.status} ${response.statusText}`,
      );
      continue;
    }

    const html = await response.text();
    const outPath = path.join(outputDir, `${id}.html`);
    await fs.writeFile(outPath, html, "utf-8");
    console.log(`Saved ${outPath}`);
  }
}

async function runParseSyllabi(opts: { syllabiDir: string; output: string }) {
  const { syllabiDir, output } = opts;

  const files = await fs.readdir(syllabiDir);
  const courses: Omit<Extract<SyllabusResult, { kind: "ok" }>, "kind">[] = [];
  const noSyllabus: CourseId[] = [];
  const badSyllabus: CourseId[] = [];

  for (const file of files) {
    if (!file.endsWith(".html")) continue;

    const fileId = file.slice(0, -".html".length);
    if (!isCourseId(fileId)) {
      console.warn(`Skipping ${file}: filename is not a valid course ID`);
      continue;
    }

    const html = await fs.readFile(path.join(syllabiDir, file), "utf-8");
    const result = parseSyllabus(html);

    if (result.kind === "not-found") {
      noSyllabus.push(fileId);
    } else if (result.kind === "bad") {
      console.warn(`Bad syllabus ${file}: ${result.reason}`);
      badSyllabus.push(fileId);
    } else {
      const { kind: _, ...course } = result;
      courses.push(course);
    }
  }

  await fs.writeFile(
    output,
    JSON.stringify({ courses, noSyllabus, badSyllabus }, null, 2),
    "utf-8",
  );
  console.log(
    `Wrote ${courses.length} courses, ${noSyllabus.length} missing, ${badSyllabus.length} bad`,
  );
}

async function runStats(opts: { syllabiDir: string }) {
  const { syllabiDir } = opts;

  const spanText = (
    root: ReturnType<typeof parse>,
    selector: string,
  ): string | undefined =>
    exactlyOne(root.querySelectorAll(selector))?.textContent.trim();

  const credits = new Set<string>();
  const expects = new Set<string>();
  const slots = new Set<string>();

  for (const file of await fs.readdir(syllabiDir)) {
    if (!file.endsWith(".html")) continue;
    const html = await fs.readFile(path.join(syllabiDir, file), "utf-8");
    const root = parse(html);
    const credit = spanText(root, "span#credit");
    const grade = spanText(root, "span#grade");
    const timetable = spanText(root, "span#timetable");
    if (credit) credits.add(credit);
    if (grade) expects.add(grade);
    if (timetable) slots.add(timetable);
  }

  const sorted = (s: Set<string>) => [...s].sort();

  console.log("=== credits ===");
  console.log(sorted(credits).join("\n"));
  console.log("=== expects ===");
  console.log(sorted(expects).join("\n"));
  console.log("=== slots ===");
  console.log(sorted(slots).join("\n"));
}

async function runDlKdb() {
  console.error("Launching browser...");
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    locale: "ja-JP",
    acceptDownloads: true,
  });
  const page = await context.newPage();

  try {
    console.error("Navigating to https://kdb.tsukuba.ac.jp/");
    await page.goto("https://kdb.tsukuba.ac.jp/");

    console.error("Waiting for #btnSearch...");
    await page.waitForSelector("#btnSearch");

    console.error("Clicking #btnSearch...");
    await page.click("#btnSearch");

    console.error("Waiting for #btnListDownload to become enabled...");
    await page.waitForSelector("#btnListDownload:not([disabled])");

    console.error("Initiating download...");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#btnListDownload"),
    ]);

    const filename = download.suggestedFilename();
    const outputPath = path.resolve(process.cwd(), filename);

    console.error(`Downloading ${filename}...`);
    await download.saveAs(outputPath);

    console.log(outputPath);
  } finally {
    await browser.close();
  }
}

async function runKdbToCourseIds(opts: { input: string; output: string }) {
  const { input, output } = opts;

  const workbook = XLSX.readFile(input);
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");

  // Find the cell containing "科目番号"
  let headerCol: number | undefined;
  let headerRow: number | undefined;
  outer: for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      if (cell?.v === "科目番号") {
        headerRow = r;
        headerCol = c;
        break outer;
      }
    }
  }

  if (headerRow === undefined || headerCol === undefined) {
    console.error('Could not find "科目番号" header cell');
    process.exit(1);
  }

  const courseIds: CourseId[] = [];
  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const cell = sheet[XLSX.utils.encode_cell({ r, c: headerCol })];
    if (!cell || cell.v === "" || cell.v == null) break;
    const value = String(cell.v).trim();
    if (isCourseId(value)) {
      courseIds.push(value);
    } else {
      console.warn(`Skipping unexpected value: ${value}`);
    }
  }

  await fs.writeFile(output, courseIds.join("\n") + "\n", "utf-8");
  console.log(`Wrote ${courseIds.length} course IDs to ${output}`);
}

const fetchSyllabiCmd = command(
  {
    name: "fetch-syllabi",
    flags: {
      input: {
        type: String,
        description: "Newline-separated list of course IDs",
        alias: "i",
      },
      year: {
        type: Number,
        description: "Year of the syllabi",
        alias: "y",
      },
      outputDir: {
        type: String,
        description: "Directory to save syllabi HTML files",
        alias: "o",
      },
      latest: {
        type: Boolean,
        description: "Fetch latest version instead of official",
        default: false,
      },
    },
  },
  async (argv) => {
    const { input, year, outputDir, latest } = argv.flags;
    if (!input || !year || !outputDir) {
      console.error("Error: --input, --year, and --output-dir are required");
      process.exit(1);
    }
    await runFetchSyllabi({ input, year, outputDir, latest });
  },
);

const parseSyllabiCmd = command(
  {
    name: "parse-syllabi",
    flags: {
      syllabiDir: {
        type: String,
        description: "Directory containing syllabus HTML files",
        alias: "s",
      },
      output: {
        type: String,
        description: "Output filename",
        alias: "o",
      },
    },
  },
  async (argv) => {
    const { syllabiDir, output } = argv.flags;
    if (!syllabiDir || !output) {
      console.error("Error: --syllabi-dir and --output are required");
      process.exit(1);
    }
    await runParseSyllabi({ syllabiDir, output });
  },
);

const statsCmd = command(
  {
    name: "stats",
    flags: {
      syllabiDir: {
        type: String,
        description: "Directory containing syllabus HTML files",
        alias: "s",
      },
    },
  },
  async (argv) => {
    const { syllabiDir } = argv.flags;
    if (!syllabiDir) {
      console.error("Error: --syllabi-dir is required");
      process.exit(1);
    }
    await runStats({ syllabiDir });
  },
);

const dlKdbCmd = command(
  {
    name: "dl-kdb",
  },
  async () => {
    await runDlKdb();
  },
);

const kdbToCourseIdsCmd = command(
  {
    name: "kdb-to-course-ids",
    flags: {
      input: {
        type: String,
        description: "KDB Excel file",
        alias: "i",
      },
      output: {
        type: String,
        description: "Output file for course IDs",
        alias: "o",
      },
    },
  },
  async (argv) => {
    const { input, output } = argv.flags;
    if (!input || !output) {
      console.error("Error: --input and --output are required");
      process.exit(1);
    }
    await runKdbToCourseIds({ input, output });
  },
);

cli(
  {
    name: "akiko-beedrill",
    commands: [
      fetchSyllabiCmd,
      parseSyllabiCmd,
      statsCmd,
      dlKdbCmd,
      kdbToCourseIdsCmd,
    ],
  },
  () => {
    console.error("Usage: akiko-beedrill <command>");
    console.error(
      "Commands: fetch-syllabi, parse-syllabi, stats, dl-kdb, kdb-to-course-ids",
    );
    process.exit(1);
  },
);
