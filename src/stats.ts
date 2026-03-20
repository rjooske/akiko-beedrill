import * as fs from "fs";

const data = JSON.parse(fs.readFileSync("tmp.json", "utf-8"));
const courses: { credit: string; expects: string; slots: string }[] = data.courses;

const credits = [...new Set(courses.map((c) => c.credit))].sort();
const expects = [...new Set(courses.map((c) => c.expects))].sort();
const slots = [...new Set(courses.map((c) => c.slots))].sort();

console.log("=== credits ===");
console.log(credits.join("\n"));
console.log("=== expects ===");
console.log(expects.join("\n"));
console.log("=== slots ===");
console.log(slots.join("\n"));
