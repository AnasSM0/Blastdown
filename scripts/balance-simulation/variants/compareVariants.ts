/// <reference types="node" />
/**
 * BD3-007 command line: runs rule variants across seeds and bot policies and
 * writes one JSON file of summaries. Simulation only.
 *
 *   npx tsc -p tsconfig.simulation.json
 *   node dist/balance-simulation/scripts/balance-simulation/variants/compareVariants.js \
 *     --runs 2000 --max-turns 500 --out .local/tmp/blueprint/sim/round1.json
 *
 * Options:
 *   --variants a,b   only these variant ids (default: all registered)
 *   --strategies a,b only these bot policies (default: all five)
 *   --jobs N         parallel worker processes (default: CPU count - 2)
 *   --parity N       instead of a comparison, check the variant engine against
 *                    the production engine on N seeds per policy
 */
import { fork } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname } from "node:path";
import { simulateRun } from "../v1BalanceSimulation";
import {
  seedFor,
  simulateVariantPopulation,
  simulateVariantRun,
  STRATEGIES,
  V1_STRATEGIES,
  type Strategy,
  type VariantSummary,
} from "./runner";
import { allVariants, findVariant, LIVELY } from "./variants";

function option(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index < 0 ? undefined : process.argv[index + 1];
}

function positiveInteger(flag: string, fallback: number): number {
  const raw = option(flag);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${flag} must be positive`);
  return value;
}

type Job = { variant: string; strategy: Strategy };

function runWorker(): void {
  const [variantId, strategy, runs, maxTurns] = process.argv.slice(
    process.argv.indexOf("--worker") + 1,
  );
  const summary = simulateVariantPopulation(
    findVariant(variantId),
    strategy as Strategy,
    Number(runs),
    Number(maxTurns),
  );
  process.send?.(summary, () => process.exit(0));
}

/** Compares the variant engine under the Lively start rules with the production
 *  engine, field by field, on the same seeds. */
function runParity(seedCount: number, maxTurns: number): void {
  let compared = 0;
  const mismatches: string[] = [];
  for (const strategy of V1_STRATEGIES) {
    for (let index = 0; index < seedCount; index += 1) {
      const seed = seedFor(index);
      const production = simulateRun(strategy, seed, maxTurns);
      const variant = simulateVariantRun(LIVELY, strategy, seed, maxTurns);
      const pairs: [string, number, number][] = [
        ["turns", production.turns, variant.turns],
        ["score", production.score, variant.score],
        ["linesCleared", production.linesCleared, variant.linesCleared],
        ["explosions", production.explosions, variant.explosions],
        ["rubbleCreated", production.rubbleCreated, variant.rubbleCreated],
        ["naturalDefuses", production.naturalDefuses, variant.naturalDefuses],
        ["timer1Rescues", production.timer1Rescues, variant.rescuesAt1],
        ["bestCombo", production.bestCombo, variant.bestComboWindow],
        ["handRefills", production.handRefills, variant.hands],
        ["duplicateShapeHands", production.duplicateShapeHands, variant.duplicateHands],
        ["activeTimerSamples", production.activeTimerSamples, variant.activeTimerSamples],
        [
          "unavoidableExplosionTurns",
          production.logicallyUnavoidableExplosionTurns,
          variant.unsavableTurns,
        ],
        ["freezeUses", production.freezeUses, variant.freezeUses],
        ["defuseUses", production.defuseUses, variant.defuseUses],
        ["finalOccupancy", production.finalOccupancy, variant.finalOccupancy],
        ["finalRubble", production.finalRubble, variant.finalRubble],
      ];
      compared += 1;
      for (const [name, expected, actual] of pairs) {
        if (expected !== actual) {
          mismatches.push(`${strategy} ${seed} ${name}: production ${expected}, variant ${actual}`);
        }
      }
    }
  }
  process.stdout.write(
    `${JSON.stringify({ comparedRuns: compared, maxTurns, mismatches: mismatches.length }, null, 2)}\n`,
  );
  for (const line of mismatches.slice(0, 20)) process.stdout.write(`${line}\n`);
  process.exit(mismatches.length === 0 ? 0 : 1);
}

function runMain(): void {
  const runs = positiveInteger("--runs", 2_000);
  const maxTurns = positiveInteger("--max-turns", 500);
  const parity = option("--parity");
  if (parity !== undefined) {
    runParity(positiveInteger("--parity", 100), maxTurns);
    return;
  }

  const jobsLimit = positiveInteger("--jobs", Math.max(1, cpus().length - 2));
  const out = option("--out");
  const selected = option("--variants")?.split(",") ?? allVariants().map((entry) => entry.id);
  selected.forEach(findVariant);

  const strategies = (option("--strategies")?.split(",") ?? [...STRATEGIES]) as Strategy[];
  for (const strategy of strategies) {
    if (!STRATEGIES.includes(strategy)) throw new Error(`Unknown strategy: ${strategy}`);
  }

  // Longest jobs first so the pool stays busy to the end.
  const order: Strategy[] = [
    "planner",
    "survival",
    "survivalRecovery",
    "greedyClear",
    "randomLegal",
  ];
  const queue: Job[] = order
    .filter((strategy) => strategies.includes(strategy))
    .flatMap((strategy) => selected.map((variant) => ({ variant, strategy })));
  const total = queue.length;
  const summaries: VariantSummary[] = [];
  const started = Date.now();
  let active = 0;
  let failed = false;

  const finish = (): void => {
    const sorted = selected.flatMap((variant) =>
      STRATEGIES.map((strategy) =>
        summaries.find((entry) => entry.variant === variant && entry.strategy === strategy),
      ).filter((entry): entry is VariantSummary => entry !== undefined),
    );
    const payload = {
      generatedAt: new Date().toISOString(),
      runs,
      maxTurns,
      seconds: Math.round((Date.now() - started) / 1000),
      variants: selected.map((id) => findVariant(id)),
      summaries: sorted,
    };
    const text = `${JSON.stringify(payload, null, 2)}\n`;
    if (out) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, text);
      process.stderr.write(`wrote ${out} (${sorted.length} summaries, ${payload.seconds}s)\n`);
    } else {
      process.stdout.write(text);
    }
    process.exit(failed ? 1 : 0);
  };

  const launch = (): void => {
    while (active < jobsLimit && queue.length > 0) {
      const job = queue.shift() as Job;
      active += 1;
      const child = fork(__filename, [
        "--worker",
        job.variant,
        job.strategy,
        String(runs),
        String(maxTurns),
      ]);
      let received = false;
      child.on("message", (message) => {
        received = true;
        summaries.push(message as VariantSummary);
        process.stderr.write(
          `[${summaries.length}/${total}] ${job.variant} ${job.strategy} ` +
            `(${Math.round((Date.now() - started) / 1000)}s)\n`,
        );
      });
      child.on("exit", (code) => {
        active -= 1;
        if (!received || code !== 0) {
          failed = true;
          process.stderr.write(`FAILED ${job.variant} ${job.strategy} (exit ${code})\n`);
        }
        if (queue.length > 0) launch();
        else if (active === 0) finish();
      });
    }
  };
  launch();
}

if (require.main === module) {
  if (process.argv.includes("--worker")) runWorker();
  else runMain();
}
