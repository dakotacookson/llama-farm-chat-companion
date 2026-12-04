"use strict";

const { execFileSync } = require("child_process");
const path = require("path");

module.exports = async function afterSign(context) {
  if (context.electronPlatformName !== "darwin") return;
  if (process.env.MACOS_LOCAL_SIGN !== "1") return;
  if (process.env.CSC_LINK || process.env.CSC_NAME) return;

  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  execFileSync("bash", [path.join(__dirname, "macos-dev-sign.sh"), appPath], {
    stdio: "inherit",
  });
};
