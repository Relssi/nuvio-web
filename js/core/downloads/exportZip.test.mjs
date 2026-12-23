import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { makeDownloadZip } from "./exportZip.js";

test("ZIP64 exports original bytes and distinct Unicode names", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "vip-zip-test-"));
  try {
    const zip = await makeDownloadZip([
      new File(["abc"], "Episódio.mkv"),
      new File(["xyz"], "Episódio.mkv")
    ]);
    const archive = path.join(directory, "archive.zip");
    await writeFile(archive, Buffer.from(await zip.arrayBuffer()));
    const python = spawnSync(
      "python",
      [
        "-c",
        "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; assert z.namelist()==['Episódio.mkv','2 - Episódio.mkv']; assert z.read(z.namelist()[0])==b'abc'; assert z.read(z.namelist()[1])==b'xyz'",
        archive
      ],
      { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } }
    );
    assert.equal(python.status, 0, python.stderr);
    assert.ok((await readFile(archive)).length > 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
