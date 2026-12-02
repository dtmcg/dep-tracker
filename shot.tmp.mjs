import { chromium, devices } from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const s=http.createServer((q,r)=>{const u=q.url.replace("/dep-tracker/","").split("?")[0];const f=path.join("site",u&&!u.endsWith("/")?u:"index.html");try{r.writeHead(200,{"content-type":f.endsWith(".js")?"text/javascript":f.endsWith(".css")?"text/css":"text/html"}).end(fs.readFileSync(f))}catch{r.writeHead(404).end()}}).listen(4399);
const b=await chromium.launch();const O="/home/claude/review/";
let p=await b.newPage({viewport:{width:1440,height:900}});
await p.goto("http://127.0.0.1:4399/dep-tracker/");await p.waitForTimeout(300);await p.screenshot({path:O+"a1.png"});
await p.locator("[data-node-id=qa]").click();await p.waitForTimeout(300);await p.screenshot({path:O+"a2.png"});
const ctx=await b.newContext({...devices["iPhone 13"]});p=await ctx.newPage();await p.goto("http://127.0.0.1:4399/dep-tracker/");await p.waitForTimeout(300);await p.screenshot({path:O+"a3.png"});
await b.close();s.close();
