const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("script.js", "utf8");
const detect = source.slice(source.indexOf("async function detectType("), source.indexOf("async function selectFile("));
const detectType = vm.runInNewContext(detect + "\n detectType", { Uint8Array, String });
async function check(bytes, expected) {
  const file = new Blob([Uint8Array.from(bytes)]);
  assert.equal(await detectType(file), expected);
}
(async () => {
  await check([137,80,78,71,13,10,26,10], "image/png");
  await check([255,216,255,224], "image/jpeg");
  await check([82,73,70,70,0,0,0,0,87,69,66,80], "image/webp");
  await check([37,80,68,70], null);
  await check([], null);
  console.log("Проверки определения форматов пройдены.");
})().catch(error => { console.error(error); process.exitCode = 1; });
