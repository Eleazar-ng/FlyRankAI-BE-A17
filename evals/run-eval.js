import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ENDPOINT_URL = process.env.EVAL_ENDPOINT_URL || "http://localhost:5000/messages";
const CASES_PATH = path.join(__dirname, "cases.json");

async function runCase(testCase) {
  const response = await fetch(ENDPOINT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: testCase.input }),
  });

  const body = await response.json();

  if (!response.ok || !body.success || !body.data) {
    return {
      id: testCase.id,
      input: testCase.input,
      passed: false,
      reason: `HTTP ${response.status}: ${body.message || body.error || "Invalid response payload"}`,
      actual: body.data ?? null,
      expected: testCase.expected,
    };
  }

  const actual = body.data;
  const categoryMatch = actual.category === testCase.expected.category;

  // Enforce the "when unsure" rule on cases expecting "other"
  const unsureRuleOk =
    testCase.expected.category !== "other" ||
    (typeof actual.confidence === "number" && actual.confidence < 0.5);

  const passed = categoryMatch && unsureRuleOk;

  const reasons = [];
  if (!categoryMatch) {
    reasons.push(`category expected "${testCase.expected.category}", got "${actual.category}"`);
  }
  if (!unsureRuleOk) {
    reasons.push(`expected confidence < 0.5 for "other", got ${actual.confidence}`);
  }

  return {
    id: testCase.id,
    input: testCase.input,
    passed,
    reason: reasons.join("; "),
    actual,
    expected: testCase.expected,
  };
}

async function main() {
  const rawCases = await fs.readFile(CASES_PATH, "utf-8");
  const cases = JSON.parse(rawCases);

  const results = [];
  for (const testCase of cases) {
    const result = await runCase(testCase);
    results.push(result);
  }

  const total = results.length;
  const passedCount = results.filter((r) => r.passed).length;
  const failures = results.filter((r) => !r.passed);
  const keyFieldAccuracy = total > 0 ? ((passedCount / total) * 100).toFixed(1) : "0.0";

  console.log("=== Eval Results ===");
  console.log(`Matched: ${passedCount} / ${total}`);
  console.log(`Key field (category) accuracy: ${keyFieldAccuracy}%`);
  console.log(`Failed: ${failures.length}`);

  if (failures.length > 0) {
    console.log("\n=== Failed Cases ===\n");
    for (const fail of failures) {
      console.log(`- [${fail.id}] ${fail.reason}`);
      console.log(`  Input:    ${fail.input}`);
      console.log(`  Expected: ${JSON.stringify(fail.expected)}`);
      console.log(`  Actual:   ${JSON.stringify(fail.actual)}\n`);
    }
  }

  process.exitCode = failures.length > 0 ? 1 : 0;
}

main().catch((err) => {
  console.error("Eval runner crashed:", err);
  process.exit(1);
});