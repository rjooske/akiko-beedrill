import { cli, command } from "cleye";
import * as fs from "fs/promises";
import * as path from "path";
import { parse } from "node-html-parser";
import { CourseId, isCourseId } from "./akiko";
import { exactlyOne } from "./util";

const fetchSyllabi = command(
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
        console.error(`Failed to fetch ${id}: ${response.status} ${response.statusText}`);
        continue;
      }

      const html = await response.text();
      const outPath = path.join(outputDir, `${id}.html`);
      await fs.writeFile(outPath, html, "utf-8");
      console.log(`Saved ${outPath}`);
    }
  },
);

const parseSyllabi = command(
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

    type Course = {
      id: CourseId;
      name: string;
      credit: string; // TODO
      expects: string; // TODO, from #grade
      slots: string; // TODO, from #timetable
    };

    const spanText = (root: ReturnType<typeof parse>, selector: string): string | undefined =>
      exactlyOne(root.querySelectorAll(selector))?.textContent.trim();

    const files = await fs.readdir(syllabiDir);
    const courses: Course[] = [];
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
      const root = parse(html);

      if (root.querySelectorAll("h1").some((h) => h.textContent.includes("シラバスが見つかりません"))) {
        noSyllabus.push(fileId);
        continue;
      }

      const id = spanText(root, "span#course");
      const name = spanText(root, "span#title");
      const credit = spanText(root, "span#credit");
      const expects = spanText(root, "span#grade");
      const slots = spanText(root, "span#timetable");

      const missing = (
        [["span#course", id], ["span#title", name], ["span#credit", credit], ["span#grade", expects], ["span#timetable", slots]] as const
      ).filter(([, v]) => v === undefined).map(([s]) => s);
      if (missing.length > 0) {
        console.warn(`Bad syllabus ${file}:\n${missing.map((s) => `  ${s}: not exactly one element`).join("\n")}`);
        badSyllabus.push(fileId);
        continue;
      }

      if (!isCourseId(id!)) {
        console.warn(`Bad syllabus ${file}: span#course "${id}" does not match filename`);
        badSyllabus.push(fileId);
        continue;
      }

      courses.push({ id: id!, name: name!, credit: credit!, expects: expects!, slots: slots! });
    }

    await fs.writeFile(output, JSON.stringify({ courses, noSyllabus, badSyllabus }, null, 2), "utf-8");
    console.log(`Wrote ${courses.length} courses, ${noSyllabus.length} missing, ${badSyllabus.length} bad`);
  },
);

cli(
  {
    name: "akiko-beedrill",
    commands: [fetchSyllabi, parseSyllabi],
  },
  () => {
    console.error("Usage: akiko-beedrill <command>");
    console.error("Commands: fetch-syllabi, parse-syllabi");
    process.exit(1);
  },
);
