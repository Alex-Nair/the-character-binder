import { Worker } from "node:worker_threads";
import path from "node:path";
let active = 0;
export async function isolated(input) {
  if (active >= 4) throw new Error("Calculation capacity reached");
  if (Buffer.byteLength(JSON.stringify(input)) > 1048576)
    throw new Error("Sheet exceeds 1 MiB");
  active++;
  let worker, timer;
  try {
    worker = new Worker(
      path.join(process.cwd(), "src/lib/binderscript/worker.mjs"),
      {
        workerData: input,
        env: {},
        execArgv: [],
        resourceLimits: {
          maxOldGenerationSizeMb: 32,
          maxYoungGenerationSizeMb: 4,
          stackSizeMb: 2,
        },
      },
    );
    return await new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("Calculation timed out")),
        1000,
      );
      worker.once("message", resolve);
      worker.once("error", () => reject(new Error("Worker stopped")));
      worker.once("exit", () => reject(new Error("Worker exited")));
    });
  } finally {
    clearTimeout(timer);
    try {
      await worker?.terminate();
    } finally {
      active--;
    }
  }
}
