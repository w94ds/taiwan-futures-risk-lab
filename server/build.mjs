import {readFile,writeFile} from "node:fs/promises";
const files = ["index.html","radar.html","stress.html","method.html","style.css","app.js","snapshot.json","history.html","validation.html","contracts.html","research.js","history.json","contracts.json"];
const assets = Object.fromEntries(await Promise.all(files.map(async (name) =>
  ["/"+name, await readFile("public/"+name,"utf8")])));
assets["/market-mascot.webp"] = (await readFile("public/market-mascot.webp")).toString("base64");
const source = (await readFile("server/worker.mjs","utf8")).replace("import assets from \"./assets.mjs\";", "const assets = "+JSON.stringify(assets)+";");
const market = (await readFile("server/market.mjs","utf8")).replaceAll("export ", "");
await writeFile("worker.mjs", source.replace('import {fetchMarket} from "./market.mjs";', market));
