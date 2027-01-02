import EmbeddedPostgres from "embedded-postgres";
import { randomBytes } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";

// The embedded package uses taskkill /T on Windows, which can leave
// orphan PostgreSQL children holding the test runner's stdio open.
class TestCluster extends EmbeddedPostgres {
  async stop() {
    if (process.platform !== "win32" || !this.process) return super.stop();
    const child = this.process;
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      execFileSync(join(dirname(child.spawnfile), "pg_ctl.exe"),
        ["stop", "-D", this.options.databaseDir, "-m", "fast", "-w", "-t", "15"],
        { windowsHide: true, stdio: "pipe" });
      await exited;
    }
    this.process = undefined;
  }
}

// Never accept a URL or data directory from the caller or environment.
export async function temporaryPostgres() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  const root = await mkdtemp(join(tmpdir(), "binder-test-"));
  const password = randomBytes(32).toString("hex");
  const server = new TestCluster({
    databaseDir: join(root, "data"), port, user: "binder_test", password,
    authMethod: "scram-sha-256", persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C", "--no-sync"],
    postgresFlags: ["-h", "127.0.0.1", "-F", "-c", "io_method=sync", "-c", "shared_buffers=12MB"],
    onLog() {}, onError() {},
  });
  async function close() {
    await server.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
  try {
    await server.initialise();
    await server.start();
    const url = "postgresql://binder_test:" + password + "@127.0.0.1:" + port + "/postgres";
    // Cold physical backup for the migration drill. The original cluster
    // stays intact. Restore to a new directory under this fixture's root.
    async function backup() {
      await server.stop();
      const image = join(root,"snapshot");
      await cp(server.options.databaseDir,image,{recursive:true,errorOnExist:true,force:false});
      await server.start();
      return async function restore() {
        await server.stop();
        const restored = join(root,"restored");
        await cp(image,restored,{recursive:true,errorOnExist:true,force:false});
        server.options.databaseDir=restored;
        await server.start();
      };
    }
    return { url, close, server, backup };
  } catch (error) {
    await close();
    throw error;
  }
}
