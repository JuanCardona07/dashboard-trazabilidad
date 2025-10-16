const fs = require("fs");
const path = require("path");
const puppeteer = require("puppeteer");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function getExecutablePath() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return undefined;
}

async function withBrowser(fn) {
  const browser = await puppeteer.launch({
    headless: "new",
    executablePath: getExecutablePath(),
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--font-render-hinting=none",
    ],
  });
  try {
    return await fn(browser);
  } finally {
    await browser.close();
  }
}

async function htmlToPdfBuffer(
  html,
  {
    format = "A4",
    margin = { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" },
    printBackground = true,
    waitUntil = "networkidle0",
    timeout = 30000,
    emulateTimezone = process.env.TZ || "UTC",
  } = {}
) {
  return withBrowser(async (browser) => {
    const page = await browser.newPage();
    if (emulateTimezone) {
      try {
        await page.emulateTimezone(emulateTimezone);
      } catch {}
    }
    await page.setContent(html, { waitUntil, timeout });
    await page.emulateMediaType("screen");
    const buf = await page.pdf({
      format,
      margin,
      printBackground,
      preferCSSPageSize: true,
    });
    await page.close();
    return buf;
  });
}

async function htmlToPdfFile(html, outPath, options = {}) {
  ensureDir(path.dirname(outPath));
  const buf = await htmlToPdfBuffer(html, options);
  fs.writeFileSync(outPath, buf);
  return outPath;
}

module.exports = { ensureDir, htmlToPdfBuffer, htmlToPdfFile };
